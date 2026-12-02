export type InsightFact =
  | {
      kind: 'weekday_peak'
      weekday: string
      count: number
      total: number
      share: number
      score: number
    }
  | {
      kind: 'sleep_duration_mode'
      value: 'less' | 'usual' | 'more'
      label: string
      count: number
      answered: number
      share: number
      score: number
    }
  | {
      kind: 'sleep_duration_weekday'
      sleepLabel: string
      weekday: string
      cellCount: number
      sleepTotal: number
      conditionalShare: number
      baselineShare: number
      lift: number
      score: number
    }
  | {
      kind: 'medication_share'
      yesCount: number
      answered: number
      share: number
      score: number
    }
  | {
      kind: 'symptom_common'
      items: Array<{ code: string; label: string; count: number }>
      daysWithSymptoms: number
      migraineDayCount: number
      score: number
    }
  | {
      kind: 'menstruation_migraine_overlap'
      onPeriodCount: number
      dayBeforeCount: number
      overlapCount: number
      total: number
      share: number
      periodDaysLogged: number
      score: number
    }

export type SymptomOverviewItem = {
  code: string
  label: string
  count: number
  shareOfMigraineDays: number
}

export type SymptomOverview = {
  migraineDayCount: number
  daysWithSymptoms: number
  items: SymptomOverviewItem[]
}

export type NarrateDiaryDay = {
  date: string
  weekday: string
  status: 'migraine' | 'migraine_free'
  sleep_duration: string | null
  sleep: string | null
  medication_taken: boolean | null
  on_period: boolean | null
  pain_severity: number | null
  symptoms: string[]
}

export type NarrateEarlierMonth = {
  month: string
  label: string
  recordedDays: number
  migraineDays: number
  migraineFreeDays: number
}

export type NarrateDiaryContext = {
  analysisWindowDays: number
  recordedDays: number
  migraineDays: number
  migraineFreeDays: number
  /** First calendar day of the rolling analysis window (inclusive). */
  windowStart: string
  /** Last calendar day of the rolling analysis window (inclusive, usually today). */
  windowEnd: string
  /** Earliest logged date inside the analysis window, if any. */
  periodStart: string | null
  /** Latest logged date inside the analysis window, if any. */
  periodEnd: string | null
  /** Inclusive calendar days from periodStart through periodEnd when logged. */
  calendarSpanDays: number | null
  /** Human-readable scope for the narrate model. */
  analysisTimeFrame: string
  days: NarrateDiaryDay[]
  symptomOverview: SymptomOverview | null
  /** Monthly migraine counts before the rolling window, for cautious period comparisons. */
  earlierMonths: NarrateEarlierMonth[]
}

export type InsightAnalysis = {
  sufficientData: boolean
  migraineDayCount: number
  facts: InsightFact[]
}
