/** Rolling window used by the pattern-insights API (Insights Details tab). */
export const PATTERN_INSIGHTS_WINDOW_DAYS = 90

export type DiaryAnalysisPeriod = {
  periodStart: string | null
  periodEnd: string | null
  recordedDays: number
  calendarSpanDays: number | null
}

export function diaryAnalysisPeriod(entryDates: string[]): DiaryAnalysisPeriod {
  if (entryDates.length === 0) {
    return {
      periodStart: null,
      periodEnd: null,
      recordedDays: 0,
      calendarSpanDays: null,
    }
  }
  const sorted = [...entryDates].sort()
  const periodStart = sorted[0]
  const periodEnd = sorted[sorted.length - 1]
  return {
    periodStart,
    periodEnd,
    recordedDays: sorted.length,
    calendarSpanDays: inclusiveCalendarDays(periodStart, periodEnd),
  }
}

function inclusiveCalendarDays(start: string, end: string): number {
  const startMs = Date.parse(`${start}T12:00:00`)
  const endMs = Date.parse(`${end}T12:00:00`)
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return 1
  return Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1)
}

/**
 * Plain-language scope for narrate prompts. Calendar insights use every loaded
 * diary entry, not the 90-day pattern-insights window.
 */
export function buildAnalysisTimeFrameNote(
  period: DiaryAnalysisPeriod,
): string {
  const { recordedDays, periodStart, periodEnd, calendarSpanDays } = period
  if (recordedDays === 0 || !periodStart || !periodEnd) {
    return 'the diary days provided in this request'
  }
  if (periodStart === periodEnd) {
    return `the one diary day in this request (${periodStart})`
  }
  const span =
    calendarSpanDays != null
      ? ` spanning ${calendarSpanDays} calendar days`
      : ''
  return `the ${recordedDays} diary days in this request (${periodStart} through ${periodEnd}${span})`
}
