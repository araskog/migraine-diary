export const INSIGHTS_NARRATE_PATH = '/api/insights/narrate/'
const MAX_NARRATE_DAYS = 400
const MAX_EARLIER_MONTHS = 4
const MAX_PREVENTIVES = 20
const MAX_PREVENTIVE_NAME = 200
const MAX_NARRATE_WORDS = 130
const MAX_NARRATE_PER_SESSION_PER_DAY = 30
// In order of preference; the next is used when a model is unavailable.
const NARRATE_MODELS = [
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  '@cf/meta/llama-3.1-8b-instruct-fast',
]

const narrationCounts = new Map()

function isoDay() {
  return new Date().toISOString().slice(0, 10)
}

function sessionKey(request) {
  const cookie = request.headers.get('cookie') ?? ''
  const match = cookie.match(/(?:^|;\s*)sessionid=([^;]+)/)
  return match ? match[1] : null
}

function withinNarrateBudget(sessionId) {
  if (!sessionId) return false
  const key = `${sessionId}:${isoDay()}`
  const count = narrationCounts.get(key) ?? 0
  if (count >= MAX_NARRATE_PER_SESSION_PER_DAY) return false
  narrationCounts.set(key, count + 1)
  return true
}

const isDate = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value))

function isEarlierMonth(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.month === 'string' &&
    /^\d{4}-\d{2}$/.test(value.month) &&
    typeof value.recordedDays === 'number' &&
    typeof value.migraineDays === 'number'
  )
}

function isNarrateDiaryDay(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    isDate(value.date) &&
    (value.status === 'migraine' || value.status === 'migraine_free') &&
    (value.sleep_duration === null ||
      typeof value.sleep_duration === 'string') &&
    (value.sleep === null || typeof value.sleep === 'string') &&
    (value.on_period === null || typeof value.on_period === 'boolean') &&
    (value.pain_severity === null || typeof value.pain_severity === 'number') &&
    Array.isArray(value.symptoms) &&
    value.symptoms.every((symptom) => typeof symptom === 'string')
  )
}

function isPreventive(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.name === 'string' &&
    value.name.trim() !== '' &&
    value.name.length <= MAX_PREVENTIVE_NAME &&
    isDate(value.startedOn)
  )
}

export function isDiaryContext(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.analysisWindowDays === 'number' &&
    value.analysisWindowDays > 0 &&
    value.analysisWindowDays <= MAX_NARRATE_DAYS &&
    isDate(value.windowStart) &&
    Array.isArray(value.earlierMonths) &&
    value.earlierMonths.length <= MAX_EARLIER_MONTHS &&
    value.earlierMonths.every(isEarlierMonth) &&
    Array.isArray(value.preventives) &&
    value.preventives.length <= MAX_PREVENTIVES &&
    value.preventives.every(isPreventive) &&
    Array.isArray(value.days) &&
    value.days.length <= MAX_NARRATE_DAYS &&
    value.days.every(isNarrateDiaryDay)
  )
}

export function validateNarrateBody(body) {
  if (typeof body !== 'object' || body === null) return null
  if (typeof body.fingerprint !== 'string' || body.fingerprint.length > 128) {
    return null
  }
  if (!isDiaryContext(body.diaryContext)) return null
  return { fingerprint: body.fingerprint, diaryContext: body.diaryContext }
}

/** Keeps whole sentences only, within the word limit. */
function wholeSentences(text, maxWords) {
  const limited = text.trim().split(/\s+/).slice(0, maxWords).join(' ')
  // Not the point in "7.5".
  const stops = [...limited.matchAll(/[.!?](?!\d)/g)]
  return limited.slice(0, (stops.at(-1)?.index ?? -1) + 1)
}

export function parseNarrateText(text) {
  if (typeof text !== 'string') return ''
  const joined = text
    .split(/\n+/)
    .map((line) => line.replace(/^[-*]\s+/, '').trim())
    // Models sometimes add a lead-in such as "Here is the summary:".
    .filter((line) => line !== '' && !line.endsWith(':'))
    .join(' ')
    .replace(/^["“]|["”]$/g, '')
  return wholeSentences(joined, MAX_NARRATE_WORDS)
}

export async function hasAuthenticatedSession(request, apiOrigin) {
  const sessionUrl = new URL(apiOrigin)
  sessionUrl.pathname = '/api/session/'
  const headers = new Headers()
  const cookie = request.headers.get('cookie')
  if (!cookie) return false
  headers.set('cookie', cookie)
  const response = await fetch(sessionUrl, {
    headers,
    redirect: 'manual',
  })
  if (!response.ok) return false
  try {
    const body = await response.json()
    return Boolean(body?.user)
  } catch {
    return false
  }
}

const FEW_MIGRAINE_DAYS = 8
const MAX_ATTEMPTS = 3
const PART_DAYS = 30
const DAY_MS = 86_400_000
const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

const dayNumber = (date) => Math.round(Date.parse(date) / DAY_MS)
const isMigraine = (day) => day.status === 'migraine'

/** Such as "5 of 11 days (45%)", so the AI never has to calculate. */
const share = (count, total) =>
  `${count} of ${total} days (${Math.round((count / total) * 100)}%)`

/** How often each value was answered; undefined without answers. */
function shares(days, valueOf) {
  const answers = days.map(valueOf).filter((value) => value !== null)
  if (answers.length === 0) return undefined
  return Object.fromEntries(
    [...new Set(answers)]
      .sort()
      .map((value) => [
        value,
        share(answers.filter((a) => a === value).length, answers.length),
      ]),
  )
}

function painStats(days) {
  const ratings = days
    .map((day) => day.pain_severity)
    .filter((pain) => pain !== null)
  if (ratings.length === 0) return undefined
  const average = ratings.reduce((sum, pain) => sum + pain, 0) / ratings.length
  return {
    averageOutOf10: Math.round(average * 10) / 10,
    lowest: Math.min(...ratings),
    highest: Math.max(...ratings),
    ratedDays: ratings.length,
  }
}

const sleepLength = (day) =>
  !day.sleep_duration
    ? null
    : day.sleep_duration === 'usual'
      ? 'usual'
      : `${day.sleep_duration} than usual`
const sleepQuality = (day) => day.sleep || null
const onPeriod = (day) =>
  day.on_period === null ? null : day.on_period ? 'yes' : 'no'

const wellnessStats = (days) => ({
  sleepLength: shares(days, sleepLength),
  sleepQuality: shares(days, sleepQuality),
  onPeriod: shares(days, onPeriod),
})

const migraineShare = (days) =>
  days.length > 0
    ? share(days.filter(isMigraine).length, days.length)
    : 'nothing recorded'

function symptomStats(migraineDays) {
  const withSymptoms = migraineDays.filter((day) => day.symptoms.length > 0)
  const labels = [...new Set(withSymptoms.flatMap((day) => day.symptoms))]
  if (labels.length === 0) return undefined
  return Object.fromEntries(
    labels
      .sort()
      .map((label) => [
        label,
        share(
          withSymptoms.filter((day) => day.symptoms.includes(label)).length,
          withSymptoms.length,
        ),
      ]),
  )
}

/** Average pain on migraine days, by what else was logged. */
function painBy(migraineDays, valueOf) {
  const rated = migraineDays.filter(
    (day) => day.pain_severity !== null && valueOf(day) !== null,
  )
  if (rated.length === 0) return undefined
  return Object.fromEntries(
    [...new Set(rated.map(valueOf))]
      .sort()
      .map((value) => [
        value,
        painStats(rated.filter((day) => valueOf(day) === value)),
      ]),
  )
}

function longestBreak(migraineDays, end) {
  const numbers = migraineDays.map((day) => dayNumber(day.date))
  const gaps = numbers
    .sort((a, b) => a - b)
    .map((from, index) => ({
      days: (numbers[index + 1] ?? end) - from - 1,
      stillGoing: index === numbers.length - 1,
    }))
  return gaps.reduce((a, b) => (b.days >= a.days ? b : a))
}

/** The statistics that the AI writes about; null without migraine days. */
export function buildDiaryStats({
  days,
  earlierMonths,
  preventives,
  windowStart,
  analysisWindowDays,
}) {
  const migraineDays = days.filter(isMigraine)
  if (migraineDays.length === 0) return null
  const start = dayNumber(windowStart)
  const end = start + analysisWindowDays
  const between = (from, to) =>
    days.filter(
      (day) => dayNumber(day.date) >= from && dayNumber(day.date) < to,
    )
  const parts = Array.from(
    { length: Math.ceil(analysisWindowDays / PART_DAYS) },
    (_, index) => {
      const to = end - index * PART_DAYS
      const part = between(to - PART_DAYS, to)
      return {
        when:
          index === 0
            ? `last ${PART_DAYS} days`
            : `${index * PART_DAYS + 1} to ${(index + 1) * PART_DAYS} days ago`,
        migraineDaysOfRecorded: migraineShare(part),
        pain: painStats(part),
        ...wellnessStats(part),
      }
    },
  ).reverse()
  return {
    period: `last ${analysisWindowDays} days`,
    recordedDays: days.length,
    migraineDays: {
      count: migraineDays.length,
      pain: painStats(migraineDays),
      painBySleepLength: painBy(migraineDays, sleepLength),
      painBySleepQuality: painBy(migraineDays, sleepQuality),
      painByPeriod: painBy(migraineDays, onPeriod),
      symptoms: symptomStats(migraineDays),
      weekdays: shares(
        migraineDays,
        (day) => WEEKDAYS[new Date(day.date).getUTCDay()],
      ),
      ...wellnessStats(migraineDays),
    },
    migraineFreeDays: {
      count: days.length - migraineDays.length,
      ...wellnessStats(days.filter((day) => !isMigraine(day))),
    },
    overTime: parts,
    monthsBeforeThisPeriod: earlierMonths.map((month) => ({
      month: month.month,
      migraineDays: month.migraineDays,
      recordedDays: month.recordedDays,
    })),
    longestStretchWithoutLoggedMigraine: longestBreak(migraineDays, end),
    preventiveMedication: preventives.map(({ name, startedOn }) => ({
      name: name.trim().replace(/\s+/g, ' '),
      startedDaysAgo: end - 1 - dayNumber(startedOn),
      migraineDaysOfRecordedBefore: migraineShare(
        between(start, dayNumber(startedOn)),
      ),
      migraineDaysOfRecordedSince: migraineShare(
        between(dayNumber(startedOn), end),
      ),
    })),
  }
}

/** Wording that is never allowed, with the hint for another attempt. */
const VOICE_RULES = [
  {
    pattern:
      /\byou(?:['’]ve| have| may| might| may have| might have| will|['’]ll)?\s+(?:(?:also|probably|likely|already)\s+)?(?:notic|observ|spotted|realized|discovered)/i,
    hint: 'It claimed the reader had noticed something. Say what the diary shows instead.',
  },
  {
    pattern:
      /\b(?:worth (?:exploring|noting|considering|investigating|keeping|looking)|interesting(?:ly)?|explor(?:e|ing) further|based on your (?:logs|data|diary))\b/i,
    hint: 'It used a filler phrase.',
  },
  {
    pattern:
      /\b(?:should|try to|try \w+ing|consider(?:ing)?|recommend\w*|advi[cs]e\w*|doctors?|make sure|might help|could help)\b/i,
    hint: 'It gave advice. Only describe what the diary shows.',
  },
  {
    pattern:
      /\b(?:caus(?:e|es|ed|ing)|contribut\w*|thanks to|trigger\w*|leads? to|led to|due to|because)\b/i,
    hint: 'It suggested a cause. Only describe what was logged.',
  },
  {
    pattern: /\b(?:always|every (?:one|single|migraine))\b/i,
    hint: 'It overstated how often something happened.',
  },
  {
    pattern: /\b(?:help(?:s|ed|ing)|work(?:s|ed|ing)|effective\w*)\b/i,
    hint: 'It said that something helped or worked. Only describe what was logged.',
  },
  { pattern: /[[\]{}]/, hint: 'It contained a placeholder in brackets.' },
]

const numbersIn = (text) => text.match(/\d+(?:[.,]\d+)?/g) ?? []

/** Returns what is wrong with the text, or null when it can be shown. */
export function findTextProblem(text, stats) {
  if (text === '') return 'It was empty or had no complete sentence.'
  const broken = VOICE_RULES.find(({ pattern }) => pattern.test(text))
  if (broken) return broken.hint
  const known = new Set(numbersIn(JSON.stringify(stats)))
  const unknown = numbersIn(
    text.replace(/\b3 months\b|(?:out of |\/ ?)10\b/g, ''),
  ).find((number) => !known.has(number.replace(',', '.')))
  return unknown ? `The number ${unknown} is not in the statistics.` : null
}

const NARRATE_SYSTEM_PROMPT = `You write the analysis at the top of a personal migraine diary.

Tone:
- Write like a thoughtful friend who has read the whole diary: warm, clear and specific.
- Speak to the reader as "you", in everyday words and flowing sentences.
- Be calm and honest. Do not dramatize, cheer or give empty comfort.
- Describe what the diary shows. Never say what the reader has noticed or felt.
- Never diagnose, give advice, or say that something causes, prevents or helps against migraine. Say that things happened together or changed at the same time.`

export function narratePrompt(stats) {
  return `These are the statistics from someone's migraine diary:

${JSON.stringify(stats, null, 1)}

Write a short analysis of them for the reader.

- Write three to five sentences, at most 100 words, as one paragraph.
- Begin with what matters most. Choose the two to four most telling things and connect them, instead of going through everything.
- Look for what differs between migraine days and migraine-free days, what goes with more or less pain, and what changed over time. If migraine days became fewer or stopped, tell what else changed then, such as sleep or preventive medication.
- Compare percentages rather than counts when the number of days differs.
- Be careful with differences that rest on only a few days, and say that they are uncertain. Days that are not recorded are unknown, not migraine-free.
- Use a few numbers where they help. Copy them exactly, for the thing they belong to. Never calculate new ones.${
    stats.migraineDays.count < FEW_MIGRAINE_DAYS
      ? '\n- There are few migraine days so far, so make clear that this is an early impression.'
      : ''
  }

Return only the analysis.`
}

async function runModel(env, model, messages) {
  const result = await env.AI.run(model, {
    messages,
    max_tokens: 260,
    temperature: 0.5,
  })
  const text =
    typeof result === 'string'
      ? result
      : (result?.response ?? result?.result?.response)
  return typeof text === 'string' ? text : ''
}

/** Null when every attempt fails the checks. */
async function writeWithModel(env, model, stats) {
  const messages = [
    { role: 'system', content: NARRATE_SYSTEM_PROMPT },
    { role: 'user', content: narratePrompt(stats) },
  ]
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const reply = await runModel(env, model, messages)
    const text = parseNarrateText(reply)
    const problem = findTextProblem(text, stats)
    if (!problem) return text
    messages.push(
      { role: 'assistant', content: reply },
      {
        role: 'user',
        content: `That version cannot be used. ${problem} Write the analysis again and return only the analysis.`,
      },
    )
  }
  return null
}

async function writeAnalysis(env, stats) {
  let lastError
  for (const model of NARRATE_MODELS) {
    try {
      return await writeWithModel(env, model, stats)
    } catch (error) {
      lastError = error
    }
  }
  throw lastError
}

export async function handleInsightsNarrate(request, env) {
  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }
  if (!request.headers.get('x-csrftoken')) {
    return Response.json({ useFallback: true }, { status: 403 })
  }
  let apiOrigin
  try {
    apiOrigin = new URL(env.API_ORIGIN)
    if (
      apiOrigin.protocol !== 'https:' ||
      apiOrigin.pathname !== '/' ||
      apiOrigin.search ||
      apiOrigin.hash
    ) {
      throw new Error('Invalid API origin')
    }
  } catch {
    return Response.json({ useFallback: true }, { status: 503 })
  }

  const authed = await hasAuthenticatedSession(request, apiOrigin.href)
  if (!authed) {
    return Response.json({ useFallback: true }, { status: 401 })
  }

  const sessionId = sessionKey(request)
  if (!withinNarrateBudget(sessionId)) {
    return Response.json({ useFallback: true })
  }

  let body
  try {
    body = validateNarrateBody(await request.json())
  } catch {
    return Response.json({ useFallback: true }, { status: 400 })
  }
  if (!body) {
    return Response.json({ useFallback: true }, { status: 400 })
  }

  const stats = buildDiaryStats(body.diaryContext)
  if (!env.AI?.run || !stats) {
    return Response.json({ useFallback: true })
  }

  try {
    const text = await writeAnalysis(env, stats)
    if (!text) return Response.json({ useFallback: true })
    return Response.json(
      { lines: [text] },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch {
    return Response.json({ useFallback: true }, { status: 502 })
  }
}

export async function handleRequest(request, env) {
  const url = new URL(request.url)
  const { pathname } = url
  if (pathname === INSIGHTS_NARRATE_PATH) {
    return handleInsightsNarrate(request, env)
  }
  const proxied =
    pathname.startsWith('/api/') ||
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname.startsWith('/static/admin/')
  if (!proxied) {
    return env.ASSETS.fetch(request)
  }
  let upstream
  try {
    upstream = new URL(env.API_ORIGIN)
    if (
      upstream.protocol !== 'https:' ||
      upstream.pathname !== '/' ||
      upstream.search ||
      upstream.hash ||
      upstream.username ||
      upstream.password
    ) {
      throw new Error('Invalid API origin')
    }
  } catch {
    return new Response('API unavailable', { status: 503 })
  }
  upstream.pathname = url.pathname
  upstream.search = url.search
  const headers = new Headers(request.headers)
  headers.delete('host')
  headers.set('x-forwarded-host', url.host)
  headers.set('x-forwarded-proto', 'https')
  try {
    const response = await fetch(upstream, {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      redirect: 'manual',
    })
    const result = new Response(response.body, response)
    if (!pathname.startsWith('/static/admin/')) {
      result.headers.set('Cache-Control', 'no-store')
    }
    return result
  } catch {
    return new Response('API unavailable', { status: 502 })
  }
}

export default {
  async fetch(request, env) {
    return handleRequest(request, env)
  },
}
