import type { DiaryEntry } from '../diary.ts'
import { localDate } from '../diary.ts'
import { symptomLabel } from '../symptomCatalog.ts'
import { summarizeEarlierMonths } from './earlierMonths.ts'
import type { NarrateDiaryContext, NarrateDiaryDay } from './types.ts'
import {
  entriesBeforeWindow,
  entriesInWindow,
  PATTERN_INSIGHTS_WINDOW_DAYS,
  windowStartDate,
} from './window.ts'

/** Three full months plus the one in which the window starts. */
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
  today: string = localDate(),
  windowDays: number = PATTERN_INSIGHTS_WINDOW_DAYS,
): NarrateDiaryContext {
  return {
    analysisWindowDays: windowDays,
    windowStart: windowStartDate(today, windowDays),
    days: entriesInWindow(entries, today, windowDays)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(narrateDay),
    earlierMonths: summarizeEarlierMonths(
      entriesBeforeWindow(entries, today, windowDays),
    ).slice(-EARLIER_MONTHS_SENT),
  }
}
