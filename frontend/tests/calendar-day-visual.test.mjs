import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  calendarDayDescription,
  calendarDayVisual,
  calendarStatusSummary,
  painSeverityBand,
  summarizeVisibleMonth,
  visibleMonthWeekRows,
} from '../src/calendarDayVisual.ts'
import { emptyDetails } from '../src/diary.ts'

test('pain severity bands map 0-10 to mild, moderate, and severe', () => {
  assert.equal(painSeverityBand(0), 'mild')
  assert.equal(painSeverityBand(3), 'mild')
  assert.equal(painSeverityBand(4), 'moderate')
  assert.equal(painSeverityBand(6), 'moderate')
  assert.equal(painSeverityBand(7), 'severe')
  assert.equal(painSeverityBand(10), 'severe')
})

test('calendar day visual respects status and optional pain', () => {
  assert.equal(calendarDayVisual(undefined, null), 'unrecorded')
  assert.equal(calendarDayVisual('migraine_free', null), 'migraine_free')
  assert.equal(calendarDayVisual('migraine', null), 'migraine_unrated')
  assert.equal(calendarDayVisual('migraine', 2), 'pain_mild')
  assert.equal(calendarDayVisual('migraine', 5), 'pain_moderate')
  assert.equal(calendarDayVisual('migraine', 9), 'pain_severe')
})

test('calendar status summary describes migraine severity for the details panel', () => {
  assert.equal(
    calendarStatusSummary('migraine_free', null),
    'Migraine-free day',
  )
  assert.match(calendarStatusSummary('migraine', 5), /Moderate pain \(5\/10\)/)
})

test('calendar day description includes medication when taken', () => {
  assert.equal(
    calendarDayDescription('migraine', 8, true),
    'Migraine, pain 8 of 10 (severe), acute medication taken',
  )
  assert.equal(
    calendarDayDescription('migraine', null, false),
    'Migraine, pain not logged',
  )
})

test('visible month summary counts migraine breakdown and medication days', () => {
  const entries = [
    {
      date: '2026-03-01',
      status: 'migraine',
      ...emptyDetails(),
      pain_severity: 2,
      medication_taken: true,
    },
    {
      date: '2026-03-02',
      status: 'migraine',
      ...emptyDetails(),
      pain_severity: 5,
      medication_taken: false,
    },
    {
      date: '2026-03-03',
      status: 'migraine',
      ...emptyDetails(),
      pain_severity: null,
      medication_taken: null,
    },
    {
      date: '2026-03-04',
      status: 'migraine_free',
      ...emptyDetails(),
    },
    {
      date: '2026-02-28',
      status: 'migraine',
      ...emptyDetails(),
      pain_severity: 10,
    },
  ]
  assert.deepEqual(summarizeVisibleMonth(entries, '2026-03-15'), {
    migraineDays: 3,
    migraineFreeDays: 1,
    mildDays: 1,
    moderateDays: 1,
    severeDays: 0,
    unratedMigraineDays: 1,
    acuteMedicationDays: 1,
  })
})

test('visible month week rows align to Monday and cover the month', () => {
  const weeks = visibleMonthWeekRows([], '2026-03-15', 1)
  assert.ok(weeks.length >= 4)
  for (const week of weeks) {
    assert.equal(week.length, 7)
  }
  const inMonth = weeks.flat().filter((cell) => cell.inMonth)
  assert.equal(inMonth.length, 31)
  assert.equal(inMonth[0].date, '2026-03-01')
  assert.equal(inMonth[inMonth.length - 1].date, '2026-03-31')
})
