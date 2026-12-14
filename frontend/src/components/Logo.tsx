const ARM_ANGLES = [0, 60, 120, 180, 240, 300]

/** The SnowLearning mark: an original six-arm snowflake, plus the wordmark. */
export function Logo({ size = 'md', showWordmark = true }: { size?: 'sm' | 'md'; showWordmark?: boolean }) {
  const box = size === 'sm' ? 'w-8 h-8 rounded-lg' : 'w-9 h-9 rounded-xl'
  // The phone header has no room for the name on the narrowest screens.
  const text = size === 'sm' ? 'text-sm max-[374px]:hidden' : 'text-base'
  return (
    <span className="inline-flex items-center gap-2.5 shrink-0">
      <span
        className={`${box} bg-[var(--sl-accent-soft)] border border-[var(--sl-border)] flex items-center justify-center shrink-0 text-[var(--sl-accent-ink)]`}
      >
        <svg viewBox="-12 -12 24 24" className="w-5 h-5" aria-hidden="true">
          <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            {ARM_ANGLES.map((angle) => (
              <path key={angle} d="M0 0V-10M0 -6.5l-2.6 -2.6M0 -6.5l2.6 -2.6" transform={`rotate(${angle})`} />
            ))}
          </g>
        </svg>
      </span>
      {showWordmark && (
        <span className={`font-display font-bold ${text} tracking-tight text-[var(--sl-ink)] whitespace-nowrap`}>
          SnowLearning
        </span>
      )}
    </span>
  )
}
