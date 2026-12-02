import type { DiaryEntry } from '../diary.ts'
import { localDate } from '../diary.ts'
import { MIN_PERIOD_DAYS_LOGGED } from './constants.ts'
import type { InsightFact } from './types.ts'

function shiftIsoDate(date: string, offsetDays: number): string {
  const [year, month, day] = date.split('-').map(Number)
  return localDate(new Date(year, month - 1, day + offsetDays))
}

export function menstruationMigraineFact(
  entries: DiaryEntry[],
): InsightFact | null {
  const periodDaysLogged = entries.filter(
    (entry) => entry.on_period === true,
  ).length
  if (periodDaysLogged < MIN_PERIOD_DAYS_LOGGED) return null

  const byDate = new Map(entries.map((entry) => [entry.date, entry]))
  const migraine = entries.filter((entry) => entry.status === 'migraine')
  if (migraine.length < 1) return null

  let onPeriodCount = 0
  let dayBeforeCount = 0
  for (const day of migraine) {
    if (day.on_period === true) {
      onPeriodCount += 1
      continue
    }
    const next = byDate.get(shiftIsoDate(day.date, 1))
    if (next?.on_period === true) dayBeforeCount += 1
  }
  const overlapCount = onPeriodCount + dayBeforeCount
  if (overlapCount < 1) return null

  const total = migraine.length
  const share = overlapCount / total
  return {
    kind: 'menstruation_migraine_overlap',
    onPeriodCount,
    dayBeforeCount,
    overlapCount,
    total,
    share,
    periodDaysLogged,
    score: share * overlapCount,
  }
}
