import { useEffect, useEffectEvent, useState } from 'react'
import type { RefObject } from 'react'
import { btnPrimary } from '../components/ui'

/** How long a correct answer stays before the next card (D88): a glance for a picked word, time to
 *  hear a typed word, a few seconds to read a course answer and its slide. */
export const AFTER_PICK = 700
export const AFTER_WORD = 2000
export const AFTER_READING = 3000

/** Calls `onContinue` once after `ms`, unless `held`. */
function useContinueAfter(ms: number, held: boolean, onContinue: () => void) {
  const advance = useEffectEvent(onContinue)
  useEffect(() => {
    if (held) return
    const timer = setTimeout(() => advance(), ms)
    return () => clearTimeout(timer)
  }, [ms, held])
}

/** A picked word: the green option says it all, so there is no button to press. */
export function AutoAdvance({ onContinue }: { onContinue: () => void }) {
  useContinueAfter(AFTER_PICK, false, onContinue)
  return (
    <span className="sr-only" role="status">
      Correct
    </span>
  )
}

/** Continue, pressed for the learner when its bar is full. Pressing it goes on at once; pressing
 *  anywhere else (the slide, a listen button, the Pomodoro break) holds the card until they
 *  press it, so nothing disappears while it is being read. */
export function AutoContinue({ ms, buttonRef, onContinue }: { ms: number; buttonRef: RefObject<HTMLButtonElement | null>; onContinue: () => void }) {
  const [held, setHeld] = useState(false)
  useContinueAfter(ms, held, onContinue)
  useEffect(() => {
    const hold = (event: PointerEvent) => {
      if (!buttonRef.current?.contains(event.target as Node)) setHeld(true)
    }
    window.addEventListener('pointerdown', hold)
    return () => window.removeEventListener('pointerdown', hold)
  }, [buttonRef])
  return (
    <button ref={buttonRef} type="button" className={`${btnPrimary} relative w-full overflow-hidden`} onClick={onContinue}>
      {!held && (
        <span
          aria-hidden="true"
          className="absolute inset-0 origin-left bg-[var(--sl-accent-hover)] motion-reduce:hidden"
          style={{ animation: `fillBar ${ms}ms linear both` }}
        />
      )}
      <span className="relative">Continue</span>
    </button>
  )
}
