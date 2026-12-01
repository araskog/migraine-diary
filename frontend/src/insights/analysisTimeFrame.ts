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
 * Plain-language scope for narrate prompts (recent rolling window).
 */
export function buildAnalysisTimeFrameNote(options: {
  windowDays: number
  windowStart: string
  windowEnd: string
  recordedDays: number
}): string {
  const { windowDays, windowStart, windowEnd, recordedDays } = options
  const months = Math.round(windowDays / 30)
  const monthsPhrase =
    months === 3 ? 'the last three months' : `the last ${windowDays} days`
  if (recordedDays === 0) {
    return `${monthsPhrase} (${windowStart} through ${windowEnd}), with no diary days logged yet in that window`
  }
  if (recordedDays === 1) {
    return `${monthsPhrase} (${windowStart} through ${windowEnd}), with one diary day logged (${windowEnd})`
  }
  return `${monthsPhrase} (${windowStart} through ${windowEnd}), with ${recordedDays} diary days logged in that window`
}
