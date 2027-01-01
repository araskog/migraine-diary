import assert from 'node:assert/strict'
import test from 'node:test'
import worker, {
  buildDiaryStats,
  findTextProblem,
  narratePrompt,
  parseNarrateText,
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
    sleep_duration: null,
    sleep: null,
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

function contextFor(days, earlierMonths = [], preventives = []) {
  return {
    analysisWindowDays: 90,
    windowStart: WINDOW_START,
    days,
    earlierMonths,
    preventives,
  }
}

const goodSummary =
  'Over the last three months, your pain was rated higher on migraine days when you slept less than usual than on the others.'

const painfulShortSleep = [
  ...spread(4, {
    status: 'migraine',
    sleep_duration: 'less',
    pain_severity: 8,
  }),
  ...spread(
    4,
    { status: 'migraine', sleep_duration: 'usual', pain_severity: 5 },
    10,
  ),
]

/** Sends a narrate request; without replies the AI binding is missing. */
async function narrate(
  days,
  replies,
  { user = { email: 'demo@test.example' }, unavailable = [] } = {},
) {
  const original = globalThis.fetch
  globalThis.fetch = async (url) => {
    assert.equal(url.pathname, '/api/session/')
    return Response.json({ user })
  }
  const calls = []
  const AI = {
    run: async (model, options) => {
      if (unavailable.some((name) => model.includes(name))) {
        throw new Error('Model unavailable')
      }
      calls.push([...options.messages])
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
  const signedOut = await narrate(painfulShortSleep, [goodSummary], {
    user: null,
  })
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

test('diary stats compare migraine days with migraine-free days', () => {
  const free = spread(
    10,
    { status: 'migraine_free', sleep_duration: 'usual', on_period: false },
    2,
  )
  const stats = buildDiaryStats(contextFor([...painfulShortSleep, ...free]))
  assert.equal(stats.recordedDays, 18)
  assert.equal(stats.migraineDays.count, 8)
  assert.deepEqual(stats.migraineDays.sleepLength, {
    'less than usual': '4 of 8 days (50%)',
    usual: '4 of 8 days (50%)',
  })
  assert.deepEqual(stats.migraineFreeDays, {
    count: 10,
    sleepLength: { usual: '10 of 10 days (100%)' },
    sleepQuality: undefined,
    onPeriod: { no: '10 of 10 days (100%)' },
  })
  assert.equal(
    stats.migraineDays.painBySleepLength['less than usual'].averageOutOf10,
    8,
  )
  // Unanswered details are left out, not counted as "no".
  assert.equal(stats.migraineDays.onPeriod, undefined)
  assert.equal(stats.migraineDays.symptoms, undefined)
})

test('diary stats show change over time and since a preventive', () => {
  const days = Array.from({ length: 90 }, (_, index) =>
    diaryDay(index, {
      status: index < 50 && index % 5 === 0 ? 'migraine' : 'migraine_free',
      sleep: index < 50 ? 'poor' : 'good',
      symptoms: index === 0 ? ['Nausea'] : [],
    }),
  )
  const earlier = { month: '2025-09', recordedDays: 30, migraineDays: 7 }
  const stats = buildDiaryStats(
    contextFor(
      days,
      [earlier],
      [{ name: ' Sample\npreventive ', startedOn: diaryDay(50).date }],
    ),
  )
  assert.deepEqual(
    stats.overTime.map((part) => [part.when, part.migraineDaysOfRecorded]),
    [
      ['61 to 90 days ago', '6 of 30 days (20%)'],
      ['31 to 60 days ago', '4 of 30 days (13%)'],
      ['last 30 days', '0 of 30 days (0%)'],
    ],
  )
  assert.deepEqual(stats.overTime[2].sleepQuality, {
    good: '30 of 30 days (100%)',
  })
  assert.deepEqual(stats.monthsBeforeThisPeriod, [earlier])
  assert.deepEqual(stats.longestStretchWithoutLoggedMigraine, {
    days: 44,
    stillGoing: true,
  })
  assert.deepEqual(stats.preventiveMedication, [
    {
      name: 'Sample preventive',
      startedDaysAgo: 39,
      migraineDaysOfRecordedBefore: '10 of 50 days (20%)',
      migraineDaysOfRecordedSince: '0 of 40 days (0%)',
    },
  ])
  assert.deepEqual(stats.migraineDays.symptoms, {
    Nausea: '1 of 1 days (100%)',
  })
})

test('diary stats need only one migraine day', () => {
  assert.equal(buildDiaryStats(contextFor([])), null)
  const stats = buildDiaryStats(
    contextFor([diaryDay(3, { status: 'migraine' })]),
  )
  assert.equal(stats.migraineDays.count, 1)
  assert.equal(stats.overTime[2].migraineDaysOfRecorded, 'nothing recorded')
})

const stats = buildDiaryStats(contextFor(painfulShortSleep))

test('narrate prompt carries the stats and marks early impressions', () => {
  const prompt = narratePrompt(stats)
  assert.ok(prompt.includes(JSON.stringify(stats, null, 1)))
  assert.doesNotMatch(prompt, /early impression/)
  const few = buildDiaryStats(contextFor(painfulShortSleep.slice(0, 3)))
  assert.match(narratePrompt(few), /early impression/)
})

test('narrate validation enforces the voice', () => {
  for (const [text, problem] of [
    ['', /empty/],
    ["You've noticed a pattern in your migraines.", /had noticed/],
    ['This might be worth exploring.', /filler/],
    ['Try to rest, and consider seeing a doctor.', /advice/],
    ['Short nights triggered your migraines.', /cause/],
    ['The medication seems to have helped.', /helped or worked/],
  ]) {
    assert.match(findTextProblem(text, stats), problem)
  }
  assert.equal(findTextProblem(goodSummary, stats), null)
})

test('narrate validation accepts only numbers from the stats', () => {
  const problem = (text) => findTextProblem(text, stats)
  assert.equal(
    problem('In the last 3 months, pain averaged 8 out of 10, or 5/10 if not.'),
    null,
  )
  assert.match(problem('Pain averaged 7.3 after short nights.'), /7\.3/)
  assert.match(problem('You slept less on 77% of those days.'), /77/)
})

test('insights narrate retries rejected text, then falls back', async () => {
  const bad = "You've noticed a pattern in your migraines."
  const recovered = await narrate(painfulShortSleep, [bad, goodSummary])
  assert.deepEqual(recovered.body, { lines: [goodSummary] })
  assert.match(recovered.calls[1].at(-1).content, /what the diary shows/)
  const failed = await narrate(painfulShortSleep, [bad, bad, bad])
  assert.equal(failed.calls.length, 3)
  assert.deepEqual(failed.body, { useFallback: true })
})

test('insights narrate skips the model without migraine days', async () => {
  const result = await narrate([], [goodSummary])
  assert.equal(result.calls.length, 0)
  assert.deepEqual(result.body, { useFallback: true })
})

test('parseNarrateText drops lead-ins and unfinished sentences', () => {
  assert.equal(
    parseNarrateText('Here is the summary:\n\n"Neck pain came up often."'),
    'Neck pain came up often.',
  )
  assert.equal(
    parseNarrateText('One whole sentence. One cut'),
    'One whole sentence.',
  )
  assert.equal(parseNarrateText('Pain averaged 7.5 out'), '')
  assert.equal(parseNarrateText('word '.repeat(200)), '')
})

test('insights narrate uses the next model when one is unavailable', async () => {
  const smaller = await narrate(painfulShortSleep, [goodSummary], {
    unavailable: ['70b'],
  })
  assert.deepEqual(smaller.body, { lines: [goodSummary] })
  const none = await narrate(painfulShortSleep, [], { unavailable: ['llama'] })
  assert.equal(none.status, 502)
  assert.deepEqual(none.body, { useFallback: true })
})
