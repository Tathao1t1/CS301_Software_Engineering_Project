import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, CheckCircle2, Clock, HelpCircle, RotateCw, Sparkles } from 'lucide-react'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { AnswerNote } from '../components/AnswerNote'
import { ListenButtons } from '../components/ListenButtons'
import { WordAnswer } from '../components/WordAnswer'
import { MathText } from '../components/MathText'
import { btnPrimary, btnSecondary, card } from '../components/ui'
import { placeLabel, placesByTopic } from '../lib/courses'
import type { Course, Place } from '../lib/courses'
import { celebrate } from '../lib/confetti'
import { formatDue } from '../lib/dates'
import { playComplete, playCorrect } from '../lib/sound'
import { speakAuto } from '../lib/speech'
import { keyFeedback } from '../lib/typing'

type DueItem = components['schemas']['DueItem']
type Item = components['schemas']['Item']
type GradedAttempt = components['schemas']['GradedAttempt']
type Result = components['schemas']['OutcomeSubmission']['result']
type Rating = Exclude<Result, 'not_quite'>

// The states of design-reference ReviewSessionView.tsx; see docs/design/use_cases.md UC1.
type Phase =
  | 'due-list'
  | 'question'
  | 'grading'
  | 'correct'
  | 'not-quite'
  | 'no-reply'
  | 'rate-override'
  | 'summary'

// One recorded outcome; the schedules are shown together at the end of the session (D69).
type Done = { item: DueItem; result: Result; dueOn: string }

// Study first (D58): 'none' = not looked; 'showing' = answer on screen; 'hidden' = recalling after a look.
type Peek = 'none' | 'showing' | 'hidden'

const RATINGS: { result: Rating; label: string; key: string }[] = [
  { result: 'hard', label: 'Hard', key: '1' },
  { result: 'good', label: 'Good', key: '2' },
  { result: 'easy', label: 'Easy', key: '3' },
]

type Group = { id: string; title: string; subtitle: string; items: DueItem[] }

// One group per course topic, including each course's General Review (D25, D56).
function groupDue(due: DueItem[], places: Map<string, Place>): Group[] {
  const groups = new Map<string, Group>()
  for (const item of due) {
    const id = item.topic_id ?? 'unknown'
    const place = places.get(id)
    const group = groups.get(id) ?? {
      id,
      title: place?.topic.name ?? placeLabel(undefined),
      subtitle: place ? `${place.course.course_code} · ${place.course.name}` : '',
      items: [],
    }
    group.items.push(item)
    groups.set(id, group)
  }
  return [...groups.values()]
}

/** Review (D69): the cards that are due. New cards are learned in `learn/LearnPage` instead (D70).
 *  Each outcome is recorded as it happens and the schedules are shown together in the summary.
 *  Started from Home's today's session (D78), it skips the due list and runs the oldest
 *  `sessionLimit` reviews; its summary then offers the next stop of new cards. */
export function ReviewPage({
  due: allDue,
  items,
  courses,
  onChanged,
  onExitHome,
  onSessionActiveChange,
  sessionLimit,
  onLearnNew,
  onProgress,
}: {
  due: DueItem[]
  items: Item[]
  courses: Course[]
  onChanged: () => void
  onExitHome: () => void
  onSessionActiveChange: (active: boolean) => void
  sessionLimit?: number
  onLearnNew?: () => void
  onProgress: (done: { cards: number }) => void
}) {
  // The session's items, fixed when it starts; `due` refreshes underneath (D49: no repeats).
  const [queue, setQueue] = useState<DueItem[]>(() =>
    sessionLimit ? allDue.filter((d) => !d.is_new).slice(0, sessionLimit) : [],
  )
  const [phase, setPhase] = useState<Phase>(() => (queue.length > 0 ? 'question' : 'due-list'))
  const [index, setIndex] = useState(0)
  const [answer, setAnswer] = useState('')
  const [peek, setPeek] = useState<Peek>('none')
  const [attempt, setAttempt] = useState<GradedAttempt | null>(null)
  const [done, setDone] = useState<Done[]>([])
  const [gradingSeconds, setGradingSeconds] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)

  // New cards are learned, not reviewed: they never count as due (D69).
  const due = useMemo(() => allDue.filter((d) => !d.is_new), [allDue])
  const newCount = allDue.length - due.length
  const places = useMemo(() => placesByTopic(courses), [courses])
  const groups = useMemo(() => groupDue(due, places), [due, places])
  // The learner's own set already carries the answers (My questions shows them), so the
  // study-first card reads them from there.
  const answers = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const item = queue[index]
  // Looked first at a reviewed item (D58, D67; the verdict is still shown) or answered
  // "I don't know" (D59): only Not quite can be recorded, no override.
  const fixedNotQuite = attempt?.verdict_source === 'peeked' || attempt?.verdict_source === 'skipped'
  const active = phase !== 'due-list' && phase !== 'summary'

  // Every card of the session reviewed is a lesson done (D82): confetti and a short chime, once.
  const celebrated = useRef(false)
  useEffect(() => {
    if (phase !== 'summary' || celebrated.current || done.length === 0 || done.length < queue.length) return
    celebrated.current = true
    celebrate()
    playComplete()
  }, [phase, done.length, queue.length])

  useEffect(() => {
    onSessionActiveChange(active)
    return () => onSessionActiveChange(false)
  }, [active, onSessionActiveChange])

  useEffect(() => {
    if (phase === 'question' && peek !== 'showing') inputRef.current?.focus()
  }, [phase, index, peek])

  useEffect(() => {
    if (phase !== 'grading') return
    const timer = setInterval(() => setGradingSeconds((s) => Math.min(8, s + 1)), 1000)
    return () => clearInterval(timer)
  }, [phase])

  // Shortcuts: 1 / 2 / 3 rate; Enter continues; R = I was right; W = I was wrong.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement) return
      const key = event.key.toLowerCase()
      if (phase === 'question' && peek === 'showing') {
        if (key === 'enter') setPeek('hidden')
        else return
      } else if (phase === 'correct' && fixedNotQuite) {
        if (key === 'enter') record('not_quite')
        else return
      } else if (phase === 'correct' || phase === 'rate-override') {
        const rating = RATINGS.find((r) => r.key === key)
        if (rating) record(rating.result)
      } else if (phase === 'not-quite') {
        if (key === 'enter') record('not_quite')
        else if (key === 'r' && !fixedNotQuite) setPhase('rate-override')
      } else if (phase === 'no-reply') {
        if (key === 'r') setPhase('rate-override')
        else if (key === 'w') record('not_quite')
      } else {
        return
      }
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  function start(items: DueItem[]) {
    setQueue(items)
    setIndex(0)
    setDone([])
    celebrated.current = false
    resetCard()
    setPhase('question')
  }

  function resetCard() {
    setAnswer('')
    setPeek('none')
    setAttempt(null)
    setError(null)
  }

  function leave() {
    // Answered items keep their schedule; an unrated verdict leaves the item due (D32).
    onChanged()
    setPhase(done.length > 0 ? 'summary' : 'due-list')
  }

  // A blank answer means "I don't know": Not quite straight away (D59).
  async function submit(dontKnow = false) {
    if (!item || (!dontKnow && !answer.trim()) || phase !== 'question') return
    if (dontKnow) setAnswer('')
    setGradingSeconds(0)
    setPhase('grading')
    const { data } = await api
      .POST('/api/reviews', { body: { item_id: item.item_id, answer: dontKnow ? '' : answer, peeked: peek !== 'none' } })
      .catch(() => ({ data: undefined }))
    if (!data) {
      setError('Could not check your answer. Please try again.')
      setPhase('question')
      return
    }
    setError(null)
    setAttempt(data)
    if (data.verdict === 'correct') playCorrect()
    // A peeked attempt the grader could not check is Not quite anyway: no self-marking (D67).
    setPhase(
      data.verdict === 'correct'
        ? 'correct'
        : data.verdict === 'not_quite' || data.verdict_source === 'peeked'
          ? 'not-quite'
          : 'no-reply',
    )
  }

  async function record(result: Result) {
    if (!attempt || !item || busy) return
    setBusy(true)
    const { data } = await api
      .POST('/api/reviews/{review_id}/outcome', {
        params: { path: { review_id: attempt.review_id } },
        // "I was right" only exists as an override of a grader's Not quite (D23).
        body: { result, i_was_right: attempt.verdict === 'not_quite' && result !== 'not_quite' },
      })
      .catch(() => ({ data: undefined }))
    setBusy(false)
    if (!data) {
      setError('Could not save this review. Please try again.')
      return
    }
    setError(null)
    // Saved now; shown with the others in the summary rather than after every card (D69).
    setDone((current) => [...current, { item, result, dueOn: data.due_on }])
    onProgress({ cards: 1 })
    onChanged()
    advance()
  }

  function advance() {
    if (index + 1 >= queue.length) {
      setPhase('summary')
      return
    }
    setIndex(index + 1)
    resetCard()
    setPhase('question')
  }

  if (phase === 'due-list' && due.length === 0) {
    return (
      <div className="max-w-lg mx-auto py-8">
        <div className={`${card} p-6 sm:p-8 text-center space-y-4`}>
          <div className="w-12 h-12 rounded-2xl bg-[var(--sl-correct-bg)] text-[var(--sl-correct-ink)] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl font-bold text-[var(--sl-ink)]">
            Nothing due today
          </h1>
          <p className="text-sm sm:text-base text-[var(--sl-ink-secondary)] leading-relaxed">
            Everything you have studied is scheduled for a later day. Taking a break helps memory consolidate.
          </p>
          <div className="pt-2">
            <button type="button" onClick={onExitHome} className={btnSecondary}>
              Back to Home
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (phase === 'due-list') {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-sm text-[var(--sl-ink-muted)]">
              Today’s queue · Vietnam time
            </p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--sl-ink)]">
              <span className="tabular-nums">{due.length}</span>{' '}
              {due.length === 1 ? 'question due' : 'questions due'}
            </h1>
          </div>
          <button type="button" onClick={() => start(due)} className={`${btnPrimary} min-h-[48px] shrink-0`}>
            Review all due ({due.length})
          </button>
        </div>

        <div className={`${card} divide-y divide-[var(--sl-border)]`}>
          {groups.map((group) => (
            <button
              key={group.id}
              type="button"
              onClick={() => start(group.items)}
              className="w-full text-left px-5 py-4 min-h-[64px] hover:bg-[var(--sl-surface-subtle)] transition-colors flex items-center justify-between gap-4 first:rounded-t-2xl last:rounded-b-2xl"
            >
              <div className="min-w-0">
                <p className="text-xs text-[var(--sl-ink-muted)]">{group.subtitle}</p>
                <p className="mt-0.5 font-medium text-base text-[var(--sl-ink)] truncate">{group.title}</p>
              </div>
              <div className="shrink-0 flex items-center gap-3">
                <span className="text-sm font-medium text-[var(--sl-ink-secondary)] tabular-nums">
                  {group.items.length} due
                </span>
                <span className="text-sm font-medium text-[var(--sl-accent-ink)]">Start</span>
              </div>
            </button>
          ))}
        </div>

        <p className="text-xs text-[var(--sl-ink-muted)]">
          Oldest due questions come first. You can leave at any point; everything you finish is saved.
        </p>
      </div>
    )
  }

  if (phase === 'summary') {
    const recalled = done.filter((d) => d.result !== 'not_quite').length
    const finished = done.length === queue.length
    return (
      <div className="max-w-lg mx-auto py-6">
        <div className={`${card} p-6 sm:p-8 space-y-6`}>
          <div className="space-y-2">
            <p className="text-sm font-medium text-[var(--sl-correct-ink)] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>{finished ? 'Session complete' : 'Session saved'}</span>
            </p>
            <h1 className="font-display text-2xl font-bold text-[var(--sl-ink)]">Good work today.</h1>
            <p className="text-sm text-[var(--sl-ink-secondary)]">
              Every card is scheduled for when you are next likely to forget it.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[var(--sl-border)]">
            <Stat label="Reviewed" value={String(done.length)} />
            <Stat label="Recalled" value={String(recalled)} />
          </div>
          <ScheduleSummary done={done} answers={answers} />
          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            {onLearnNew && newCount > 0 && (
              <button type="button" autoFocus onClick={onLearnNew} className={`${btnPrimary} flex-1 min-h-[48px]`}>
                Next: learn a new stop
              </button>
            )}
            {due.length > 0 ? (
              <button
                type="button"
                onClick={() => setPhase('due-list')}
                className={`${onLearnNew && newCount > 0 ? btnSecondary : btnPrimary} flex-1 min-h-[48px]`}
              >
                See remaining due ({due.length})
              </button>
            ) : (
              <button
                type="button"
                onClick={onExitHome}
                className={`${onLearnNew && newCount > 0 ? btnSecondary : btnPrimary} flex-1 min-h-[48px]`}
              >
                {onLearnNew && newCount > 0 ? 'Done for today' : 'Back to Home'}
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  if (!item) return null
  const cardLabel = placeLabel(item.topic_id ? places.get(item.topic_id) : undefined)
  const progress = Math.round(((index + 1) / Math.max(1, queue.length)) * 100)
  const showVerdict = attempt !== null
  const shownAnswer = answers.get(item.item_id)

  return (
    <div className="max-w-2xl mx-auto flex flex-col min-h-[calc(100dvh-8.5rem)] [[data-break-offer]~&]:min-h-[calc(100dvh-18.5rem)] sm:[[data-break-offer]~&]:min-h-[calc(100dvh-14.5rem)] justify-between gap-4">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={leave}
            className="min-h-[44px] -ml-2 px-2 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Leave</span>
          </button>
          <span className="text-sm font-medium text-[var(--sl-ink-secondary)] tabular-nums">
            {index + 1} of {queue.length}
          </span>
        </div>
        <div
          className="w-full h-1.5 rounded-full bg-[var(--sl-surface-subtle)] overflow-hidden"
          role="progressbar"
          aria-valuenow={index + 1}
          aria-valuemin={1}
          aria-valuemax={queue.length}
        >
          <div className="h-full bg-[var(--sl-accent)] transition-all duration-200" style={{ width: `${progress}%` }} />
        </div>
      </div>

      <div className="flex-1 flex flex-col justify-between gap-4">
        {phase === 'question' ? (
          <FlipCard
            label={cardLabel}
            question={item.question}
            answer={shownAnswer?.answer ?? 'The answer could not be loaded.'}
            answerNote={shownAnswer?.answer_note}
            example={shownAnswer?.example}
            meaning={shownAnswer?.meaning}
            flipped={peek === 'showing'}
            countsAsNotQuite={!item.is_new}
            onFlip={() => setPeek((current) => (current === 'showing' ? 'hidden' : 'showing'))}
          />
        ) : (
        <div className={`${card} p-5 sm:p-7 space-y-4`}>
          <p className="text-xs text-[var(--sl-ink-muted)]">{cardLabel}</p>
          <div className="text-base sm:text-lg font-medium text-[var(--sl-ink)] leading-relaxed">
            <MathText text={item.question} />
          </div>

          {phase === 'grading' && (
            <div className="pt-4 border-t border-[var(--sl-border)] flex items-center gap-3" role="status">
              <Sparkles className="w-4 h-4 text-[var(--sl-accent-ink)] animate-pulse shrink-0" />
              <div>
                <p className="text-sm font-medium text-[var(--sl-ink)]">Checking your answer…</p>
                <p className="text-xs text-[var(--sl-ink-muted)] tabular-nums">
                  Falls back to self-marking after 8s ({gradingSeconds}s)
                </p>
              </div>
            </div>
          )}

          {showVerdict && attempt && (
            <div className="pt-4 border-t border-[var(--sl-border)] space-y-4">
              <Verdict phase={phase} attempt={attempt} />
              <div className="space-y-1.5 text-sm">
                <p className="text-xs font-medium text-[var(--sl-ink-muted)]">Target answer</p>
                {attempt.meaning ? (
                  <WordAnswer
                    word={attempt.target_answer}
                    note={attempt.answer_note}
                    meaning={attempt.meaning}
                    example={attempt.example}
                    size="compact"
                    className="pb-1"
                    autoPlay
                  />
                ) : (
                  <>
                    <p className="text-[var(--sl-ink)] leading-relaxed whitespace-pre-wrap">{attempt.target_answer}</p>
                    <AnswerNote note={attempt.answer_note} />
                  </>
                )}
                <p className="text-xs text-[var(--sl-ink-muted)] pt-1">
                  {attempt.verdict_source === 'skipped' ? (
                    'You chose “I don’t know”.'
                  ) : (
                    <>
                      Your answer: <span className="text-[var(--sl-ink-secondary)] whitespace-pre-wrap">{answer}</span>
                    </>
                  )}
                </p>
              </div>
            </div>
          )}
        </div>
        )}

        <div className="space-y-3 pb-2">
          {error && (
            <p className="text-sm text-[var(--sl-notquite-ink)]" role="alert">
              {error}
            </p>
          )}

          {phase === 'question' && peek === 'showing' && (
            <div className="space-y-2.5">
              {shownAnswer?.meaning && (
                <ListenButtons word={shownAnswer.answer} note={shownAnswer.answer_note} example={shownAnswer.example} />
              )}
              {!item.is_new && (
                <p className="text-xs text-[var(--sl-ink-muted)]">
                  You looked at the answer, so this one counts as Not quite and comes back tomorrow.
                </p>
              )}
              <button
                type="button"
                onClick={() => setPeek('hidden')}
                className={`${btnPrimary} w-full min-h-[48px] flex items-center justify-between`}
              >
                <span className="inline-flex items-center gap-2">
                  <RotateCw className="w-4 h-4" />
                  Flip back and recall
                </span>
                <span className="hidden sm:inline font-mono text-xs opacity-80">Enter ↵</span>
              </button>
            </div>
          )}

          {phase === 'question' && peek !== 'showing' && (
            <form
              className="space-y-2.5"
              onSubmit={(event) => {
                event.preventDefault()
                submit()
              }}
            >
              <label htmlFor="recall-answer" className="sr-only">
                Type your answer from memory
              </label>
              <textarea
                ref={inputRef}
                id="recall-answer"
                rows={2}
                maxLength={2000}
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                onKeyDown={(event) => {
                  keyFeedback(event)
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    submit()
                  }
                }}
                placeholder="Type your answer in words…"
                className="w-full px-4 py-3 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-surface)] text-[var(--sl-ink)] placeholder:text-[var(--sl-ink-muted)] text-base leading-snug resize-none focus:outline-2 focus:outline-[var(--sl-accent)]"
              />
              <div className="grid grid-cols-[auto_1fr] gap-2.5">
                <button type="button" onClick={() => submit(true)} className={`${btnSecondary} min-h-[48px] px-4`}>
                  I don’t know
                </button>
                <button type="submit" disabled={!answer.trim()} className={`${btnPrimary} min-h-[48px] flex items-center justify-between`}>
                  <span>Check answer</span>
                  <span className="hidden sm:inline font-mono text-xs opacity-80">Enter ↵</span>
                </button>
              </div>
              {peek === 'hidden' && (
                <p className="text-xs text-center text-[var(--sl-ink-muted)]">You studied the answer first. Now type it from memory.</p>
              )}
            </form>
          )}

          {((phase === 'correct' && !fixedNotQuite) || phase === 'rate-override') && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-[var(--sl-ink-muted)]">How hard was recall?</p>
              <div className="grid grid-cols-3 gap-2.5">
                {RATINGS.map(({ result, label, key }) => (
                  <button
                    key={result}
                    type="button"
                    disabled={busy}
                    onClick={() => record(result)}
                    className="min-h-[54px] px-3 py-2.5 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-surface)] hover:bg-[var(--sl-surface-subtle)] hover:border-[var(--sl-accent)] disabled:opacity-45 text-center transition-colors flex flex-col items-center justify-center gap-0.5"
                  >
                    <span className="text-sm font-semibold text-[var(--sl-ink)]">{label}</span>
                    <span className="hidden sm:inline text-[11px] font-mono text-[var(--sl-ink-muted)]">{key}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {(phase === 'not-quite' || phase === 'correct') && fixedNotQuite && (
            <button type="button" disabled={busy} onClick={() => record('not_quite')} className={`${btnPrimary} w-full min-h-[48px]`}>
              Continue
            </button>
          )}

          {phase === 'not-quite' && !fixedNotQuite && (
            <div className="grid grid-cols-2 gap-3">
              <button type="button" disabled={busy} onClick={() => setPhase('rate-override')} className={`${btnSecondary} min-h-[48px]`}>
                I was right
              </button>
              <button type="button" disabled={busy} onClick={() => record('not_quite')} className={`${btnPrimary} min-h-[48px]`}>
                Continue
              </button>
            </div>
          )}

          {phase === 'no-reply' && (
            <div className="grid grid-cols-2 gap-3">
              <button type="button" disabled={busy} onClick={() => record('not_quite')} className={`${btnSecondary} min-h-[48px]`}>
                I was wrong
              </button>
              <button type="button" disabled={busy} onClick={() => setPhase('rate-override')} className={`${btnPrimary} min-h-[48px]`}>
                I was right
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/** The question card as a flashcard (D58): tap to turn it over and see the answer, tap again to
 *  turn back and type the answer from memory. Respects reduced motion. */
function FlipCard({
  label,
  question,
  answer,
  answerNote,
  example,
  meaning,
  flipped,
  countsAsNotQuite,
  onFlip,
}: {
  label: string
  question: string
  answer: string
  answerNote?: string | null
  example?: components['schemas']['Example'] | null
  meaning?: components['schemas']['Meaning'] | null
  flipped: boolean
  countsAsNotQuite: boolean
  onFlip: () => void
}) {
  // A word card says its word when flipped to the answer (D84).
  useEffect(() => {
    if (flipped && meaning) speakAuto(answer, answerNote)
  }, [flipped, meaning, answer, answerNote])
  const face = 'rounded-2xl border [grid-area:1/1] p-5 sm:p-7 flex flex-col gap-4 min-h-[13rem] [backface-visibility:hidden]'
  const hint = 'mt-auto pt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sl-accent-ink)]'
  return (
    <button
      type="button"
      onClick={onFlip}
      aria-pressed={flipped}
      aria-label={flipped ? 'Answer side. Flip back to the question' : 'Question side. Flip to see the answer'}
      className="block w-full text-left rounded-2xl [perspective:1400px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sl-accent)]"
    >
      <div
        className={`grid transition-transform duration-500 ease-out motion-reduce:transition-none [transform-style:preserve-3d] ${
          flipped ? '[transform:rotateY(180deg)]' : ''
        }`}
      >
        <div className={`${face} border-[var(--sl-border)] bg-[var(--sl-surface)]`} aria-hidden={flipped}>
          <p className="text-xs text-[var(--sl-ink-muted)]">{label}</p>
          <div className="text-base sm:text-lg font-medium text-[var(--sl-ink)] leading-relaxed">
            <MathText text={question} />
          </div>
          <span className={hint}>
            <RotateCw className="w-3.5 h-3.5" />
            <span>Tap to see the answer</span>
            {countsAsNotQuite && <span className="font-normal text-[var(--sl-ink-muted)]">· counts as Not quite</span>}
          </span>
        </div>
        <div
          className={`${face} [transform:rotateY(180deg)] border-[var(--sl-accent)] bg-[var(--sl-accent-soft)]`}
          aria-hidden={!flipped}
        >
          <div className="text-sm text-[var(--sl-ink-secondary)] leading-relaxed">
            <MathText text={question} />
          </div>
          <p className="text-xs font-medium text-[var(--sl-accent-ink)] pt-2 border-t border-[var(--sl-accent)]/30">Answer</p>
          {meaning ? (
            <WordAnswer word={answer} note={answerNote} meaning={meaning} example={example} size="compact" listen={false} />
          ) : (
            <>
              <p className="text-base sm:text-lg font-medium text-[var(--sl-ink)] leading-relaxed whitespace-pre-wrap">{answer}</p>
              <AnswerNote note={answerNote} />
            </>
          )}
          <span className={hint}>
            <RotateCw className="w-3.5 h-3.5" />
            <span>Tap to flip back</span>
          </span>
        </div>
      </div>
    </button>
  )
}

// Peeking at an item reviewed before: the verdict is shown, but it is scheduled as Not quite (D58, D67).
const PEEKED_NOTE = 'You looked at the answer first, so this still counts as Not quite and comes back tomorrow.'

function Verdict({ phase, attempt }: { phase: Phase; attempt: GradedAttempt }) {
  if (phase === 'correct' || phase === 'rate-override') {
    const reason =
      phase === 'rate-override'
        ? null
        : (attempt.reason ?? (attempt.verdict_source === 'exact_match' ? 'Your answer matches the target answer.' : null))
    return (
      <div className="rounded-xl border border-[var(--sl-correct-border)] bg-[var(--sl-correct-bg)] p-4 space-y-2" role="status">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sl-correct-ink)]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{phase === 'rate-override' ? 'Marked as right' : 'Correct'}</span>
        </div>
        {reason && <p className="text-sm text-[var(--sl-ink)] leading-relaxed">{reason}</p>}
        {attempt.verdict_source === 'peeked' && <p className="text-sm text-[var(--sl-ink)] leading-relaxed">{PEEKED_NOTE}</p>}
      </div>
    )
  }
  if (phase === 'not-quite') {
    return (
      <div className="rounded-xl border border-[var(--sl-notquite-border)] bg-[var(--sl-notquite-bg)] p-4 space-y-2" role="status">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sl-notquite-ink)]">
          <HelpCircle className="w-4 h-4 shrink-0" />
          <span>Not quite</span>
        </div>
        {attempt.verdict_source === 'skipped' ? (
          <p className="text-sm text-[var(--sl-ink)] leading-relaxed">Here is the answer. Read it now; this question comes back tomorrow.</p>
        ) : (
          attempt.reason && <p className="text-sm text-[var(--sl-ink)] leading-relaxed">{attempt.reason}</p>
        )}
        {attempt.verdict_source === 'peeked' && <p className="text-sm text-[var(--sl-ink)] leading-relaxed">{PEEKED_NOTE}</p>}
      </div>
    )
  }
  return (
    <div className="rounded-xl border border-[var(--sl-timeout-border)] bg-[var(--sl-timeout-bg)] p-4 space-y-1.5" role="status">
      <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sl-timeout-ink)]">
        <Clock className="w-4 h-4 shrink-0" />
        <span>The AI couldn’t grade this time</span>
      </div>
      <p className="text-xs sm:text-sm text-[var(--sl-ink-secondary)]">
        Compare your answer with the target answer and mark it yourself.
      </p>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="pt-3">
      <p className="text-xs text-[var(--sl-ink-muted)]">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold tabular-nums text-[var(--sl-ink)]">{value}</p>
    </div>
  )
}

/** Where each card of the session was scheduled, grouped by day (D69): shown once, at the end. */
function ScheduleSummary({ done, answers }: { done: Done[]; answers: Map<string, Item> }) {
  const byDay = new Map<string, Done[]>()
  for (const d of [...done].sort((a, b) => a.dueOn.localeCompare(b.dueOn))) {
    byDay.set(d.dueOn, [...(byDay.get(d.dueOn) ?? []), d])
  }
  if (byDay.size === 0) return null
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-[var(--sl-ink-muted)]">Next reviews</p>
      <div className="rounded-xl border border-[var(--sl-border)] divide-y divide-[var(--sl-border)]">
        {[...byDay].map(([day, cards]) => (
          <details key={day} className="group">
            <summary className="list-none cursor-pointer px-4 py-3 min-h-[48px] flex items-center justify-between gap-3 hover:bg-[var(--sl-surface-subtle)]">
              <span className="text-sm font-semibold text-[var(--sl-ink)]">{formatDue(day)}</span>
              <span className="text-sm text-[var(--sl-ink-secondary)] tabular-nums">
                {cards.length} {cards.length === 1 ? 'card' : 'cards'}
                <span className="ml-2 text-xs text-[var(--sl-accent-ink)] group-open:hidden">Show</span>
                <span className="ml-2 text-xs text-[var(--sl-accent-ink)] hidden group-open:inline">Hide</span>
              </span>
            </summary>
            <ul className="px-4 pb-3 space-y-2">
              {cards.map(({ item, result }) => (
                <li key={item.item_id} className="text-sm flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block font-medium text-[var(--sl-ink)] line-clamp-1">
                      {answers.get(item.item_id)?.answer ?? ''}
                    </span>
                    <span className="block text-xs text-[var(--sl-ink-muted)] line-clamp-1">{item.question}</span>
                  </span>
                  {result === 'not_quite' && (
                    <span className="shrink-0 text-xs font-medium text-[var(--sl-notquite-ink)]">Not quite</span>
                  )}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </div>
  )
}
