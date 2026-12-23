import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronRight, Flag, Lightbulb, MapPin, PanelRightClose, PanelRightOpen, Play, Presentation, Sparkles } from 'lucide-react'
import { MermaidDiagram } from './MermaidDiagram'
import { api } from '../api/client'
import type { components } from '../api/schema'
import type { NextStep } from '../lib/courses'
import { MathText } from '../components/MathText'
import { btnPrimary, btnSecondary, card } from '../components/ui'
import { SlidePanel } from '../learn/SlidePanel'
import { preloadSlides, slideLabel } from '../learn/slides'
import type { Slide } from '../learn/slides'

type Journey = components['schemas']['Journey']
type StudyItem = components['schemas']['StudyItem']

// Card fields depend on the kind (see backend app/modules/generator/journey.py).
// `slide` is the rendered page with the quote's boxes, sent while slides are shown (D71, D91).
export type Cite = { document_title: string | null; page: number; quote: string; slide?: Slide | null } | null
export type Card = {
  kind: 'concept' | 'formula' | 'example' | 'think' | 'compare' | 'analogy' | 'steps' | 'table' | 'diagram'
  heading?: string
  text?: string
  points?: string[]
  latex?: string
  read_as?: string
  terms?: { symbol: string; meaning: string }[]
  steps?: string[]
  result?: string
  prompt?: string
  answer?: string
  left_title?: string
  left_points?: string[]
  right_title?: string
  right_points?: string[]
  columns?: string[]
  rows?: string[][]
  mermaid?: string
  caption?: string
  cite: Cite
}
type Takeaway = { text: string; cite: Cite }
type Formula = { name: string; latex: string; cite: Cite }

type View = { kind: 'map' } | { kind: 'stop'; index: number } | { kind: 'finish' }
type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ok'; journey: Journey }

const SELF_TEST_SIZE = 5

/** A topic's learning journey (D64): a map of the lecture's big questions, each answered by a
 *  few cards revealed one at a time, then a finish line with takeaways, a cheat sheet and a
 *  short self-test. Progress is saved to the learner's account; nothing here is graded. */
export function JourneyView({
  topicId,
  started,
  canStart,
  starting,
  nextStep,
  questions,
  onStart,
  onFocusChange,
}: {
  topicId: string
  started: boolean
  canStart: boolean
  starting: boolean
  nextStep: NextStep | null
  questions: StudyItem[]
  onStart: () => void
  /** True while a stop or the finish is open: the Study page then hides its header and tabs. */
  onFocusChange?: (focused: boolean) => void
}) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' })
  const [view, setViewState] = useState<View>({ kind: 'map' })

  function setView(next: View) {
    setViewState(next)
    onFocusChange?.(next.kind !== 'map')
  }
  const [completed, setCompleted] = useState<number[]>([])
  const [current, setCurrent] = useState(0)

  useEffect(() => {
    let cancelled = false
    api
      .GET('/api/topics/{topic_id}/journey', { params: { path: { topic_id: topicId } } })
      .then(({ data }) => {
        if (cancelled) return
        if (!data) return setLoad({ kind: 'error' })
        setLoad({ kind: 'ok', journey: data })
        setCompleted(data.completed_stops)
        setCurrent(data.current_stop)
      })
      .catch(() => !cancelled && setLoad({ kind: 'error' }))
    return () => {
      cancelled = true
    }
  }, [topicId])

  function save(nextCompleted: number[], nextCurrent: number) {
    setCompleted(nextCompleted)
    setCurrent(nextCurrent)
    // Progress is a convenience: a failed save never interrupts studying.
    void api
      .PUT('/api/topics/{topic_id}/journey/progress', {
        params: { path: { topic_id: topicId } },
        body: { completed_stops: nextCompleted, current_stop: nextCurrent },
      })
      .catch(() => undefined)
  }

  if (load.kind === 'loading') {
    return (
      <p className="text-sm text-[var(--sl-ink-muted)]" role="status">
        Loading the journey…
      </p>
    )
  }
  if (load.kind === 'error') {
    return (
      <p className="text-sm text-[var(--sl-notquite-ink)]" role="alert">
        The journey could not be loaded. Try again in a moment.
      </p>
    )
  }

  const { journey } = load
  const stopCount = journey.stops.length

  function openStop(index: number) {
    setView({ kind: 'stop', index })
    save(completed, index)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function finishStop(index: number) {
    const done = completed.includes(index) ? completed : [...completed, index].sort((a, b) => a - b)
    const next = index + 1
    save(done, next)
    setView(next < stopCount ? { kind: 'stop', index: next } : { kind: 'finish' })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function openFinish() {
    setView({ kind: 'finish' })
    save(completed, stopCount)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  if (view.kind === 'stop') {
    return (
      <StopView
        key={view.index}
        index={view.index}
        stopCount={stopCount}
        stop={journey.stops[view.index]}
        onBack={() => setView({ kind: 'map' })}
        onFinish={() => finishStop(view.index)}
      />
    )
  }
  if (view.kind === 'finish') {
    return (
      <FinishView
        takeaways={journey.takeaways as Takeaway[]}
        cheatSheet={journey.cheat_sheet as Formula[]}
        questions={questions}
        started={started}
        canStart={canStart}
        starting={starting}
        nextStep={nextStep}
        onStart={onStart}
        onBack={() => setView({ kind: 'map' })}
      />
    )
  }

  const resumeLabel =
    completed.length === 0 && current === 0
      ? 'Start the journey'
      : current >= stopCount
        ? 'Go to the finish'
        : `Continue: stop ${current + 1}`

  return (
    <div className="space-y-5 max-w-2xl">
      <div className="space-y-1">
        <p className="text-sm text-[var(--sl-ink-secondary)]">{journey.overview}</p>
        <p className="text-xs text-[var(--sl-ink-muted)] tabular-nums">
          {completed.length} of {stopCount} stops done
        </p>
        <div
          className="h-1.5 rounded-full bg-[var(--sl-surface-subtle)] overflow-hidden"
          role="progressbar"
          aria-valuenow={completed.length}
          aria-valuemin={0}
          aria-valuemax={stopCount}
          aria-label="Journey progress"
        >
          <div
            className="h-full bg-[var(--sl-accent)] transition-all"
            style={{ width: `${(completed.length / Math.max(1, stopCount)) * 100}%` }}
          />
        </div>
      </div>

      <button
        type="button"
        onClick={() => (current >= stopCount ? openFinish() : openStop(current))}
        className={`${btnPrimary} inline-flex items-center gap-1.5`}
      >
        <Play className="w-3.5 h-3.5" />
        <span>{resumeLabel}</span>
      </button>

      <ol className="relative space-y-2 before:absolute before:left-[19px] before:top-4 before:bottom-4 before:w-px before:bg-[var(--sl-border)]">
        {journey.stops.map((stop, index) => {
          const done = completed.includes(index)
          const here = !done && index === current
          return (
            <li key={index} className="relative">
              <button
                type="button"
                onClick={() => openStop(index)}
                className="w-full text-left flex items-start gap-3 p-2 rounded-xl hover:bg-[var(--sl-surface-subtle)] transition-colors"
              >
                <span
                  className={`relative z-10 mt-0.5 shrink-0 w-6 h-6 ml-2 rounded-full border flex items-center justify-center text-[11px] font-semibold tabular-nums ${
                    done
                      ? 'bg-[var(--sl-correct-bg)] border-[var(--sl-correct-border)] text-[var(--sl-correct-ink)]'
                      : here
                        ? 'bg-[var(--sl-accent)] border-[var(--sl-accent)] text-[var(--sl-accent-fg)]'
                        : 'bg-[var(--sl-surface)] border-[var(--sl-border)] text-[var(--sl-ink-muted)]'
                  }`}
                  aria-hidden="true"
                >
                  {done ? <Check className="w-3.5 h-3.5" /> : index + 1}
                </span>
                <span className="min-w-0">
                  <span className="block font-medium text-[var(--sl-ink)]">{stop.title}</span>
                  <span className="block text-sm text-[var(--sl-ink-secondary)]">{stop.question}</span>
                  <span className="sr-only">{done ? ' (done)' : here ? ' (you are here)' : ''}</span>
                </span>
              </button>
            </li>
          )
        })}
        <li className="relative">
          <button
            type="button"
            onClick={openFinish}
            className="w-full text-left flex items-start gap-3 p-2 rounded-xl hover:bg-[var(--sl-surface-subtle)] transition-colors"
          >
            <span className="relative z-10 mt-0.5 shrink-0 w-6 h-6 ml-2 rounded-full border border-[var(--sl-border)] bg-[var(--sl-surface)] flex items-center justify-center text-[var(--sl-ink-muted)]">
              <Flag className="w-3.5 h-3.5" />
            </span>
            <span>
              <span className="block font-medium text-[var(--sl-ink)]">Finish line</span>
              <span className="block text-sm text-[var(--sl-ink-secondary)]">Key takeaways and a short self-test</span>
            </span>
          </button>
        </li>
      </ol>
    </div>
  )
}

function StopView({
  index,
  stopCount,
  stop,
  onBack,
  onFinish,
}: {
  index: number
  stopCount: number
  stop: Journey['stops'][number]
  onBack: () => void
  onFinish: () => void
}) {
  const cards = stop.cards as Card[]
  const [shown, setShown] = useState(1)
  const lastShown = useRef<HTMLDivElement>(null)
  const allShown = shown >= cards.length
  // The professor's slide beside the cards (D91): it follows the newest card that cites a page
  // (a card beyond the slides leaves the last page up), or the card whose source the learner
  // picks. Open by default on a laptop, behind a button on a phone.
  const hasSlides = cards.some((c) => c.cite?.slide)
  const [active, setActive] = useState(() => Math.max(0, cards.findIndex((c) => c.cite?.slide)))
  const [slidesOpen, setSlidesOpen] = useState(() => window.matchMedia('(min-width: 1024px)').matches)
  const activeCite = cards[active]?.cite
  const showSlides = hasSlides && slidesOpen

  useEffect(() => {
    if (shown > 1) lastShown.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [shown])

  useEffect(() => {
    if (hasSlides) preloadSlides(cards.map((c) => c.cite?.slide))
  }, [cards, hasSlides])

  function showSlideOf(i: number) {
    setActive(i)
    setSlidesOpen(true)
  }

  return (
    <div className={`space-y-6 sm:text-lg ${hasSlides ? 'max-w-6xl' : 'max-w-4xl'}`}>
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-medium text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Journey map</span>
        </button>
        {hasSlides && (
          <button
            type="button"
            onClick={() => setSlidesOpen((open) => !open)}
            aria-pressed={slidesOpen}
            className="inline-flex items-center gap-1.5 min-h-[44px] rounded-full px-3 text-sm font-medium text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)] hover:text-[var(--sl-ink)]"
          >
            {slidesOpen ? <PanelRightClose className="w-4 h-4" aria-hidden /> : <PanelRightOpen className="w-4 h-4" aria-hidden />}
            <span>{slidesOpen ? 'Hide slides' : 'Show slides'}</span>
          </button>
        )}
      </div>
      <div>
        <p className="text-sm font-medium text-[var(--sl-accent-ink)] inline-flex items-center gap-1.5">
          <MapPin className="w-4 h-4" />
          Stop {index + 1} of {stopCount} · {stop.title}
        </p>
        <h2 className="mt-2 font-display text-2xl sm:text-4xl font-semibold tracking-tight text-[var(--sl-ink)]">
          {stop.question}
        </h2>
        {stop.hook && (
          <p className="mt-3 text-lg sm:text-xl text-[var(--sl-ink-secondary)] leading-relaxed">
            <MathText text={stop.hook} />
          </p>
        )}
      </div>

      <div className={showSlides ? 'flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start lg:gap-5' : ''}>
        {showSlides && (
          <div className="lg:order-2 lg:sticky lg:top-4">
            <SlidePanel
              slide={activeCite?.slide ?? null}
              mode="quote"
              label={slideLabel(activeCite?.document_title, activeCite?.page)}
            />
          </div>
        )}
        <div className="space-y-3">
          {cards.slice(0, shown).map((c, i) => (
            <div
              key={i}
              ref={i === shown - 1 ? lastShown : undefined}
              className={`animate-[fadeIn_0.25s_ease-out] rounded-2xl transition-shadow ${
                showSlides && i === active && shown > 1 ? 'ring-2 ring-[var(--sl-accent)] ring-offset-2 ring-offset-[var(--sl-canvas)]' : ''
              }`}
            >
              <JourneyCard
                card={c}
                slideShown={showSlides && i === active}
                onShowSlide={c.cite?.slide ? () => showSlideOf(i) : undefined}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-3">
        {allShown ? (
          <button type="button" onClick={onFinish} className={`${btnPrimary} inline-flex items-center gap-1.5`}>
            <Check className="w-4 h-4" />
            <span>{index + 1 < stopCount ? 'Done: next stop' : 'Done: go to the finish'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (cards[shown]?.cite?.slide) setActive(shown)
              setShown((n) => n + 1)
            }}
            className={`${btnPrimary} inline-flex items-center gap-1.5`}
          >
            <span>Continue</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
        <span className="text-xs text-[var(--sl-ink-muted)] tabular-nums">
          {Math.min(shown, cards.length)} / {cards.length}
        </span>
      </div>
    </div>
  )
}

const KIND_LABEL: Record<Card['kind'], string> = {
  concept: 'Key idea',
  formula: 'Formula',
  example: 'Worked example',
  think: 'Pause and think',
  compare: 'Side by side',
  analogy: 'Analogy',
  steps: 'Step by step',
  table: 'At a glance',
  diagram: 'Picture it',
}

// Kinds that may go beyond the slides (D64, D66): labelled when they cite no page.
const EXTRA_KINDS: Card['kind'][] = ['analogy', 'example', 'table', 'diagram']

function CiteLine({
  cite,
  extra,
  slideShown,
  onShowSlide,
}: {
  cite: Cite
  extra: boolean
  slideShown?: boolean
  onShowSlide?: () => void
}) {
  if (cite?.document_title && onShowSlide) {
    return (
      <button
        type="button"
        onClick={onShowSlide}
        aria-pressed={slideShown}
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 -ml-2.5 text-xs font-medium ${
          slideShown
            ? 'bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)]'
            : 'text-[var(--sl-ink-muted)] hover:bg-[var(--sl-surface-subtle)] hover:text-[var(--sl-ink)]'
        }`}
      >
        <Presentation className="w-3.5 h-3.5" aria-hidden />
        {cite.document_title} · slide {cite.page}
        {!slideShown && <span className="sr-only">: show this slide</span>}
      </button>
    )
  }
  if (cite?.document_title) {
    return (
      <p className="text-xs text-[var(--sl-ink-muted)]">
        {cite.document_title} · p.{cite.page}
      </p>
    )
  }
  return extra ? <p className="text-xs text-[var(--sl-ink-muted)]">Beyond the slides: to help it click</p> : null
}

function Bullets({ points }: { points?: string[] }) {
  if (!points?.length) return null
  return (
    <ul className="space-y-1.5 text-sm text-[var(--sl-ink-secondary)] list-disc pl-5">
      {points.map((point, i) => (
        <li key={i}>
          <MathText text={point} />
        </li>
      ))}
    </ul>
  )
}

export function JourneyCard({
  card: c,
  slideShown,
  onShowSlide,
}: {
  card: Card
  /** This card's slide is the one open beside it (D91). */
  slideShown?: boolean
  /** Open this card's slide; absent where no slide is shown, as in learn sessions. */
  onShowSlide?: () => void
}) {
  const [revealed, setRevealed] = useState(false)
  const extra = EXTRA_KINDS.includes(c.kind)
  const tone =
    c.kind === 'think'
      ? 'border-[var(--sl-timeout-border)] bg-[var(--sl-timeout-bg)]'
      : c.kind === 'analogy'
        ? 'border-dashed'
        : ''

  return (
    <section className={`${card} ${tone} p-5 sm:p-8 space-y-4`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--sl-ink-muted)] inline-flex items-center gap-1.5">
        {c.kind === 'think' ? <Lightbulb className="w-3.5 h-3.5" /> : c.kind === 'analogy' ? <Sparkles className="w-3.5 h-3.5" /> : null}
        {KIND_LABEL[c.kind]}
      </p>
      {c.heading && <h3 className="font-display text-lg sm:text-2xl font-semibold text-[var(--sl-ink)]">{c.heading}</h3>}

      {c.kind === 'concept' && (
        <>
          {c.text && (
            <p className="text-[var(--sl-ink)] leading-relaxed">
              <MathText text={c.text} />
            </p>
          )}
          <Bullets points={c.points} />
        </>
      )}

      {c.kind === 'analogy' && c.text && (
        <p className="text-[var(--sl-ink)] leading-relaxed">
          <MathText text={c.text} />
        </p>
      )}

      {c.kind === 'formula' && (
        <>
          {c.latex && (
            <div className="overflow-x-auto py-1 text-[var(--sl-ink)]">
              <MathText text={`$$${c.latex}$$`} />
            </div>
          )}
          {c.read_as && (
            <p className="text-sm text-[var(--sl-ink-secondary)]">
              <span className="font-medium text-[var(--sl-ink)]">Say it: </span>
              {c.read_as}
            </p>
          )}
          {!!c.terms?.length && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              {c.terms.map((term, i) => (
                <div key={i} className="contents">
                  <dt className="text-[var(--sl-ink)]">
                    <MathText text={term.symbol.includes('$') ? term.symbol : `$${term.symbol}$`} />
                  </dt>
                  <dd className="text-[var(--sl-ink-secondary)]">{term.meaning}</dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}

      {c.kind === 'example' && (
        <>
          {!!c.steps?.length && (
            <ol className="space-y-1.5 text-sm text-[var(--sl-ink-secondary)] list-decimal pl-5">
              {c.steps.map((step, i) => (
                <li key={i}>
                  <MathText text={step} />
                </li>
              ))}
            </ol>
          )}
          {c.result && (
            <p className="text-sm font-medium text-[var(--sl-ink)] border-t border-[var(--sl-border)] pt-2">
              <MathText text={c.result} />
            </p>
          )}
        </>
      )}

      {c.kind === 'think' && (
        <>
          {c.prompt && (
            <p className="font-medium text-[var(--sl-ink)] leading-relaxed">
              <MathText text={c.prompt} />
            </p>
          )}
          {revealed ? (
            <p className="text-sm text-[var(--sl-ink)] leading-relaxed border-t border-[var(--sl-timeout-border)] pt-3">
              <MathText text={c.answer ?? ''} />
            </p>
          ) : (
            <button type="button" onClick={() => setRevealed(true)} className={btnSecondary}>
              Think first, then reveal
            </button>
          )}
        </>
      )}

      {c.kind === 'steps' && !!c.steps?.length && (
        <ol className="space-y-2">
          {c.steps.map((step, i) => (
            <li key={i} className="flex gap-3 text-sm text-[var(--sl-ink)]">
              <span className="shrink-0 w-6 h-6 rounded-full bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)] text-xs font-semibold flex items-center justify-center tabular-nums">
                {i + 1}
              </span>
              <span className="pt-0.5 leading-relaxed">
                <MathText text={step} />
              </span>
            </li>
          ))}
        </ol>
      )}

      {c.kind === 'table' && !!c.columns?.length && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr>
                {c.columns.map((column, i) => (
                  <th
                    key={i}
                    scope="col"
                    className="text-left font-medium text-[var(--sl-ink-secondary)] border-b border-[var(--sl-border)] px-2 py-1.5"
                  >
                    <MathText text={column} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(c.rows ?? []).map((row, r) => (
                <tr key={r} className="border-b border-[var(--sl-border)] last:border-0">
                  {row.map((cell, i) => (
                    <td key={i} className={`px-2 py-1.5 tabular-nums ${i === 0 ? 'font-medium text-[var(--sl-ink)]' : 'text-[var(--sl-ink-secondary)]'}`}>
                      <MathText text={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {c.kind === 'diagram' && c.mermaid && <MermaidDiagram source={c.mermaid} label={c.caption || c.heading || 'Diagram'} />}

      {(c.kind === 'table' || c.kind === 'diagram') && c.caption && (
        <p className="text-sm text-[var(--sl-ink-secondary)]">
          <MathText text={c.caption} />
        </p>
      )}

      {c.kind === 'compare' && (
        <div className="grid sm:grid-cols-2 gap-3">
          {[
            [c.left_title, c.left_points],
            [c.right_title, c.right_points],
          ].map(([title, points], i) => (
            <div key={i} className="rounded-xl border border-[var(--sl-border)] p-3 space-y-2">
              <p className="font-medium text-[var(--sl-ink)]">{title as string}</p>
              <Bullets points={points as string[]} />
            </div>
          ))}
        </div>
      )}

      <CiteLine cite={c.cite} extra={extra} slideShown={slideShown} onShowSlide={onShowSlide} />
    </section>
  )
}

/** Up to `count` questions spread evenly through the topic, in slide order. */
function spread(questions: StudyItem[], count: number): StudyItem[] {
  const slide = questions.filter((q) => !q.is_own)
  if (slide.length <= count) return slide
  return Array.from({ length: count }, (_, i) => slide[Math.floor(((i + 0.5) * slide.length) / count)])
}

function FinishView({
  takeaways,
  cheatSheet,
  questions,
  started,
  canStart,
  starting,
  nextStep,
  onStart,
  onBack,
}: {
  takeaways: Takeaway[]
  cheatSheet: Formula[]
  questions: StudyItem[]
  started: boolean
  canStart: boolean
  starting: boolean
  nextStep: NextStep | null
  onStart: () => void
  onBack: () => void
}) {
  const [revealed, setRevealed] = useState<Set<string>>(new Set())
  const selfTest = spread(questions, SELF_TEST_SIZE)

  return (
    <div className="space-y-6 max-w-4xl sm:text-lg">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-medium text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Journey map</span>
      </button>
      <h2 className="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-[var(--sl-ink)] inline-flex items-center gap-2">
        <Flag className="w-5 h-5" /> Finish line
      </h2>

      {takeaways.length > 0 && (
        <section className={`${card} p-5 space-y-3`}>
          <h3 className="font-display text-base font-semibold text-[var(--sl-ink)]">Key takeaways</h3>
          <ol className="space-y-2.5">
            {takeaways.map((t, i) => (
              <li key={i} className="flex gap-3">
                <span className="shrink-0 w-6 h-6 rounded-full bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)] text-xs font-semibold flex items-center justify-center tabular-nums">
                  {i + 1}
                </span>
                <span className="text-sm text-[var(--sl-ink)] leading-relaxed">
                  <MathText text={t.text} />
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {cheatSheet.length > 0 && (
        <section className={`${card} p-5 space-y-3`}>
          <h3 className="font-display text-base font-semibold text-[var(--sl-ink)]">Formula cheat sheet</h3>
          <dl className="divide-y divide-[var(--sl-border)]">
            {cheatSheet.map((f, i) => (
              <div key={i} className="py-2.5 grid sm:grid-cols-[10rem_1fr] gap-1 sm:gap-4 items-center">
                <dt className="text-sm font-medium text-[var(--sl-ink-secondary)]">{f.name}</dt>
                <dd className="overflow-x-auto text-[var(--sl-ink)]">
                  <MathText text={`$${f.latex}$`} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {selfTest.length > 0 && (
        <section className={`${card} p-5 space-y-3`}>
          <h3 className="font-display text-base font-semibold text-[var(--sl-ink)]">Test yourself</h3>
          <p className="text-sm text-[var(--sl-ink-secondary)]">Answer in your head, then reveal. Nothing is recorded.</p>
          <ol className="space-y-3">
            {selfTest.map((q, i) => (
              <li key={q.id} className="space-y-2">
                <p className="text-sm font-medium text-[var(--sl-ink)]">
                  {i + 1}. <MathText text={q.question} />
                </p>
                {revealed.has(q.id) ? (
                  <p className="text-sm text-[var(--sl-ink-secondary)] pl-4 border-l-2 border-[var(--sl-border)]">
                    <MathText text={q.answer} />
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => setRevealed((r) => new Set(r).add(q.id))}
                    className={`${btnSecondary} min-h-[36px] py-1.5`}
                  >
                    Reveal
                  </button>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="flex flex-wrap gap-3">
        {!started ? (
          <button
            type="button"
            disabled={!canStart || starting}
            onClick={onStart}
            className={`${btnPrimary} inline-flex items-center gap-1.5`}
          >
            <Play className="w-3.5 h-3.5" />
            <span>{starting ? 'Starting…' : 'Start topic and learn its questions'}</span>
          </button>
        ) : nextStep ? (
          <button type="button" onClick={nextStep.run} className={btnPrimary}>
            {nextStep.label}
          </button>
        ) : (
          <p className="text-sm text-[var(--sl-ink-secondary)]">Nothing to learn or review in this topic today.</p>
        )}
      </div>
    </div>
  )
}
