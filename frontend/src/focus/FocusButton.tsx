import { useCallback, useRef, useState } from 'react'
import { Pause, Play, Timer } from 'lucide-react'
import { btnPrimary, btnSecondary } from '../components/ui'
import { useDismiss } from '../components/useDismiss'
import { BREAK_MINUTES, LEARN_MINUTES } from '../lib/focus'
import type { Focus } from '../lib/focus'
import { useClock } from './useFocusTimer'
import type { FocusActions } from './useFocusTimer'

/** The Pomodoro in the top bar (D87): an icon until it is started, then the time left; its popover
 *  starts, pauses and ends it. */
export function FocusButton({ focus, actions }: { focus: Focus; actions: FocusActions }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useDismiss(open, box, useCallback(() => setOpen(false), []))
  const clock = useClock(focus)

  const running = focus.phase !== 'idle'
  const paused = focus.pausedLeft !== null
  const over = focus.phase === 'learning-done'
  const Icon = paused ? Pause : Timer
  const act = (run: () => void) => () => {
    setOpen(false)
    run()
  }

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={!running ? 'Pomodoro timer' : over ? 'Pomodoro timer, time for a break' : `Pomodoro timer, ${clock} left${paused ? ', paused' : ''}`}
        title="Pomodoro timer"
        className={`min-h-[44px] min-w-[44px] flex items-center justify-center gap-1.5 rounded-xl ${
          running
            ? 'px-2 sm:px-3 bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)]'
            : 'text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)] hover:bg-[var(--sl-surface-subtle)]'
        }`}
      >
        <Icon className={running ? 'w-4 h-4' : 'w-4 h-4 lg:w-5 lg:h-5'} />
        {running && <span className="text-sm font-semibold tabular-nums">{over ? 'Break' : clock}</span>}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-16 lg:absolute lg:inset-x-auto lg:top-auto lg:right-0 lg:mt-2 lg:w-72 z-40 rounded-2xl border border-[var(--sl-border)] bg-[var(--sl-surface)] shadow-[var(--sl-shadow)] p-4 space-y-3">
          <div className="space-y-1">
            <p className="font-display text-sm font-semibold text-[var(--sl-ink)]">{running ? `Pomodoro · round ${focus.round}` : 'Pomodoro'}</p>
            <p className="text-sm text-[var(--sl-ink-secondary)]">
              {over
                ? `${LEARN_MINUTES} minutes done.`
                : paused
                  ? `Paused with ${clock} left.`
                  : running
                    ? `Your ${BREAK_MINUTES}-minute break comes after this round.`
                    : `Learn for ${LEARN_MINUTES} minutes, then take a ${BREAK_MINUTES}-minute break.`}
            </p>
          </div>
          {!running && (
            <button type="button" className={`${btnPrimary} w-full`} onClick={act(actions.start)}>
              Start {LEARN_MINUTES} minutes
            </button>
          )}
          {running && (
            <div className="grid grid-cols-2 gap-2">
              {over ? (
                <button type="button" className={btnPrimary} onClick={act(actions.takeBreak)}>
                  Take a break
                </button>
              ) : (
                <button type="button" className={`${paused ? btnPrimary : btnSecondary} inline-flex items-center justify-center gap-1.5`} onClick={act(paused ? actions.resume : actions.pause)}>
                  {paused ? <Play className="w-4 h-4" aria-hidden /> : <Pause className="w-4 h-4" aria-hidden />}
                  {paused ? 'Resume' : 'Pause'}
                </button>
              )}
              <button type="button" className={btnSecondary} onClick={act(actions.end)}>
                End timer
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
