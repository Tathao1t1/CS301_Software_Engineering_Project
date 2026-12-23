import { describe, expect, it } from 'vitest'
import { beforeFinals, nextReviewDay, reviewMinutes, reviewPlan } from './reviewPlan'
import { makeCourse, makeDue, makeTopic } from './testFixtures'

const courses = [makeCourse('CS203', [makeTopic('cs')]), makeCourse('HSK1', [makeTopic('hsk')], 'word_list')]
const TODAY = '2026-12-15'

describe('reviewPlan: the Review tab schedule', () => {
  it('puts due reviews on today and leaves new cards out', () => {
    const plan = reviewPlan([...makeDue(3, 'cs'), ...makeDue(5, 'hsk', true)], [], courses, { today: TODAY })

    expect(plan.days).toHaveLength(14)
    expect(plan.days[0]).toMatchObject({ date: TODAY, isToday: true, total: 3, minutes: 1 })
    expect(plan.days[0].topics).toEqual([
      { topicId: 'cs', courseId: 'course-CS203', courseCode: 'CS203', topicName: 'Topic cs', count: 3, overdue: 3 },
    ])
  })

  it('counts future days per topic and course, biggest first', () => {
    const upcoming = [
      { due_on: '2026-12-16', topic_id: 'cs', count: 4 },
      { due_on: '2026-12-16', topic_id: 'hsk', count: 26 },
    ]

    const day = reviewPlan([], upcoming, courses, { today: TODAY }).days[1]

    expect(day).toMatchObject({ date: '2026-12-16', total: 30, minutes: 10 })
    expect(day.topics.map((t) => t.courseCode)).toEqual(['HSK1', 'CS203'])
    expect(day.courses).toEqual([
      { courseId: 'course-HSK1', count: 26, overdue: 0 },
      { courseId: 'course-CS203', count: 4, overdue: 0 },
    ])
  })

  it('groups reviews after the strip per week, then per month', () => {
    const upcoming = [
      { due_on: '2026-12-29', topic_id: 'cs', count: 2 }, // day 14: first day after the strip
      { due_on: '2026-12-31', topic_id: 'hsk', count: 3 }, // same week (Monday 28 Dec)
      { due_on: '2027-01-05', topic_id: 'cs', count: 1 },
      { due_on: '2027-03-02', topic_id: 'cs', count: 7 }, // past eight weeks: per month
    ]

    const plan = reviewPlan([], upcoming, courses, { today: TODAY })

    expect(plan.later).toEqual([
      { label: 'Week of 29 Dec', count: 5 }, // the strip already shows Monday 28 Dec
      { label: 'Week of 4 Jan', count: 1 },
      { label: 'March 2027', count: 7 },
    ])
    expect(plan.laterTotal).toBe(13)
    expect(plan.days.every((d) => d.total === 0)).toBe(true)
  })

  it('marks the first day of finals while it is in the strip', () => {
    expect(reviewPlan([], [], courses, { today: TODAY }).finalsIndex).toBe(6)
    expect(reviewPlan([], [], courses, { today: '2026-12-22' }).finalsIndex).toBeNull()
  })

  it('finds the next day with reviews and the busiest day', () => {
    const plan = reviewPlan(
      makeDue(2, 'cs'),
      [
        { due_on: '2026-12-18', topic_id: 'cs', count: 9 },
        { due_on: '2026-12-20', topic_id: 'hsk', count: 4 },
      ],
      courses,
      { today: TODAY },
    )

    expect(nextReviewDay(plan)?.date).toBe('2026-12-18')
    expect(plan.busiest).toBe(9)
    expect(nextReviewDay(reviewPlan([], [], courses, { today: TODAY }))).toBeNull()
  })

  it('estimates at least a minute when there is anything to review', () => {
    expect(reviewMinutes(0)).toBe(0)
    expect(reviewMinutes(1)).toBe(1)
    expect(reviewMinutes(30)).toBe(10)
  })

  it('counts the cards today carried over from earlier days', () => {
    const due = [...makeDue(2, 'cs'), ...makeDue(3, 'hsk')].map((item, i) => ({
      ...item,
      due_on: i < 2 ? '2026-12-12' : TODAY,
    }))

    const today = reviewPlan(due, [], courses, { today: TODAY }).days[0]

    expect(today).toMatchObject({ total: 5, overdue: 2 })
    expect(today.courses).toEqual([
      { courseId: 'course-HSK1', count: 3, overdue: 0 },
      { courseId: 'course-CS203', count: 2, overdue: 2 },
    ])
  })

  it('shows one course only when asked', () => {
    const upcoming = [
      { due_on: '2026-12-16', topic_id: 'cs', count: 4 },
      { due_on: '2026-12-16', topic_id: 'hsk', count: 26 },
      { due_on: '2027-02-01', topic_id: 'hsk', count: 5 },
    ]

    const plan = reviewPlan(makeDue(2, 'hsk'), upcoming, courses, { today: TODAY, courseId: 'course-CS203' })

    expect(plan.days.map((d) => d.total).filter(Boolean)).toEqual([4])
    expect(plan.busiest).toBe(4)
    expect(plan.laterTotal).toBe(0)
  })

  it('sums what is left before finals, today included', () => {
    const upcoming = [
      { due_on: '2026-12-16', topic_id: 'cs', count: 30 },
      { due_on: '2026-12-20', topic_id: 'hsk', count: 6 },
      { due_on: '2026-12-21', topic_id: 'hsk', count: 9 }, // the first day of finals: not before
    ]

    const plan = reviewPlan(makeDue(3, 'cs'), upcoming, courses, { today: TODAY })

    expect(beforeFinals(plan)).toEqual({ cards: 39, minutes: 13, days: 6, busyDays: 3 })
    expect(beforeFinals(reviewPlan([], [], courses, { today: '2026-12-21' }))).toBeNull()
  })
})
