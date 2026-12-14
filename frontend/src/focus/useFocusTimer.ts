import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { addProgress, formatClock, IDLE, msLeft, pause, restore, resume, startBreak, startRound, tick } from '../lib/focus'
import type { Focus } from '../lib/focus'
import { playBell } from '../lib/sound'

const pageTitle = typeof document === 'undefined' ? '' : document.title

function titleFor(focus: Focus): string {
  if (focus.phase === 'idle') return pageTitle
  const status =
    focus.phase === 'learning-done'
      ? 'Time for a break'
      : focus.phase === 'break-done'
        ? 'Break over'
        : `${formatClock(msLeft(focus, Date.now()))} ${focus.phase === 'break' ? 'break' : 'learning'}`
  return `${status} · ${pageTitle}`
}

function load(key: string): Focus {
  try {
    return restore(sessionStorage.getItem(key), Date.now())
  } catch {
    return IDLE // Storage can be unavailable (private window).
  }
}

/** The learner's Pomodoro timer (D87). It lives in this browser tab only: kept through a reload and
 *  from screen to screen, gone when the tab closes, and never sent to the server. */
export function useFocusTimer(uid: string) {
  const key = `sl-focus:${uid}`
  const [focus, setFocus] = useState<Focus>(() => load(key))

  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(focus))
    } catch {
      // Not surviving a reload is fine.
    }
  }, [key, focus])

  // Check the clock rather than count seconds, so a slept laptop or a throttled tab catches up.
  // `tick` returns the same object until a phase ends, so this does not re-render every second.
  useEffect(() => {
    document.title = titleFor(focus)
    if (focus.endsAt === null) return
    const check = () => {
      document.title = titleFor(focus)
      setFocus((f) => tick(f, Date.now()))
    }
    const timer = setInterval(check, 1000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [focus])

  useEffect(
    () => () => {
      document.title = pageTitle
    },
    [],
  )

  const lastPhase = useRef(focus.phase)
  useEffect(() => {
    if (lastPhase.current === focus.phase) return
    lastPhase.current = focus.phase
    if (focus.phase === 'learning-done' || focus.phase === 'break-done') playBell()
  }, [focus.phase])

  const actions = useMemo(
    () => ({
      start: () => setFocus((f) => startRound(f, Date.now())),
      takeBreak: () => setFocus((f) => startBreak(f, Date.now())),
      pause: () => setFocus((f) => pause(f, Date.now())),
      resume: () => setFocus((f) => resume(f, Date.now())),
      end: () => setFocus(IDLE),
      add: (done: { cards?: number; stops?: number }) => setFocus((f) => addProgress(f, done)),
    }),
    [],
  )
  return { focus, actions }
}

export type FocusActions = ReturnType<typeof useFocusTimer>['actions']

const everyHalfSecond = (onBeat: () => void) => {
  const timer = setInterval(onBeat, 500)
  return () => clearInterval(timer)
}

/** The time left as text, re-rendering only the component that shows it, and only when it changes. */
export function useClock(focus: Focus): string {
  return useSyncExternalStore(everyHalfSecond, () => formatClock(msLeft(focus, Date.now())))
}
