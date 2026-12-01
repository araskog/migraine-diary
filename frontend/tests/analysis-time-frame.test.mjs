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

test('analysis time frame note names recorded day count and dates', () => {
  const period = diaryAnalysisPeriod(['2026-01-06', '2026-01-20'])
  const note = buildAnalysisTimeFrameNote(period)
  assert.match(note, /2 diary days/)
  assert.match(note, /2026-01-06/)
  assert.match(note, /2026-01-20/)
})
