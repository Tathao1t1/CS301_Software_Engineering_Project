import { useEffect, useRef } from 'react'
import { Mascot } from '../components/Mascot'
import { btnPrimary, btnSecondary } from '../components/ui'
import { BREAK_MINUTES, LEARN_MINUTES, progressLabel } from '../lib/focus'
import type { Focus } from '../lib/focus'
import { useClock } from './useFocusTimer'
import type { FocusActions } from './useFocusTimer'

/** The offer of a break when the learning time is up (D87): a bar above the page, so it covers
 *  nothing, that never takes the keyboard focus. The learner finishes their card first. */
export function BreakOffer({ actions }: { actions: FocusActions }) {
  return (
    <div
      role="status"
      data-break-offer // ReviewPage makes room for it, so its answer box stays in view
      // Pressing a button here leaves the cursor in the answer box, where the break returns it.
      onMouseDown={(event) => event.preventDefault()}
      className="sticky top-16 lg:top-4 z-20 mx-auto mb-5 max-w-2xl rounded-2xl border border-[var(--sl-border)] bg-[var(--sl-surface)] shadow-[var(--sl-shadow)] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
    >
      <div>
        <p className="font-display font-semibold text-[var(--sl-ink)]">{LEARN_MINUTES} minutes done</p>
        <p className="text-sm text-[var(--sl-ink-secondary)]">Finish what you are doing, then rest.</p>
      </div>
      <div className="flex gap-2">
        <button type="button" className={`${btnPrimary} flex-1`} onClick={actions.takeBreak}>
          Take a {BREAK_MINUTES}-minute break
        </button>
        <button type="button" className={btnSecondary} onClick={actions.start}>
          Skip
        </button>
      </div>
    </div>
  )
}

/** The break itself, over the whole page. The page underneath stays as it was, so a half-typed
 *  answer is kept. */
export function BreakScreen({ focus, actions }: { focus: Focus; actions: FocusActions }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const before = useRef<HTMLElement | null>(null)
  const clock = useClock(focus)
  const over = focus.phase === 'break-done'
  const progress = progressLabel(focus)

  useEffect(() => {
    if (dialog.current && !dialog.current.open) {
      before.current = document.activeElement as HTMLElement | null
      dialog.current.showModal()
    }
    // Review and learn listen for keys on the window (1/2/3 rate a card): none may reach them now.
    // Buttons, Tab and Escape still work, being the browser's own default actions.
    const swallow = (event: KeyboardEvent) => event.stopPropagation()
    window.addEventListener('keydown', swallow, true)
    return () => {
      window.removeEventListener('keydown', swallow, true)
      before.current?.focus()
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      onClose={actions.start}
      aria-labelledby="break-title"
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto bg-[var(--sl-canvas)] text-[var(--sl-ink)]"
    >
      <div className="min-h-full flex flex-col items-center justify-center gap-6 px-6 py-10 text-center">
        <Mascot className="w-40 sm:w-48" />
        <div className="space-y-2" role="status">
          <h2 id="break-title" className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            {over ? 'Break over' : 'Take a break'}
          </h2>
          <p className="text-[var(--sl-ink-secondary)]">
            {over ? 'Your work is where you left it.' : 'Stand up, drink some water and look at something far away.'}
          </p>
        </div>
        {!over && (
          <p role="timer" className="font-display text-7xl sm:text-8xl font-bold tabular-nums">
            {clock}
          </p>
        )}
        <p className="text-sm text-[var(--sl-ink-muted)]">
          Round {focus.round} done{progress && `: ${progress}`}
        </p>
        <div className="flex flex-col gap-2 w-full max-w-xs">
          <button type="button" className={over ? btnPrimary : btnSecondary} onClick={actions.start}>
            {over ? `Learn for ${LEARN_MINUTES} more minutes` : 'Back to learning now'}
          </button>
          <button type="button" className="min-h-[44px] text-sm font-medium text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)] hover:underline underline-offset-4" onClick={actions.end}>
            Stop the timer
          </button>
        </div>
      </div>
    </dialog>
  )
}
