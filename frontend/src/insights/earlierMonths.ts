import type { DiaryEntry } from '../diary.ts'
import type { NarrateEarlierMonth } from './types.ts'

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

export function monthLabelFromYearMonth(yearMonth: string): string {
  const [year, month] = yearMonth.split('-')
  const index = Number(month) - 1
  if (index < 0 || index > 11 || !year) return yearMonth
  return `${MONTH_NAMES[index]} ${year}`
}

export function summarizeEarlierMonths(
  entries: DiaryEntry[],
): NarrateEarlierMonth[] {
  const byMonth = new Map<
    string,
    { recordedDays: number; migraineDays: number; migraineFreeDays: number }
  >()
  for (const entry of entries) {
    const month = entry.date.slice(0, 7)
    const bucket = byMonth.get(month) ?? {
      recordedDays: 0,
      migraineDays: 0,
      migraineFreeDays: 0,
    }
    bucket.recordedDays += 1
    if (entry.status === 'migraine') bucket.migraineDays += 1
    else bucket.migraineFreeDays += 1
    byMonth.set(month, bucket)
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, counts]) => ({
      month,
      label: monthLabelFromYearMonth(month),
      ...counts,
    }))
}
