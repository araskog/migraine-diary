import assert from 'node:assert/strict'
import test from 'node:test'
import { buildNarrateDiaryContext } from '../src/insights/narrateContext.ts'
import {
  entriesInWindow,
  PATTERN_INSIGHTS_WINDOW_DAYS,
  windowStartDate,
} from '../src/insights/window.ts'
import { emptyDetails } from '../src/diary.ts'

const TODAY = '2026-03-31'

test('window start is 90 calendar days inclusive', () => {
  const start = windowStartDate(TODAY, PATTERN_INSIGHTS_WINDOW_DAYS)
  assert.equal(start, '2026-01-01')
})

test('insights ignore migraine days outside the rolling window', () => {
  const entries = [
    {
      date: '2025-06-01',
      status: 'migraine',
      ...emptyDetails(),
    },
    {
      date: '2026-03-01',
      status: 'migraine',
      ...emptyDetails(),
    },
  ]
  const inWindow = entriesInWindow(entries, TODAY)
  assert.equal(inWindow.length, 1)
  assert.equal(inWindow[0].date, '2026-03-01')
})

test('narrate context includes earlier month summaries', () => {
  const context = buildNarrateDiaryContext(
    [
      { date: '2025-11-15', status: 'migraine', ...emptyDetails() },
      { date: '2025-11-20', status: 'migraine_free', ...emptyDetails() },
      { date: '2026-02-10', status: 'migraine', ...emptyDetails() },
    ],
    TODAY,
  )
  assert.equal(context.analysisWindowDays, 90)
  assert.equal(context.windowEnd, TODAY)
  assert.equal(context.days.length, 1)
  assert.equal(context.earlierMonths.length, 1)
  assert.equal(context.earlierMonths[0].month, '2025-11')
  assert.equal(context.earlierMonths[0].migraineDays, 1)
  assert.match(context.analysisTimeFrame, /last three months/)
})
