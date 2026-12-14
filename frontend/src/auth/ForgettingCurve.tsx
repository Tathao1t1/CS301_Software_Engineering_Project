/** An illustration of the forgetting curve (Ebbinghaus), not measured data: what is left of something
 *  read once, against the same thing reviewed on a spaced schedule (SM-2's first gaps: 1, 6, then 15 days). */

const DAYS = 30
const FLOOR = 0.2 // even a forgotten idea leaves a trace
const W = 560
const H = 230
const PAD = { left: 46, right: 16, top: 16, bottom: 34 }
const plotW = W - PAD.left - PAD.right
const plotH = H - PAD.top - PAD.bottom

const x = (day: number) => PAD.left + (day / DAYS) * plotW
const y = (kept: number) => PAD.top + (1 - kept) * plotH
const kept = (since: number, stability: number) => FLOOR + (1 - FLOOR) * Math.exp(-since / stability)

/** Review days and how slowly memory fades after each one. */
const REVIEWS = [
  { day: 0, stability: 2.5 },
  { day: 1, stability: 7 },
  { day: 7, stability: 18 },
  { day: 22, stability: 45 },
]

function path(points: [number, number][]): string {
  return points.map(([d, k], i) => `${i === 0 ? 'M' : 'L'}${x(d).toFixed(1)},${y(k).toFixed(1)}`).join(' ')
}

const steps = Array.from({ length: DAYS * 4 + 1 }, (_, i) => i / 4)
const readOnce = path(steps.map((d) => [d, kept(d, 2.5)]))
const reviewed = path(
  steps.flatMap((d) => {
    const last = [...REVIEWS].reverse().find((r) => r.day <= d)!
    // Jump back to full at each review day: the point just before it, then full.
    const before = REVIEWS.find((r) => r.day === d && r.day > 0)
    const prev = before ? REVIEWS[REVIEWS.indexOf(before) - 1] : null
    const pts: [number, number][] = []
    if (before && prev) pts.push([d, kept(d - prev.day, prev.stability)])
    pts.push([d, kept(d - last.day, last.stability)])
    return pts
  }),
)
const endReviewed = kept(DAYS - REVIEWS[REVIEWS.length - 1].day, REVIEWS[REVIEWS.length - 1].stability)
const endRead = kept(DAYS, 2.5)

export function ForgettingCurve() {
  const ink = 'var(--sl-ink-secondary)'
  const muted = 'var(--sl-ink-muted)'
  return (
    <figure className="space-y-3">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto"
        role="img"
        aria-label={`Illustration: after 30 days, about ${Math.round(endRead * 100)}% is left of something read once, and about ${Math.round(endReviewed * 100)}% with reviews on days 1, 7 and 22.`}
      >
        {[0, 0.5, 1].map((k) => (
          <g key={k}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(k)} y2={y(k)} stroke="var(--sl-border)" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(k) + 4} textAnchor="end" fontSize={13} fill={muted}>
              {k * 100}%
            </text>
          </g>
        ))}
        {[0, 7, 14, 21, 30].map((d) => (
          <text key={d} x={x(d)} y={H - 12} textAnchor="middle" fontSize={13} fill={muted}>
            {d === 0 ? 'Day 0' : d}
          </text>
        ))}
        <path d={readOnce} fill="none" stroke="var(--sl-ink-muted)" strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" />
        <path d={reviewed} fill="none" stroke="var(--sl-accent-ink)" strokeWidth={2} strokeLinejoin="round" />
        {REVIEWS.slice(1).map((r) => (
          <circle key={r.day} cx={x(r.day)} cy={y(1)} r={4} fill="var(--sl-accent-ink)" stroke="var(--sl-surface)" strokeWidth={2}>
            <title>Review on day {r.day}</title>
          </circle>
        ))}
        <text x={x(DAYS) - 4} y={y(endReviewed) + 20} textAnchor="end" fontSize={14} fontWeight={600} fill={ink}>
          Reviewed {Math.round(endReviewed * 100)}%
        </text>
        <text x={x(DAYS) - 4} y={y(endRead) - 10} textAnchor="end" fontSize={14} fontWeight={600} fill={ink}>
          Read once {Math.round(endRead * 100)}%
        </text>
      </svg>
      <figcaption className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[var(--sl-ink-secondary)]">
        <span className="inline-flex items-center gap-2">
          <span className="w-5 border-t-2 border-dashed border-[var(--sl-ink-muted)]" aria-hidden /> Read once
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-5 border-t-2 border-[var(--sl-accent-ink)]" aria-hidden /> Reviewed on days 1, 7 and 22
        </span>
        <span className="text-[var(--sl-ink-muted)]">An illustration of the forgetting curve, not measured data.</span>
      </figcaption>
    </figure>
  )
}
