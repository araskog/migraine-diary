import type { DiaryEntry } from '../diary.ts'
import { isSymptomCode, symptomLabel } from '../symptomCatalog.ts'
import {
  COMPOUND_LIFT_FACTOR,
  MAX_INSIGHT_LINES,
  MIN_COMPOUND_CELL_DAYS,
  MIN_MIGRAINE_DAYS,
  MIN_MIGRAINE_DAYS_COMPOUND,
  SLEEP_DURATION_LABELS,
  WEEKDAY_LABELS,
} from './constants.ts'
import type {
  InsightAnalysis,
  InsightFact,
  SymptomOverview,
  SymptomOverviewItem,
} from './types.ts'
import { menstruationMigraineFact } from './menstruationFacts.ts'
import { weekdayIndexFromDate, weekdayLabelFromDate } from './weekday.ts'

function migraineDays(entries: DiaryEntry[]): DiaryEntry[] {
  return entries.filter((entry) => entry.status === 'migraine')
}

function weekdayPeakFact(days: DiaryEntry[]): InsightFact | null {
  const total = days.length
  if (total === 0) return null
  const counts = [0, 0, 0, 0, 0, 0, 0]
  for (const day of days) {
    counts[weekdayIndexFromDate(day.date)] += 1
  }
  let best = 0
  for (let index = 1; index < counts.length; index += 1) {
    if (counts[index] > counts[best]) best = index
  }
  if (counts[best] === 0) return null
  const share = counts[best] / total
  return {
    kind: 'weekday_peak',
    weekday: WEEKDAY_LABELS[best],
    count: counts[best],
    total,
    share,
    score: share * counts[best],
  }
}

function sleepDurationModeFact(days: DiaryEntry[]): InsightFact | null {
  const answered = days.filter((day) => day.sleep_duration !== '')
  if (answered.length < MIN_COMPOUND_CELL_DAYS) return null
  const counts: Record<'less' | 'usual' | 'more', number> = {
    less: 0,
    usual: 0,
    more: 0,
  }
  for (const day of answered) {
    const value = day.sleep_duration
    if (value === 'less' || value === 'usual' || value === 'more') {
      counts[value] += 1
    }
  }
  let best: 'less' | 'usual' | 'more' = 'less'
  if (counts.usual > counts[best]) best = 'usual'
  if (counts.more > counts[best]) best = 'more'
  if (counts[best] === 0) return null
  return {
    kind: 'sleep_duration_mode',
    value: best,
    label: SLEEP_DURATION_LABELS[best],
    count: counts[best],
    answered: answered.length,
    share: counts[best] / answered.length,
    score: (counts[best] / answered.length) * counts[best],
  }
}

function medicationShareFact(days: DiaryEntry[]): InsightFact | null {
  const answered = days.filter((day) => day.medication_taken !== null)
  if (answered.length < MIN_COMPOUND_CELL_DAYS) return null
  const yesCount = answered.filter(
    (day) => day.medication_taken === true,
  ).length
  if (yesCount === 0) return null
  return {
    kind: 'medication_share',
    yesCount,
    answered: answered.length,
    share: yesCount / answered.length,
    score: (yesCount / answered.length) * yesCount,
  }
}

function compoundSleepWeekdayFacts(days: DiaryEntry[]): InsightFact[] {
  const total = days.length
  if (total < MIN_MIGRAINE_DAYS_COMPOUND) return []
  const baseline = [0, 0, 0, 0, 0, 0, 0]
  for (const day of days) {
    baseline[weekdayIndexFromDate(day.date)] += 1
  }
  const results: InsightFact[] = []
  const sleepValues = ['less', 'usual', 'more'] as const
  for (const sleep of sleepValues) {
    const subset = days.filter((day) => day.sleep_duration === sleep)
    if (subset.length < MIN_COMPOUND_CELL_DAYS) continue
    const subsetByWeekday = [0, 0, 0, 0, 0, 0, 0]
    for (const day of subset) {
      subsetByWeekday[weekdayIndexFromDate(day.date)] += 1
    }
    for (let weekday = 0; weekday < 7; weekday += 1) {
      const cellCount = subsetByWeekday[weekday]
      if (cellCount < MIN_COMPOUND_CELL_DAYS) continue
      const conditionalShare = cellCount / subset.length
      const baselineShare = baseline[weekday] / total
      if (baselineShare === 0) continue
      const lift = conditionalShare / baselineShare
      if (lift < COMPOUND_LIFT_FACTOR) continue
      const sampleDate = subset.find(
        (day) => weekdayIndexFromDate(day.date) === weekday,
      )?.date
      if (!sampleDate) continue
      results.push({
        kind: 'sleep_duration_weekday',
        sleepLabel: SLEEP_DURATION_LABELS[sleep],
        weekday: weekdayLabelFromDate(sampleDate),
        cellCount,
        sleepTotal: subset.length,
        conditionalShare,
        baselineShare,
        lift,
        score: (lift - 1) * cellCount,
      })
    }
  }
  return results
}

function symptomCounts(
  days: DiaryEntry[],
): Map<string, { code: string; label: string; count: number }> {
  const counts = new Map<
    string,
    { code: string; label: string; count: number }
  >()
  for (const day of days) {
    for (const code of day.symptoms) {
      if (!isSymptomCode(code)) continue
      const existing = counts.get(code)
      if (existing) {
        existing.count += 1
      } else {
        counts.set(code, { code, label: symptomLabel(code), count: 1 })
      }
    }
  }
  return counts
}

export function buildSymptomOverview(
  entries: DiaryEntry[],
): SymptomOverview | null {
  const migraine = migraineDays(entries)
  const migraineDayCount = migraine.length
  if (migraineDayCount === 0) return null
  const daysWithSymptoms = migraine.filter(
    (day) => day.symptoms.length > 0,
  ).length
  const counts = symptomCounts(migraine)
  const items: SymptomOverviewItem[] = [...counts.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .map((item) => ({
      ...item,
      shareOfMigraineDays: item.count / migraineDayCount,
    }))
  if (items.length === 0) return null
  return { migraineDayCount, daysWithSymptoms, items }
}

function symptomCommonFact(days: DiaryEntry[]): InsightFact | null {
  const overview = buildSymptomOverview(days)
  if (!overview || overview.items.length === 0) return null
  const top = overview.items[0]
  if (top.count < 1) return null
  const items = overview.items
    .filter(
      (item) =>
        item.count === top.count ||
        item.count >= Math.max(1, Math.ceil(top.count * 0.6)),
    )
    .slice(0, 3)
  const score =
    (top.count / overview.migraineDayCount) * top.count +
    (overview.daysWithSymptoms / overview.migraineDayCount) * 0.5
  return {
    kind: 'symptom_common',
    items: items.map((item) => ({
      code: item.code,
      label: item.label,
      count: item.count,
    })),
    daysWithSymptoms: overview.daysWithSymptoms,
    migraineDayCount: overview.migraineDayCount,
    score,
  }
}

function rankFacts(candidates: InsightFact[]): InsightFact[] {
  const deduped = dedupeFacts(candidates).sort((a, b) => b.score - a.score)
  const symptom = deduped.find((fact) => fact.kind === 'symptom_common')
  const others = deduped.filter((fact) => fact.kind !== 'symptom_common')
  const limit = symptom ? MAX_INSIGHT_LINES - 1 : MAX_INSIGHT_LINES
  const picked: InsightFact[] = others.slice(0, limit)
  if (symptom) picked.push(symptom)
  return picked.sort((a, b) => b.score - a.score)
}

function dedupeFacts(facts: InsightFact[]): InsightFact[] {
  const weekdaysInCompound = new Set(
    facts
      .filter((fact) => fact.kind === 'sleep_duration_weekday')
      .map((fact) => fact.weekday),
  )
  return facts.filter((fact) => {
    if (fact.kind !== 'weekday_peak') return true
    return !weekdaysInCompound.has(fact.weekday)
  })
}

function collectInsightCandidates(entries: DiaryEntry[]): InsightFact[] {
  const migraine = migraineDays(entries)
  const candidates: InsightFact[] = []
  const weekday = weekdayPeakFact(migraine)
  if (weekday) candidates.push(weekday)
  const sleepMode = sleepDurationModeFact(migraine)
  if (sleepMode) candidates.push(sleepMode)
  const medication = medicationShareFact(migraine)
  if (medication) candidates.push(medication)
  const menstruation = menstruationMigraineFact(entries)
  if (menstruation) candidates.push(menstruation)
  const symptoms = symptomCommonFact(migraine)
  if (symptoms) candidates.push(symptoms)
  candidates.push(...compoundSleepWeekdayFacts(migraine))
  return candidates
}

export function analyzeAllInsightFacts(entries: DiaryEntry[]): InsightFact[] {
  const migraine = migraineDays(entries)
  if (migraine.length < MIN_MIGRAINE_DAYS) return []
  return dedupeFacts(collectInsightCandidates(entries)).sort(
    (a, b) => b.score - a.score,
  )
}

export function analyzeInsightFacts(entries: DiaryEntry[]): InsightAnalysis {
  const migraine = migraineDays(entries)
  const migraineDayCount = migraine.length
  if (migraineDayCount < MIN_MIGRAINE_DAYS) {
    return { sufficientData: false, migraineDayCount, facts: [] }
  }
  const ranked = rankFacts(collectInsightCandidates(entries))
  return {
    sufficientData: ranked.length > 0,
    migraineDayCount,
    facts: ranked,
  }
}
