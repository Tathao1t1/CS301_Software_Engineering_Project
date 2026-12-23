/** One clover leaf: a heart with its point at the origin and its lobes pointing up. */
const LEAF = 'M0 0 C-9 -7 -12 -12 -9 -16 C-6 -20 -1 -19 0 -14 C1 -19 6 -20 9 -16 C12 -12 9 -7 0 0 Z'
/** The clover's stem, from its centre: the string is tied at its end. */
const STEM = { dx: 2, dy: 22 }
/** Where the balloon strings are tied: the bobble on the hat. */
const KNOT = { x: 120, y: 14 }
/** Four-leaf clover balloons above the head: centre (x, y), size, sway delay in seconds. */
const BALLOONS: [number, number, number, number][] = [
  [90, -34, 1.45, 0],
  [152, -44, 1.65, 1.1],
  [120, -70, 1.25, 2.2],
]

/** SnowLearning's mascot, an original drawing: a round snow creature in a scarf, reading. Decorative only. */
export function Mascot({ className = '' }: { className?: string }) {
  // A fixed dark outline in both themes: the page's text colour turns near-white in dark mode and
  // the white body would lose its edge.
  const ink = '#0f233d'
  return (
    <svg viewBox="0 0 240 230" className={className} aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round" overflow="visible">
      {/* four-leaf clover balloons tied to the hat's bobble by thin strings, swaying (still for
          reduced motion) */}
      {BALLOONS.map(([x, y, size, delay], i) => {
        const s = size * 0.72
        const tipX = x + STEM.dx * s
        const tip = y + STEM.dy * s
        const bend = (x - KNOT.x) * 0.35
        return (
          <g key={i} className="sl-balloon" style={{ animationDelay: `${-delay}s` }}>
            <path d={`M${KNOT.x} ${KNOT.y} Q${KNOT.x + bend} ${(KNOT.y + tip) / 2} ${tipX} ${tip}`} stroke="var(--sl-ink-muted)" strokeWidth="1.5" />
            <g transform={`translate(${x} ${y}) scale(${s})`}>
              <path d={`M0 0 Q${STEM.dx + 4} ${STEM.dy / 2} ${STEM.dx} ${STEM.dy}`} stroke="#3c7f3a" strokeWidth={3} />
              {[45, 135, 225, 315].map((angle) => (
                <path key={angle} d={LEAF} transform={`rotate(${angle})`} fill="#5fb85a" stroke={ink} strokeWidth={1.6 / s} />
              ))}
              <circle r="2.5" fill="#3c7f3a" />
              {/* the balloon's shine */}
              <ellipse cx="-9" cy="-11" rx="3" ry="1.8" fill="#ffffff" opacity="0.7" transform="rotate(-45 -9 -11)" />
            </g>
          </g>
        )
      })}
      {/* drifting snowflakes */}
      <g stroke="var(--sl-accent-ink)" strokeWidth="2" opacity="0.55">
        <path d="M30 40v14M23 47h14M25 42l10 10M35 42l-10 10" />
        <path d="M210 26v10M205 31h10" />
        <path d="M206 120v8M202 124h8" />
      </g>
      {/* body */}
      <ellipse cx="120" cy="168" rx="70" ry="52" fill="#fff" stroke={ink} strokeWidth="4" />
      {/* head */}
      <circle cx="120" cy="84" r="54" fill="#fff" stroke={ink} strokeWidth="4" />
      {/* knit hat */}
      <path d="M72 64c6-30 30-44 48-44s42 14 48 44" fill="var(--sl-tone-blue-soft)" stroke={ink} strokeWidth="4" />
      <path d="M70 66c32-10 68-10 100 0" stroke={ink} strokeWidth="4" />
      <circle cx="120" cy="16" r="9" fill="var(--sl-accent)" stroke={ink} strokeWidth="4" />
      {/* face: happy closed eyes, blush, small smile */}
      <path d="M96 90q7-7 14 0M130 90q7-7 14 0" stroke={ink} strokeWidth="4" />
      <ellipse cx="92" cy="104" rx="8" ry="5" fill="#ffb3c1" />
      <ellipse cx="148" cy="104" rx="8" ry="5" fill="#ffb3c1" />
      <path d="M112 108q8 7 16 0" stroke={ink} strokeWidth="3.5" />
      {/* scarf */}
      <path d="M76 128c28 12 60 12 88 0l2 14c-30 12-62 12-92 0z" fill="var(--sl-tone-red)" stroke={ink} strokeWidth="4" />
      <path d="M146 138l6 34-14 2-4-30" fill="var(--sl-tone-red)" stroke={ink} strokeWidth="4" />
      {/* open book held in both arms */}
      <path d="M78 168l42 8 42-8v34l-42 8-42-8z" fill="var(--sl-tone-yellow-soft)" stroke={ink} strokeWidth="4" />
      <path d="M120 176v34" stroke={ink} strokeWidth="3.5" />
      <path d="M88 180l22 4M88 190l22 4M130 184l22-4M130 194l22-4" stroke="var(--sl-ink-muted)" strokeWidth="2.5" />
      <ellipse cx="74" cy="186" rx="10" ry="12" fill="#fff" stroke={ink} strokeWidth="4" />
      <ellipse cx="166" cy="186" rx="10" ry="12" fill="#fff" stroke={ink} strokeWidth="4" />
    </svg>
  )
}
