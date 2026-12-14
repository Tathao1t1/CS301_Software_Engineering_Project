import type { components } from '../api/schema'
import { placeLabel, placesByTopic } from './courses'
import type { Course } from './courses'

type DueItem = components['schemas']['DueItem']

/** Reviews in one session started from Home: short enough to finish, the rest stay due. */
export const SESSION_REVIEWS = 20
/** Rough minutes per review card, and per learn stop (D73: five-minute stops). */
const MINUTES_PER_REVIEW = 1 / 3
const MINUTES_PER_STOP = 5

export type TodayPlan = {
  /** Reviews in this session (at most SESSION_REVIEWS) and all reviews due today. */
  reviews: number
  reviewsDue: number
  /** The topic whose next stop comes after the reviews, oldest new card first; null if none. */
  learnTopicId: string | null
  learnLabel: string | null
  minutes: number
}

/** Today's session (D78): due reviews first, oldest first, then one stop of new cards. */
export function todayPlan(due: DueItem[], courses: Course[]): TodayPlan {
  const reviewsDue = due.filter((d) => !d.is_new).length
  const reviews = Math.min(reviewsDue, SESSION_REVIEWS)
  const learnTopicId = due.find((d) => d.is_new && d.topic_id)?.topic_id ?? null
  const learnLabel = learnTopicId ? placeLabel(placesByTopic(courses).get(learnTopicId)) : null
  const minutes = Math.max(1, Math.round(reviews * MINUTES_PER_REVIEW + (learnTopicId ? MINUTES_PER_STOP : 0)))
  return { reviews, reviewsDue, learnTopicId, learnLabel, minutes }
}
