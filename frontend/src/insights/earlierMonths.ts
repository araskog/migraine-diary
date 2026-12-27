import type { DiaryEntry } from '../diary.ts'
import type { NarrateEarlierMonth } from './types.ts'

export function summarizeEarlierMonths(
  entries: DiaryEntry[],
): NarrateEarlierMonth[] {
  const byMonth = new Map<string, NarrateEarlierMonth>()
  for (const entry of entries) {
    const month = entry.date.slice(0, 7)
    const bucket = byMonth.get(month) ?? {
      month,
      recordedDays: 0,
      migraineDays: 0,
    }
    bucket.recordedDays += 1
    if (entry.status === 'migraine') bucket.migraineDays += 1
    byMonth.set(month, bucket)
  }
  return [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month))
}
