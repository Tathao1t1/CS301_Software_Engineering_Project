/** The Pomodoro rules (D87), as pure functions: learn for 25 minutes, rest for 5, repeat.
 *  Neither half starts by itself. When the learning time is up the break waits for the learner to
 *  finish their card, and when the break is over the next round waits until they are back. */

export const LEARN_MINUTES = 25
export const BREAK_MINUTES = 5
const MINUTE = 60_000

export type FocusPhase = 'idle' | 'learning' | 'learning-done' | 'break' | 'break-done'

export type Focus = {
  phase: FocusPhase
  /** When the running phase ends (epoch ms); null while paused or waiting for the learner. */
  endsAt: number | null
  /** Time left when paused, in ms; null otherwise. */
  pausedLeft: number | null
  /** The current round, from 1, and what was learned or reviewed in it. */
  round: number
  cards: number
  stops: number
}

export const IDLE: Focus = { phase: 'idle', endsAt: null, pausedLeft: null, round: 0, cards: 0, stops: 0 }

/** Start learning: the first round, or the next one after a break (taken or skipped). */
export function startRound(focus: Focus, now: number): Focus {
  return { ...IDLE, phase: 'learning', endsAt: now + LEARN_MINUTES * MINUTE, round: focus.round + 1 }
}

export function startBreak(focus: Focus, now: number): Focus {
  return { ...focus, phase: 'break', endsAt: now + BREAK_MINUTES * MINUTE, pausedLeft: null }
}

/** Only learning time can be paused; a break just runs. */
export function pause(focus: Focus, now: number): Focus {
  if (focus.phase !== 'learning' || focus.endsAt === null) return focus
  return { ...focus, endsAt: null, pausedLeft: Math.max(0, focus.endsAt - now) }
}

export function resume(focus: Focus, now: number): Focus {
  if (focus.pausedLeft === null) return focus
  return { ...focus, endsAt: now + focus.pausedLeft, pausedLeft: null }
}

/** Move on when the running phase has ended. Returns the same object when nothing changed. */
export function tick(focus: Focus, now: number): Focus {
  if (focus.endsAt === null || now < focus.endsAt) return focus
  return { ...focus, phase: focus.phase === 'break' ? 'break-done' : 'learning-done', endsAt: null }
}

/** Count what the learner finished; cards finished after the time is up still belong to the round. */
export function addProgress(focus: Focus, done: { cards?: number; stops?: number }): Focus {
  if (focus.phase === 'idle') return focus
  return { ...focus, cards: focus.cards + (done.cards ?? 0), stops: focus.stops + (done.stops ?? 0) }
}

export function msLeft(focus: Focus, now: number): number {
  return focus.pausedLeft ?? (focus.endsAt === null ? 0 : Math.max(0, focus.endsAt - now))
}

/** Minutes and seconds, rounded up so a full round reads 25:00 and 0:00 means it is over. */
export function formatClock(ms: number): string {
  const seconds = Math.ceil(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** "12 cards and 2 stops", leaving out what was not done; null when nothing was. */
export function progressLabel({ cards, stops }: Pick<Focus, 'cards' | 'stops'>): string | null {
  const parts = [
    cards > 0 && `${cards} ${cards === 1 ? 'card' : 'cards'}`,
    stops > 0 && `${stops} ${stops === 1 ? 'stop' : 'stops'}`,
  ].filter(Boolean)
  return parts.length ? parts.join(' and ') : null
}

const PHASES: FocusPhase[] = ['idle', 'learning', 'learning-done', 'break', 'break-done']

/** Read a saved timer, catching up with time passed since; anything unreadable is no timer. */
export function restore(saved: string | null, now: number): Focus {
  if (!saved) return IDLE
  try {
    const focus = { ...IDLE, ...(JSON.parse(saved) as Partial<Focus>) }
    return PHASES.includes(focus.phase) ? tick(focus, now) : IDLE
  } catch {
    return IDLE
  }
}
