import assert from 'node:assert/strict'
import test from 'node:test'
import { validateNarrateBody } from '../public/_worker.js'
import { buildNarrateDiaryContext } from '../src/insights/narrateContext.ts'
import { emptyDetails } from '../src/diary.ts'

const entry = {
  date: '2026-01-06',
  status: 'migraine',
  ...emptyDetails(),
  symptoms: ['nausea'],
  pain_severity: 5,
  sleep_duration: 'less',
  personal_note: 'secret',
  medication_taken: true,
  medication_name: 'Secret med',
}

test('narrate diary context holds only the fields findings need', () => {
  const context = buildNarrateDiaryContext([entry], [], '2026-01-06')
  assert.deepEqual(context.days, [
    {
      date: '2026-01-06',
      status: 'migraine',
      sleep_duration: 'less',
      sleep: null,
      on_period: null,
      pain_severity: 5,
      symptoms: ['Nausea'],
    },
  ])
})

test('narrate body needs a valid diary context', () => {
  const diaryContext = buildNarrateDiaryContext([entry], [], '2026-01-06')
  assert.ok(validateNarrateBody({ fingerprint: 'abc', diaryContext }))
  assert.equal(validateNarrateBody({ fingerprint: 'abc' }), null)
  assert.equal(
    validateNarrateBody({
      fingerprint: 'abc',
      diaryContext: { ...diaryContext, days: [{ status: 'migraine' }] },
    }),
    null,
  )
  assert.equal(
    validateNarrateBody({
      fingerprint: 'abc',
      diaryContext: { ...diaryContext, windowStart: 'bad' },
    }),
    null,
  )
  const withPreventive = (preventive) =>
    validateNarrateBody({
      fingerprint: 'abc',
      diaryContext: { ...diaryContext, preventives: [preventive] },
    })
  assert.ok(withPreventive({ name: 'Sample', startedOn: '2025-12-01' }))
  assert.equal(withPreventive({ name: 'Sample', startedOn: null }), null)
})

test('narrate body stays valid for a diary spanning many years', () => {
  const entries = Array.from({ length: 60 }, (_, index) => ({
    ...entry,
    date: `${2021 + Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-03`,
  }))
  const diaryContext = buildNarrateDiaryContext(entries, [], '2026-01-06')
  assert.ok(validateNarrateBody({ fingerprint: 'abc', diaryContext }))
})
