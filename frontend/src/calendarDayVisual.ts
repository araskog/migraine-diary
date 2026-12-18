import type { DiaryEntry, DiaryStatus } from './diary'

export type PainSeverityBand = 'mild' | 'moderate' | 'severe'

export type CalendarDayVisual =
  | 'unrecorded'
  | 'migraine_free'
  | 'migraine_unrated'
  | 'pain_mild'
  | 'pain_moderate'
  | 'pain_severe'

export function painSeverityBand(painSeverity: number): PainSeverityBand {
  if (painSeverity <= 3) return 'mild'
  if (painSeverity <= 6) return 'moderate'
  return 'severe'
}

/** Mantine slider color; aligns with calendar severity stripes in theme.ts */
export function painSeveritySliderColor(painSeverity: number | null): string {
  if (painSeverity === null || painSeverity === 0) return 'gray'
  const band = painSeverityBand(painSeverity)
  if (band === 'mild') return 'migraine.3'
  if (band === 'moderate') return 'migraine.6'
  return 'migraine.8'
}

export function calendarDayVisual(
  status?: DiaryStatus,
  painSeverity?: number | null,
): CalendarDayVisual {
  if (status === 'migraine_free') return 'migraine_free'
  if (status !== 'migraine') return 'unrecorded'
  if (painSeverity === null || painSeverity === undefined)
    return 'migraine_unrated'
  return `pain_${painSeverityBand(painSeverity)}` as CalendarDayVisual
}

export function calendarDayVisualClass(visual: CalendarDayVisual): string {
  return `calendar-day-visual calendar-day-visual--${visual}`
}

export function calendarStatusSummary(
  status: DiaryStatus,
  painSeverity?: number | null,
): string {
  if (status === 'migraine_free') return 'Migraine-free day'
  if (painSeverity === null || painSeverity === undefined) {
    return 'Migraine day — log pain to show severity color'
  }
  const band = painSeverityBand(painSeverity)
  const bandLabel =
    band === 'mild' ? 'Mild' : band === 'moderate' ? 'Moderate' : 'Severe'
  return `Migraine day — ${bandLabel} pain (${painSeverity}/10)`
}

export function calendarDayDescription(
  status?: DiaryStatus,
  painSeverity?: number | null,
  medicationTaken?: boolean | null,
): string {
  if (status === 'migraine_free') return 'Migraine-free'
  if (status !== 'migraine') return 'Unrecorded'
  const parts = ['Migraine']
  if (painSeverity === null || painSeverity === undefined) {
    parts.push('pain not logged')
  } else {
    parts.push(`pain ${painSeverity} of 10 (${painSeverityBand(painSeverity)})`)
  }
  if (medicationTaken === true) parts.push('acute medication taken')
  return parts.join(', ')
}

export type VisibleMonthSummary = {
  migraineDays: number
  migraineFreeDays: number
  mildDays: number
  moderateDays: number
  severeDays: number
  unratedMigraineDays: number
  acuteMedicationDays: number
}

export function summarizeVisibleMonth(
  entries: DiaryEntry[],
  visibleMonth: string,
): VisibleMonthSummary {
  const month = visibleMonth.slice(0, 7)
  const summary: VisibleMonthSummary = {
    migraineDays: 0,
    migraineFreeDays: 0,
    mildDays: 0,
    moderateDays: 0,
    severeDays: 0,
    unratedMigraineDays: 0,
    acuteMedicationDays: 0,
  }
  for (const entry of entries) {
    if (!entry.date.startsWith(month)) continue
    if (entry.status === 'migraine_free') {
      summary.migraineFreeDays += 1
      continue
    }
    if (entry.status !== 'migraine') continue
    summary.migraineDays += 1
    if (entry.medication_taken === true) summary.acuteMedicationDays += 1
    if (entry.pain_severity === null) {
      summary.unratedMigraineDays += 1
      continue
    }
    const band = painSeverityBand(entry.pain_severity)
    if (band === 'mild') summary.mildDays += 1
    else if (band === 'moderate') summary.moderateDays += 1
    else summary.severeDays += 1
  }
  return summary
}
