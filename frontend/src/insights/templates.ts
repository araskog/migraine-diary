import { MAX_INSIGHT_LINES } from './constants.ts'
import type { InsightAnalysis, InsightFact } from './types.ts'

function percent(share: number): string {
  return `${Math.round(share * 100)}%`
}

function sleepDurationVerb(value: 'less' | 'usual' | 'more'): string {
  switch (value) {
    case 'more':
      return 'slept more than usual'
    case 'less':
      return 'slept less than usual'
    case 'usual':
      return 'had your usual amount of sleep'
  }
}

function sleepDurationWeekdayLead(sleepLabel: string): string {
  const normalized = sleepLabel.toLowerCase()
  if (normalized === 'more than usual') return 'When you slept more than usual'
  if (normalized === 'less than usual') return 'When you slept less than usual'
  return 'When you had your usual amount of sleep'
}

function renderFact(fact: InsightFact): string {
  switch (fact.kind) {
    case 'weekday_peak':
      return `Most of your migraine days have been on ${fact.weekday} (${fact.count} of ${fact.total}).`
    case 'sleep_duration_mode':
      return `On migraine days you ${sleepDurationVerb(fact.value)} on ${fact.count} of ${fact.answered} days (${percent(fact.share)}).`
    case 'sleep_duration_weekday':
      return `${sleepDurationWeekdayLead(fact.sleepLabel)} on migraine days, ${fact.cellCount} of ${fact.sleepTotal} fell on ${fact.weekday} (${percent(fact.conditionalShare)}), compared with ${percent(fact.baselineShare)} of all migraine days.`
    case 'medication_share':
      return `On migraine days you logged medication, you took it on ${fact.yesCount} of ${fact.answered} days (${percent(fact.share)}).`
    case 'symptom_common': {
      const parts = fact.items.map(
        (item) => `${item.label} (${item.count} of ${fact.migraineDayCount})`,
      )
      if (parts.length === 1) {
        return `${parts[0]} is the symptom you log most often on migraine days.`
      }
      return `On migraine days, ${parts.join(' and ')} come up most often.`
    }
    case 'menstruation_migraine_overlap': {
      const head = `${fact.overlapCount} of ${fact.total} migraine days (${percent(fact.share)})`
      if (fact.onPeriodCount > 0 && fact.dayBeforeCount > 0) {
        return `${head} lined up with your cycle—${fact.onPeriodCount} on a period day and ${fact.dayBeforeCount} the day before.`
      }
      if (fact.onPeriodCount > 0) {
        return `${head} fell on a period day you logged.`
      }
      return `${head} fell the day before a period day you logged.`
    }
    default:
      return ''
  }
}

export function templateInsightLines(analysis: InsightAnalysis): string[] {
  if (analysis.migraineDayCount < 1) {
    return ['Log migraine days in your diary to see pattern insights.']
  }
  if (analysis.facts.length === 0) {
    return [
      'No strong patterns yet. Keep logging optional details such as sleep and symptoms to see more insights.',
    ]
  }
  return analysis.facts
    .map(renderFact)
    .filter((line) => line.length > 0)
    .slice(0, MAX_INSIGHT_LINES)
}
