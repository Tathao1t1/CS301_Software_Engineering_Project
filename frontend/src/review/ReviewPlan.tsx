import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { CheckCircle2, Sparkles } from 'lucide-react'
import type { components } from '../api/schema'
import { btnPrimary, btnSecondary, card, pageTitle } from '../components/ui'
import type { Course } from '../lib/courses'
import { formatWhen } from '../lib/dates'
import { beforeFinals, FINALS_START, nextReviewDay, reviewMinutes, reviewPlan } from '../lib/reviewPlan'
import type { PlanDay } from '../lib/reviewPlan'

type DueItem = components['schemas']['DueItem']
type Upcoming = components['schemas']['UpcomingReviews']

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const utc = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
const weekday = (date: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short' }).format(utc(date))
const shortDate = (date: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(utc(date))
const longDate = (date: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(utc(date))

/** The Review tab when no session is running: today's reviews (or "all caught up"), then one card
 *  with the next two weeks as bars, the chosen day's topics and later reviews. One colour only:
 *  course colours read as a score next to the memory levels. Own schedule only, counts only (D4);
 *  new cards are learned, never due (D69). */
export function ReviewPlan({
  due,
  upcoming,
  courses,
  newCount,
  onReviewAll,
  onLearnNew,
  onExitHome,
  todayGroups,
  caughtUpScene,
}: {
  due: DueItem[]
  upcoming: Upcoming[]
  courses: Course[]
  newCount: number
  onReviewAll: () => void
  onLearnNew?: () => void
  onExitHome: () => void
  /** Today's due reviews by topic, each starting its own session. */
  todayGroups: ReactNode
  /** The learner's rooted trees, shown above "All caught up". */
  caughtUpScene?: ReactNode
}) {
  // `full` drives Today and the course buttons; `plan` is what the card shows, all courses or one.
  const full = useMemo(() => reviewPlan(due, upcoming, courses), [due, upcoming, courses])
  const [onlyCourse, setOnlyCourse] = useState<string | null>(null)
  const plan = useMemo(
    () => (onlyCourse ? reviewPlan(due, upcoming, courses, { courseId: onlyCourse }) : full),
    [due, upcoming, courses, onlyCourse, full],
  )
  const dueToday = full.days[0].total
  const overdueToday = full.days[0].overdue
  const next = nextReviewDay(full)
  const [selected, setSelected] = useState(() => (dueToday > 0 ? 0 : Math.max(0, full.days.indexOf(next as PlanDay))))
  const day = plan.days[selected]
  const shownCourses = courses.filter((c) => full.days.some((d) => d.courses.some((x) => x.courseId === c.id)))
  const nothingScheduled = full.busiest === 0 && full.laterTotal === 0
  const finals = beforeFinals(plan)

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <h1 className={pageTitle}>Review</h1>

      {dueToday > 0 ? (
        <section className="space-y-3" aria-labelledby="plan-today">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 id="plan-today" className="font-display text-xl sm:text-2xl font-bold text-[var(--sl-ink)]">
                {plural(dueToday, 'review', 'reviews')} due today
              </h2>
              <p className="mt-0.5 text-sm text-[var(--sl-ink-secondary)]">
                About {reviewMinutes(dueToday)} min
                {overdueToday > 0 && ` · ${overdueToday} from earlier days`}
              </p>
            </div>
            <button type="button" onClick={onReviewAll} className={`${btnPrimary} min-h-[48px] shrink-0`}>
              Review all
            </button>
          </div>
          {todayGroups}
        </section>
      ) : (
        <section className={`${card} overflow-hidden`} aria-labelledby="plan-today">
          {caughtUpScene}
          <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4">
          <CheckCircle2 className="w-7 h-7 text-[var(--sl-correct-ink)] shrink-0" />
          <div className="flex-1 min-w-0">
            <h2 id="plan-today" className="font-display text-lg font-semibold text-[var(--sl-ink)]">
              All caught up
            </h2>
            {caughtUpScene && (
              <p className="text-sm text-[var(--sl-ink)]">Every tree is back on its roots.</p>
            )}
            <p className="text-sm text-[var(--sl-ink-secondary)]">
              {next
                ? `Next review ${formatWhen(next.date)}: ${plural(next.total, 'card', 'cards')}, about ${next.minutes} min.`
                : full.laterTotal > 0
                  ? 'Your next reviews are more than two weeks away.'
                  : 'Learn a topic and its cards come back here when they are due.'}
            </p>
          </div>
          {newCount > 0 && onLearnNew ? (
            <button type="button" onClick={onLearnNew} className={`${btnSecondary} shrink-0 inline-flex items-center gap-2`}>
              <Sparkles className="w-4 h-4" />
              Learn something new
            </button>
          ) : (
            <button type="button" onClick={onExitHome} className={`${btnSecondary} shrink-0`}>
              Back to Home
            </button>
          )}
          </div>
        </section>
      )}

      {!nothingScheduled && (
        <section className={`${card} p-5 sm:p-6 space-y-5`} aria-labelledby="plan-days">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="plan-days" className="font-display text-lg font-semibold text-[var(--sl-ink)]">
                Next {plan.days.length} days
              </h2>
              {finals && (
                <p className="text-sm text-[var(--sl-ink-secondary)]">
                  {finals.cards > 0
                    ? `${plural(finals.cards, 'card', 'cards')} before finals (${shortDate(FINALS_START)}), about ${finals.minutes} min`
                    : `Nothing left before finals (${shortDate(FINALS_START)})`}
                </p>
              )}
            </div>
            {shownCourses.length > 1 && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Show one course">
                {[{ id: null, label: 'All' }, ...shownCourses.map((c) => ({ id: c.id, label: c.course_code }))].map((option) => (
                  <button
                    key={option.label}
                    type="button"
                    onClick={() => setOnlyCourse(option.id)}
                    aria-pressed={onlyCourse === option.id}
                    className={`min-h-[32px] px-3 rounded-full text-xs font-medium transition-colors ${
                      onlyCourse === option.id
                        ? 'bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)]'
                        : 'text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)]'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="overflow-x-auto -mx-1 px-1">
            <div
              className="grid gap-1 min-w-[34rem]"
              style={{ gridTemplateColumns: `repeat(${plan.days.length}, minmax(0, 1fr))` }}
              role="group"
              aria-label="Reviews per day"
            >
              {plan.days.map((d, i) => {
                const finalsDay = i === plan.finalsIndex
                const isSelected = i === selected
                return (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => setSelected(i)}
                    aria-pressed={isSelected}
                    aria-label={`${d.isToday ? 'Today' : longDate(d.date)}: ${d.total === 0 ? 'no reviews' : plural(d.total, 'review', 'reviews')}${finalsDay ? ', finals start' : ''}`}
                    className={`relative flex flex-col items-center gap-1 rounded-xl pt-5 pb-2 transition-colors ${
                      isSelected ? 'bg-[var(--sl-accent-soft)]' : 'hover:bg-[var(--sl-surface-subtle)]'
                    } ${finalsDay ? 'border-l border-dashed border-[var(--sl-ink-muted)] rounded-l-none' : ''}`}
                  >
                    {finalsDay && (
                      <span className="absolute top-0.5 left-1 text-[10px] font-medium text-[var(--sl-ink-muted)]">Finals</span>
                    )}
                    <span className="h-28 w-full flex flex-col items-center justify-end gap-1">
                      {d.total > 0 ? (
                        <>
                          <span className="text-xs font-semibold tabular-nums text-[var(--sl-ink)]">{d.total}</span>
                          <span
                            className="w-3/5 max-w-7 flex flex-col-reverse rounded-md overflow-hidden"
                            style={{ height: `${Math.max(6, (d.total / plan.busiest) * 88)}px` }}
                          >
                            <span className="bg-[var(--sl-tone-blue)]" style={{ flexGrow: d.total - d.overdue }} />
                            {/* Carried over from earlier days: lighter (today only). */}
                            {d.overdue > 0 && <span className="bg-[var(--sl-tone-blue)] opacity-40" style={{ flexGrow: d.overdue }} />}
                          </span>
                        </>
                      ) : (
                        <span className="w-1 h-1 rounded-full bg-[var(--sl-border)]" aria-hidden="true" />
                      )}
                    </span>
                    <span className={`text-xs ${d.isToday ? 'font-semibold text-[var(--sl-ink)]' : 'text-[var(--sl-ink-secondary)]'}`}>
                      {d.isToday ? 'Today' : weekday(d.date)}
                    </span>
                    <span className="text-[11px] tabular-nums text-[var(--sl-ink-muted)]">{utc(d.date).getUTCDate()}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="border-t border-[var(--sl-border)] pt-4" aria-live="polite">
            <p className="text-sm font-semibold text-[var(--sl-ink)]">
              {day.isToday ? 'Today' : longDate(day.date)}
              {day.total > 0 && (
                <span className="font-normal text-[var(--sl-ink-secondary)]"> · about {day.minutes} min</span>
              )}
            </p>
            {day.total > 0 ? (
              <ul className="mt-2">
                {day.topics.map((t) => (
                  <li key={t.topicId ?? 'other'} className="py-1.5 flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate text-[var(--sl-ink)]">
                      <span className="text-[var(--sl-ink-muted)]">{t.courseCode} · </span>
                      {t.topicName}
                    </span>
                    <span className="tabular-nums text-[var(--sl-ink-secondary)]">{t.count}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">No reviews.</p>
            )}
          </div>

          {plan.laterTotal > 0 && (
            <p className="border-t border-[var(--sl-border)] pt-4 text-sm text-[var(--sl-ink-secondary)]">
              <span className="font-semibold text-[var(--sl-ink)]">Later</span>
              {plan.later.map((l) => (
                <span key={l.label}>
                  {' · '}
                  {l.label}: <span className="tabular-nums">{l.count}</span>
                </span>
              ))}
            </p>
          )}
        </section>
      )}
    </div>
  )
}
