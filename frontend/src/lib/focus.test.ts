import { describe, expect, it } from 'vitest'
import { addProgress, formatClock, IDLE, msLeft, pause, progressLabel, restore, resume, startBreak, startRound, tick } from './focus'

const NOW = 1_000_000
const MIN = 60_000

describe('TC-FE-07 (SRP) focus: 25 minutes of learning, then a 5-minute break', () => {
  it('TC-FE-07 runs learning for 25 minutes and then waits for the learner to take the break', () => {
    const learning = startRound(IDLE, NOW)

    expect(learning).toMatchObject({ phase: 'learning', round: 1, endsAt: NOW + 25 * MIN })
    expect(tick(learning, NOW + 25 * MIN - 1)).toBe(learning)
    expect(tick(learning, NOW + 25 * MIN)).toMatchObject({ phase: 'learning-done', endsAt: null })
  })

  it('TC-FE-07 runs the break for 5 minutes and then waits for the learner to come back', () => {
    const resting = startBreak(tick(startRound(IDLE, NOW), NOW + 25 * MIN), NOW + 27 * MIN)

    expect(resting).toMatchObject({ phase: 'break', endsAt: NOW + 32 * MIN })
    expect(tick(resting, NOW + 32 * MIN - 1)).toBe(resting)
    expect(tick(resting, NOW + 32 * MIN)).toMatchObject({ phase: 'break-done', endsAt: null })
  })

  it('TC-FE-07 starts the next round with its own count', () => {
    const first = addProgress(startRound(IDLE, NOW), { cards: 4, stops: 1 })

    expect(startRound(first, NOW)).toMatchObject({ phase: 'learning', round: 2, cards: 0, stops: 0 })
  })

  it('TC-FE-07 keeps the time left while paused', () => {
    const paused = pause(startRound(IDLE, NOW), NOW + 10 * MIN)

    expect(msLeft(paused, NOW + 60 * MIN)).toBe(15 * MIN)
    expect(tick(paused, NOW + 60 * MIN)).toBe(paused)
    expect(resume(paused, NOW + 60 * MIN)).toMatchObject({ phase: 'learning', endsAt: NOW + 75 * MIN, pausedLeft: null })
  })

  it('TC-FE-07 never pauses a break', () => {
    const resting = startBreak(startRound(IDLE, NOW), NOW)

    expect(pause(resting, NOW + MIN)).toBe(resting)
  })

  it('TC-FE-07 counts cards finished after the time is up, but nothing without a timer', () => {
    const over = tick(startRound(IDLE, NOW), NOW + 25 * MIN)

    expect(addProgress(over, { cards: 1 }).cards).toBe(1)
    expect(addProgress(IDLE, { cards: 1 })).toBe(IDLE)
  })
})

describe('TC-FE-08 (SRP) focus: saved timer and labels', () => {
  it('TC-FE-08 restores a running timer and catches up with time passed', () => {
    const learning = startRound(IDLE, NOW)
    const saved = JSON.stringify(learning)

    expect(restore(saved, NOW + MIN)).toEqual(learning)
    expect(restore(saved, NOW + 30 * MIN).phase).toBe('learning-done')
  })

  it.each([null, '', 'not json', '{"phase":"unknown"}', 'null'])('TC-FE-08 reads %s as no timer', (saved) => {
    expect(restore(saved, NOW)).toEqual(IDLE)
  })

  it.each([
    { ms: 25 * MIN, text: '25:00' },
    { ms: 25 * MIN - 1, text: '25:00' },
    { ms: 61_000, text: '1:01' },
    { ms: 1, text: '0:01' },
    { ms: 0, text: '0:00' },
  ])('TC-FE-08 shows $ms ms as $text', ({ ms, text }) => {
    expect(formatClock(ms)).toBe(text)
  })

  it.each([
    { cards: 0, stops: 0, text: null },
    { cards: 1, stops: 0, text: '1 card' },
    { cards: 12, stops: 2, text: '12 cards and 2 stops' },
    { cards: 5, stops: 1, text: '5 cards and 1 stop' },
  ])('TC-FE-08 describes $cards cards and $stops stops as $text', ({ cards, stops, text }) => {
    expect(progressLabel({ cards, stops })).toBe(text)
  })
})
