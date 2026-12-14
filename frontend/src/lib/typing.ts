import type { KeyboardEvent } from 'react'
import { playKey } from './sound'

/** Typing feedback for an answer box (D82): a key tick and a brief glow on the box for each
 *  character, Backspace or space. Enter and shortcuts stay silent; IME composition (Chinese) ticks too. */
export function keyFeedback(event: KeyboardEvent<HTMLElement>) {
  if (event.metaKey || event.ctrlKey || event.altKey) return
  const k = event.key
  if (k.length !== 1 && k !== 'Backspace' && k !== 'Process') return
  playKey()
  const el = event.currentTarget
  el.classList.remove('sl-keypulse')
  void el.offsetWidth // restart the animation
  el.classList.add('sl-keypulse')
}
