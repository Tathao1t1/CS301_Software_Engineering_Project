import type { components } from '../api/schema'
import { placesByTopic } from './courses'
import type { Course } from './courses'
import { formatWhen } from './dates'

type DueItem = components['schemas']['DueItem']
type Upcoming = components['schemas']['UpcomingReviews']

export type NotificationTone = 'due' | 'learn' | 'upcoming' | 'quiet'
export type NotificationAction = 'review' | 'learn' | 'courses'

/** One line in the Notifications panel and the bell: what is due now, then the next review days. */
export type Notice = { id: string; tone: NotificationTone; title: string; detail: string; action?: NotificationAction }

/** "HSK1 · 12, CS203 · 3": the courses behind a count, biggest first. */
function byCourse(entries: { topic_id: string | null; count: number }[], courses: Course[]): string {
  const places = placesByTopic(courses)
  const totals = new Map<string, number>()
  for (const { topic_id, count } of entries) {
    const code = (topic_id && places.get(topic_id)?.course.course_code) || 'other courses'
    totals.set(code, (totals.get(code) ?? 0) + count)
  }
  return [...totals]
    .sort((a, b) => b[1] - a[1])
    .map(([code, count]) => `${code} · ${count}`)
    .join(', ')
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Notifications about the schedule only (never other learners, D4): reviews due today, new cards
 *  waiting to be learned (never counted as due, D69), then up to `days` future review days. */
export function buildNotices(due: DueItem[], upcoming: Upcoming[], courses: Course[], days = 3): Notice[] {
  const notices: Notice[] = []
  const reviews = due.filter((item) => !item.is_new)
  const toLearn = due.filter((item) => item.is_new)
  const counted = (items: DueItem[]) => items.map((item) => ({ topic_id: item.topic_id, count: 1 }))

  if (reviews.length > 0) {
    notices.push({
      id: 'due',
      tone: 'due',
      title: `${plural(reviews.length, 'review', 'reviews')} due today`,
      detail: byCourse(counted(reviews), courses),
      action: 'review',
    })
  }
  if (toLearn.length > 0) {
    notices.push({
      id: 'learn',
      tone: 'learn',
      title: `${plural(toLearn.length, 'new card', 'new cards')} to learn`,
      detail: byCourse(counted(toLearn), courses),
      action: 'learn',
    })
  }

  const byDay = new Map<string, Upcoming[]>()
  for (const entry of upcoming) byDay.set(entry.due_on, [...(byDay.get(entry.due_on) ?? []), entry])
  for (const [index, [day, entries]] of [...byDay].slice(0, days).entries()) {
    const total = entries.reduce((sum, e) => sum + e.count, 0)
    notices.push({
      id: `day-${day}`,
      tone: 'upcoming',
      title: `${index === 0 ? 'Next review' : 'Reviews'} ${formatWhen(day)} · ${plural(total, 'card', 'cards')}`,
      detail: byCourse(entries, courses),
    })
  }

  if (notices.length === 0) {
    notices.push({
      id: 'quiet',
      tone: 'quiet',
      title: 'No reviews scheduled yet',
      detail: 'Learn a topic and its cards come back here on the day they are due.',
      action: 'courses',
    })
  }
  return notices
}

/** How many notices need the learner today: shown as the bell's badge. */
export function urgentCount(notices: Notice[]): number {
  return notices.filter((n) => n.tone === 'due' || n.tone === 'learn').length
}
