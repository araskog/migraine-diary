import assert from 'node:assert/strict'
import test from 'node:test'
import worker, { narratePrompt, parseNarrateLines } from '../public/_worker.js'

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
                'You slept more than usual on several migraine days. Monday looks like a peak day for your migraines.',
            }
          },
        },
      },
    )
    assert.match(narrateMessages[0].content, /synthesis/)
    assert.match(narrateMessages[1].content, /Do NOT restate those cards/)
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

test('narrate prompt asks for short synthesis without repeating cards', () => {
  const prompt = narratePrompt([
    {
      kind: 'sleep_duration_mode',
      value: 'more',
      label: 'More than usual',
      count: 4,
      answered: 8,
    },
  ])
  assert.match(prompt, /Scale length to how much additive insight/)
  assert.match(prompt, /Do NOT restate those cards/)
  assert.match(prompt, /additive only/)
  assert.match(prompt, /Counting rules/)
})

test('narrate prompt binds canonical migraine total from diary context', () => {
  const prompt = narratePrompt(
    [{ kind: 'weekday_peak', weekday: 'Thursday', count: 4, total: 11 }],
    {
      diaryContext: {
        migraineDays: 11,
        analysisTimeFrame: 'the last three months',
        days: [],
      },
    },
  )
  assert.match(prompt, /Canonical migraine-day total.*11/)
  assert.match(prompt, /Do not infer cycle start/)
})

test('parseNarrateLines caps length for long model output', () => {
  const word = 'word'
  const long = Array.from({ length: 120 }, () => word).join(' ')
  const lines = parseNarrateLines(`${long}.`)
  assert.equal(lines.length, 1)
  assert.ok(lines[0].split(/\s+/).length <= 130)
})

test('narrate prompt guides medication wording on migraine days only', () => {
  const prompt = narratePrompt([
    { kind: 'medication_share', yesCount: 2, answered: 8, share: 0.25 },
  ])
  assert.match(prompt, /medication_share/)
  assert.match(prompt, /migraine days only/)
  assert.match(prompt, /independent tallies/)
})

test('narrate prompt includes analysis time scope when diary context is set', () => {
  const prompt = narratePrompt(
    [{ kind: 'weekday_peak', weekday: 'Monday', count: 3, total: 6 }],
    {
      diaryContext: {
        analysisWindowDays: 90,
        recordedDays: 12,
        migraineDays: 6,
        migraineFreeDays: 6,
        windowStart: '2025-10-08',
        windowEnd: '2026-01-06',
        periodStart: '2025-12-01',
        periodEnd: '2026-01-06',
        calendarSpanDays: 37,
        analysisTimeFrame:
          'the last three months (2025-10-08 through 2026-01-06), with 12 diary days logged in that window',
        earlierMonths: [
          {
            month: '2025-08',
            label: 'August 2025',
            recordedDays: 4,
            migraineDays: 2,
            migraineFreeDays: 2,
          },
        ],
        days: [],
        symptomOverview: null,
      },
    },
  )
  assert.match(prompt, /last three months/)
  assert.match(prompt, /earlierMonths/)
})
