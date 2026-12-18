import type { DiaryEntry, DiaryStatus } from './diary'

function ymdFromLocalDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export type WeekHeatCell = {
  date: string
  visual: CalendarDayVisual
  inMonth: boolean
}

function weekdayColumn(date: Date, firstDayOfWeek: number): number {
  return (date.getDay() - firstDayOfWeek + 7) % 7
}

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

export function visibleMonthWeekRows(
  entries: DiaryEntry[],
  visibleMonth: string,
  firstDayOfWeek = 1,
): WeekHeatCell[][] {
  const entriesByDate = new Map(entries.map((entry) => [entry.date, entry]))
  const year = Number(visibleMonth.slice(0, 4))
  const monthIndex = Number(visibleMonth.slice(5, 7)) - 1
  const firstOfMonth = new Date(year, monthIndex, 1)
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()
  const cells: WeekHeatCell[] = []

  const leadingDays = weekdayColumn(firstOfMonth, firstDayOfWeek)
  for (let offset = leadingDays; offset > 0; offset -= 1) {
    const date = new Date(year, monthIndex, 1 - offset)
    cells.push({
      date: ymdFromLocalDate(date),
      visual: 'unrecorded',
      inMonth: false,
    })
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, monthIndex, day)
    const dateKey = ymdFromLocalDate(date)
    const entry = entriesByDate.get(dateKey)
    cells.push({
      date: dateKey,
      visual: calendarDayVisual(entry?.status, entry?.pain_severity),
      inMonth: true,
    })
  }

  while (cells.length % 7 !== 0) {
    const last = cells[cells.length - 1]
    const [y, m, d] = last.date.split('-').map(Number)
    const date = new Date(y, m - 1, d + 1)
    cells.push({
      date: ymdFromLocalDate(date),
      visual: 'unrecorded',
      inMonth: false,
    })
  }

  const weeks: WeekHeatCell[][] = []
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7))
  }
  return weeks
}
