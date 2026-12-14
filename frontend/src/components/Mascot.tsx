/** SnowLearning's mascot, an original drawing: a round snow creature in a scarf, reading. Decorative only. */
export function Mascot({ className = '' }: { className?: string }) {
  const ink = 'var(--sl-ink)'
  return (
    <svg viewBox="0 0 240 230" className={className} aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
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
