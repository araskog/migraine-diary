import assert from 'node:assert/strict'
import test from 'node:test'
import worker, {
  buildInsightNotes,
  findMisstatedNote,
  findTextProblem,
  narratePrompt,
  narrateQuizPrompt,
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

/** Clear findings only, without the hints and facts that fill up. */
const noteTexts = (...context) =>
  buildInsightNotes(contextFor(...context))
    .filter((note) => !note.hint && !note.optional)
    .map((note) => note.text)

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

/** Quiz reply: the finding is confirmed, the two facts are left out. */
const confirmed = '1: A\n2: C\n3: C'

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
  const withAi = await narrate(painfulShortSleep, [
    goodSummary,
    confirmed,
    'OK',
  ])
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
  assert.deepEqual(noteTexts([...migraine, ...free]), [
    'On days with an answer, you slept less than usual on 100% of migraine days but 0% of migraine-free days.',
  ])
  // Unanswered sleep on migraine-free days is not evidence of usual sleep.
  const unanswered = free.map((day) => ({ ...day, sleep_duration: null }))
  assert.deepEqual(noteTexts([...migraine, ...unanswered]), [])
})

test('insight notes connect pain with what else was logged', () => {
  const poor = spread(4, { status: 'migraine', sleep: 'poor' })
  const okay = spread(4, { status: 'migraine', sleep: 'okay' }, 10)
  const withPain = (days, pain_severity) =>
    days.map((day) => ({ ...day, pain_severity }))
  assert.deepEqual(noteTexts([...withPain(poor, 8), ...withPain(okay, 5)]), [
    'Pain averaged 8 out of 10 on migraine days when you slept poorly, but 5 on other migraine days.',
  ])
  assert.deepEqual(noteTexts([...withPain(poor, 6), ...withPain(okay, 5)]), [])
})

test('insight notes find symptoms that go together', () => {
  const both = spread(5, {
    status: 'migraine',
    symptoms: ['Nausea', 'Neck pain'],
  })
  const neither = spread(5, { status: 'migraine', symptoms: ['Fatigue'] }, 10)
  assert.deepEqual(noteTexts([...both, ...neither]), [
    'Nausea and neck pain tended to come on the same days: 5 migraine days had both.',
  ])
})

test('insight notes spot runs only beyond what chance would give', () => {
  const runs = [
    ...spread(3, { status: 'migraine' }),
    ...spread(3, { status: 'migraine' }, 1),
  ]
  const free = spread(24, { status: 'migraine_free' }, 2)
  assert.deepEqual(noteTexts([...runs, ...free]), [
    '6 of your 6 migraine days came right before or after another migraine day.',
  ])
  // In a short diary with this many migraine days, neighbors are expected.
  assert.deepEqual(noteTexts(runs), [])
})

const dailyFrom = (start, count, migraineDays) =>
  Array.from({ length: count }, (_, index) =>
    diaryDay(start + index * 2, {
      status: index < migraineDays ? 'migraine' : 'migraine_free',
    }),
  )

test('insight notes describe change only when logging is comparable', () => {
  assert.deepEqual(
    noteTexts([...dailyFrom(0, 20, 1), ...dailyFrom(46, 20, 8)]),
    [
      'You logged 8 migraine days in the later half of this period, against 1 in the earlier half.',
    ],
  )
  // More migraine days, but only because more days were recorded.
  assert.deepEqual(
    noteTexts([...dailyFrom(0, 10, 3), ...dailyFrom(46, 22, 7)]),
    [],
  )
  assert.deepEqual(noteTexts(dailyFrom(46, 20, 6)), [])
})

test('insight notes compare with well-recorded months right before', () => {
  const month = (name, migraineDays, recordedDays = 25) => ({
    month: name,
    migraineDays,
    recordedDays,
  })
  // 45 recorded days with 6 migraine days, evenly spread: 2 a month.
  const days = Array.from({ length: 45 }, (_, index) =>
    diaryDay(index * 2, {
      status: index % 8 === 0 ? 'migraine' : 'migraine_free',
    }),
  )
  const notesFor = (...months) => noteTexts(days, months)
  assert.deepEqual(notesFor(month('2025-08', 9), month('2025-09', 9)), [
    'You logged 2 migraine days per month in this period, against 9 in the months before it.',
  ])
  assert.deepEqual(notesFor(month('2025-08', 3), month('2025-09', 3)), [])
  assert.deepEqual(notesFor(month('2023-01', 8), month('2023-02', 8)), [])
  assert.deepEqual(notesFor(month('2025-08', 8, 9), month('2025-09', 8, 9)), [])
  // October is split by the window, so only one full month remains.
  assert.deepEqual(notesFor(month('2025-09', 8), month('2025-10', 8)), [])
})

const painNotes = buildInsightNotes(contextFor(painfulShortSleep)).slice(0, 1)

test('insight notes always have something to say about migraine days', () => {
  const textsFor = (days) =>
    buildInsightNotes(contextFor(days)).map((note) => note.text)
  assert.deepEqual(textsFor([]), [])
  assert.deepEqual(textsFor([diaryDay(3, { status: 'migraine' })]), [
    'You logged 1 migraine day in this period.',
  ])
  const migraine = (offset, sleep_duration, pain_severity) =>
    diaryDay(offset, { status: 'migraine', sleep_duration, pain_severity })
  assert.deepEqual(
    textsFor([
      migraine(3, 'less', 7),
      migraine(10, 'less', 6),
      migraine(30, 'usual', 5),
      migraine(41, 'usual', 5),
    ]),
    [
      'Pain averaged 6.5 out of 10 on migraine days when you slept less than usual, but 5 on other migraine days. This is only a hint and may be chance.',
      'You logged 4 migraine days in this period, with pain rated from 5 to 7 out of 10 and 5.8 on average.',
      'Logged migraine days came 7 to 20 days apart.',
    ],
  )
})

test('insight notes tell what changed in a stretch without migraines', () => {
  // Migraines on days 0-48, then none; poor sleep until then.
  const diary = (poorUntil, step = 1) =>
    Array.from({ length: 90 }, (_, index) =>
      diaryDay(index, {
        status: index % 8 === 0 && index <= 48 ? 'migraine' : 'migraine_free',
        sleep: index <= poorUntil && index % 2 === 0 ? 'poor' : 'okay',
      }),
    ).filter((_, index) => index <= 48 || index % step === 0)
  const quiet =
    'You logged no migraine days in the last 41 days, but 7 in the rest of this period.'
  assert.deepEqual(noteTexts(diary(48)).slice(0, 2), [
    quiet,
    'During the stretch without migraine days, you slept poorly on 0% of days with an answer, but on 51% in the rest of this period.',
  ])
  assert.equal(noteTexts(diary(89))[0], quiet)
  assert.ok(!noteTexts(diary(89)).some((text) => /the stretch/.test(text)))
  // Too few recorded days to know that there were no migraines.
  assert.ok(!noteTexts(diary(48, 5)).some((text) => /no migraine/.test(text)))
  // A break that has ended.
  const ended = diary(48).map((day, index) =>
    index === 85 ? { ...day, status: 'migraine' } : day,
  )
  assert.match(noteTexts(ended)[0], /for 36 days in a row, but 8 /)
})

test('insight notes tell what changed when migraine days became fewer', () => {
  const days = Array.from({ length: 90 }, (_, index) =>
    diaryDay(index, {
      status:
        index < 45
          ? index % 5 === 0
            ? 'migraine'
            : 'migraine_free'
          : index % 20 === 0
            ? 'migraine'
            : 'migraine_free',
      sleep: index < 45 ? 'poor' : 'good',
    }),
  )
  assert.deepEqual(noteTexts(days).slice(0, 2), [
    'You logged 2 migraine days in the later half of this period, against 9 in the earlier half.',
    'During the later half of this period, you slept poorly on 0% of days with an answer, but on 100% in the earlier half.',
  ])
})

test('insight notes compare before and since a preventive medication', () => {
  const diary = (before, since) =>
    Array.from({ length: 90 }, (_, index) =>
      diaryDay(index, {
        status:
          index % (index < 40 ? before : since) === 0
            ? 'migraine'
            : 'migraine_free',
      }),
    )
  const started = (offset, name = 'Sample preventive') => ({
    name,
    startedOn: diaryDay(offset).date,
  })
  const noteFor = (days, ...preventives) =>
    buildInsightNotes(contextFor(days, [], preventives)).find((note) =>
      note.text.includes('since you started'),
    )
  const fewer = noteFor(diary(4, 25), started(40))
  assert.equal(
    fewer.text,
    'You logged migraine on 4% of recorded days since you started Sample preventive 49 days ago, against 25% before.',
  )
  assert.equal(fewer.answer, 'B')
  assert.equal(noteFor(diary(8, 5), started(40)).hint, true)
  assert.match(noteFor(diary(5, 5), started(40)).options[1], /about as often/)
  assert.match(
    noteFor(diary(4, 25), started(40), started(40, 'Other')).text,
    /started Sample preventive and Other/,
  )
  // Too soon to compare, or too few recorded days.
  assert.equal(noteFor(diary(4, 25), started(80)), undefined)
  const sparse = diary(4, 25).filter((_, index) => index % 4 === 0)
  assert.equal(noteFor(sparse, started(40)), undefined)
})

test('hints must be described as uncertain', async () => {
  const days = [
    ...spread(2, {
      status: 'migraine',
      sleep_duration: 'less',
      pain_severity: 7,
    }),
    ...spread(
      6,
      { status: 'migraine', sleep_duration: 'usual', pain_severity: 6 },
      5,
    ),
  ]
  const hedged = `This is only a hint, but ${goodSummary}`
  const { calls, body } = await narrate(days, [
    goodSummary,
    hedged,
    confirmed,
    'OK',
  ])
  assert.match(calls[1].at(-1).content, /only a hint/)
  assert.deepEqual(body, { lines: [hedged] })
})

test('narrate prompt carries findings and marks early impressions', () => {
  const prompt = narratePrompt(painNotes, true)
  assert.ok(prompt.includes(painNotes[0].text))
  assert.match(prompt, /early impression/)
  assert.doesNotMatch(narratePrompt(painNotes, false), /early impression/)
})

test('narrate validation enforces the voice', () => {
  for (const [text, problem] of [
    ['', /empty/],
    ["You've noticed a pattern in your migraines.", /had noticed/],
    ['This might be worth exploring.', /filler/],
    ['Try to rest, and consider seeing a doctor.', /advice/],
    ['Short nights triggered your migraines.', /cause/],
    ['The medication seems to have helped.', /helped or worked/],
    ['Your migraine days cluster on Mondays.', /weekday/],
  ]) {
    assert.match(findTextProblem(text, painNotes, false), problem)
  }
  const natural =
    'Your most painful migraine days were considerably often the ones after short nights.'
  assert.equal(findTextProblem(natural, painNotes, false), null)
  assert.match(findTextProblem(natural, painNotes, true), /early impression/)
  assert.equal(findTextProblem(`So far, ${natural}`, painNotes, true), null)
})

test('narrate validation accepts only numbers from the findings', () => {
  const problem = (text) => findTextProblem(text, painNotes, false)
  assert.equal(
    problem('In the last 3 months, pain averaged 8 after short nights, not 5.'),
    null,
  )
  assert.match(problem('Pain averaged 7.5 after short nights.'), /7\.5/)
  assert.match(problem('You slept less on 75% of those days.'), /75/)
})

test('narrate quiz hides the findings and exposes reversed statements', () => {
  const quiz = narrateQuizPrompt(goodSummary, painNotes)
  assert.ok(quiz.includes(goodSummary))
  assert.ok(!quiz.includes(painNotes[0].text))
  const notes = [painNotes[0], { ...painNotes[0], answer: 'B' }]
  assert.equal(findMisstatedNote('1: A\n2: B', notes), null)
  assert.equal(findMisstatedNote('1. A\n2. B', notes), null)
  assert.equal(findMisstatedNote('1: B\n2: B', notes), notes[0])
  assert.equal(findMisstatedNote('1: A\n2: C', notes), notes[1])
  assert.equal(findMisstatedNote('1: A', notes), notes[1])
  // Facts may be left out, but not misstated.
  const fact = { ...painNotes[0], answer: 'B', optional: true }
  assert.equal(findMisstatedNote('1: C', [fact]), null)
  assert.equal(findMisstatedNote('1: A', [fact]), fact)
})

test('insights narrate retries rejected text, then falls back', async () => {
  const bad = "You've noticed a pattern in your migraines."
  const recovered = await narrate(painfulShortSleep, [
    bad,
    goodSummary,
    confirmed,
    'OK',
  ])
  assert.deepEqual(recovered.body, { lines: [goodSummary] })
  assert.match(recovered.calls[1].at(-1).content, /what the diary shows/)
  const failed = await narrate(painfulShortSleep, [bad, bad, bad])
  assert.equal(failed.calls.length, 3)
  assert.deepEqual(failed.body, { useFallback: true })
})

test('insights narrate drops text that the AI checks do not approve', async () => {
  const rejected = await narrate(painfulShortSleep, [
    goodSummary,
    '1: B',
    goodSummary,
    confirmed,
    'WRONG',
    '',
  ])
  assert.equal(rejected.calls.length, 6)
  assert.match(rejected.calls[2].at(-1).content, /did not clearly say this/)
  assert.deepEqual(rejected.body, { useFallback: true })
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
  const smaller = await narrate(
    painfulShortSleep,
    [goodSummary, confirmed, 'OK'],
    {
      unavailable: ['70b'],
    },
  )
  assert.deepEqual(smaller.body, { lines: [goodSummary] })
  const none = await narrate(painfulShortSleep, [], { unavailable: ['llama'] })
  assert.equal(none.status, 502)
  assert.deepEqual(none.body, { useFallback: true })
})
