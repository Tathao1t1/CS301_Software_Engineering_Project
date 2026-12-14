import { HelpCircle } from 'lucide-react'
import { MEMORY_LEVELS } from '../lib/memoryLevels'

const color = (level: number) => `var(--sl-level-${level})`

const HELP = `How well you remember each card, weakest first:\n${MEMORY_LEVELS.map(
  (l) => `${l.level}. ${l.name}: ${l.hint}`,
).join('\n')}\nThe longer a card waits before coming back, the better you know it. Only you can see this.`

/** One course's learned cards split by memory level (D76): a thin stacked bar, weakest on the left,
 *  and a legend naming only the levels that have cards. `counts[i]` is the number at level i + 1. */
export function MemoryBar({ counts, unit }: { counts: number[]; unit: [string, string] }) {
  const learned = counts.reduce((a, b) => a + b, 0)
  if (learned === 0) {
    return (
      <span className="block">
        <span className="block h-2 rounded-full bg-[var(--sl-surface-subtle)]" />
        <span className="block mt-2.5 text-xs text-[var(--sl-ink-muted)]">Learn a few {unit[1]} to see how well you remember them.</span>
      </span>
    )
  }
  const present = MEMORY_LEVELS.filter((l) => counts[l.level - 1] > 0)
  return (
    <span className="block">
      <span
        className="flex h-2 rounded-full overflow-hidden gap-0.5"
        role="img"
        aria-label={present.map((l) => `${counts[l.level - 1]} ${l.name}`).join(', ')}
      >
        {present.map((l) => (
          <span key={l.level} style={{ background: color(l.level), flexGrow: counts[l.level - 1] }} className="block h-full" />
        ))}
      </span>
      <span className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--sl-ink-secondary)]">
        {present.map((l) => (
          <span key={l.level} className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full" style={{ background: color(l.level) }} aria-hidden />
            <span className="tabular-nums font-semibold text-[var(--sl-ink)]">{counts[l.level - 1]}</span>
            {l.name}
          </span>
        ))}
      </span>
    </span>
  )
}

export function MemoryHelp() {
  return (
    <span title={HELP} aria-label={HELP} className="text-[var(--sl-ink-muted)] hover:text-[var(--sl-ink)] cursor-help">
      <HelpCircle className="w-5 h-5" />
    </span>
  )
}
