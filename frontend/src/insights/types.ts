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
  pain_severity: number | null
  symptoms: string[]
}

export type NarrateDiaryContext = {
  recordedDays: number
  migraineDays: number
  migraineFreeDays: number
  /** Earliest logged date in the loaded diary payload. */
  periodStart: string | null
  /** Latest logged date in the loaded diary payload. */
  periodEnd: string | null
  /** Inclusive calendar days from periodStart through periodEnd. */
  calendarSpanDays: number | null
  /** Human-readable scope for the narrate model (matches loaded entries only). */
  analysisTimeFrame: string
  days: NarrateDiaryDay[]
  symptomOverview: SymptomOverview | null
}

export type InsightAnalysis = {
  sufficientData: boolean
  migraineDayCount: number
  facts: InsightFact[]
}
