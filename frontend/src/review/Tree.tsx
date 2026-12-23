import type { Season } from './treeKind'

const TRUNK = '#7a5a43'
/** Where every trunk meets the ground, as a fraction of the drawing's height (y 132 of 150): scale a
 *  planted tree around this point and it stays on the ground. */
export const TREE_FOOT = '50% 88%'

/** Leafy canopies: round, tall and wide, with a lumpy edge. */
const CANOPIES = [
  'M22 80 C8 74 8 52 22 46 C20 30 34 18 50 22 C62 10 82 16 84 34 C96 40 96 62 84 70 C88 84 72 94 60 88 C52 96 36 94 32 86 C24 90 14 86 22 80 Z',
  'M32 92 C22 86 22 66 30 58 C24 44 30 26 42 22 C44 8 62 8 64 22 C76 26 80 44 72 56 C80 66 78 86 68 92 C62 100 40 100 32 92 Z',
  'M14 78 C2 70 6 52 20 50 C22 36 36 30 46 36 C54 24 74 26 78 40 C92 38 100 54 92 64 C100 74 88 88 76 84 C68 94 50 92 44 86 C34 92 18 90 14 78 Z',
]

/** Leaf colours per season and variant: base, shade, light. */
const LEAVES: Record<Exclude<Season, 'winter'>, [string, string, string][]> = {
  // Blossom trees: pink, pale and peach.
  spring: [
    ['#f3b3c9', '#e58fae', '#fbd6e3'],
    ['#f6d3df', '#e9b1c4', '#fdeef3'],
    ['#f7c1a8', '#eba183', '#fcdccc'],
  ],
  summer: [
    ['#4f9a4a', '#3d7f3b', '#78b860'],
    ['#5aa155', '#417f3f', '#86c26b'],
    ['#46904a', '#356f38', '#6fb05e'],
  ],
  autumn: [
    ['#e98a3a', '#c96a26', '#f4b25e'],
    ['#d4553b', '#b04030', '#e8805f'],
    ['#e8b93a', '#c99a22', '#f2d36b'],
  ],
}

/** Blossom or leaf dots scattered on a canopy. */
const DOTS: [number, number][] = [
  [30, 60], [44, 38], [58, 30], [70, 48], [64, 66], [40, 74], [52, 54], [76, 62], [26, 52], [48, 84],
]

function Leafy({ season, variant }: { season: Exclude<Season, 'winter'>; variant: 0 | 1 | 2 }) {
  const [base, shade, light] = LEAVES[season][variant]
  return (
    <>
      <path d={CANOPIES[variant]} fill={base} />
      <circle cx="62" cy="72" r="15" fill={shade} opacity="0.7" />
      <circle cx="42" cy="50" r="11" fill={light} opacity="0.8" />
      {/* The trunk and its branches reach into the leaves. */}
      <path
        d="M45 132 C46 120 47 110 46 100 C42 94 36 90 32 84 L35 82 C40 87 45 91 48 95 C48 88 49 80 49 72 L52 72 C52 80 52 88 53 95 C57 89 62 84 67 80 L69 83 C63 89 57 96 55 104 C54 112 55 122 56 132 Z"
        fill={TRUNK}
      />
      {season !== 'summer' &&
        DOTS.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={season === 'spring' ? 3 : 2.5} fill={season === 'spring' ? '#ffffff' : shade} opacity="0.9" />
        ))}
    </>
  )
}

/** A snowy pine: slim, wide or tall. */
function Pine({ variant }: { variant: 0 | 1 | 2 }) {
  const w = [0.85, 1.15, 0.95][variant]
  const top = [14, 20, 6][variant]
  const x = (dx: number) => 50 + dx * w
  return (
    <>
      <rect x="45" y="104" width="10" height="28" rx="2" fill={TRUNK} />
      <polygon points={`${x(-38)},110 ${x(38)},110 50,${top + 44}`} fill="#24574b" />
      <polygon points={`${x(-30)},84 ${x(30)},84 50,${top + 22}`} fill="#2f6e5f" />
      <polygon points={`${x(-21)},58 ${x(21)},58 50,${top}`} fill="#24574b" />
      <polygon points={`50,${top} ${x(9)},${top + 20} ${x(4)},${top + 17} 50,${top + 22} ${x(-4)},${top + 17} ${x(-9)},${top + 20}`} fill="#ffffff" />
      <polygon points={`50,${top + 24} ${x(13)},${top + 46} ${x(6)},${top + 43} 50,${top + 48} ${x(-6)},${top + 43} ${x(-13)},${top + 46}`} fill="#ffffff" />
      <polygon points={`50,${top + 46} ${x(16)},82 ${x(8)},79 50,85 ${x(-8)},79 ${x(-16)},82`} fill="#ffffff" opacity="0.9" />
    </>
  )
}

/** One tree for the review grove, in the season's style. With `roots` it trails loose roots below
 *  the trunk: a tree that has come away from the ground. `planted` sets it in a mound of soil with
 *  its roots spreading from the trunk: a tree back on its roots. The trunk's foot is TREE_FOOT. */
export function Tree({
  season,
  variant = 0,
  roots = false,
  planted = false,
  className = '',
}: {
  season: Season
  variant?: 0 | 1 | 2
  roots?: boolean
  planted?: boolean
  className?: string
}) {
  return (
    <svg viewBox="0 0 100 150" className={className} aria-hidden="true" overflow="visible">
      {planted && (
        <>
          <ellipse cx="50" cy="133" rx="24" ry="6" fill="var(--sl-grove-soil)" />
          <g stroke={TRUNK} strokeLinecap="round" fill="none">
            <path d="M46 129 C40 133 33 135 25 135" strokeWidth="3.5" />
            <path d="M54 129 C60 133 67 135 75 134" strokeWidth="3.5" />
            <path d="M48 131 C45 135 41 137 36 138" strokeWidth="2.5" />
            <path d="M52 131 C55 135 59 137 64 138" strokeWidth="2.5" />
          </g>
          {/* The trunk flares where it meets its roots. */}
          <path d="M43 132 C45 128 46 124 46 118 L54 118 C54 124 55 128 57 132 Z" fill={TRUNK} />
        </>
      )}
      {season === 'winter' ? <Pine variant={variant} /> : <Leafy season={season} variant={variant} />}
      {roots && (
        <g stroke={TRUNK} strokeWidth="2.5" strokeLinecap="round" fill="none">
          <path d="M48 131 q-8 7 -17 8" />
          <path d="M50 132 q2 9 -3 17" />
          <path d="M52 131 q9 5 15 12" />
          <path d="M47 132 q-2 7 -8 12" />
        </g>
      )}
    </svg>
  )
}

/** Roots left in the ground where a tree stood: shown under a floating tree, waiting for it. */
export function RootBed({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 40" className={className} aria-hidden="true">
      <ellipse cx="50" cy="8" rx="20" ry="5" fill="var(--sl-grove-soil)" />
      <g stroke={`var(--sl-grove-root, ${TRUNK})`} strokeWidth="2.5" strokeLinecap="round" fill="none" opacity="0.8">
        <path d="M50 9 q-10 8 -22 10" />
        <path d="M50 9 q1 12 -4 22" />
        <path d="M50 9 q11 7 20 14" />
      </g>
    </svg>
  )
}

/** The session's tree: hangs above the ground while cards are left and comes down as they are
 *  answered; `progress` is the share done, 0 to 1. */
export function LandingTree({
  progress,
  season,
  variant = 0,
  className = '',
}: {
  progress: number
  season: Season
  variant?: 0 | 1 | 2
  className?: string
}) {
  const lift = Math.round((1 - Math.min(1, Math.max(0, progress))) * 14)
  return (
    <span className={`grove-${season} relative inline-block w-10 h-10 ${className}`} aria-hidden="true">
      <span className="absolute inset-x-0 bottom-0 h-1.5 rounded-full bg-[var(--sl-grove-ground)]" />
      <span className="absolute inset-x-1 bottom-1 transition-transform duration-500" style={{ transform: `translateY(-${lift}px)` }}>
        <Tree season={season} variant={variant} roots={lift > 0} className="w-full h-auto" />
      </span>
    </span>
  )
}
