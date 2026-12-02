import type { DiaryEntry } from '../diary.ts'
import { localDate } from '../diary.ts'
import { symptomLabel } from '../symptomCatalog.ts'
import {
  buildAnalysisTimeFrameNote,
  diaryAnalysisPeriod,
} from './analysisTimeFrame.ts'
import { buildSymptomOverview } from './analyze.ts'
import { summarizeEarlierMonths } from './earlierMonths.ts'
import type { NarrateDiaryContext } from './types.ts'
import {
  entriesBeforeWindow,
  entriesInWindow,
  PATTERN_INSIGHTS_WINDOW_DAYS,
  windowStartDate,
} from './window.ts'
import { weekdayLabelFromDate } from './weekday.ts'

function narrateDay(entry: DiaryEntry) {
  return {
    date: entry.date,
    weekday: weekdayLabelFromDate(entry.date),
    status: entry.status,
    sleep_duration: entry.sleep_duration || null,
    sleep: entry.sleep || null,
    medication_taken: entry.medication_taken,
    on_period: entry.on_period,
    pain_severity: entry.pain_severity,
    symptoms: entry.symptoms.map((code) => symptomLabel(code)),
  }
}

export function buildNarrateDiaryContext(
  entries: DiaryEntry[],
  today: string = localDate(),
  windowDays: number = PATTERN_INSIGHTS_WINDOW_DAYS,
): NarrateDiaryContext {
  const windowStart = windowStartDate(today, windowDays)
  const windowEntries = entriesInWindow(entries, today, windowDays)
  const earlierEntries = entriesBeforeWindow(entries, today, windowDays)
  const days = [...windowEntries]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(narrateDay)
  const migraineDays = days.filter((day) => day.status === 'migraine').length
  const migraineFreeDays = days.filter(
    (day) => day.status === 'migraine_free',
  ).length
  const period = diaryAnalysisPeriod(windowEntries.map((entry) => entry.date))
  return {
    analysisWindowDays: windowDays,
    recordedDays: days.length,
    migraineDays,
    migraineFreeDays,
    windowStart,
    windowEnd: today,
    periodStart: period.periodStart,
    periodEnd: period.periodEnd,
    calendarSpanDays: period.calendarSpanDays,
    analysisTimeFrame: buildAnalysisTimeFrameNote({
      windowDays,
      windowStart,
      windowEnd: today,
      recordedDays: days.length,
    }),
    days,
    symptomOverview: buildSymptomOverview(windowEntries),
    earlierMonths: summarizeEarlierMonths(earlierEntries),
  }
}
