import type { DiaryEntry } from '../diary.ts'

/** Rolling window used by the pattern-insights API (Statistics tab). */
export const PATTERN_INSIGHTS_WINDOW_DAYS = 90

export function windowStartDate(today: string, windowDays: number): string {
  const anchor = Date.parse(`${today}T12:00:00`)
  const start = new Date(anchor)
  start.setDate(start.getDate() - (windowDays - 1))
  return `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`
}

export function entriesInWindow(
  entries: DiaryEntry[],
  today: string,
  windowDays: number = PATTERN_INSIGHTS_WINDOW_DAYS,
): DiaryEntry[] {
  const start = windowStartDate(today, windowDays)
  return entries.filter((entry) => entry.date >= start && entry.date <= today)
}

export function entriesBeforeWindow(
  entries: DiaryEntry[],
  today: string,
  windowDays: number = PATTERN_INSIGHTS_WINDOW_DAYS,
): DiaryEntry[] {
  const start = windowStartDate(today, windowDays)
  return entries.filter((entry) => entry.date < start)
}
