import { useEffect, useState } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, Eye, EyeOff, Play, Quote } from 'lucide-react'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { AnswerNote } from '../components/AnswerNote'
import { ListenButtons } from '../components/ListenButtons'
import { WordAnswer } from '../components/WordAnswer'
import { MathText } from '../components/MathText'
import { btnPrimary, btnSecondary, card } from '../components/ui'
import type { CourseTopic, NextStep } from '../lib/courses'
import { JourneyView } from './JourneyView'

type TopicStudy = components['schemas']['TopicStudy']
type StudyItem = components['schemas']['StudyItem']
type Mode = 'list' | 'cards'
type Tab = 'journey' | 'questions'

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ok'; study: TopicStudy }

/** Study a topic before review: its learning journey (D64) and, one tab away, every question
 *  with its answer as a list or flashcards (D63). A part of a word list (D68) has no journey and
 *  shows its words. Read-only for the schedule: studying adds nothing to the set; only journey
 *  progress is saved. */
export function StudyPage({
  topic,
  wordList,
  nextStep,
  starting,
  onBack,
  onStart,
}: {
  topic: CourseTopic
  wordList: boolean
  /** Learn the new cards or review the due ones, once the topic is started (D69). */
  nextStep: NextStep | null
  starting: boolean
  onBack: () => void
  onStart: () => void
}) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' })
  const [mode, setMode] = useState<Mode>('list')
  const [tab, setTab] = useState<Tab>(topic.has_journey && !wordList ? 'journey' : 'questions')
  // A journey stop is open: the lesson takes the page, without the topic header and tabs.
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    let cancelled = false
    api
      .GET('/api/topics/{topic_id}/study', { params: { path: { topic_id: topic.id } } })
      .then(({ data }) => !cancelled && setLoad(data ? { kind: 'ok', study: data } : { kind: 'error' }))
      .catch(() => !cancelled && setLoad({ kind: 'error' }))
    return () => {
      cancelled = true
    }
  }, [topic.id])

  const items = load.kind === 'ok' ? load.study.items : []

  return (
    <div className="space-y-6">
      {!focused && (
        <>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-medium text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Courses</span>
          </button>

          <section className={`${card} p-6 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4`}>
            <div className="min-w-0">
              <p className="text-xs font-mono text-[var(--sl-ink-muted)]">
                {load.kind === 'ok' ? `${load.study.course_code} · ${load.study.course_name}` : 'Study'}
              </p>
              <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--sl-ink)]">
                {topic.name}
              </h1>
              <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
                {wordList
                  ? 'Read the words and their meanings, then start the part to learn them.'
                  : topic.has_journey
                    ? 'Walk through the lecture once more, then recall it in review.'
                    : 'Read the questions and answers before you recall them in review.'}
              </p>
            </div>
            <div className="shrink-0">
              {!topic.started ? (
                <button
                  type="button"
                  disabled={topic.slide_item_count === 0 || starting}
                  onClick={onStart}
                  className={`${btnPrimary} inline-flex items-center gap-1.5`}
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{starting ? 'Starting…' : wordList ? 'Start part' : 'Start topic'}</span>
                </button>
              ) : (
                nextStep && (
                  <button type="button" onClick={nextStep.run} className={btnPrimary}>
                    {nextStep.label}
                  </button>
                )
              )}
            </div>
          </section>

          <div role="tablist" aria-label="Study" className="flex gap-1 border-b border-[var(--sl-border)]">
            {(
              [
                ...(wordList ? [] : ([['journey', 'Journey']] as const)),
                ['questions', `${wordList ? 'All words' : 'All questions'}${load.kind === 'ok' ? ` (${items.length})` : ''}`],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={`min-h-[44px] px-4 -mb-px border-b-2 text-sm font-medium transition-colors ${
                  tab === value
                    ? 'border-[var(--sl-accent)] text-[var(--sl-ink)]'
                    : 'border-transparent text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      )}

      {tab === 'journey' &&
        (topic.has_journey ? (
          <JourneyView
            topicId={topic.id}
            started={topic.started}
            canStart={topic.slide_item_count > 0}
            starting={starting}
            nextStep={nextStep}
            questions={items}
            onStart={onStart}
            onFocusChange={setFocused}
          />
        ) : (
          <p className={`${card} p-6 text-sm text-[var(--sl-ink-secondary)]`}>
            No learning journey for this topic yet. Its questions are under All questions.
          </p>
        ))}

      {tab === 'questions' && load.kind === 'loading' && (
        <p className="text-sm text-[var(--sl-ink-muted)]" role="status">
          Loading…
        </p>
      )}
      {tab === 'questions' && load.kind === 'error' && (
        <p className="text-sm text-[var(--sl-notquite-ink)]" role="alert">
          This topic could not be loaded. Try again in a moment.
        </p>
      )}
      {tab === 'questions' && load.kind === 'ok' && items.length === 0 && (
        <p className={`${card} p-6 text-sm text-[var(--sl-ink-secondary)]`}>
          No questions in this topic yet.
        </p>
      )}

      {tab === 'questions' && items.length > 0 && (
        <>
          <div role="tablist" aria-label="Study view" className="inline-flex rounded-xl border border-[var(--sl-border)] p-1">
            {(['list', 'cards'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className={`min-h-[40px] px-4 rounded-lg text-sm font-medium transition-colors ${
                  mode === m
                    ? 'bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)]'
                    : 'text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)]'
                }`}
              >
                {m === 'list' ? 'List' : 'Flashcards'}
              </button>
            ))}
          </div>
          {/* Keyed so switching topics starts the cards from the first question. */}
          {mode === 'list' ? <StudyList items={items} /> : <Flashcards key={topic.id} items={items} />}
        </>
      )}
    </div>
  )
}

function Citation({ item }: { item: StudyItem }) {
  if (item.is_own) {
    return <span className="text-xs font-medium text-[var(--sl-accent-ink)]">Your question</span>
  }
  if (!item.source_document) return null
  return (
    <span className="text-xs text-[var(--sl-ink-muted)]">
      {item.source_document}
      {item.source_slide != null && ` · p.${item.source_slide}`}
    </span>
  )
}

function SlideQuote({ quote }: { quote: string }) {
  return (
    <details className="group">
      <summary className="inline-flex items-center gap-1.5 cursor-pointer min-h-[32px] text-xs font-medium text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]">
        <Quote className="w-3.5 h-3.5" />
        <span>From the slide</span>
      </summary>
      <blockquote className="mt-1.5 pl-3 border-l-2 border-[var(--sl-border)] text-sm text-[var(--sl-ink-secondary)] italic">
        {quote}
      </blockquote>
    </details>
  )
}

/** Every question at once. Answers can be hidden to test yourself, then revealed one by one. */
function StudyList({ items }: { items: StudyItem[] }) {
  const [hideAnswers, setHideAnswers] = useState(false)
  const [revealed, setRevealed] = useState<Set<string>>(new Set())

  function toggleHide() {
    setHideAnswers((h) => !h)
    setRevealed(new Set())
  }

  return (
    <div className="space-y-4">
      <button type="button" onClick={toggleHide} className={`${btnSecondary} inline-flex items-center gap-1.5`}>
        {hideAnswers ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
        <span>{hideAnswers ? 'Show all answers' : 'Hide answers to test yourself'}</span>
      </button>
      <ol className="space-y-3">
        {items.map((item, index) => {
          const shown = !hideAnswers || revealed.has(item.id)
          return (
            <li key={item.id} className={`${card} p-5 space-y-3`}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-xs font-mono tabular-nums text-[var(--sl-ink-muted)]">{index + 1}</span>
                <Citation item={item} />
              </div>
              <p className="font-medium text-[var(--sl-ink)] leading-relaxed">
                <MathText text={item.question} />
              </p>
              {shown && item.meaning ? (
                <div className="border-t border-[var(--sl-border)] pt-3">
                  <WordAnswer word={item.answer} note={item.answer_note} meaning={item.meaning} example={item.example} size="compact" />
                </div>
              ) : shown ? (
                <p className="text-sm text-[var(--sl-ink-secondary)] leading-relaxed border-t border-[var(--sl-border)] pt-3">
                  <MathText text={item.answer} />
                  <AnswerNote note={item.answer_note} className="mt-1" />
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => setRevealed((r) => new Set(r).add(item.id))}
                  className={`${btnSecondary} w-full sm:w-auto`}
                >
                  Show answer
                </button>
              )}
              {shown && item.source_quote && <SlideQuote quote={item.source_quote} />}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** One question at a time: Space or Enter flips the card, the arrow keys move between cards. */
function Flashcards({ items }: { items: StudyItem[] }) {
  const [index, setIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const item = items[index]

  function go(step: number) {
    setIndex((i) => Math.min(items.length - 1, Math.max(0, i + step)))
    setFlipped(false)
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, summary, [contenteditable="true"]')) return
      if (event.key === 'ArrowRight') go(1)
      else if (event.key === 'ArrowLeft') go(-1)
      else if (event.key === ' ' && !target?.closest('button')) {
        event.preventDefault()
        setFlipped((f) => !f)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="space-y-4 max-w-2xl">
      <div className="flex items-center justify-between text-xs text-[var(--sl-ink-muted)]">
        <span className="tabular-nums" aria-live="polite">
          Card {index + 1} of {items.length}
        </span>
        <Citation item={item} />
      </div>
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        aria-pressed={flipped}
        aria-label={flipped ? 'Show the question' : 'Show the answer'}
        className={`${card} w-full min-h-[220px] p-6 sm:p-8 text-left flex flex-col justify-center gap-4 hover:border-[var(--sl-accent)] transition-colors`}
      >
        <span className="text-xs font-medium uppercase tracking-wide text-[var(--sl-ink-muted)]">
          {flipped ? 'Answer' : 'Question'}
        </span>
        {flipped && item.meaning ? (
          <WordAnswer word={item.answer} note={item.answer_note} meaning={item.meaning} example={item.example} listen={false} autoPlay />
        ) : (
          <>
            <span className={flipped ? 'text-base text-[var(--sl-ink)] leading-relaxed' : 'text-lg font-medium text-[var(--sl-ink)] leading-relaxed'}>
              <MathText text={flipped ? item.answer : item.question} />
            </span>
            {flipped && <AnswerNote note={item.answer_note} />}
          </>
        )}
        <span className="text-xs text-[var(--sl-ink-muted)]">
          {flipped ? 'Tap to see the question again' : 'Tap or press Space to see the answer'}
        </span>
      </button>
      {flipped && item.source_quote && <SlideQuote quote={item.source_quote} />}
      {/* The card is one button, so its listen buttons sit here instead (D84). */}
      {flipped && item.meaning && (
        <ListenButtons word={item.answer} note={item.answer_note} example={item.example} />
      )}
      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => go(-1)}
          disabled={index === 0}
          className={`${btnSecondary} flex-1 sm:flex-none inline-flex items-center justify-center gap-1`}
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Previous</span>
        </button>
        <button
          type="button"
          onClick={() => go(1)}
          disabled={index === items.length - 1}
          className={`${btnPrimary} flex-1 sm:flex-none inline-flex items-center justify-center gap-1`}
        >
          <span>Next</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}
