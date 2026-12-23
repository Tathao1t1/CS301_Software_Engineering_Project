import type { components } from '../api/schema'
import { placesByTopic } from './courses'
import type { Course } from './courses'
import { diffDays, todayVN } from './dates'

type DueItem = components['schemas']['DueItem']
type Upcoming = components['schemas']['UpcomingReviews']

/** Days shown one by one in the Review tab's strip, today included. */
export const PLAN_DAYS = 14
/** After the strip, reviews are counted per week up to this many days ahead, then per month. */
const WEEKLY_UNTIL = 56
/** Rough minutes per review card, as in today's session (lib/today.ts). */
const MINUTES_PER_REVIEW = 1 / 3
/** The first day of FUV's finals (CLAUDE.md, Scope): marked on the strip while it is ahead. */
export const FINALS_START = '2026-12-21'

/** One topic's reviews on one day, with its course for the label and colour. */
export type PlanTopic = {
  topicId: string | null
  courseId: string | null
  courseCode: string
  topicName: string
  count: number
  /** Of `count`, cards due on an earlier day and not yet reviewed (today only). */
  overdue: number
}

export type PlanDay = {
  date: string
  isToday: boolean
  total: number
  /** Of `total`, cards carried over from earlier days (today only). */
  overdue: number
  minutes: number
  /** Biggest first. */
  topics: PlanTopic[]
  /** Totals per course, for the bar's coloured parts; biggest first. */
  courses: { courseId: string | null; count: number; overdue: number }[]
}

export type PlanLater = { label: string; count: number }

export type ReviewPlan = {
  days: PlanDay[]
  /** Reviews after the strip: per week, then per month. */
  later: PlanLater[]
  laterTotal: number
  /** The biggest day in the strip, to scale the bars. */
  busiest: number
  /** Index in `days` of the finals' first day, or null when it is not in the strip. */
  finalsIndex: number | null
}

/** Minutes a number of reviews takes: at least 1 when there is any. */
export function reviewMinutes(count: number): number {
  return count === 0 ? 0 : Math.max(1, Math.round(count * MINUTES_PER_REVIEW))
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

const utc = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

/** "Week of 4 Jan": weeks start on Monday, or on `from` (the first day after the strip) when the
 *  strip already shows the start of that week. */
function weekLabel(date: string, from: string): { key: string; label: string } {
  const day = utc(date).getUTCDay()
  const monday = addDays(date, -((day + 6) % 7))
  const start = monday < from ? from : monday
  const label = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(utc(start))
  return { key: `w-${monday}`, label: `Week of ${label}` }
}

/** "January 2027". */
function monthLabel(date: string): { key: string; label: string } {
  const label = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(utc(date))
  return { key: `m-${date.slice(0, 7)}`, label }
}

/** The Review tab's plan (own schedule only, D4): today's due reviews, the next days one by one,
 *  then later reviews per week and per month. New cards are learned, never due, so they are left
 *  out (D69). */
export function reviewPlan(
  due: DueItem[],
  upcoming: Upcoming[],
  courses: Course[],
  {
    today = todayVN(),
    days = PLAN_DAYS,
    courseId = null,
  }: {
    today?: string
    days?: number
    /** Only this course's reviews; null for all courses. */
    courseId?: string | null
  } = {},
): ReviewPlan {
  const places = placesByTopic(courses)
  const counts = new Map<string, Map<string | null, number>>()
  const overdueByTopic = new Map<string | null, number>()
  const wanted = (topicId: string | null) =>
    courseId === null || (topicId !== null && places.get(topicId)?.course.id === courseId)
  const add = (date: string, topicId: string | null, count: number) => {
    if (!wanted(topicId)) return
    const day = counts.get(date) ?? new Map<string | null, number>()
    day.set(topicId, (day.get(topicId) ?? 0) + count)
    counts.set(date, day)
  }
  for (const item of due) {
    if (item.is_new) continue
    add(today, item.topic_id, 1)
    if (wanted(item.topic_id) && diffDays(item.due_on, today) < 0) {
      overdueByTopic.set(item.topic_id, (overdueByTopic.get(item.topic_id) ?? 0) + 1)
    }
  }
  for (const entry of upcoming) if (diffDays(entry.due_on, today) > 0) add(entry.due_on, entry.topic_id, entry.count)

  const planDays: PlanDay[] = []
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i)
    const topics: PlanTopic[] = [...(counts.get(date) ?? new Map<string | null, number>())]
      .map(([topicId, count]) => {
        const place = topicId ? places.get(topicId) : undefined
        return {
          topicId,
          courseId: place?.course.id ?? null,
          courseCode: place?.course.course_code ?? 'Other',
          topicName: place?.topic.name ?? 'Unknown topic',
          count,
          overdue: i === 0 ? (overdueByTopic.get(topicId) ?? 0) : 0,
        }
      })
      .sort((a, b) => b.count - a.count || a.courseCode.localeCompare(b.courseCode))
    const byCourse = new Map<string | null, { courseId: string | null; count: number; overdue: number }>()
    for (const t of topics) {
      const entry = byCourse.get(t.courseId) ?? { courseId: t.courseId, count: 0, overdue: 0 }
      entry.count += t.count
      entry.overdue += t.overdue
      byCourse.set(t.courseId, entry)
    }
    const total = topics.reduce((sum, t) => sum + t.count, 0)
    planDays.push({
      date,
      isToday: i === 0,
      total,
      overdue: topics.reduce((sum, t) => sum + t.overdue, 0),
      minutes: reviewMinutes(total),
      topics,
      courses: [...byCourse.values()].sort((a, b) => b.count - a.count),
    })
  }

  const later = new Map<string, PlanLater>()
  let laterTotal = 0
  for (const [date, topics] of [...counts].sort(([a], [b]) => a.localeCompare(b))) {
    const ahead = diffDays(date, today)
    if (ahead < days) continue
    const count = [...topics.values()].reduce((sum, n) => sum + n, 0)
    const { key, label } = ahead < WEEKLY_UNTIL ? weekLabel(date, addDays(today, days)) : monthLabel(date)
    const bucket = later.get(key) ?? { label, count: 0 }
    bucket.count += count
    later.set(key, bucket)
    laterTotal += count
  }

  const finalsAhead = diffDays(FINALS_START, today)
  return {
    days: planDays,
    later: [...later.values()],
    laterTotal,
    busiest: Math.max(0, ...planDays.map((d) => d.total)),
    finalsIndex: finalsAhead >= 0 && finalsAhead < days ? finalsAhead : null,
  }
}

/** The first day after today with reviews, or null. */
export function nextReviewDay(plan: ReviewPlan): PlanDay | null {
  return plan.days.find((d) => !d.isToday && d.total > 0) ?? null
}

/** What is left to review before finals start, today included: shown while finals are in the
 *  strip and at least a day away. */
export type BeforeFinals = { cards: number; minutes: number; days: number; busyDays: number }

export function beforeFinals(plan: ReviewPlan): BeforeFinals | null {
  if (plan.finalsIndex === null || plan.finalsIndex === 0) return null
  const days = plan.days.slice(0, plan.finalsIndex)
  const cards = days.reduce((sum, d) => sum + d.total, 0)
  return { cards, minutes: reviewMinutes(cards), days: days.length, busyDays: days.filter((d) => d.total > 0).length }
}
