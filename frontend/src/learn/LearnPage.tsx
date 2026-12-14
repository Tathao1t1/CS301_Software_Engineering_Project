import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import { ArrowLeft, Check, CheckCircle2, HelpCircle, MapPin } from 'lucide-react'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { AnswerNote } from '../components/AnswerNote'
import { WordAnswer } from '../components/WordAnswer'
import { MathText } from '../components/MathText'
import { btnPrimary, btnSecondary, card } from '../components/ui'
import { JourneyCard } from '../courses/JourneyView'
import type { Card } from '../courses/JourneyView'
import type { Course } from '../lib/courses'
import { celebrate } from '../lib/confetti'
import { formatDue } from '../lib/dates'
import { playComplete, playCorrect } from '../lib/sound'
import { keyFeedback } from '../lib/typing'
import { speakAuto } from '../lib/speech'
import { AFTER_READING, AFTER_WORD, AutoAdvance, AutoContinue } from './AutoContinue'
import { SlidePanel } from './SlidePanel'
import { preloadSlides } from './slides'
import type { Slide, SlideMode } from './slides'

type DueItem = components['schemas']['DueItem']
type Plan = components['schemas']['LearnPlan']
type Stop = components['schemas']['LearnStop']
type LearnItem = components['schemas']['LearnItem']
type GradedAttempt = components['schemas']['GradedAttempt']

type Result = 'good' | 'hard' | 'not_quite'
/** One card's first schedule, shown with the others in the summary (D69). */
export type Outcome = { item: LearnItem; result: Result; dueOn: string | null; misses: number }
type Gap = { text: string; answer: string; wrong: string[] }
type CardWithSlide = Card & { cite: (Card['cite'] & { slide?: Slide | null }) | null }

// A card missed in a session comes back two cards later, until it is recalled (D70). After the
// third miss it is saved as Not quite and comes back tomorrow, so a session always ends.
const REQUEUE_GAP = 2
const MAX_MISSES = 3

const isWords = (plan: Plan) => plan.course_kind === 'word_list'
const isChinese = (plan: Plan) => plan.course_code.startsWith('HSK')

/** A word card's meaning without the hints in brackets (part of speech, letters, length). */
function meaning(question: string): string {
  return question.replace(/\s*\([^()]*\)\s*$/, '')
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/** The card's meaning, or for a card stored before meanings were kept apart, its question
 *  without the hints. */
function wordMeaning(item: LearnItem): components['schemas']['Meaning'] {
  return item.meaning ?? { text: meaning(item.question), part_of_speech: null, other_language: null, other_text: null }
}

function slideLabel(document: string | null | undefined, page: number | null | undefined): string | null {
  return document && page ? `${document} · slide ${page}` : null
}

/** The answer with its key terms marked, unless it holds math (marks would break KaTeX). */
function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length || text.includes('$')) return <MathText text={text} />
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length)
  const parts = text.split(new RegExp(`(${escaped.join('|')})`, 'gi'))
  return (
    <>
      {parts.map((part, i) =>
        i % 2 ? (
          <mark key={i} className="rounded bg-[var(--sl-accent-soft)] px-0.5 font-semibold text-inherit">
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  )
}

/** Learn (D69, D70): a topic is learned one short stop at a time. Course stops read the journey
 *  cards beside the professor's slides, fill gaps by tapping, then recall by typing with the slide
 *  hidden (D71). Word stops meet each word, pick it from four, then type it. Ratings are set
 *  automatically and the schedules appear together at the end. */
export function LearnPage({
  topicId: chosenTopicId,
  due,
  courses,
  onChanged,
  onExitHome,
  onOpenCourses,
  onProgress,
  onSessionActiveChange,
}: {
  topicId: string | null
  due: DueItem[]
  courses: Course[]
  onChanged: () => void
  onExitHome: () => void
  onOpenCourses: () => void
  onProgress: (done: { cards?: number; stops?: number }) => void
  onSessionActiveChange: (active: boolean) => void
}) {
  // Topics with new cards, in due-list order; with no topic chosen, learn the first of them.
  const newTopics = useMemo(() => [...new Set(due.filter((d) => d.is_new && d.topic_id).map((d) => d.topic_id!))], [due])
  const [topicId, setTopicId] = useState<string | null>(chosenTopicId ?? newTopics[0] ?? null)
  const [plan, setPlan] = useState<Plan | null | 'error'>(null)
  const [reloads, setReloads] = useState(0)
  const [view, setView] = useState<{ kind: 'route' } | { kind: 'stop'; index: number } | { kind: 'summary'; index: number; outcomes: Outcome[] }>({
    kind: 'route',
  })
  const autoStarted = useRef(false)

  const topicNames = useMemo(() => {
    const names = new Map<string, string>()
    for (const course of courses) for (const topic of course.topics) names.set(topic.id, `${course.course_code} · ${topic.name}`)
    return names
  }, [courses])

  useEffect(() => {
    if (!topicId) return
    let cancelled = false
    api
      .GET('/api/topics/{topic_id}/learn', { params: { path: { topic_id: topicId } } })
      .then(({ data }) => {
        if (cancelled) return
        setPlan(data ?? 'error')
        // After Start (a topic was chosen for us), open its first stop straight away.
        if (data && chosenTopicId === topicId && !autoStarted.current) {
          autoStarted.current = true
          const first = data.stops.findIndex((s) => s.items.length > 0)
          if (first >= 0) setView({ kind: 'stop', index: first })
        }
      })
      .catch(() => !cancelled && setPlan('error'))
    return () => {
      cancelled = true
    }
  }, [topicId, reloads, chosenTopicId])

  const active = view.kind === 'stop'
  useEffect(() => {
    onSessionActiveChange(active)
    return () => onSessionActiveChange(false)
  }, [active, onSessionActiveChange])

  const finish = useCallback(
    (index: number, outcomes: Outcome[]) => {
      onChanged()
      setReloads((n) => n + 1)
      setView(outcomes.length ? { kind: 'summary', index, outcomes } : { kind: 'route' })
    },
    [onChanged],
  )

  function openTopic(id: string) {
    setPlan(null)
    setView({ kind: 'route' })
    setTopicId(id)
  }

  if (!topicId) {
    return (
      <div className={`${card} max-w-lg p-6 space-y-3`}>
        <h1 className="font-display text-xl font-semibold">Nothing new to learn</h1>
        <p className="text-sm text-[var(--sl-ink-secondary)]">
          Start a topic in Courses and its questions open here, one short stop at a time.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnPrimary} onClick={onOpenCourses}>
            Go to Courses
          </button>
          <button type="button" className={btnSecondary} onClick={onExitHome}>
            Home
          </button>
        </div>
      </div>
    )
  }
  if (plan === 'error') {
    return (
      <div className={`${card} max-w-lg p-6 space-y-3`} role="alert">
        <p className="text-sm">This topic could not be loaded.</p>
        <button type="button" className={btnSecondary} onClick={() => setReloads((n) => n + 1)}>
          Try again
        </button>
      </div>
    )
  }
  if (!plan || plan.topic_id !== topicId) {
    return (
      <p className="text-sm text-[var(--sl-ink-muted)]" role="status">
        Getting your new cards…
      </p>
    )
  }

  if (view.kind === 'stop' && plan.stops[view.index]?.items.length) {
    return (
      <StopSession
        key={view.index}
        plan={plan}
        stop={plan.stops[view.index]}
        stopNumber={view.index + 1}
        onCardDone={() => onProgress({ cards: 1 })}
        onFinish={(outcomes) => {
          // Leaving early also ends here; only a stop with every card learned counts.
          if (outcomes.length >= plan.stops[view.index].items.length) onProgress({ stops: 1 })
          finish(view.index, outcomes)
        }}
      />
    )
  }
  const otherTopics = newTopics.filter((id) => id !== topicId)
  if (view.kind === 'summary') {
    const next = plan.stops.findIndex((s) => s.items.length > 0)
    return (
      <Summary
        plan={plan}
        stopTitle={plan.stops[view.index]?.title ?? ''}
        outcomes={view.outcomes}
        nextStop={next >= 0 ? plan.stops[next].title : null}
        nextTopic={next < 0 && otherTopics.length ? (topicNames.get(otherTopics[0]) ?? 'Topic') : null}
        onNextTopic={() => openTopic(otherTopics[0])}
        onNext={() => setView(next >= 0 ? { kind: 'stop', index: next } : { kind: 'route' })}
        onRoute={() => setView({ kind: 'route' })}
        onHome={onExitHome}
      />
    )
  }

  const learned = plan.stops.filter((s) => s.items.length === 0).length
  const nextIndex = plan.stops.findIndex((s) => s.items.length > 0)
  const words = isWords(plan)
  return (
    <div className="max-w-2xl space-y-5">
      <button type="button" onClick={onExitHome} className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-medium text-[var(--sl-ink-secondary)]">
        <ArrowLeft className="size-4" aria-hidden /> Home
      </button>
      <div className="space-y-1">
        <p className="text-sm text-[var(--sl-ink-muted)]">{plan.course_code} · Learn</p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">{plan.topic_name}</h1>
      </div>
      <div className="flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--sl-surface-subtle)]">
          <div className="h-full bg-[var(--sl-accent)] transition-[width]" style={{ width: `${plan.stops.length ? (learned / plan.stops.length) * 100 : 0}%` }} />
        </div>
        <span className="text-sm font-semibold text-[var(--sl-ink-secondary)] tabular-nums whitespace-nowrap">
          {learned} of {plan.stops.length} stops learned
        </span>
      </div>
      {plan.stops.length === 0 && <p className="text-sm text-[var(--sl-ink-secondary)]">This topic has no questions in your set yet.</p>}
      <ol className="relative space-y-1 before:absolute before:left-[19px] before:top-5 before:bottom-5 before:w-[3px] before:rounded before:bg-[var(--sl-border)]">
        {plan.stops.map((stop, i) => {
          const done = stop.items.length === 0
          const isNext = i === nextIndex
          return (
            <li key={i} className="relative grid grid-cols-[42px_minmax(0,1fr)_auto] items-center gap-3 py-2.5">
              <span
                className={`z-[1] grid size-[42px] place-items-center rounded-full border-[3px] font-semibold tabular-nums ${
                  done
                    ? 'border-[var(--sl-correct-border)] bg-[var(--sl-correct-bg)] text-[var(--sl-correct-ink)]'
                    : isNext
                      ? 'border-[var(--sl-accent)] bg-[var(--sl-accent)] text-[var(--sl-accent-fg)]'
                      : 'border-[var(--sl-border)] bg-[var(--sl-surface)] text-[var(--sl-ink-muted)]'
                }`}
              >
                {done ? <Check className="size-5" aria-label="Learned" /> : i + 1}
              </span>
              <div className="min-w-0">
                <h2 className="font-display font-semibold">{stop.title}</h2>
                {stop.question && <p className="text-sm text-[var(--sl-ink-secondary)]">{stop.question}</p>}
                <p className="text-xs text-[var(--sl-ink-muted)]">
                  {done
                    ? `${stop.item_count} ${words ? 'words' : 'questions'} learned`
                    : `${stop.items.length} new ${words ? (stop.items.length === 1 ? 'word' : 'words') : stop.items.length === 1 ? 'question' : 'questions'} · about ${Math.max(2, Math.round(stop.items.length * (words ? 0.6 : 1.2)))} min`}
                </p>
              </div>
              {done ? (
                <span className="text-xs font-semibold text-[var(--sl-correct-ink)]">Learned</span>
              ) : (
                <button type="button" className={isNext ? btnPrimary : btnSecondary} onClick={() => setView({ kind: 'stop', index: i })}>
                  Learn
                </button>
              )}
            </li>
          )
        })}
      </ol>
      {otherTopics.length > 0 && (
        <div className="space-y-2 border-t border-[var(--sl-border)] pt-4">
          <p className="text-sm font-medium text-[var(--sl-ink-secondary)]">Other topics with new cards</p>
          <div className="flex flex-wrap gap-2">
            {otherTopics.map((id) => (
              <button
                key={id}
                type="button"
                className={btnSecondary}
                onClick={() => openTopic(id)}
              >
                {topicNames.get(id) ?? 'Topic'}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

type Step = 'hook' | 'read' | 'tap' | 'recall'
// `options` are the tap step's choices, shuffled once each time the card comes up.
type Entry = { item: LearnItem; again: boolean; options: string[] }
type Feedback =
  | { kind: 'correct'; attempt: GradedAttempt }
  | { kind: 'miss'; attempt: GradedAttempt; final: boolean }
  | { kind: 'self'; attempt: GradedAttempt }

type ReadCard = { key: string; slide: Slide | null; label: string | null; body: ReactNode }

function StopSession({
  plan,
  stop,
  stopNumber,
  onCardDone,
  onFinish,
}: {
  plan: Plan
  stop: Stop
  stopNumber: number
  onCardDone: () => void
  onFinish: (outcomes: Outcome[]) => void
}) {
  const words = isWords(plan)
  const chinese = isChinese(plan)
  const items = stop.items
  const tapItems = useMemo(
    () => items.filter((item) => (words ? item.choices.length > 1 : Boolean(item.gap))),
    [items, words],
  )
  const readCards = useMemo<ReadCard[]>(() => {
    if (words) {
      return items.map((item) => ({
        key: item.id,
        slide: null,
        label: null,
        body: <WordCard item={item} />,
      }))
    }
    if (stop.cards.length) {
      return (stop.cards as unknown as CardWithSlide[]).map((c, i) => ({
        key: String(i),
        slide: c.cite?.slide ?? null,
        label: slideLabel(c.cite?.document_title, c.cite?.page),
        body: <JourneyCard card={c} />,
      }))
    }
    return items.map((item) => ({
      key: item.id,
      slide: (item.slide as Slide | null) ?? null,
      label: slideLabel(item.source_document, item.source_slide),
      body: <QuestionCard item={item} />,
    }))
  }, [items, stop.cards, words])
  const hasSlides = !words && (readCards.some((c) => c.slide) || items.some((i) => i.slide))
  const steps: Step[] = [
    ...(stop.question && !words ? (['hook'] as Step[]) : []),
    'read',
    ...(tapItems.length ? (['tap'] as Step[]) : []),
    'recall',
  ]

  const [step, setStep] = useState<Step>(steps[0])
  const [readIndex, setReadIndex] = useState(0)
  const [queue, setQueue] = useState<Entry[]>([])
  const [outcomes, setOutcomes] = useState<Outcome[]>([])
  const misses = useRef(new Map<string, number>())
  const [picked, setPicked] = useState<string | null>(null)
  const [answer, setAnswer] = useState('')
  const [grading, setGrading] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const continueRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => preloadSlides([...readCards.map((c) => c.slide), ...items.map((i) => i.slide as Slide | null)]), [readCards, items])

  const entry = queue[0]
  const item = entry?.item

  const entryFor = (i: LearnItem, again: boolean): Entry => ({
    item: i,
    again,
    options: shuffle(words ? i.choices : i.gap ? [(i.gap as Gap).answer, ...(i.gap as Gap).wrong] : []),
  })

  function begin(next: Step) {
    setStep(next)
    setPicked(null)
    setFeedback(null)
    setAnswer('')
    setQueue(shuffle(next === 'tap' ? tapItems : items).map((i) => entryFor(i, false)))
  }

  function finishRound(rest: Entry[], done: Outcome[]) {
    if (rest.length) return
    if (step === 'tap') begin('recall')
    else onFinish(done)
  }

  /** Move past the current card, bringing it back REQUEUE_GAP cards later when `again`. */
  function next(again = false, done = outcomes) {
    const rest = queue.slice(1)
    if (again && item) rest.splice(Math.min(REQUEUE_GAP, rest.length), 0, entryFor(item, true))
    setQueue(rest)
    setPicked(null)
    setFeedback(null)
    setAnswer('')
    setError(null)
    finishRound(rest, done)
  }

  function afterRead() {
    if (readIndex + 1 < readCards.length) setReadIndex(readIndex + 1)
    else begin(tapItems.length ? 'tap' : 'recall')
  }

  async function record(result: Result, attempt: GradedAttempt, iWasRight = false): Promise<Outcome[] | null> {
    if (!item) return null
    const { data, error: failed } = await api
      .POST('/api/reviews/{review_id}/outcome', {
        params: { path: { review_id: attempt.review_id } },
        body: { result, i_was_right: iWasRight },
      })
      .catch(() => ({ data: undefined, error: true }))
    if (failed || !data) {
      setError('Could not save this card. Check your connection and try again.')
      return null
    }
    const done = [...outcomes, { item, result, dueOn: data.due_on, misses: misses.current.get(item.id) ?? 0 }]
    setOutcomes(done)
    onCardDone()
    return done
  }

  const ratingNow = (): Result => ((item && misses.current.get(item.id)) ? 'hard' : 'good')

  async function submit(text: string) {
    if (!item || grading) return
    setGrading(true)
    setError(null)
    const { data: attempt, response } = await api
      .POST('/api/reviews', { body: { item_id: item.id, answer: text, peeked: false } })
      .catch(() => ({ data: undefined, response: undefined }))
    setGrading(false)
    if (!attempt) {
      if (response?.status === 409) return next() // already learned in another tab
      setError('Could not check your answer. Check your connection and try again.')
      return
    }
    if (attempt.verdict === 'correct') {
      const done = await record(ratingNow(), attempt)
      if (done) {
        playCorrect()
        setFeedback({ kind: 'correct', attempt })
      }
      return
    }
    if (attempt.verdict === null) return setFeedback({ kind: 'self', attempt })
    await miss(attempt)
  }

  async function miss(attempt: GradedAttempt) {
    if (!item) return
    const count = (misses.current.get(item.id) ?? 0) + 1
    misses.current.set(item.id, count)
    const final = count >= MAX_MISSES
    if (final && !(await record('not_quite', attempt))) return
    setFeedback({ kind: 'miss', attempt, final })
  }

  async function iWasRight(attempt: GradedAttempt) {
    if (!item) return
    // The miss just counted was the grader's mistake.
    misses.current.set(item.id, Math.max(0, (misses.current.get(item.id) ?? 1) - 1))
    const done = await record(ratingNow(), attempt, true)
    if (done) setFeedback({ kind: 'correct', attempt })
  }

  function pick(choice: string) {
    if (!item || picked) return
    setPicked(choice)
  }

  useEffect(() => {
    if (step === 'recall' && !feedback && !grading) inputRef.current?.focus()
    if (feedback || (picked && step === 'tap')) continueRef.current?.focus()
  }, [step, feedback, grading, picked, queue])

  useEffect(() => {
    if (words && step === 'read') speakAuto(items[readIndex]?.answer ?? '', items[readIndex]?.answer_note)
  }, [words, step, readIndex, items])

  const options = step === 'tap' && entry ? entry.options : []

  useEffect(() => {
    if (step !== 'tap' || picked) return
    function onKey(event: KeyboardEvent) {
      const n = Number(event.key)
      if (n >= 1 && n <= options.length) pick(options[n - 1])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const total = items.length
  const learnedCount = outcomes.length
  const names: Record<Step, string> = words
    ? { hook: '', read: 'Meet', tap: 'Pick', recall: 'Type' }
    : { hook: 'Question', read: 'Read', tap: 'Fill the gap', recall: 'Recall' }

  // The slide beside each step (D71): open while reading and tapping, hidden while recalling.
  let slide: Slide | null = null
  let label: string | null = null
  let mode: SlideMode = 'open'
  if (step === 'hook') {
    const first = readCards.find((c) => c.slide)
    slide = first?.slide ?? null
    label = first?.label ?? null
  } else if (step === 'read') {
    slide = readCards[readIndex]?.slide ?? null
    label = readCards[readIndex]?.label ?? null
    mode = 'quote'
  } else if (item) {
    slide = (item.slide as Slide | null) ?? null
    label = slideLabel(item.source_document, item.source_slide)
    mode = step === 'recall' ? (feedback ? 'answer' : 'hidden') : picked ? 'answer' : 'open'
  }

  let body: ReactNode = null
  if (step === 'hook') {
    body = (
      <>
        <div className={`${card} p-6 sm:p-7 space-y-3`}>
          <p className="text-sm text-[var(--sl-ink-muted)]">Before you read, think about this</p>
          <p className="font-display text-xl sm:text-2xl font-semibold leading-snug">{stop.question}</p>
          {stop.hook && <p className="text-sm text-[var(--sl-ink-secondary)]">{stop.hook}</p>}
        </div>
        <button type="button" autoFocus className={`${btnPrimary} w-full`} onClick={() => setStep('read')}>
          Show me
        </button>
      </>
    )
  } else if (step === 'read') {
    const current = readCards[readIndex]
    body = (
      <>
        <p className="text-sm text-[var(--sl-ink-muted)]">
          {words ? 'New word' : 'From the slides'} · {readIndex + 1} of {readCards.length}
        </p>
        <div key={current?.key}>{current?.body}</div>
        <button type="button" autoFocus className={`${btnPrimary} w-full`} onClick={afterRead}>
          {readIndex + 1 < readCards.length ? 'Next' : 'Got it, test me'}
        </button>
      </>
    )
  } else if (item && step === 'tap') {
    const right = words ? item.answer : (item.gap as Gap).answer
    const gap = item.gap as Gap | null
    body = (
      <div className={`${card} p-6 sm:p-7 space-y-4`}>
        <p className="text-sm text-[var(--sl-ink-muted)]">
          {words ? 'Pick the word' : 'Tap the missing words'}
          {entry.again && ' · second try'}
        </p>
        {words ? (
          <p className="font-display text-xl font-semibold leading-snug">{meaning(item.question)}</p>
        ) : (
          <>
          {/* The question carries the context (a quiz scenario, its numbers) the gap sentence leaves out. */}
          <p className="text-sm text-[var(--sl-ink-secondary)]">
            <MathText text={item.question} />
          </p>
          <p className="text-lg sm:text-xl font-medium leading-relaxed">
            <MathText text={gap!.text.split('___')[0]} />
            <span className="mx-1 inline-block min-w-[5.5em] border-b-[3px] border-[var(--sl-accent)] text-center font-bold text-[var(--sl-accent-ink)]">
              {picked ? right : '?'}
            </span>
            <MathText text={gap!.text.split('___')[1] ?? ''} />
          </p>
          </>
        )}
        <div className="flex flex-wrap gap-2.5">
          {options.map((option, i) => {
            const tone = !picked
              ? 'border-[var(--sl-border)] hover:bg-[var(--sl-surface-subtle)]'
              : option === right
                ? 'border-[var(--sl-correct-border)] bg-[var(--sl-correct-bg)] text-[var(--sl-correct-ink)]'
                : option === picked
                  ? 'border-[var(--sl-notquite-border)] bg-[var(--sl-notquite-bg)] text-[var(--sl-notquite-ink)]'
                  : 'border-[var(--sl-border)] opacity-60'
            return (
              <button
                key={option}
                type="button"
                disabled={Boolean(picked)}
                onClick={() => pick(option)}
                className={`min-h-[48px] rounded-xl border px-4 py-2 font-semibold transition-colors ${chinese ? 'text-2xl' : 'text-base'} ${tone}`}
              >
                <span className="mr-2 text-xs text-[var(--sl-ink-muted)]">{i + 1}</span>
                <MathText text={option} />
              </button>
            )
          })}
        </div>
        {picked === right && words && <AutoAdvance onContinue={() => next()} />}
        {picked === right && !words && (
          <div className="space-y-3 rounded-xl border border-[var(--sl-correct-border)] bg-[var(--sl-correct-bg)] p-4">
            <p className="font-semibold text-[var(--sl-correct-ink)]">Correct</p>
            {item.source_quote && (
              <p className="text-sm italic text-[var(--sl-ink-secondary)]">
                “<MathText text={item.source_quote} />”
              </p>
            )}
            <AutoContinue ms={AFTER_READING} buttonRef={continueRef} onContinue={() => next()} />
          </div>
        )}
        {picked && picked !== right && (
          <div className="space-y-3 rounded-xl border border-[var(--sl-notquite-border)] bg-[var(--sl-notquite-bg)] p-4">
            <p className="font-semibold text-[var(--sl-notquite-ink)]">Not yet</p>
            {words ? (
              <p className="text-sm">
                <span className={chinese ? 'text-xl font-semibold' : 'font-semibold'}>{item.answer}</span>
                <AnswerNote note={item.answer_note} className="inline ml-2" /> means {meaning(item.question)}
              </p>
            ) : (
              item.source_quote && (
                <p className="text-sm italic text-[var(--sl-ink-secondary)]">
                  “<MathText text={item.source_quote} />”
                </p>
              )
            )}
            <p className="text-sm text-[var(--sl-ink-secondary)]">{entry.again ? 'Keep it in mind for the next step.' : 'You’ll see this one again shortly.'}</p>
            <button ref={continueRef} type="button" className={`${btnPrimary} w-full`} onClick={() => next(!entry.again)}>
              Continue
            </button>
          </div>
        )}
      </div>
    )
  } else if (item && step === 'recall') {
    body = (
      <div className={`${card} p-6 sm:p-7 space-y-4`}>
        <p className="text-sm text-[var(--sl-ink-muted)]">
          {words ? 'Type the word' : 'Recall'} · {entry.again ? 'try again' : 'from memory'}
        </p>
        <p className="font-display text-lg sm:text-xl font-semibold leading-snug">
          <MathText text={item.question} />
        </p>
        {!feedback && (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              if (answer.trim()) void submit(answer)
            }}
          >
            <textarea
              ref={inputRef}
              value={answer}
              rows={words ? 1 : 2}
              disabled={grading}
              onChange={(event) => setAnswer(event.target.value)}
              onKeyDown={(event) => {
                keyFeedback(event)
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  event.currentTarget.form?.requestSubmit()
                }
              }}
              placeholder={chinese ? 'Type the characters' : words ? 'Type the word' : 'Key words are enough'}
              aria-label="Your answer"
              className={`w-full resize-none rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] px-3.5 py-3 text-[var(--sl-ink)] placeholder:text-[var(--sl-ink-muted)] focus:outline-2 focus:outline-[var(--sl-accent)] ${chinese ? 'text-2xl' : 'text-base'}`}
            />
            {grading ? (
              <p className="flex items-center gap-2 text-sm text-[var(--sl-ink-secondary)]" role="status">
                <span className="size-2.5 rounded-full bg-[var(--sl-accent-ink)] motion-safe:animate-pulse" /> Checking your answer…
              </p>
            ) : (
              <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2.5">
                <button type="button" className={btnSecondary} onClick={() => void submit('')}>
                  <HelpCircle className="mr-1.5 inline size-4" aria-hidden />I don’t know
                </button>
                <button type="submit" className={btnPrimary} disabled={!answer.trim()}>
                  Check
                </button>
              </div>
            )}
          </form>
        )}
        {feedback && (
          <RecallFeedback
            item={item}
            feedback={feedback}
            words={words}
            chinese={chinese}
            continueRef={continueRef}
            onContinue={() => next(feedback.kind !== 'correct' && !(feedback.kind === 'miss' && feedback.final))}
            onIWasRight={() => void iWasRight(feedback.attempt)}
            onSelfMark={(right) => (right ? void record(ratingNow(), feedback.attempt).then((d) => d && setFeedback({ kind: 'correct', attempt: feedback.attempt })) : void miss(feedback.attempt))}
          />
        )}
        {error && (
          <p className="text-sm text-[var(--sl-notquite-ink)]" role="alert">
            {error}
          </p>
        )}
      </div>
    )
  }

  return (
    <div className={hasSlides ? 'max-w-6xl' : 'max-w-2xl'}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onFinish(outcomes)}
          className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-medium text-[var(--sl-ink-secondary)]"
        >
          <ArrowLeft className="size-4" aria-hidden /> {plan.topic_name}
        </button>
        <span className="text-sm font-semibold text-[var(--sl-ink-secondary)]">
          <MapPin className="mr-1 inline size-4" aria-hidden />
          {stop.title}
        </span>
      </div>
      <div className="mb-3 flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--sl-surface-subtle)]">
          <div className="h-full bg-[var(--sl-accent)] transition-[width]" style={{ width: `${(learnedCount / total) * 100}%` }} />
        </div>
        <span className="text-sm font-semibold text-[var(--sl-ink-secondary)] tabular-nums whitespace-nowrap">
          {learnedCount} of {total} learned
        </span>
      </div>
      <ol className="mb-4 flex flex-wrap gap-1.5" aria-label={`Stop ${stopNumber} steps`}>
        {steps.map((s, i) => (
          <li
            key={s}
            aria-current={s === step ? 'step' : undefined}
            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
              s === step ? 'bg-[var(--sl-accent)] text-[var(--sl-accent-fg)]' : 'bg-[var(--sl-surface-subtle)] text-[var(--sl-ink-muted)]'
            }`}
          >
            {i + 1} {names[s]}
          </li>
        ))}
      </ol>
      {hasSlides ? (
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-start lg:gap-5">
          <div className="lg:order-2">
            <SlidePanel slide={slide} mode={mode} label={label} />
          </div>
          <div className="space-y-3 min-w-0">{body}</div>
        </div>
      ) : (
        <div className="space-y-3">{body}</div>
      )}
    </div>
  )
}

function WordCard({ item }: { item: LearnItem }) {
  return (
    <div className={`${card} p-6 sm:p-8`}>
      <WordAnswer word={item.answer} note={item.answer_note} meaning={wordMeaning(item)} example={item.example} />
    </div>
  )
}

function QuestionCard({ item }: { item: LearnItem }) {
  return (
    <div className={`${card} p-6 space-y-3`}>
      <p className="font-display text-lg font-semibold">
        <MathText text={item.question} />
      </p>
      <p className="text-[var(--sl-ink)]">
        <Highlighted text={item.answer} terms={item.key_terms} />
      </p>
      {item.source_quote && (
        <p className="border-l-[3px] border-[var(--sl-border)] pl-3 text-sm italic text-[var(--sl-ink-secondary)]">
          “<MathText text={item.source_quote} />”
        </p>
      )}
    </div>
  )
}

function RecallFeedback({
  item,
  feedback,
  words,
  chinese,
  continueRef,
  onContinue,
  onIWasRight,
  onSelfMark,
}: {
  item: LearnItem
  feedback: Feedback
  words: boolean
  chinese: boolean
  continueRef: RefObject<HTMLButtonElement | null>
  onContinue: () => void
  onIWasRight: () => void
  onSelfMark: (right: boolean) => void
}) {
  const target = words ? (
    <WordAnswer
      word={feedback.attempt.target_answer}
      note={feedback.attempt.answer_note}
      meaning={feedback.attempt.meaning ?? wordMeaning(item)}
      example={feedback.attempt.example}
      size="compact"
      autoPlay
    />
  ) : (
    <div className="space-y-1">
      <p className={chinese ? 'text-2xl font-semibold' : 'text-[var(--sl-ink)]'}>
        <Highlighted text={feedback.attempt.target_answer} terms={item.key_terms} />
      </p>
      <AnswerNote note={feedback.attempt.answer_note} />
    </div>
  )
  const quote =
    !words && item.source_quote ? (
      <p className="border-l-[3px] border-[var(--sl-border)] pl-3 text-xs text-[var(--sl-ink-muted)]">
        <span className="italic text-[var(--sl-ink-secondary)]">“<MathText text={item.source_quote} />”</span>
        <br />
        {slideLabel(item.source_document, item.source_slide)}
      </p>
    ) : null

  if (feedback.kind === 'correct') {
    return (
      <div className="space-y-3">
        <div className="space-y-2 rounded-xl border border-[var(--sl-correct-border)] bg-[var(--sl-correct-bg)] p-4">
          <p className="flex items-center gap-1.5 font-semibold text-[var(--sl-correct-ink)]">
            <CheckCircle2 className="size-4" aria-hidden /> Correct
          </p>
          {target}
        </div>
        <AutoContinue ms={words ? AFTER_WORD : AFTER_READING} buttonRef={continueRef} onContinue={onContinue} />
      </div>
    )
  }
  if (feedback.kind === 'self') {
    return (
      <div className="space-y-3">
        <div className="space-y-2 rounded-xl border border-[var(--sl-timeout-border)] bg-[var(--sl-timeout-bg)] p-4">
          <p className="font-semibold text-[var(--sl-timeout-ink)]">The grader is busy, so this isn’t a wrong answer</p>
          <p className="text-sm text-[var(--sl-ink-secondary)]">Compare your answer with this one and mark it yourself:</p>
          {target}
          {quote}
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" className={btnSecondary} onClick={() => onSelfMark(false)}>
            I was wrong
          </button>
          <button type="button" className={btnPrimary} onClick={() => onSelfMark(true)}>
            I was right
          </button>
        </div>
      </div>
    )
  }
  const skipped = feedback.attempt.verdict_source === 'skipped'
  return (
    <div className="space-y-3">
      <div className="space-y-2 rounded-xl border border-[var(--sl-notquite-border)] bg-[var(--sl-notquite-bg)] p-4">
        <p className="font-semibold text-[var(--sl-notquite-ink)]">{skipped ? 'Here is the answer' : 'Not yet'}</p>
        {feedback.attempt.reason && <p className="text-sm text-[var(--sl-ink-secondary)]">{feedback.attempt.reason}</p>}
        {target}
        {quote}
        <p className="text-sm text-[var(--sl-ink-secondary)]">
          {feedback.final ? 'Saved for tomorrow: it will come back first thing.' : 'You’ll get this one again in a moment.'}
        </p>
      </div>
      <div className={feedback.attempt.verdict_source === 'grader' && !feedback.final ? 'grid grid-cols-[auto_minmax(0,1fr)] gap-2.5' : ''}>
        {feedback.attempt.verdict_source === 'grader' && !feedback.final && (
          <button type="button" className={btnSecondary} onClick={onIWasRight}>
            I was right
          </button>
        )}
        <button ref={continueRef} type="button" className={`${btnPrimary} w-full`} onClick={onContinue}>
          Continue
        </button>
      </div>
    </div>
  )
}

function Summary({
  plan,
  stopTitle,
  outcomes,
  nextStop,
  nextTopic,
  onNext,
  onNextTopic,
  onRoute,
  onHome,
}: {
  plan: Plan
  stopTitle: string
  outcomes: Outcome[]
  nextStop: string | null
  /** Offered when this topic has no stop left, so a session can carry on (D87). */
  nextTopic: string | null
  onNext: () => void
  onNextTopic: () => void
  onRoute: () => void
  onHome: () => void
}) {
  const words = isWords(plan)
  const firstTry = outcomes.filter((o) => o.result === 'good').length
  // A stop learned is a lesson done (D82): confetti and a short chime, once.
  const celebrated = useRef(false)
  useEffect(() => {
    if (celebrated.current) return
    celebrated.current = true
    celebrate()
    playComplete()
  }, [])
  const byDay = new Map<string, Outcome[]>()
  for (const o of outcomes) {
    const day = o.dueOn ? formatDue(o.dueOn) : 'Later'
    byDay.set(day, [...(byDay.get(day) ?? []), o])
  }
  const weak = [
    ...new Set(
      outcomes
        .filter((o) => o.result !== 'good' && o.item.source_slide && !words)
        .map((o) => o.item.source_slide as number),
    ),
  ].sort((a, b) => a - b)
  const resultLabel: Record<Result, string> = { good: 'Saved as Good', hard: 'Saved as Hard', not_quite: 'Not quite yet' }
  return (
    <div className={`${card} max-w-2xl p-6 sm:p-7 space-y-5`}>
      <div className="space-y-1">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--sl-correct-ink)]">
          <CheckCircle2 className="size-4" aria-hidden /> Stop learned: {stopTitle}
        </p>
        <h1 className="font-display text-2xl font-bold">
          {outcomes.length} {words ? (outcomes.length === 1 ? 'word' : 'words') : outcomes.length === 1 ? 'question' : 'questions'} learned
        </h1>
        <p className="text-sm text-[var(--sl-ink-secondary)]">Each one is saved and scheduled. Reviews start from these dates, mixed with the rest of your cards.</p>
      </div>
      <div className="grid grid-cols-3 gap-3 border-t border-[var(--sl-border)] pt-4">
        {[
          [outcomes.length, 'Learned'],
          [firstTry, 'First try'],
          [outcomes.length - firstTry, 'Needed a retry'],
        ].map(([n, text]) => (
          <p key={text as string}>
            <span className="block font-display text-3xl font-bold tabular-nums">{n}</span>
            <span className="text-sm text-[var(--sl-ink-muted)]">{text}</span>
          </p>
        ))}
      </div>
      <div className="space-y-3">
        {[...byDay.entries()].map(([day, list]) => (
          <div key={day} className="overflow-hidden rounded-xl border border-[var(--sl-border)]">
            <p className="flex justify-between bg-[var(--sl-surface-subtle)] px-4 py-2 text-sm font-semibold">
              <span>Next review: {day}</span>
              <span>{list.length}</span>
            </p>
            <ul>
              {list.map((o) => (
                <li key={o.item.id} className="flex justify-between gap-3 border-t border-[var(--sl-border)] px-4 py-2.5 text-sm">
                  <span className="min-w-0">
                    {words ? (
                      <>
                        <span className="font-semibold">{o.item.answer}</span> · {meaning(o.item.question)}
                      </>
                    ) : (
                      <MathText text={o.item.question} />
                    )}
                  </span>
                  <span
                    className={`whitespace-nowrap text-xs font-semibold ${o.result === 'good' ? 'text-[var(--sl-correct-ink)]' : 'text-[var(--sl-notquite-ink)]'}`}
                  >
                    {resultLabel[o.result]}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {weak.length > 0 && (
        <p className="text-sm text-[var(--sl-ink-secondary)]">
          Worth a second look: slide{weak.length > 1 ? 's' : ''} {weak.join(', ')}.
        </p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        {nextStop && (
          <button type="button" autoFocus className={`${btnPrimary} sm:flex-1`} onClick={onNext}>
            Next stop: {nextStop}
          </button>
        )}
        {nextTopic && (
          <button type="button" autoFocus className={`${btnPrimary} sm:flex-1`} onClick={onNextTopic}>
            Next topic: {nextTopic}
          </button>
        )}
        <button type="button" className={btnSecondary} onClick={onRoute}>
          Back to the topic
        </button>
        <button type="button" className={btnSecondary} onClick={onHome}>
          Home
        </button>
      </div>
    </div>
  )
}
