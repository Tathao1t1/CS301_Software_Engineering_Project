import { describe, expect, it } from 'vitest'
import { makeCourse, makeDue, makeTopic } from './testFixtures'
import { SESSION_REVIEWS, todayPlan } from './today'

const courses = [makeCourse('CS203', [makeTopic('t1', { name: 'Latches' }), makeTopic('t2', { name: 'Adders' })])]

describe('TC-FE-01 (SRP) todayPlan: session size', () => {
  it.each([
    { due: 0, reviews: 0 },
    { due: 19, reviews: 19 },
    { due: 20, reviews: 20 },
    { due: 21, reviews: 20 },
    { due: 35, reviews: 20 },
  ])('TC-FE-01 plans $reviews reviews and still reports all $due due', ({ due, reviews }) => {
    const items = makeDue(due, 't1')

    const plan = todayPlan(items, courses)

    expect(SESSION_REVIEWS).toBe(20)
    expect(plan).toMatchObject({ reviews, reviewsDue: due })
  })
})

describe('TC-FE-02 (SRP) todayPlan: new cards and minutes', () => {
  it('TC-FE-02 never counts new cards as due reviews (D69)', () => {
    const items = [...makeDue(4, 't1', true), ...makeDue(3, 't1')]

    const plan = todayPlan(items, courses)

    expect(plan).toMatchObject({ reviews: 3, reviewsDue: 3 })
  })

  it('TC-FE-02 learns the topic of the first new card, skipping reviews and cards without a topic', () => {
    const items = [...makeDue(1, 't1'), ...makeDue(1, null, true), ...makeDue(1, 't2', true), ...makeDue(1, 't1', true)]

    const plan = todayPlan(items, courses)

    expect(plan).toMatchObject({ learnTopicId: 't2', learnLabel: 'CS203 · Adders' })
  })

  it('TC-FE-02 plans no learn stop when every new card lacks a topic', () => {
    const items = makeDue(2, null, true)

    const plan = todayPlan(items, courses)

    expect(plan).toMatchObject({ learnTopicId: null, learnLabel: null, minutes: 1 })
  })

  it('TC-FE-02 gives an empty plan of at least one minute when nothing is due', () => {
    const plan = todayPlan([], courses)

    expect(plan).toEqual({ reviews: 0, reviewsDue: 0, learnTopicId: null, learnLabel: null, minutes: 1 })
  })

  it.each([
    { reviews: 1, newCards: 0, minutes: 1 }, // 0.33 rounds to 0, lifted to the minimum
    { reviews: 4, newCards: 0, minutes: 1 }, // 1.33 rounds down
    { reviews: 5, newCards: 0, minutes: 2 }, // 1.67 rounds up
    { reviews: 35, newCards: 0, minutes: 7 }, // only the 20 planned reviews are timed
    { reviews: 0, newCards: 3, minutes: 5 }, // one stop, however many new cards
    { reviews: 35, newCards: 3, minutes: 12 },
  ])('TC-FE-02 estimates $minutes min for $reviews due and $newCards new', ({ reviews, newCards, minutes }) => {
    const items = [...makeDue(reviews, 't1'), ...makeDue(newCards, 't2', true)]

    const plan = todayPlan(items, courses)

    expect(plan.minutes).toBe(minutes)
  })
})
