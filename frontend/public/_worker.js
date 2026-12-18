export const INSIGHTS_NARRATE_PATH = '/api/insights/narrate/'
const MAX_FACTS = 4
const MAX_ALL_FACTS = 24
const MAX_NARRATE_DAYS = 400
const MAX_LINES = 4
const MAX_NARRATE_WORDS = 130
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

function truncateToWordBudget(text, maxWords) {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length <= maxWords) return text.trim()
  const truncated = words.slice(0, maxWords).join(' ')
  const lastStop = Math.max(
    truncated.lastIndexOf('.'),
    truncated.lastIndexOf('!'),
    truncated.lastIndexOf('?'),
  )
  if (lastStop > truncated.length * 0.5) {
    return truncated.slice(0, lastStop + 1).trim()
  }
  return `${truncated.replace(/[,;:]\s*$/, '')}…`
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
  const limited = lines.slice(0, MAX_LINES)
  if (limited.length === 0) return []
  const joined = limited.join(' ')
  const budgeted = truncateToWordBudget(joined, MAX_NARRATE_WORDS)
  return budgeted ? [budgeted] : []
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

function narrateCountingRules(diaryContext) {
  const migraineTotal =
    diaryContext?.migraineDays != null
      ? diaryContext.migraineDays
      : null
  const totalLine =
    migraineTotal != null
      ? `Canonical migraine-day total in this analysis window: ${migraineTotal}. Whenever you mention how many migraine days the patterns cover, use this number—not a count you derive from diary rows.`
      : `Use each fact object's totals (for example weekday_peak.total, symptom_common.migraineDayCount)—never re-count migraine days from diary rows.`
  return `Counting rules (must match the numbered insight cards in the app):
${totalLine}
- weekday_peak: count and total are migraine days on that weekday vs all migraine days in the window (total must equal the canonical migraine-day total when provided).
- sleep_duration_mode: count is migraine days with that sleep amount; answered is migraine days where sleep duration was logged (answered can be lower than total). Use the fact's value (less/usual/more) for wording—do not contradict the labeled mode.
- medication_share: yesCount and answered are migraine days where medication yes/no was answered; answered can be lower than total migraine days.
- symptom_common: use each item's count with migraineDayCount as the denominator.
- menstruation_migraine_overlap: use only overlapCount, onPeriodCount, dayBeforeCount, and total from the fact. Do not infer cycle start, end, or length from on_period rows or calendar gaps.
Do not add second weekday peaks or other numbers that are not in the fact JSON. Do not sum weekday counts as if they should equal total unless a single weekday_peak fact says so.`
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
  const countingBlock = `\n${narrateCountingRules(diaryContext)}`
  const diaryBlock =
    diaryContext != null
      ? `\nDiary context (structured fields only; for tone and scope—not for re-counting). Prefer fact JSON for all numbers:\n${JSON.stringify(diaryContext)}`
      : ''
  return `Write a synthesis paragraph for migraine diary patterns. Scale length to how much additive insight you have—do not pad.

Length guide:
- If the patterns mostly stand alone with little new to connect: 1–2 sentences (about 35–55 words).
- If you can meaningfully tie patterns together, add context such as pain spread, or contrast with earlierMonths: up to a short paragraph (about 3–5 sentences, under 120 words).
Stop when you run out of relevant synthesis; never fill space by restating facts.

The reader will see numbered cards directly below that already state each pattern fact (weekday peaks, sleep on migraine days, common symptoms, medication counts, and similar). Do NOT restate those cards. Do not list every symptom, weekday, or count that already appears on a card. Skip reopening medication or sleep statistics unless you connect two patterns in one new sentence.

Your job is additive only: what stands out when the patterns are read together, cautious takeaways in plain language. Use only the supplied data. Do not diagnose, predict, or invent numbers. When totals are small, stay tentative.

Speak directly to the reader ("you"). Sound warm and direct, not stiff. Avoid filler such as "it's interesting to see", "keeping track over", "based on your logs", "you reported", or "statistics".

If you mention a number, use the exact numerators and denominators from the pattern fact JSON and counting rules below—never re-tally from diary rows. For medication_share facts, counts are migraine days only. Do not treat medication and migraine as independent tallies or imply medication caused migraines.

Use diary context only for synthesis (for example how pain varied), not to walk day by day. When pattern facts mention menstruation, describe cycle timing cautiously using only the supplied counts.
${timeFrameBlock}${comparisonBlock}
Return only the synthesis paragraph—no bullets, numbering, or headings.

Pattern facts shown on the cards as JSON:
${JSON.stringify(facts)}${allFactsBlock}${countingBlock}${diaryBlock}`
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
      max_tokens: 180,
      messages: [
        {
          role: 'system',
          content:
            'You write a variable-length synthesis from supplied diary patterns: brief when there is little to add beyond the cards, longer only when you have real cross-pattern or month-over-month insight. Numbered cards below already list each fact—never repeat them. If you use a number, take it from the fact JSON and counting rules; never re-tally from diary rows. Plain "you" language. No medical claims or diagnoses.',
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
