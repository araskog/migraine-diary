import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeInsightFacts } from '../src/insights/analyze.ts'
import { templateInsightLines } from '../src/insights/templates.ts'
import { emptyDetails } from '../src/diary.ts'

function migraineDay(date, details = {}) {
  return {
    date,
    status: 'migraine',
    ...emptyDetails(),
    ...details,
  }
}

test('template wording reads naturally for ranked facts', () => {
  const entries = [
    migraineDay('2026-01-05', { sleep_duration: 'more' }),
    migraineDay('2026-01-06', { sleep_duration: 'more' }),
    migraineDay('2026-01-12', { sleep_duration: 'more' }),
    migraineDay('2026-01-13', { sleep_duration: 'more' }),
    migraineDay('2026-01-19', { sleep_duration: 'less' }),
    migraineDay('2026-01-26', { sleep_duration: 'more' }),
  ]
  const lines = templateInsightLines(analyzeInsightFacts(entries))
  assert.ok(
    lines.some((line) =>
      /On migraine days you slept more than usual on 5 of 6 days \(83%\)\./.test(
        line,
      ),
    ),
  )
  assert.ok(
    lines.some((line) =>
      /Most of your migraine days have been on Monday \(4 of 6\)\./.test(line),
    ),
  )
})

test('menstruation template avoids redundant cycle breakdown for a single on-period migraine', () => {
  const entries = [
    migraineDay('2026-01-05', { on_period: true }),
    migraineDay('2026-01-06'),
    migraineDay('2026-01-07'),
    migraineDay('2026-01-08'),
    migraineDay('2026-01-09'),
    migraineDay('2026-01-10'),
    migraineDay('2026-01-11'),
    migraineDay('2026-01-12'),
    {
      date: '2026-01-20',
      status: 'migraine_free',
      ...emptyDetails(),
      on_period: true,
    },
  ]
  const lines = templateInsightLines(analyzeInsightFacts(entries))
  assert.ok(
    lines.some((line) =>
      /^1 of 8 migraine days \(13%\) fell on a period day you logged\.$/.test(
        line,
      ),
    ),
  )
})

test('medication share template uses migraine-day wording', () => {
  const entries = Array.from({ length: 8 }, (_, index) =>
    migraineDay(`2026-01-${String(index + 1).padStart(2, '0')}`, {
      medication_taken: index < 2,
    }),
  )
  const lines = templateInsightLines(analyzeInsightFacts(entries))
  assert.ok(
    lines.some((line) =>
      /^You logged medication on 2 of 8 \(25%\) migraine days\.$/.test(line),
    ),
  )
})
