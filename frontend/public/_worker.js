export const INSIGHTS_NARRATE_PATH = '/api/insights/narrate/'
const MAX_FACTS = 4
const MAX_ALL_FACTS = 24
const MAX_NARRATE_DAYS = 400
const MAX_LINES = 4
const MAX_NARRATE_WORDS = 80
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
  const lines = text
    .split(/\n+/)
    .map((line) => line.replace(/^[-*]\s*/, '').trim())
    // Small models sometimes add a lead-in such as "Here is the summary:".
    .filter((line) => line !== '' && !line.endsWith(':'))
  const limited = lines.slice(0, MAX_LINES)
  if (limited.length === 0) return []
  const joined = limited.join(' ').replace(/^["“]|["”]$/g, '')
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

const WEEKDAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]

const MAX_NOTES = 5
const FEW_MIGRAINE_DAYS = 5

function frequencyPhrase(count, total) {
  const share = count / total
  if (share >= 1) return 'every one of'
  if (share >= 0.85) return 'nearly all of'
  if (share > 0.55) return 'most of'
  if (share >= 0.45) return 'about half of'
  if (share >= 0.25) return 'some of'
  return 'a few of'
}

function sleepPhrase(value) {
  if (value === 'more') return 'slept more than usual'
  if (value === 'less') return 'slept less than usual'
  return 'had your usual amount of sleep'
}

/** True only when no other weekday has as many migraine days. */
function isSoleWeekdayPeak(fact, diaryContext) {
  if (fact.count < 2) return false
  if (fact.count * 2 > fact.total) return true
  const counts = new Map()
  for (const day of diaryContext?.days ?? []) {
    if (day.status !== 'migraine') continue
    counts.set(day.weekday, (counts.get(day.weekday) ?? 0) + 1)
  }
  if (counts.get(fact.weekday) !== fact.count) return false
  return [...counts].every(
    ([weekday, count]) => weekday === fact.weekday || count < fact.count,
  )
}

function factNotes(fact, diaryContext) {
  switch (fact.kind) {
    case 'weekday_peak':
      return isSoleWeekdayPeak(fact, diaryContext)
        ? [
            `Migraine days fell on ${fact.weekday} more often than on any other weekday.`,
          ]
        : []
    case 'sleep_duration_mode': {
      if (!(fact.count / fact.answered >= 0.45)) return []
      const scope =
        fact.answered === diaryContext?.migraineDays
          ? 'your migraine days'
          : 'the migraine days where you logged sleep'
      return [
        `You ${sleepPhrase(fact.value)} on ${frequencyPhrase(fact.count, fact.answered)} ${scope}.`,
      ]
    }
    case 'sleep_duration_weekday': {
      const label = String(fact.sleepLabel).toLowerCase()
      const value = label.startsWith('more')
        ? 'more'
        : label.startsWith('less')
          ? 'less'
          : 'usual'
      return [
        `Migraine days when you ${sleepPhrase(value)} fell on ${fact.weekday} more than would be expected.`,
      ]
    }
    case 'medication_share':
      return [
        `You took medication on ${frequencyPhrase(fact.yesCount, fact.answered)} the migraine days where you logged it.`,
      ]
    case 'symptom_common':
      return (fact.items ?? [])
        .slice(0, 2)
        .map(
          (item) =>
            `${item.label} was logged on ${frequencyPhrase(item.count, fact.migraineDayCount)} your migraine days.`,
        )
    case 'menstruation_migraine_overlap': {
      const timing =
        fact.dayBeforeCount === 0
          ? 'on a period day'
          : fact.onPeriodCount === 0
            ? 'on the day before a period day'
            : 'on a period day or the day before one'
      const phrase = frequencyPhrase(fact.overlapCount, fact.total)
      return [
        `${phrase[0].toUpperCase()}${phrase.slice(1)} your migraine days fell ${timing}.`,
      ]
    }
    default:
      return []
  }
}

/** Compares logged migraine days per month; null unless the gap is clear. */
function comparisonNote(diaryContext) {
  if (!diaryContext?.analysisWindowDays) return null
  // The month in which the window starts is only partly "earlier".
  const windowMonth = String(diaryContext.windowStart).slice(0, 7)
  const months = (diaryContext.earlierMonths ?? [])
    .filter((month) => month.month < windowMonth)
    .slice(-3)
  if (months.length < 2) return null
  const earlier =
    months.reduce((sum, month) => sum + month.migraineDays, 0) / months.length
  const recent =
    diaryContext.migraineDays / (diaryContext.analysisWindowDays / 30)
  if (Math.abs(recent - earlier) < 2) return null
  if (recent >= earlier * 1.5) {
    return 'You logged more migraine days per month in this period than in the months before it.'
  }
  if (earlier >= recent * 1.5) {
    return 'You logged fewer migraine days per month in this period than in the months before it.'
  }
  return null
}

/**
 * Plain-language notes the model rephrases. Frequencies are worded here, in
 * code, so the model never has to interpret or attribute a number.
 */
export function buildInsightNotes(cardFacts, allFacts, diaryContext) {
  const facts = allFacts?.length > 0 ? allFacts : cardFacts
  const notes = facts
    .flatMap((fact) => factNotes(fact, diaryContext))
    .slice(0, MAX_NOTES)
  const comparison = comparisonNote(diaryContext)
  if (comparison) notes.push(comparison)
  return notes
}

const NUMBER_WORDS =
  'two|three|four|five|six|seven|eight|nine|ten|eleven|twelve'

const STYLE_RULES = [
  { reason: 'number', pattern: /\d|%|\bper ?cent\b/i },
  {
    reason: 'number',
    pattern: new RegExp(
      `\\b(?:${NUMBER_WORDS})\\s+(?:(?:out )?of|days?|times|migraines?)\\b`,
      'i',
    ),
  },
  {
    reason: 'reader-awareness',
    pattern:
      /\byou(?:['’]ve| have| may| might| may have| might have| will|['’]ll)?\s+(?:(?:also|probably|likely|already)\s+)?(?:notic|observ|spotted|realized|discovered)/i,
  },
  {
    reason: 'filler',
    pattern:
      /\b(?:worth (?:exploring|noting|considering|investigating|keeping|looking)|interesting(?:ly)?|explor(?:e|ing) further|based on your (?:logs|data|diary))\b/i,
  },
  {
    reason: 'cause',
    pattern:
      /\b(?:caus(?:e|es|ed|ing)|trigger\w*|leads? to|led to|due to|because)\b/i,
  },
  { reason: 'placeholder', pattern: /[[\]{}]/ },
]

/** Wording that may appear only when a note says the same thing. */
const SUPPORTED_WORDING = [
  {
    reason: 'most',
    pattern: /\b(?:most(?!\s+(?:often|common|frequent))|mostly|majority)\b/i,
    support: /\b(?:most|nearly all|every one) of\b/i,
  },
  {
    reason: 'half',
    pattern: /\bhalf\b/i,
    support: /\babout half of\b/i,
  },
  {
    reason: 'nearly-all',
    pattern: /\b(?:nearly|almost) (?:all|every)\b/i,
    support: /\bnearly all of\b/i,
  },
  {
    reason: 'every',
    pattern:
      /\balways\b|(?<!(?:nearly|almost) )\b(?:every (?:one|single|migraine)|all (?:of )?(?:your|the|these|those))\b/i,
    support: /\bevery one of\b/i,
  },
  {
    reason: 'sleep-less',
    pattern:
      /\b(?:less sleep|slept (?:less|shorter)|sle(?:ep|eping) (?:was )?(?:less|shorter)|fewer hours of sleep|shorter sleep)\b/i,
    support: /slept less than usual/i,
  },
  {
    reason: 'sleep-more',
    pattern:
      /\b(?:more sleep|slept (?:more|longer)|sle(?:ep|eping) (?:was )?(?:more|longer)|extra sleep|longer sleep)\b/i,
    support: /slept more than usual/i,
  },
  {
    reason: 'sleep-usual',
    pattern:
      /(?<!than (?:your |the )?)\b(?:usual (?:amount of )?sleep|typical sleep|normal sleep)\b/i,
    support: /usual amount of sleep/i,
  },
  {
    reason: 'sleep',
    pattern: /\b(?:sleep|sleeping|slept)\b/i,
    support: /\b(?:sleep|slept)\b/i,
  },
  ...WEEKDAY_NAMES.map((name) => ({
    reason: `weekday-${name}`,
    pattern: new RegExp(`\\b${name}s?\\b`, 'i'),
    support: new RegExp(`\\b${name}\\b`),
  })),
]

export function validateNarrateText(text, notes) {
  if (typeof text !== 'string' || text.trim() === '') {
    return { ok: false, reason: 'empty' }
  }
  const broken = STYLE_RULES.find(({ pattern }) => pattern.test(text))
  if (broken) return { ok: false, reason: broken.reason }
  const noteText = notes.join('\n')
  const unsupported = SUPPORTED_WORDING.find(
    ({ pattern, support }) => pattern.test(text) && !support.test(noteText),
  )
  if (unsupported) return { ok: false, reason: unsupported.reason }
  return { ok: true }
}

const NARRATE_SYSTEM_PROMPT = `You write the short summary at the top of a migraine diary. You sound like a thoughtful friend who has read the diary: calm, clear and specific. You describe what was logged. You never diagnose, explain causes or give advice.`

export function narratePrompt(notes, diaryContext = null) {
  const period =
    diaryContext?.analysisWindowDays === 90
      ? 'the last three months'
      : 'the recent period'
  const tentative =
    diaryContext?.migraineDays != null &&
    diaryContext.migraineDays < FEW_MIGRAINE_DAYS
      ? '\n- Only a few migraine days are logged, so say that this is an early impression.'
      : ''
  return `Rewrite these notes about ${period} as one short, natural paragraph for the person who keeps the diary.

Notes:
${notes.map((note) => `- ${note}`).join('\n')}

How to write it:
- One to three sentences, at most 60 words. Fewer notes means fewer sentences.
- Start with the most striking note, not with an introduction. Mention ${period} once.
- Speak to the reader as "you". Tell them what the diary shows; never say what they have noticed, seen or felt.
- Use everyday words. Join related notes smoothly instead of listing them.
- Use no digits, percentages or counts. The exact numbers are shown below your text. Keep how often things happened as the notes put it ("most of", "about half of").
- Add nothing that is not in the notes. Each note stands alone: do not say that two things happened on the same days or that one led to the other.
- End when the notes are covered. No advice and no closing remark.${tentative}

Bad: "You've noticed a pattern in your migraines. You experienced [symptom] on [number]% of those days, which might be worth exploring further."
Good: "[Symptom] has been part of most of your migraine days over ${period}. [Another note, in plain words]."

Return only the paragraph.`
}

function narrateModelText(result) {
  return typeof result === 'string'
    ? result
    : (result?.response ?? result?.result?.response ?? '')
}

async function runNarrate(messages, env) {
  const result = await env.AI.run(NARRATE_MODEL, {
    max_tokens: 180,
    temperature: 0.3,
    messages,
  })
  return narrateModelText(result)
}

const RETRY_HINTS = {
  number: 'It used a number or percentage. Use none.',
  'reader-awareness':
    'It claimed the reader had noticed something. Say what the diary shows instead.',
  filler: 'It used a filler phrase or suggestion. Only describe the notes.',
  cause: 'It suggested a cause. Only describe what was logged.',
  placeholder: 'It contained a placeholder in brackets. Use the real notes.',
}

function narrateRetryUserMessage(reason) {
  const hint =
    RETRY_HINTS[reason] ??
    'It said something the notes do not support. Keep to the notes and how often they say things happened.'
  return `That version cannot be used. ${hint} Write the paragraph again and return only the paragraph.`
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

  const notes = buildInsightNotes(
    body.facts,
    body.allFacts,
    body.diaryContext,
  )
  if (!env.AI?.run || notes.length === 0) {
    return Response.json({ useFallback: true })
  }

  try {
    const messages = [
      { role: 'system', content: NARRATE_SYSTEM_PROMPT },
      { role: 'user', content: narratePrompt(notes, body.diaryContext) },
    ]
    let text = await runNarrate(messages, env)
    let lines = parseNarrateLines(text)
    let validation = validateNarrateText(lines[0], notes)
    if (lines.length > 0 && !validation.ok) {
      text = await runNarrate(
        [
          ...messages,
          { role: 'assistant', content: text },
          { role: 'user', content: narrateRetryUserMessage(validation.reason) },
        ],
        env,
      )
      lines = parseNarrateLines(text)
      validation = validateNarrateText(lines[0], notes)
    }
    if (lines.length === 0 || !validation.ok) {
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
