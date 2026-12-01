import type { DiaryEntry } from '../diary.ts'
import { symptomLabel } from '../symptomCatalog.ts'
import {
  buildAnalysisTimeFrameNote,
  diaryAnalysisPeriod,
} from './analysisTimeFrame.ts'
import { buildSymptomOverview } from './analyze.ts'
import type { NarrateDiaryContext } from './types.ts'
import { weekdayLabelFromDate } from './weekday.ts'

function narrateDay(entry: DiaryEntry) {
  return {
    date: entry.date,
    weekday: weekdayLabelFromDate(entry.date),
    status: entry.status,
    sleep_duration: entry.sleep_duration || null,
    sleep: entry.sleep || null,
    medication_taken: entry.medication_taken,
    pain_severity: entry.pain_severity,
    symptoms: entry.symptoms.map((code) => symptomLabel(code)),
  }
}

export function buildNarrateDiaryContext(
  entries: DiaryEntry[],
): NarrateDiaryContext {
  const days = [...entries]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(narrateDay)
  const migraineDays = days.filter((day) => day.status === 'migraine').length
  const migraineFreeDays = days.filter(
    (day) => day.status === 'migraine_free',
  ).length
  const period = diaryAnalysisPeriod(entries.map((entry) => entry.date))
  return {
    recordedDays: days.length,
    migraineDays,
    migraineFreeDays,
    periodStart: period.periodStart,
    periodEnd: period.periodEnd,
    calendarSpanDays: period.calendarSpanDays,
    analysisTimeFrame: buildAnalysisTimeFrameNote(period),
    days,
    symptomOverview: buildSymptomOverview(entries),
  }
}
