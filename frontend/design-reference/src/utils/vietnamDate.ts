import type { QuestionItem, QuestionStatus, RatingChoice } from '../types/revision';

const VN_TZ = 'Asia/Ho_Chi_Minh';

/** Returns today's calendar date as YYYY-MM-DD in Vietnam timezone. */
export function getTodayVN(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '11';
  const day = parts.find((p) => p.type === 'day')?.value ?? '17';
  return `${year}-${month}-${day}`;
}

/** Adds `days` calendar days to a YYYY-MM-DD date string cleanly without hour drift. */
export function addDaysVN(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/** Returns integer difference (target - base) in calendar days. */
export function diffDaysVN(targetDateStr: string, baseDateStr: string = getTodayVN()): number {
  const [ty, tm, td] = targetDateStr.split('-').map(Number);
  const [by, bm, bd] = baseDateStr.split('-').map(Number);
  const tUtc = Date.UTC(ty, tm - 1, td);
  const bUtc = Date.UTC(by, bm - 1, bd);
  return Math.round((tUtc - bUtc) / (1000 * 60 * 60 * 24));
}

/**
 * Formats a calendar due date according to the brief:
 * "Due" means due on a calendar day (Vietnam time).
 * Show "Today", "Tomorrow", "in 6 days" or a date, never an hour.
 */
export function formatDueDateVN(dueDate: string | null, today: string = getTodayVN()): string {
  if (!dueDate) return 'Not scheduled';
  const delta = diffDaysVN(dueDate, today);
  if (delta <= 0) return 'Today';
  if (delta === 1) return 'Tomorrow';
  if (delta <= 14) return `in ${delta} days`;

  const [y, m, d] = dueDate.split('-').map(Number);
  const dateObj = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  }).format(dateObj);
}

export function isDueTodayOrEarlier(dueDate: string | null, today: string = getTodayVN()): boolean {
  if (!dueDate) return false;
  return diffDaysVN(dueDate, today) <= 0;
}

/**
 * Exact 3 status values required by brief:
 * - Unattempted (never reviewed)
 * - Learning
 * - Mastered (next review 21 days or more away)
 */
export function getQuestionStatus(q: QuestionItem, today: string = getTodayVN()): QuestionStatus {
  if (q.reviewCount === 0) return 'Unattempted';
  if (q.dueDate && diffDaysVN(q.dueDate, today) >= 21) return 'Mastered';
  if (q.intervalDays >= 21) return 'Mastered';
  return 'Learning';
}

/** Calculates next interval in days for spaced repetition. */
export function computeNextIntervalDays(
  currentInterval: number,
  rating: RatingChoice | 'Missed',
): number {
  if (rating === 'Missed') return 1;
  if (rating === 'Hard') {
    return currentInterval <= 1 ? 2 : Math.max(2, Math.round(currentInterval * 1.4));
  }
  if (rating === 'Good') {
    if (currentInterval === 0) return 3;
    if (currentInterval === 1) return 4;
    return Math.max(4, Math.round(currentInterval * 2.2));
  }
  // Easy
  if (currentInterval === 0) return 6;
  if (currentInterval <= 2) return 7;
  return Math.max(7, Math.round(currentInterval * 3.0));
}
