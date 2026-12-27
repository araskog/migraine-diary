import assert from 'node:assert/strict'
import test from 'node:test'
import worker, {
  buildInsightNotes,
  narratePrompt,
  parseNarrateLines,
  validateNarrateText,
} from '../public/_worker.js'

test('API proxy preserves protected writes, cookies and uncached responses', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    assert.equal(url.href, 'https://api.example.test/api/diary/?month=11')
    assert.equal(options.method, 'POST')
    assert.equal(options.headers.get('cookie'), 'sessionid=synthetic')
    assert.equal(options.headers.get('origin'), 'https://diary.example.test')
    assert.equal(options.headers.get('x-csrftoken'), 'synthetic')
    assert.equal(options.redirect, 'manual')
    assert.equal(await new Response(options.body).text(), '{}')
    return new Response('{}', {
      headers: { 'Set-Cookie': 'sessionid=new; Secure; HttpOnly' },
    })
  }
  try {
    const response = await worker.fetch(
      new Request('https://diary.example.test/api/diary/?month=11', {
        method: 'POST',
        body: '{}',
        headers: {
          cookie: 'sessionid=synthetic',
          origin: 'https://diary.example.test',
          'x-csrftoken': 'synthetic',
        },
      }),
      { API_ORIGIN: 'https://api.example.test' },
    )
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.match(response.headers.get('set-cookie'), /sessionid=new/)
  } finally {
    globalThis.fetch = original
  }
})

test('admin routes proxy to the API origin', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    assert.equal(url.pathname, '/admin/login/')
    assert.equal(url.origin, 'https://api.example.test')
    assert.equal(options.headers.get('x-forwarded-host'), 'diary.example.test')
    return new Response('admin')
  }
  try {
    const response = await worker.fetch(
      new Request('https://diary.example.test/admin/login/'),
      { API_ORIGIN: 'https://api.example.test' },
    )
    assert.equal(response.status, 200)
    assert.equal(await response.text(), 'admin')
  } finally {
    globalThis.fetch = original
  }
})

test('static requests use Pages assets and invalid API configuration fails closed', async () => {
  const response = await worker.fetch(
    new Request('https://diary.example.test/'),
    {
      ASSETS: { fetch: async () => new Response('app') },
    },
  )
  assert.equal(await response.text(), 'app')
  const unavailable = await worker.fetch(
    new Request('https://diary.example.test/api/session/'),
    { API_ORIGIN: 'http://invalid.test' },
  )
  assert.equal(unavailable.status, 503)
})

const WINDOW_START = '2025-10-08'

function diaryDay(offset, fields) {
  const date = new Date(Date.parse(WINDOW_START) + offset * 86_400_000)
  return {
    date: date.toISOString().slice(0, 10),
    weekday: 'Monday',
    sleep_duration: null,
    sleep: null,
    medication_taken: null,
    on_period: null,
    pain_severity: null,
    symptoms: [],
    ...fields,
  }
}

/** Days spaced evenly over the window, so they show no trend. */
function spread(count, fields, shift = 0) {
  const step = Math.floor(88 / count)
  return Array.from({ length: count }, (_, index) =>
    diaryDay(index * step + shift, fields),
  )
}

function contextFor(days) {
  const migraineDays = days.filter((day) => day.status === 'migraine').length
  return {
    analysisWindowDays: 90,
    recordedDays: days.length,
    migraineDays,
    migraineFreeDays: days.length - migraineDays,
    windowStart: WINDOW_START,
    windowEnd: '2026-01-05',
    periodStart: null,
    periodEnd: null,
    calendarSpanDays: null,
    analysisTimeFrame: 'the last three months',
    days,
    symptomOverview: null,
    earlierMonths: [],
  }
}

const goodSummary =
  'Over the last three months, your pain was rated higher on migraine days when you slept less than usual than on the others.'

const painfulShortSleep = [
  ...spread(3, {
    status: 'migraine',
    sleep_duration: 'less',
    pain_severity: 8,
  }),
  ...spread(
    3,
    { status: 'migraine', sleep_duration: 'usual', pain_severity: 5 },
    10,
  ),
]

/** Sends a narrate request; without replies the AI binding is missing. */
async function narrate(days, replies, user = { email: 'demo@test.example' }) {
  const original = globalThis.fetch
  globalThis.fetch = async (url) => {
    assert.equal(url.pathname, '/api/session/')
    return Response.json({ user })
  }
  const calls = []
  const AI = {
    run: async (_model, options) => {
      calls.push(options.messages)
      return { response: replies[calls.length - 1] }
    },
  }
  try {
    const response = await worker.fetch(
      new Request('https://diary.example.test/api/insights/narrate/', {
        method: 'POST',
        headers: { cookie: 'sessionid=synthetic', 'x-csrftoken': 'token' },
        body: JSON.stringify({
          fingerprint: 'abc',
          facts: [{ kind: 'weekday_peak' }],
          diaryContext: contextFor(days),
        }),
      }),
      { API_ORIGIN: 'https://api.example.test', ...(replies ? { AI } : {}) },
    )
    return { calls, status: response.status, body: await response.json() }
  } finally {
    globalThis.fetch = original
  }
}

test('insights narrate requires authentication and AI binding', async () => {
  const signedOut = await narrate(painfulShortSleep, [goodSummary], null)
  assert.equal(signedOut.status, 401)
  assert.equal(signedOut.calls.length, 0)
  const withoutAi = await narrate(painfulShortSleep, null)
  assert.equal(withoutAi.status, 200)
  assert.deepEqual(withoutAi.body, { useFallback: true })
  const withAi = await narrate(painfulShortSleep, [goodSummary])
  assert.deepEqual(withAi.body, { lines: [goodSummary] })
})

test('insights narrate rejects missing csrf', async () => {
  const response = await worker.fetch(
    new Request('https://diary.example.test/api/insights/narrate/', {
      method: 'POST',
      headers: {
        cookie: 'sessionid=synthetic',
        'content-type': 'application/json',
      },
      body: '{}',
    }),
    { API_ORIGIN: 'https://api.example.test' },
  )
  assert.equal(response.status, 403)
})

test('insight notes compare migraine days with migraine-free days', () => {
  const shortSleep = { sleep_duration: 'less' }
  const usualSleep = { sleep_duration: 'usual' }
  const migraine = spread(5, { status: 'migraine', ...shortSleep })
  const free = spread(5, { status: 'migraine_free', ...usualSleep }, 1)
  assert.deepEqual(buildInsightNotes(contextFor([...migraine, ...free])), [
    'It was more common that you slept less than usual on migraine days than on migraine-free days.',
  ])
  // Unanswered sleep on migraine-free days is not evidence of usual sleep.
  const unanswered = free.map((day) => ({ ...day, sleep_duration: null }))
  assert.deepEqual(
    buildInsightNotes(contextFor([...migraine, ...unanswered])),
    [],
  )
})

test('insight notes connect pain with what else was logged', () => {
  const poor = spread(3, { status: 'migraine', sleep: 'poor' })
  const okay = spread(3, { status: 'migraine', sleep: 'okay' }, 10)
  const withPain = (days, pain_severity) =>
    days.map((day) => ({ ...day, pain_severity }))
  assert.deepEqual(
    buildInsightNotes(contextFor([...withPain(poor, 8), ...withPain(okay, 5)])),
    [
      'Pain was rated higher on migraine days when you slept poorly than on other migraine days.',
    ],
  )
  assert.deepEqual(
    buildInsightNotes(contextFor([...withPain(poor, 6), ...withPain(okay, 5)])),
    [],
  )
})

test('insight notes find symptoms that go together', () => {
  const both = spread(4, {
    status: 'migraine',
    symptoms: ['Nausea', 'Neck pain'],
  })
  const neither = spread(4, { status: 'migraine', symptoms: ['Fatigue'] }, 10)
  assert.deepEqual(buildInsightNotes(contextFor([...both, ...neither])), [
    'Nausea and neck pain tended to be logged on the same migraine days.',
  ])
})

test('insight notes spot runs of migraine days', () => {
  const first = spread(3, { status: 'migraine' })
  const second = spread(3, { status: 'migraine' }, 1)
  assert.match(
    buildInsightNotes(contextFor([...first, ...second]))[0],
    /right before or after another migraine day/,
  )
})

test('insight notes describe change only with recorded days on both sides', () => {
  const late = Array.from({ length: 5 }, (_, index) =>
    diaryDay(60 + index * 3, { status: 'migraine' }),
  )
  const early = Array.from({ length: 5 }, (_, index) =>
    diaryDay(index * 3, { status: 'migraine_free' }),
  )
  assert.match(
    buildInsightNotes(contextFor([...early, ...late]))[0],
    /more migraine days in the later part/,
  )
  assert.deepEqual(buildInsightNotes(contextFor(late)), [])
})

test('insight notes compare with earlier full months only when clear', () => {
  const month = (name, migraineDays) => ({ month: name, migraineDays })
  const notesFor = (earlierMonths) =>
    buildInsightNotes({ ...contextFor([]), migraineDays: 9, earlierMonths })
  assert.match(
    notesFor([month('2025-08', 8), month('2025-09', 7)])[0],
    /fewer migraine days per month/,
  )
  assert.deepEqual(notesFor([month('2025-08', 3), month('2025-09', 4)]), [])
  // October is split by the window, so only one full month remains.
  assert.deepEqual(notesFor([month('2025-09', 8), month('2025-10', 8)]), [])
})

const painNotes = [
  'Pain was rated higher on migraine days when you slept less than usual than on other migraine days.',
]

test('narrate prompt carries notes, not raw diary data', () => {
  const prompt = narratePrompt(painNotes, contextFor([]))
  assert.ok(prompt.includes(painNotes[0]))
  assert.match(prompt, /the last three months/)
  assert.match(prompt, /early impression/)
  assert.doesNotMatch(prompt, /"days"/)
})

test('narrate validation rejects unsupported wording and accepts plain text', () => {
  const reasonFor = (text) => validateNarrateText(text, painNotes).reason
  assert.equal(
    reasonFor("You've noticed a pattern in your migraines."),
    'reader-awareness',
  )
  assert.equal(reasonFor('You had neck pain on 75% of those days.'), 'number')
  assert.equal(reasonFor('Neck pain came up on four of your days.'), 'number')
  assert.equal(reasonFor('This might be worth exploring.'), 'filler')
  assert.equal(reasonFor('Short nights triggered your migraines.'), 'cause')
  assert.equal(
    reasonFor('Your pain was lower after short nights.'),
    'pain-lower',
  )
  assert.equal(reasonFor('Pain was higher when you slept more.'), 'sleep-more')
  assert.equal(reasonFor('Neck pain came up on most days.'), 'most')
  assert.equal(reasonFor('Neck pain came up every migraine day.'), 'overstated')
  assert.equal(reasonFor('Your migraine days cluster on Mondays.'), 'weekday')
  assert.deepEqual(validateNarrateText(goodSummary, painNotes), { ok: true })
})

test('insights narrate retries rejected wording, then falls back', async () => {
  const bad = "You've noticed a pattern in your migraines."
  const recovered = await narrate(painfulShortSleep, [bad, goodSummary])
  assert.deepEqual(recovered.body, { lines: [goodSummary] })
  assert.match(recovered.calls[1].at(-1).content, /what the diary shows/)
  const failed = await narrate(painfulShortSleep, [bad, bad])
  assert.equal(failed.calls.length, 2)
  assert.deepEqual(failed.body, { useFallback: true })
})

test('insights narrate skips the model when nothing stands out', async () => {
  const result = await narrate([], [goodSummary])
  assert.equal(result.calls.length, 0)
  assert.deepEqual(result.body, { useFallback: true })
})

test('parseNarrateLines drops lead-ins and caps length', () => {
  assert.deepEqual(
    parseNarrateLines('Here is the summary:\n\n"Neck pain came up often."'),
    ['Neck pain came up often.'],
  )
  const long = Array.from({ length: 120 }, () => 'word').join(' ')
  const lines = parseNarrateLines(`${long}.`)
  assert.equal(lines.length, 1)
  assert.ok(lines[0].split(/\s+/).length <= 80)
})
