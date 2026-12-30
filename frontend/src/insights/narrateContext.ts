import type { DiaryEntry } from '../diary.ts'
import { localDate } from '../diary.ts'
import type { PreventiveMedication } from '../session.ts'
import { symptomLabel } from '../symptomCatalog.ts'
import { summarizeEarlierMonths } from './earlierMonths.ts'
import type { NarrateDiaryContext, NarrateDiaryDay } from './types.ts'
import {
  entriesBeforeWindow,
  entriesInWindow,
  PATTERN_INSIGHTS_WINDOW_DAYS,
  windowStartDate,
} from './window.ts'

/** Three full months plus the split one. */
const EARLIER_MONTHS_SENT = 4

function narrateDay(entry: DiaryEntry): NarrateDiaryDay {
  return {
    date: entry.date,
    status: entry.status,
    sleep_duration: entry.sleep_duration || null,
    sleep: entry.sleep || null,
    on_period: entry.on_period,
    pain_severity: entry.pain_severity,
    symptoms: entry.symptoms.map((code) => symptomLabel(code)),
  }
}

/** Only the fields the worker needs to compute its findings. */
export function buildNarrateDiaryContext(
  entries: DiaryEntry[],
  preventives: PreventiveMedication[],
  today: string = localDate(),
  windowDays: number = PATTERN_INSIGHTS_WINDOW_DAYS,
): NarrateDiaryContext {
  const windowStart = windowStartDate(today, windowDays)
  return {
    analysisWindowDays: windowDays,
    windowStart,
    days: entriesInWindow(entries, today, windowDays)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(narrateDay),
    earlierMonths: summarizeEarlierMonths(
      entriesBeforeWindow(entries, today, windowDays),
    ).slice(-EARLIER_MONTHS_SENT),
    preventives: preventives.flatMap(({ name, startedOn }) =>
      startedOn && startedOn >= windowStart && startedOn <= today
        ? [{ name, startedOn }]
        : [],
    ),
  }
}
