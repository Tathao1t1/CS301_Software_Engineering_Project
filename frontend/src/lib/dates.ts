// "Due" is a calendar date in Vietnam for everyone (D48); the UI shows days, never hours.

const VN_TZ = 'Asia/Ho_Chi_Minh'

/** Today as YYYY-MM-DD in Vietnam. */
export function todayVN(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: VN_TZ }).format(new Date())
}

/** Whole calendar days from `base` to `target` (both YYYY-MM-DD). */
export function diffDays(target: string, base: string = todayVN()): number {
  const toUtc = (d: string) => {
    const [y, m, day] = d.split('-').map(Number)
    return Date.UTC(y, m - 1, day)
  }
  return Math.round((toUtc(target) - toUtc(base)) / 86_400_000)
}

/** "Today", "Tomorrow", "in 6 days", or "Dec 3". */
export function formatDue(date: string, today: string = todayVN()): string {
  const delta = diffDays(date, today)
  if (delta <= 0) return 'Today'
  if (delta === 1) return 'Tomorrow'
  if (delta <= 14) return `in ${delta} days`
  const [y, m, d] = date.split('-').map(Number)
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(
    new Date(Date.UTC(y, m - 1, d)),
  )
}

/** A timestamp shown as its Vietnam calendar date, e.g. "Nov 17". */
export function formatAddedOn(timestamp: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: VN_TZ, month: 'short', day: 'numeric' }).format(
    new Date(timestamp),
  )
}

/** A due date to follow a phrase such as "Next review": "today", "tomorrow", "in 6 days", "on Dec 3". */
export function formatWhen(date: string, today: string = todayVN()): string {
  const label = formatDue(date, today)
  if (label === 'Today' || label === 'Tomorrow') return label.toLowerCase()
  return label.startsWith('in ') ? label : `on ${label}`
}
