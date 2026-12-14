import { describe, expect, it } from 'vitest'
import { diffDays, formatAddedOn, formatDue, formatWhen } from './dates'

const TODAY = '2026-11-18'

describe('TC-FE-04 (DIP) due dates against an injected today', () => {
  it.each([
    { date: '2026-11-08', delta: -10, due: 'Today', when: 'today' },
    { date: '2026-11-17', delta: -1, due: 'Today', when: 'today' },
    { date: '2026-11-18', delta: 0, due: 'Today', when: 'today' },
    { date: '2026-11-19', delta: 1, due: 'Tomorrow', when: 'tomorrow' },
    { date: '2026-11-20', delta: 2, due: 'in 2 days', when: 'in 2 days' },
    { date: '2026-12-02', delta: 14, due: 'in 14 days', when: 'in 14 days' },
    { date: '2026-12-03', delta: 15, due: 'Dec 3', when: 'on Dec 3' },
  ])('TC-FE-04 $delta days away reads "$due" / "$when"', ({ date, delta, due, when }) => {
    const result = { delta: diffDays(date, TODAY), due: formatDue(date, TODAY), when: formatWhen(date, TODAY) }

    expect(result).toEqual({ delta, due, when })
  })

  it.each([
    { target: '2027-01-01', base: '2026-12-31', days: 1 }, // year end
    { target: '2028-03-01', base: '2028-02-28', days: 2 }, // leap day
    { target: '2026-03-30', base: '2026-03-28', days: 2 }, // European clock change
    { target: '2026-03-09', base: '2026-03-07', days: 2 }, // US clock change
  ])('TC-FE-04 counts $days calendar day(s) from $base to $target', ({ target, base, days }) => {
    const delta = diffDays(target, base)

    expect(delta).toBe(days)
  })
})

describe('TC-FE-04 (DIP) formatAddedOn uses the Vietnam calendar date (UTC+7)', () => {
  it.each([
    { timestamp: '2026-12-01T16:59:59Z', label: 'Dec 1' },
    { timestamp: '2026-12-01T17:00:00Z', label: 'Dec 2' },
    { timestamp: '2026-12-01T17:30:00Z', label: 'Dec 2' },
    { timestamp: '2026-12-31T17:00:00Z', label: 'Jan 1' },
  ])('TC-FE-04 shows $timestamp as $label', ({ timestamp, label }) => {
    const shown = formatAddedOn(timestamp)

    expect(shown).toBe(label)
  })
})
