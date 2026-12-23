import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import type { components } from '../api/schema'
import type { Course } from '../lib/courses'
import { Mascot } from '../components/Mascot'
import { diffDays, todayVN } from '../lib/dates'
import { RootBed, Tree, TREE_FOOT } from './Tree'
import { seasonOf, treeVariant } from './treeKind'
import type { Season } from './treeKind'

type DueItem = components['schemas']['DueItem']
type LevelCount = components['schemas']['MemoryLevelCount']

/** One topic's due reviews, as the Review tab groups them. */
export type GroveGroup = { id: string; title: string; subtitle: string; items: DueItem[] }

/** How far a tree floats above its roots: due today just clear of the ground, higher for every day
 *  it has waited, up to a week. */
const BASE_LIFT = 34
const LIFT_PER_DAY = 10
const MAX_DAYS = 7
/** Within this many pixels of its roots a dragged tree takes root. */
const SNAP = 10
/** A press that moves less than this is a tap. */
const TAP = 5

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Days the topic's oldest due card has waited (0 when due today). */
function daysWaiting(items: DueItem[]): number {
  return Math.max(0, ...items.map((item) => -diffDays(item.due_on)))
}

/** Tree size from the topic's average memory level (1–6, display only, D76): a sapling for cards
 *  just learned, a full tree for ones known well. Not a colour, so it does not read as a score. */
function treeScale(topicId: string, levels: LevelCount[]): number {
  const mine = levels.filter((l) => l.topic_id === topicId)
  const cards = mine.reduce((sum, l) => sum + l.count, 0)
  if (cards === 0) return 0.8
  const average = mine.reduce((sum, l) => sum + l.level * l.count, 0) / cards
  return 0.75 + ((Math.min(6, average) - 1) / 5) * 0.35
}

/** Today's reviews as a grove (the learner's own idea): each topic with cards due is a tree that has
 *  come away from its roots, floating higher the longer its cards have waited. Dragging a tree back
 *  down to its roots, tapping it or pressing Enter opens a review of that topic; the tree is
 *  planted again by answering, not by the drag (D49: only a review moves the schedule). */
export function Grove({
  groups,
  levels,
  onStart,
  season = seasonOf(todayVN()),
}: {
  groups: GroveGroup[]
  levels: LevelCount[]
  onStart: (items: DueItem[]) => void
  /** Drawn from today's date unless given. */
  season?: Season
}) {
  // The longest-waiting topics first.
  const trees = [...groups].sort((a, b) => daysWaiting(b.items) - daysWaiting(a.items))
  return (
    <div className={`grove-${season} rounded-2xl border border-[var(--sl-border)] overflow-hidden`}>
      <div className="overflow-x-auto bg-gradient-to-b from-[var(--sl-grove-sky)] to-[var(--sl-surface)]">
        <div className="relative min-w-max overflow-hidden">
        <SeasonSky season={season} />
        {/* One ground under the whole grove, with a soft rolling edge. */}
        <svg className="absolute inset-x-0 bottom-0 w-full h-[84px]" viewBox="0 0 400 84" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 18 C 60 4, 120 4, 200 14 S 330 26, 400 10 L 400 84 L 0 84 Z" fill="var(--sl-grove-ground)" />
        </svg>
        <ul className="relative flex justify-center gap-4 px-6 pt-2" aria-label="Topics to review: drag a tree to its roots, or press it">
          {trees.map((group, i) => (
            <TreeSlot
              key={group.id}
              group={group}
              index={i}
              days={daysWaiting(group.items)}
              scale={treeScale(group.id, levels)}
              season={season}
              onStart={() => onStart(group.items)}
            />
          ))}
        </ul>
        {/* The app's snowman keeps the grove company in winter. */}
        {season === 'winter' && <Mascot className="absolute right-4 bottom-12 w-24 sm:w-28" />}
        </div>
      </div>
      <p className="px-4 py-2.5 text-xs text-[var(--sl-ink-muted)] bg-[var(--sl-surface)] border-t border-[var(--sl-border)]">
        Drag a tree down to its roots, or tap it, to review that topic. It takes root again as you answer.
      </p>
    </div>
  )
}

function TreeSlot({
  group,
  index,
  days,
  scale,
  season,
  onStart,
}: {
  group: GroveGroup
  index: number
  days: number
  scale: number
  season: Season
  onStart: () => void
}) {
  const lift = BASE_LIFT + Math.min(days, MAX_DAYS) * LIFT_PER_DAY
  const tilt = Math.min(days, MAX_DAYS) * 1.2 * (index % 2 === 0 ? 1 : -1)
  const [pull, setPull] = useState(0) // pixels dragged down, 0 to lift
  const [dragging, setDragging] = useState(false)
  const [landing, setLanding] = useState(false)
  const start = useRef<{ y: number; moved: number } | null>(null)

  function land() {
    if (landing) return
    setLanding(true)
    setPull(lift)
    window.setTimeout(onStart, 350)
  }

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (landing) return
    event.currentTarget.setPointerCapture(event.pointerId)
    start.current = { y: event.clientY, moved: 0 }
    setDragging(true)
  }

  function onPointerMove(event: PointerEvent<HTMLButtonElement>) {
    if (!start.current || landing) return
    const dy = event.clientY - start.current.y
    start.current.moved = Math.max(start.current.moved, Math.abs(dy))
    const next = Math.min(lift, Math.max(0, dy))
    setPull(next)
    if (lift - next <= SNAP) land()
  }

  function onPointerUp() {
    const press = start.current
    start.current = null
    setDragging(false)
    if (landing) return
    if (press && press.moved < TAP) land()
    else setPull(0) // let go too early: the tree drifts back up
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      land()
    }
  }

  const count = group.items.length
  const waited = days === 0 ? 'due today' : `waiting ${plural(days, 'day', 'days')}`
  return (
    <li className="w-36 shrink-0">
      <div className="relative w-full h-80">
        {/* The roots the tree left behind, in the ground. */}
        <RootBed className="absolute left-1/2 -translate-x-1/2 bottom-[52px] w-16" />
        <button
          type="button"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
          aria-label={`${group.title}, ${group.subtitle}: ${plural(count, 'card', 'cards')} ${waited}. Review this topic.`}
          className={`absolute left-1/2 bottom-[60px] w-24 -ml-12 touch-none select-none rounded-xl focus-visible:outline-2 focus-visible:outline-[var(--sl-accent)] ${
            dragging ? 'cursor-grabbing' : 'cursor-grab'
          } ${dragging ? '' : 'transition-transform duration-300 ease-out'}`}
          style={{ transform: `translateY(-${lift - pull}px)` }}
        >
          <span
            className={`block origin-bottom ${landing || dragging ? '' : 'sl-sway'}`}
            style={{ transform: `rotate(${landing ? 0 : tilt}deg) scale(${scale})`, animationDelay: `${-index * 0.9}s` }}
          >
            <Tree season={season} variant={treeVariant(group.id)} roots={!landing} className="w-full h-auto" />
          </span>
        </button>
        <div className="absolute inset-x-0 bottom-2 text-center">
          <p className="text-sm font-medium text-[var(--sl-ink)] truncate" title={`${group.subtitle.split(' · ')[0]} · ${group.title}`}>
            {group.title}
          </p>
          <p className="text-xs text-[var(--sl-ink-secondary)] truncate">
            {plural(count, 'card', 'cards')} · {waited}
          </p>
        </div>
      </div>
    </li>
  )
}

/** Trees shown at most when all are rooted: the topics with the most reviewed cards. */
const MAX_TENDED = 7

/** The grove once nothing is due: every topic the learner has reviewed is a tree back down on its
 *  roots, the end of the due grove's story. The trees settle onto their roots as the card appears
 *  and then stand still (no sway: swaying read as blowing away), sized by memory level, with a
 *  little sparkle of care. Topics of courses the
 *  learner left are not shown (D90). Null before anything has been reviewed. */
export function TendedGrove({
  levels,
  courses,
  season = seasonOf(todayVN()),
}: {
  levels: LevelCount[]
  courses: Course[]
  season?: Season
}) {
  const topics = new Map(
    courses.flatMap((c) => c.topics.map((t) => [t.id, { name: t.name, course: c.course_code }] as const)),
  )
  const cards = new Map<string, number>()
  for (const l of levels) if (l.topic_id && topics.has(l.topic_id)) cards.set(l.topic_id, (cards.get(l.topic_id) ?? 0) + l.count)
  const trees = [...cards].sort((a, b) => b[1] - a[1]).slice(0, MAX_TENDED)
  if (!trees.length) return null
  return (
    <div className={`grove-${season} relative overflow-hidden bg-gradient-to-b from-[var(--sl-grove-sky)] to-[var(--sl-surface)]`}>
      <SeasonSky season={season} />
      <svg className="absolute inset-x-0 bottom-0 w-full h-[84px]" viewBox="0 0 400 84" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 18 C 60 4, 120 4, 200 14 S 330 26, 400 10 L 400 84 L 0 84 Z" fill="var(--sl-grove-ground)" />
      </svg>
      <ul className="relative flex justify-center-safe gap-1 sm:gap-3 px-4 sm:pr-36 overflow-x-auto" aria-label="Your topics, every tree back on its roots">
        {trees.map(([id, count], i) => {
          const topic = topics.get(id)!
          return (
            <li key={id} className="relative w-28 shrink-0 h-64" title={`${topic.course} · ${topic.name}: ${plural(count, 'card', 'cards')}`}>
              {/* Back on its roots: the trunk grows into them, and the tree stands still. Scaled about
                  its foot, so big and small trees alike stand on the ground. */}
              <span className="absolute left-1/2 bottom-[48px] w-24 -ml-12 sl-land" style={{ animationDelay: `${i * 0.12}s` }}>
                <span className="block" style={{ transform: `scale(${treeScale(id, levels)})`, transformOrigin: TREE_FOOT }}>
                  <Tree season={season} variant={treeVariant(id)} planted className="w-full h-auto" />
                </span>
              </span>
              <Sparkle className="absolute left-[18%] top-6 sl-twinkle" delay={i * 0.7} />
              <Sparkle className="absolute right-[16%] top-14 sl-twinkle" delay={i * 0.7 + 1.3} />
              <p className="absolute inset-x-0 bottom-2 text-center text-xs font-medium text-[var(--sl-ink)] truncate px-1">
                {topic.name}
              </p>
            </li>
          )
        })}
      </ul>
      {/* Beside the trees on a laptop; on a phone the trees scroll and he would cover them. */}
      {season === 'winter' && <Mascot className="absolute right-3 bottom-6 w-24 hidden sm:block" />}
    </div>
  )
}

/** A small four-point star: the tree is well looked after. */
function Sparkle({ className = '', delay }: { className?: string; delay: number }) {
  return (
    <svg viewBox="0 0 20 20" className={`w-3.5 h-3.5 ${className}`} style={{ animationDelay: `${-delay}s` }} aria-hidden="true">
      <path d="M10 0 C11 7 13 9 20 10 C13 11 11 13 10 20 C9 13 7 11 0 10 C7 9 9 7 10 0 Z" fill="#f5c84b" />
    </svg>
  )
}

/** Where each drifting piece starts (% across), its delay and its fall time in seconds. */
const DRIFT: [number, number, number][] = [
  [6, 0, 9], [18, 3.5, 11], [31, 1.2, 8], [44, 6, 10], [57, 2.4, 12], [69, 4.8, 9], [81, 0.6, 11], [93, 7, 10],
]

/** The season's sky: drifting snow, blossom petals or leaves, and a sun in summer. */
function SeasonSky({ season }: { season: Season }) {
  if (season === 'summer') {
    return <span className="absolute top-4 right-8 w-12 h-12 rounded-full bg-[#ffd76a] shadow-[0_0_40px_12px_rgba(255,215,106,0.45)]" aria-hidden="true" />
  }
  const piece = {
    winter: 'w-2 h-2 rounded-full bg-white ring-1 ring-[#b9cde6]/60',
    spring: 'w-2.5 h-1.5 rounded-[60%_0] bg-[#f3b3c9]',
    autumn: 'w-3 h-2 rounded-[70%_0] bg-[#e98a3a]',
  }[season]
  return (
    <span className="absolute inset-0 pointer-events-none" aria-hidden="true">
      {DRIFT.map(([left, delay, duration], i) => (
        <span
          key={i}
          className={`sl-fall absolute top-0 ${piece} ${season === 'autumn' && i % 3 === 1 ? '!bg-[#d4553b]' : ''} ${season === 'autumn' && i % 3 === 2 ? '!bg-[#e8b93a]' : ''}`}
          style={{ left: `${left}%`, animationDelay: `-${delay}s`, animationDuration: `${duration}s` }}
        />
      ))}
    </span>
  )
}
