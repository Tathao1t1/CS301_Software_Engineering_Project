import type { components } from '../api/schema'
import type { Course, CourseTopic } from './courses'

type DueItem = components['schemas']['DueItem']

/** Small builders for the unit tests in this folder: a test names only the fields its rule reads.
 *  Imported by *.test.ts files only, so nothing here reaches the production bundle. */

export function makeTopic(id: string, overrides: Partial<CourseTopic> = {}): CourseTopic {
  return {
    id,
    name: `Topic ${id}`,
    position: 1,
    is_general_review: false,
    slide_item_count: 0,
    started: true,
    has_journey: false,
    ...overrides,
  }
}

export function makeCourse(code: string, topics: CourseTopic[] = [], kind: Course['kind'] = 'course'): Course {
  return {
    id: `course-${code}`,
    university_code: kind === 'word_list' ? 'OPEN' : 'FUV',
    course_code: code,
    name: `Course ${code}`,
    kind,
    topics,
    language: 'en',
    languages: ['en'],
  }
}

/** `count` items waiting in one topic: due reviews, or new cards when `isNew`. */
export function makeDue(count: number, topicId: string | null, isNew = false): DueItem[] {
  return Array.from({ length: count }, (_, i) => ({
    item_id: `${isNew ? 'new' : 'review'}-${topicId}-${i}`,
    format: 'vocabulary',
    question: 'Q',
    topic_id: topicId,
    due_on: '2026-12-01',
    is_new: isNew,
  }))
}
