import assert from 'node:assert/strict'
import test from 'node:test'
import { validateNarrateBody } from '../public/_worker.js'
import { buildNarrateDiaryContext } from '../src/insights/narrateContext.ts'
import { emptyDetails } from '../src/diary.ts'

test('narrate diary context includes loaded days without personal notes', () => {
  const context = buildNarrateDiaryContext(
    [
      {
        date: '2026-01-06',
        status: 'migraine',
        ...emptyDetails(),
        symptoms: ['nausea'],
        pain_severity: 5,
        sleep_duration: 'less',
        personal_note: 'secret',
        medication_name: 'Secret med',
      },
    ],
    '2026-01-06',
  )
  assert.equal(context.migraineDays, 1)
  assert.equal(context.days[0].symptoms[0], 'Nausea')
  assert.equal(context.days[0].pain_severity, 5)
  assert.equal(context.days[0].on_period, null)
  assert.ok(!('personal_note' in context.days[0]))
  assert.equal(context.periodStart, '2026-01-06')
  assert.equal(context.periodEnd, '2026-01-06')
  assert.match(context.analysisTimeFrame, /2026-01-06/)
})

test('validate narrate body accepts diary context and all facts', () => {
  const body = validateNarrateBody({
    fingerprint: 'abc',
    facts: [{ kind: 'weekday_peak', weekday: 'Monday', count: 2, total: 3 }],
    allFacts: [{ kind: 'medication_share', yesCount: 1, answered: 2 }],
    diaryContext: {
      analysisWindowDays: 90,
      recordedDays: 1,
      migraineDays: 1,
      migraineFreeDays: 0,
      windowStart: '2025-10-08',
      windowEnd: '2026-01-06',
      periodStart: '2026-01-06',
      periodEnd: '2026-01-06',
      calendarSpanDays: 1,
      analysisTimeFrame:
        'the last three months (2025-10-08 through 2026-01-06), with one diary day logged (2026-01-06)',
      earlierMonths: [],
      days: [
        {
          date: '2026-01-06',
          weekday: 'Tuesday',
          status: 'migraine',
          sleep_duration: null,
          sleep: null,
          medication_taken: null,
          on_period: null,
          pain_severity: null,
          symptoms: [],
        },
      ],
      symptomOverview: null,
    },
  })
  assert.ok(body)
  assert.equal(body.diaryContext.recordedDays, 1)
})
