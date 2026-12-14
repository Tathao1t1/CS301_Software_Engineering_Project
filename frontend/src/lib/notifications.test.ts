import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildNotices, urgentCount } from './notifications'
import type { Notice, NotificationTone } from './notifications'
import { makeCourse, makeDue, makeTopic } from './testFixtures'

const courses = [makeCourse('CS203', [makeTopic('cs')]), makeCourse('HSK1', [makeTopic('hsk')], 'word_list')]

// buildNotices takes no `today`, so the tests pin the clock it reads (Date only; no timers are used).
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T05:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('TC-FE-03 (SRP/OCP) buildNotices: due reviews and new cards', () => {
  it('TC-FE-03 separates due reviews from new cards, reviews first', () => {
    const due = [...makeDue(3, 'cs', true), ...makeDue(2, 'hsk')]

    const notices = buildNotices(due, [], courses)

    expect(notices).toEqual([
      { id: 'due', tone: 'due', title: '2 reviews due today', detail: 'HSK1 · 2', action: 'review' },
      { id: 'learn', tone: 'learn', title: '3 new cards to learn', detail: 'CS203 · 3', action: 'learn' },
    ])
  })

  it.each([
    { count: 1, isNew: false, title: '1 review due today' },
    { count: 2, isNew: false, title: '2 reviews due today' },
    { count: 1, isNew: true, title: '1 new card to learn' },
    { count: 2, isNew: true, title: '2 new cards to learn' },
  ])('TC-FE-03 words the title "$title"', ({ count, isNew, title }) => {
    const due = makeDue(count, 'cs', isNew)

    const notices = buildNotices(due, [], courses)

    expect(notices.map((n) => n.title)).toEqual([title])
  })

  it('TC-FE-03 lists the course with the most cards first', () => {
    const due = [...makeDue(3, 'cs'), ...makeDue(12, 'hsk')]

    const [notice] = buildNotices(due, [], courses)

    expect(notice.detail).toBe('HSK1 · 12, CS203 · 3')
  })

  it('TC-FE-03 adds unknown and missing topics together as "other courses"', () => {
    const due = [...makeDue(1, 'cs'), ...makeDue(1, 'left-course'), ...makeDue(1, null)]

    const [notice] = buildNotices(due, [], courses)

    expect(notice.detail).toBe('other courses · 2, CS203 · 1')
  })
})

describe('TC-FE-03 (SRP/OCP) buildNotices: upcoming days', () => {
  const upcoming = [
    { due_on: '2026-12-02', topic_id: 'cs', count: 1 },
    { due_on: '2026-12-02', topic_id: 'hsk', count: 4 },
    { due_on: '2026-12-04', topic_id: 'cs', count: 1 },
    { due_on: '2026-12-20', topic_id: 'hsk', count: 2 },
    { due_on: '2026-12-21', topic_id: 'hsk', count: 7 },
  ]

  it('TC-FE-03 groups entries by day, shows three days by default and calls only the first "Next review"', () => {
    const notices = buildNotices([], upcoming, courses)

    expect(notices).toEqual([
      {
        id: 'day-2026-12-02',
        tone: 'upcoming',
        title: 'Next review tomorrow · 5 cards',
        detail: 'HSK1 · 4, CS203 · 1',
      },
      { id: 'day-2026-12-04', tone: 'upcoming', title: 'Reviews in 3 days · 1 card', detail: 'CS203 · 1' },
      { id: 'day-2026-12-20', tone: 'upcoming', title: 'Reviews on Dec 20 · 2 cards', detail: 'HSK1 · 2' },
    ])
  })

  it.each([
    { days: 1, ids: ['day-2026-12-02'] },
    { days: 4, ids: ['day-2026-12-02', 'day-2026-12-04', 'day-2026-12-20', 'day-2026-12-21'] },
  ])('TC-FE-03 shows $days upcoming day(s) when asked to', ({ days, ids }) => {
    const notices = buildNotices([], upcoming, courses, days)

    expect(notices.map((n) => n.id)).toEqual(ids)
  })
})

describe('TC-FE-03 (SRP/OCP) quiet notice and urgentCount', () => {
  it('TC-FE-03 shows one quiet notice leading to Courses when nothing is due, new or upcoming', () => {
    const notices = buildNotices([], [], courses)

    expect(notices).toHaveLength(1)
    expect(notices[0]).toMatchObject({ id: 'quiet', tone: 'quiet', action: 'courses' })
  })

  it.each<{ tones: NotificationTone[]; count: number }>([
    { tones: [], count: 0 },
    { tones: ['quiet'], count: 0 },
    { tones: ['upcoming', 'upcoming'], count: 0 },
    { tones: ['due'], count: 1 },
    { tones: ['learn'], count: 1 },
    { tones: ['due', 'learn', 'upcoming', 'quiet'], count: 2 },
  ])('TC-FE-03 urgentCount of $tones is $count', ({ tones, count }) => {
    const notices = tones.map((tone): Notice => ({ id: tone, tone, title: '', detail: '' }))

    const urgent = urgentCount(notices)

    expect(urgent).toBe(count)
  })
})
