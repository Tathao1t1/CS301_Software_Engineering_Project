// Shared class strings for the SnowLearning design (see design-reference/src/components).

export const card = 'bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl'

export const btnPrimary =
  'min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-45 disabled:pointer-events-none'

export const btnSecondary =
  'min-h-[44px] px-4 py-2.5 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-surface)] hover:bg-[var(--sl-surface-subtle)] text-[var(--sl-ink)] text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-45 disabled:pointer-events-none'

export const field =
  'w-full px-3.5 py-2.5 rounded-xl border bg-[var(--sl-canvas)] text-sm text-[var(--sl-ink)] placeholder:text-[var(--sl-ink-muted)] focus:outline-2 focus:outline-[var(--sl-accent)]'

export const pageTitle = 'font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--sl-ink)]'

/** The dashboard's raised card: rounder, with a soft shadow instead of a hard edge. */
export const cardRaised =
  'bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-3xl shadow-[var(--sl-shadow)]'

export type Tone = 'red' | 'yellow' | 'green' | 'blue'

/** Icon tile colours: a soft background with a strong glyph. */
export const toneTile: Record<Tone, string> = {
  red: 'bg-[var(--sl-tone-red-soft)] text-[var(--sl-tone-red)]',
  yellow: 'bg-[var(--sl-tone-yellow-soft)] text-[var(--sl-tone-yellow)]',
  green: 'bg-[var(--sl-tone-green-soft)] text-[var(--sl-tone-green)]',
  blue: 'bg-[var(--sl-tone-blue-soft)] text-[var(--sl-tone-blue)]',
}
