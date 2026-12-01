import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildAnalysisTimeFrameNote,
  diaryAnalysisPeriod,
} from '../src/insights/analysisTimeFrame.ts'

test('diary analysis period spans inclusive calendar days', () => {
  const period = diaryAnalysisPeriod(['2026-01-01', '2026-01-03', '2026-01-10'])
  assert.equal(period.periodStart, '2026-01-01')
  assert.equal(period.periodEnd, '2026-01-10')
  assert.equal(period.recordedDays, 3)
  assert.equal(period.calendarSpanDays, 10)
})

test('analysis time frame note describes the rolling three-month window', () => {
  const note = buildAnalysisTimeFrameNote({
    windowDays: 90,
    windowStart: '2026-01-01',
    windowEnd: '2026-03-31',
    recordedDays: 12,
  })
  assert.match(note, /last three months/)
  assert.match(note, /12 diary days/)
})
