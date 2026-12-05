export const INSIGHTS_NARRATE_PATH = '/api/insights/narrate/'
const MAX_FACTS = 4
const MAX_ALL_FACTS = 24
const MAX_NARRATE_DAYS = 400
const MAX_LINES = 3
const MAX_NARRATE_PER_SESSION_PER_DAY = 30
const NARRATE_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast'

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

export function isInsightFact(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    'kind' in value &&
    typeof value.kind === 'string'
  )
}

function isEarlierMonth(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.month === 'string' &&
    typeof value.label === 'string' &&
    typeof value.recordedDays === 'number' &&
    typeof value.migraineDays === 'number' &&
    typeof value.migraineFreeDays === 'number'
  )
}

const MAX_EARLIER_MONTHS = 36

function isSymptomOverview(value) {
  if (typeof value !== 'object' || value === null) return false
  if (
    !('migraineDayCount' in value) ||
    typeof value.migraineDayCount !== 'number'
  ) {
    return false
  }
  if (
    !('daysWithSymptoms' in value) ||
    typeof value.daysWithSymptoms !== 'number'
  ) {
    return false
  }
  if (!Array.isArray(value.items)) return false
  return value.items.every(
    (item) =>
      typeof item === 'object' &&
      item !== null &&
      typeof item.code === 'string' &&
      typeof item.label === 'string' &&
      typeof item.count === 'number' &&
      typeof item.shareOfMigraineDays === 'number',
  )
}

function isNarrateDiaryDay(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.date === 'string' &&
    typeof value.weekday === 'string' &&
    (value.status === 'migraine' || value.status === 'migraine_free') &&
    (value.sleep_duration === null ||
      typeof value.sleep_duration === 'string') &&
    (value.sleep === null || typeof value.sleep === 'string') &&
    (value.medication_taken === null ||
      typeof value.medication_taken === 'boolean') &&
    (value.on_period === null || typeof value.on_period === 'boolean') &&
    (value.pain_severity === null || typeof value.pain_severity === 'number') &&
    Array.isArray(value.symptoms) &&
    value.symptoms.every((symptom) => typeof symptom === 'string')
  )
}

export function isDiaryContext(value) {
  if (typeof value !== 'object' || value === null) return false
  if (!('recordedDays' in value) || typeof value.recordedDays !== 'number') {
    return false
  }
  if (!('migraineDays' in value) || typeof value.migraineDays !== 'number') {
    return false
  }
  if (
    !('migraineFreeDays' in value) ||
    typeof value.migraineFreeDays !== 'number'
  ) {
    return false
  }
  if (
    !('periodStart' in value) ||
    (value.periodStart !== null && typeof value.periodStart !== 'string')
  ) {
    return false
  }
  if (
    !('periodEnd' in value) ||
    (value.periodEnd !== null && typeof value.periodEnd !== 'string')
  ) {
    return false
  }
  if (
    !('calendarSpanDays' in value) ||
    (value.calendarSpanDays !== null &&
      typeof value.calendarSpanDays !== 'number')
  ) {
    return false
  }
  if (
    !('analysisTimeFrame' in value) ||
    typeof value.analysisTimeFrame !== 'string' ||
    value.analysisTimeFrame.length > 512
  ) {
    return false
  }
  if (
    !('analysisWindowDays' in value) ||
    typeof value.analysisWindowDays !== 'number'
  ) {
    return false
  }
  if (
    typeof value.windowStart !== 'string' ||
    typeof value.windowEnd !== 'string'
  ) {
    return false
  }
  if (!Array.isArray(value.earlierMonths)) return false
  if (
    value.earlierMonths.length > MAX_EARLIER_MONTHS ||
    !value.earlierMonths.every(isEarlierMonth)
  ) {
    return false
  }
  if (!Array.isArray(value.days) || value.days.length > MAX_NARRATE_DAYS) {
    return false
  }
  if (!value.days.every(isNarrateDiaryDay)) return false
  if (
    value.symptomOverview !== null &&
    value.symptomOverview !== undefined &&
    !isSymptomOverview(value.symptomOverview)
  ) {
    return false
  }
  return true
}

export function validateNarrateBody(body) {
  if (typeof body !== 'object' || body === null) return null
  if (typeof body.fingerprint !== 'string' || body.fingerprint.length > 128) {
    return null
  }
  if (!Array.isArray(body.facts) || body.facts.length === 0) return null
  if (body.facts.length > MAX_FACTS) return null
  if (!body.facts.every(isInsightFact)) return null
  const allFacts =
    body.allFacts === undefined
      ? null
      : Array.isArray(body.allFacts) &&
          body.allFacts.length <= MAX_ALL_FACTS &&
          body.allFacts.every(isInsightFact)
        ? body.allFacts
        : null
  if (body.allFacts !== undefined && !allFacts) return null
  const diaryContext =
    body.diaryContext === undefined
      ? null
      : isDiaryContext(body.diaryContext)
        ? body.diaryContext
        : null
  if (body.diaryContext !== undefined && !diaryContext) return null
  return {
    fingerprint: body.fingerprint,
    facts: body.facts,
    allFacts,
    diaryContext,
  }
}

export function parseNarrateLines(text) {
  if (typeof text !== 'string' || text.trim() === '') return []
  const byLines = text
    .split(/\n+/)
    .map((line) => line.replace(/^[-*]\s*/, '').trim())
    .filter(Boolean)
  const lines =
    byLines.length >= 1
      ? byLines
      : text
          .split(/(?<=[.!?])\s+/)
          .map((line) => line.trim())
          .filter(Boolean)
  return lines.slice(0, MAX_LINES)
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

export function narratePrompt(facts, options = {}) {
  const { allFacts = null, diaryContext = null } = options
  const allFactsBlock =
    allFacts != null && allFacts.length > facts.length
      ? `\nAdditional ranked pattern facts (same kinds, not shown on cards) as JSON:\n${JSON.stringify(allFacts)}`
      : ''
  const comparisonBlock =
    diaryContext?.earlierMonths != null && diaryContext.earlierMonths.length > 0
      ? `\nComparison data: earlierMonths lists monthly migraine totals before the rolling window. You may add one brief contrast only when it is clearly supported (for example more migraine days this quarter than in January–March). Do not invent month names or counts beyond earlierMonths and the recent diary rows.`
      : ''
  const timeFrameBlock =
    diaryContext?.analysisTimeFrame != null
      ? `\nTime scope: Pattern facts and recent diary rows describe only ${diaryContext.analysisTimeFrame}. Treat that as the primary story—say "the last three months" when analysisWindowDays is about 90. Mention the scope once, naturally, instead of vague wording like "so far" with no period.`
      : ''
  const diaryBlock =
    diaryContext != null
      ? `\nDiary days loaded in the app (structured fields only; no personal notes or medication names) as JSON:\n${JSON.stringify(diaryContext)}`
      : ''
  return `Write one short, friendly paragraph summarizing these migraine diary patterns.
Use only the data provided. Do not diagnose, predict, or invent numbers.
Speak directly to the reader ("you"). Sound conversational, not like a formal report.
Avoid stiff phrasing such as "based on your logs", "you reported", "statistics", or "was recorded".
Prefer natural sentences (for example: "You slept more than usual on 4 of 6 migraine days" or "Monday looks like a peak day for your migraines—3 of your 6 migraine days fell on Mondays").
When diary days are provided, weave in sleep, pain, medication taken (yes/no), on_period (menstruation yes/no when logged), and typical symptoms from those rows. When pattern facts mention menstruation, describe cycle timing cautiously using only the supplied counts.
For medication_share facts, the counts are migraine days only (where you answered whether you took medication). Say it like "you logged taking medication on 2 of 8 migraine days"—not as a share of all diary days. Do not treat medication and migraine as two independent tallies: never imply that taking medication predicts migraines, that migraines only happen when you medicate, or call out that migraines occurred on every day you took medication (that restates the same migraine-day subset).
When totals are small, stay cautious without claiming strong trends.
Weave the facts into a single flowing paragraph.
Return only the paragraph, no bullets or numbering. Highlighted pattern facts as JSON:
${JSON.stringify(facts)}${allFactsBlock}${timeFrameBlock}${comparisonBlock}${diaryBlock}`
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

  if (!env.AI?.run) {
    return Response.json({ useFallback: true })
  }

  try {
    const result = await env.AI.run(NARRATE_MODEL, {
      messages: [
        {
          role: 'system',
          content:
            'You write brief, conversational observations from supplied diary patterns. Use plain "you" language. No medical claims or diagnoses. Medication counts refer to migraine days only—describe them that way and do not suggest medication caused or coincided with migraines in a surprising way.',
        },
        {
          role: 'user',
          content: narratePrompt(body.facts, {
            allFacts: body.allFacts,
            diaryContext: body.diaryContext,
          }),
        },
      ],
    })
    const text =
      typeof result === 'string'
        ? result
        : (result?.response ?? result?.result?.response ?? '')
    const lines = parseNarrateLines(text)
    if (lines.length === 0) {
      return Response.json({ useFallback: true })
    }
    return Response.json(
      { lines },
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
