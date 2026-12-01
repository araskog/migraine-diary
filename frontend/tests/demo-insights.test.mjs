import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeInsightFacts } from '../src/insights/analyze.ts'
import { emptyDetails } from '../src/diary.ts'

// Mirrors demo seed (accounts/demo.py) with reference date 2026-03-15.
const DEMO_MIGRAINE_DATES = [
  '2026-02-15',
  '2026-02-22',
  '2026-03-01',
  '2026-03-05',
  '2026-03-08',
  '2026-03-11',
  '2026-03-14',
]

function demoMigraine(date, details = {}) {
  return {
    date,
    status: 'migraine',
    ...emptyDetails(),
    ...details,
  }
}

test('demo sample yields multiple insight facts for narrate', () => {
  const entries = [
    demoMigraine('2026-02-15', {
      medication_taken: false,
      symptoms: ['nausea', 'light_sensitivity'],
    }),
    demoMigraine('2026-02-22', { medication_taken: false }),
    demoMigraine('2026-03-01', { medication_taken: true }),
    demoMigraine('2026-03-05', {
      sleep_duration: 'usual',
      medication_taken: false,
      symptoms: ['nausea'],
    }),
    demoMigraine('2026-03-08', {
      medication_taken: false,
      symptoms: ['nausea', 'fatigue'],
    }),
    demoMigraine('2026-03-11', {
      sleep_duration: 'usual',
      medication_taken: false,
      symptoms: ['light_sensitivity'],
    }),
    demoMigraine('2026-03-14', {
      sleep_duration: 'usual',
      medication_taken: false,
    }),
  ]
  assert.deepEqual(
    entries.map((entry) => entry.date).sort(),
    [...DEMO_MIGRAINE_DATES].sort(),
  )
  const analysis = analyzeInsightFacts(entries)
  assert.equal(analysis.migraineDayCount, 7)
  assert.equal(analysis.facts.length, 4)
  assert.ok(analysis.facts.some((fact) => fact.kind === 'weekday_peak'))
  assert.ok(analysis.facts.some((fact) => fact.kind === 'sleep_duration_mode'))
  assert.ok(analysis.facts.some((fact) => fact.kind === 'medication_share'))
  assert.ok(analysis.facts.some((fact) => fact.kind === 'symptom_common'))
})
