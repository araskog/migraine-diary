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

test('insights narrate requires authentication and AI binding', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async (url) => {
    if (url.pathname === '/api/session/') {
      return Response.json({
        user: { email: 'demo@test.example', isDemo: true },
      })
    }
    throw new Error(`Unexpected fetch: ${url.href}`)
  }
  const facts = [
    {
      kind: 'weekday_peak',
      weekday: 'Monday',
      count: 3,
      total: 5,
      share: 0.6,
      score: 1.8,
    },
  ]
  try {
    const withoutAi = await worker.fetch(
      new Request('https://diary.example.test/api/insights/narrate/', {
        method: 'POST',
        headers: {
          cookie: 'sessionid=synthetic',
          'x-csrftoken': 'token',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ fingerprint: 'abc', facts }),
      }),
      { API_ORIGIN: 'https://api.example.test' },
    )
    assert.equal(withoutAi.status, 200)
    assert.deepEqual(await withoutAi.json(), { useFallback: true })

    globalThis.fetch = async (url) => {
      if (url.pathname === '/api/session/') {
        return Response.json({
          user: { email: 'demo@test.example', isDemo: true },
        })
      }
      throw new Error(`Unexpected fetch: ${url.href}`)
    }
    let narrateMessages
    const withAi = await worker.fetch(
      new Request('https://diary.example.test/api/insights/narrate/', {
        method: 'POST',
        headers: {
          cookie: 'sessionid=synthetic',
          'x-csrftoken': 'token',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ fingerprint: 'abc', facts }),
      }),
      {
        API_ORIGIN: 'https://api.example.test',
        AI: {
          run: async (_model, options) => {
            narrateMessages = options.messages
            return {
              response:
                'Over the last three months, your migraine days have fallen on Mondays more than any other weekday.',
            }
          },
        },
      },
    )
    assert.match(narrateMessages[1].content, /fell on Monday more often/)
    const body = await withAi.json()
    assert.ok(body.lines.length >= 1)
  } finally {
    globalThis.fetch = original
  }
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

const symptomAndSleepFacts = [
  {
    kind: 'symptom_common',
    migraineDayCount: 8,
    items: [{ label: 'Neck pain', count: 4 }],
  },
  { kind: 'medication_share', yesCount: 6, answered: 8, share: 0.75 },
  {
    kind: 'sleep_duration_mode',
    value: 'more',
    count: 5,
    answered: 7,
    share: 5 / 7,
  },
]

test('insight notes put frequencies into words with the right denominator', () => {
  const notes = buildInsightNotes(symptomAndSleepFacts, null, {
    migraineDays: 8,
  })
  assert.deepEqual(notes, [
    'Neck pain was logged on about half of your migraine days.',
    'You took medication on most of the migraine days where you logged it.',
    'You slept more than usual on most of the migraine days where you logged sleep.',
  ])
})

test('insight notes mention a weekday only when it is the sole peak', () => {
  const fact = { kind: 'weekday_peak', weekday: 'Monday', count: 2, total: 5 }
  const daysOn = (weekdays) => ({
    migraineDays: weekdays.length,
    days: weekdays.map((weekday) => ({ weekday, status: 'migraine' })),
  })
  const tied = daysOn(['Monday', 'Monday', 'Friday', 'Friday', 'Sunday'])
  assert.deepEqual(buildInsightNotes([fact], null, tied), [])
  const clear = daysOn(['Monday', 'Monday', 'Friday', 'Tuesday', 'Sunday'])
  assert.equal(buildInsightNotes([fact], null, clear).length, 1)
})

test('insight notes compare with earlier full months only when clear', () => {
  const month = (name, migraineDays) => ({ month: name, migraineDays })
  const notesFor = (earlierMonths) =>
    buildInsightNotes([], null, {
      analysisWindowDays: 90,
      windowStart: '2025-10-08',
      migraineDays: 9,
      earlierMonths,
    })
  assert.match(
    notesFor([month('2025-08', 8), month('2025-09', 7)])[0],
    /fewer migraine days per month/,
  )
  assert.deepEqual(notesFor([month('2025-08', 3), month('2025-09', 4)]), [])
  // October is split by the window, so only one full month remains.
  assert.deepEqual(notesFor([month('2025-09', 8), month('2025-10', 8)]), [])
})

test('narrate prompt carries notes, not raw facts', () => {
  const notes = ['Neck pain was logged on most of your migraine days.']
  const prompt = narratePrompt(notes, {
    analysisWindowDays: 90,
    migraineDays: 3,
  })
  assert.ok(prompt.includes(notes[0]))
  assert.match(prompt, /the last three months/)
  assert.match(prompt, /early impression/)
  assert.doesNotMatch(prompt, /"kind"/)
})

test('narrate validation rejects unsupported wording and accepts plain text', () => {
  const notes = buildInsightNotes(symptomAndSleepFacts, null, {
    migraineDays: 8,
  })
  const reasonFor = (text) => validateNarrateText(text, notes).reason
  assert.equal(
    reasonFor("You've noticed a pattern in your migraines."),
    'reader-awareness',
  )
  assert.equal(reasonFor('You had neck pain on 75% of those days.'), 'number')
  assert.equal(reasonFor('Neck pain came up on four of your days.'), 'number')
  assert.equal(
    reasonFor('Neck pain came up often, which might be worth exploring.'),
    'filler',
  )
  assert.equal(reasonFor('Sleeping in triggers your migraines.'), 'cause')
  assert.equal(reasonFor('You slept less than usual.'), 'sleep-less')
  assert.equal(reasonFor('Neck pain came up every migraine day.'), 'every')
  assert.equal(
    reasonFor('Your migraine days cluster on Mondays.'),
    'weekday-Monday',
  )
  assert.equal(reasonFor('Neck pain came up on nearly all days.'), 'nearly-all')
  assert.deepEqual(
    validateNarrateText(
      'Over the last three months, you slept longer than usual on most of the migraine days where you logged sleep. Neck pain was part of about half of your migraine days.',
      notes,
    ),
    { ok: true },
  )
})

test('insights narrate retries rejected wording, then falls back', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async () =>
    Response.json({ user: { email: 'demo@test.example', isDemo: true } })
  const bad = "You've noticed a pattern in your migraines."
  const good = 'Neck pain was part of about half of your migraine days.'
  async function narrate(replies) {
    const calls = []
    const response = await worker.fetch(
      new Request('https://diary.example.test/api/insights/narrate/', {
        method: 'POST',
        headers: { cookie: 'sessionid=retry', 'x-csrftoken': 'token' },
        body: JSON.stringify({
          fingerprint: 'abc',
          facts: symptomAndSleepFacts,
        }),
      }),
      {
        API_ORIGIN: 'https://api.example.test',
        AI: {
          run: async (_model, options) => {
            calls.push(options.messages)
            return { response: replies[calls.length - 1] }
          },
        },
      },
    )
    return { calls, body: await response.json() }
  }
  try {
    const recovered = await narrate([bad, good])
    assert.deepEqual(recovered.body, { lines: [good] })
    assert.match(recovered.calls[1].at(-1).content, /what the diary shows/)
    const failed = await narrate([bad, bad])
    assert.equal(failed.calls.length, 2)
    assert.deepEqual(failed.body, { useFallback: true })
  } finally {
    globalThis.fetch = original
  }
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
