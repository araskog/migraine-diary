export const INSIGHTS_NARRATE_PATH = '/api/insights/narrate/'
const MAX_FACTS = 4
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

const MAX_NOTES = 3
const FEW_MIGRAINE_DAYS = 8
// Minimum days on each side of a comparison, and the gap that counts as clear.
const MIN_CONTRAST_DAYS = 5
const MIN_CONTRAST_GAP = 0.3
const MIN_PAIN_DAYS = 3
const MIN_PAIN_GAP = 1.5
const MIN_PAIR_DAYS = 4
const MIN_PAIR_GAP = 0.5
const DAY_MS = 86_400_000

/** `has` returns null when the day holds no answer, so gaps never count as "no". */
const DAY_TRAITS = [
  {
    clause: 'you slept less than usual',
    has: (day) => day.sleep_duration && day.sleep_duration === 'less',
  },
  {
    clause: 'you slept more than usual',
    has: (day) => day.sleep_duration && day.sleep_duration === 'more',
  },
  {
    clause: 'you slept poorly',
    has: (day) => day.sleep && day.sleep === 'poor',
  },
  { clause: 'you were on your period', has: (day) => day.on_period },
]

function symptomTraits(migraineDays) {
  const labels = new Set(migraineDays.flatMap((day) => day.symptoms))
  return [...labels].sort().map((label) => ({
    label,
    clause: `${label.toLowerCase()} was logged`,
    has: (day) =>
      day.symptoms.length > 0 ? day.symptoms.includes(label) : null,
  }))
}

function splitByTrait(days, trait) {
  const answered = days.filter((day) => typeof trait.has(day) === 'boolean')
  return {
    withTrait: answered.filter((day) => trait.has(day)),
    without: answered.filter((day) => !trait.has(day)),
  }
}

function shareWith(days, trait) {
  const { withTrait, without } = splitByTrait(days, trait)
  const answered = withTrait.length + without.length
  return { answered, share: answered > 0 ? withTrait.length / answered : 0 }
}

/** Returns the note with the widest gap, or null. */
function strongest(candidates) {
  return candidates.reduce(
    (best, candidate) =>
      best === null || candidate.gap > best.gap ? candidate : best,
    null,
  )?.note
}

/** What sets migraine days apart from migraine-free days. */
function contrastNote(migraineDays, freeDays) {
  return strongest(
    DAY_TRAITS.flatMap((trait) => {
      const migraine = shareWith(migraineDays, trait)
      const free = shareWith(freeDays, trait)
      const gap = migraine.share - free.share
      if (
        Math.min(migraine.answered, free.answered) < MIN_CONTRAST_DAYS ||
        gap < MIN_CONTRAST_GAP
      ) {
        return []
      }
      const note = `It was more common that ${trait.clause} on migraine days than on migraine-free days.`
      return [{ gap, note }]
    }),
  )
}

/** What the more or less painful migraine days have in common. */
function painNote(migraineDays) {
  const rated = migraineDays.filter((day) => day.pain_severity !== null)
  const average = (days) =>
    days.reduce((sum, day) => sum + day.pain_severity, 0) / days.length
  return strongest(
    [...DAY_TRAITS, ...symptomTraits(rated)].flatMap((trait) => {
      const { withTrait, without } = splitByTrait(rated, trait)
      if (Math.min(withTrait.length, without.length) < MIN_PAIN_DAYS) return []
      const difference = average(withTrait) - average(without)
      if (Math.abs(difference) < MIN_PAIN_GAP) return []
      const direction = difference > 0 ? 'higher' : 'lower'
      const note = `Pain was rated ${direction} on migraine days when ${trait.clause} than on other migraine days.`
      return [{ gap: Math.abs(difference), note }]
    }),
  )
}

/** A symptom that goes together with another symptom, sleep or period. */
function pairNote(migraineDays) {
  const symptoms = symptomTraits(migraineDays)
  return strongest(
    symptoms.flatMap((symptom, index) =>
      [...DAY_TRAITS, ...symptoms.slice(index + 1)].flatMap((other) => {
        const { withTrait, without } = splitByTrait(migraineDays, other)
        const together = shareWith(withTrait, symptom)
        const apart = shareWith(without, symptom)
        const gap = together.share - apart.share
        if (
          Math.min(together.answered, apart.answered) < MIN_PAIR_DAYS ||
          gap < MIN_PAIR_GAP
        ) {
          return []
        }
        const note = other.label
          ? `${symptom.label} and ${other.label.toLowerCase()} tended to be logged on the same migraine days.`
          : `${symptom.label} was logged more often on migraine days when ${other.clause} than on other migraine days.`
        return [{ gap, note }]
      }),
    ),
  )
}

const dayNumber = (date) => Math.round(Date.parse(date) / DAY_MS)

/** Whether migraine days come in runs, unless they are too frequent to tell. */
function runNote(migraineDays, windowDays) {
  if (migraineDays.length < 6 || migraineDays.length > windowDays / 3) {
    return null
  }
  const numbers = new Set(migraineDays.map((day) => dayNumber(day.date)))
  const adjacent = [...numbers].filter(
    (number) => numbers.has(number - 1) || numbers.has(number + 1),
  )
  return adjacent.length / numbers.size >= 0.6
    ? 'Most of your migraine days came right before or after another migraine day, rather than on their own.'
    : null
}

/** Whether migraine days became more or less frequent within the window. */
function trendNote(days, windowStart, windowDays) {
  const middle = dayNumber(windowStart) + windowDays / 2
  const early = days.filter((day) => dayNumber(day.date) < middle)
  const late = days.filter((day) => dayNumber(day.date) >= middle)
  if (Math.min(early.length, late.length) < MIN_CONTRAST_DAYS) return null
  const migraines = (part) =>
    part.filter((day) => day.status === 'migraine').length
  const gap = migraines(late) - migraines(early)
  const smaller = Math.min(migraines(late), migraines(early))
  if (Math.abs(gap) < 4 || Math.abs(gap) < smaller) return null
  return `You logged ${gap > 0 ? 'more' : 'fewer'} migraine days in the later part of this period than in the earlier part.`
}

/** Compares logged migraine days per month; null unless the gap is clear. */
function earlierMonthsNote(diaryContext) {
  // The month in which the window starts is only partly "earlier".
  const windowMonth = diaryContext.windowStart.slice(0, 7)
  const months = diaryContext.earlierMonths
    .filter((month) => month.month < windowMonth)
    .slice(-3)
  if (months.length < 2) return null
  const earlier =
    months.reduce((sum, month) => sum + month.migraineDays, 0) / months.length
  const recent =
    diaryContext.migraineDays / (diaryContext.analysisWindowDays / 30)
  if (Math.abs(recent - earlier) < 2) return null
  if (Math.max(recent, earlier) < Math.min(recent, earlier) * 1.5) return null
  return `You logged ${recent > earlier ? 'more' : 'fewer'} migraine days per month in this period than in the months before it.`
}

/**
 * Findings that need days to be compared with each other, which neither the
 * numbered cards nor the Statistics tab do. The model only rephrases them, so
 * it never has to interpret a number. Empty when nothing stands out clearly.
 */
export function buildInsightNotes(diaryContext) {
  if (!diaryContext) return []
  const { days, windowStart, analysisWindowDays } = diaryContext
  const migraineDays = days.filter((day) => day.status === 'migraine')
  const freeDays = days.filter((day) => day.status === 'migraine_free')
  return [
    contrastNote(migraineDays, freeDays),
    painNote(migraineDays),
    trendNote(days, windowStart, analysisWindowDays) ??
      earlierMonthsNote(diaryContext),
    pairNote(migraineDays),
    runNote(migraineDays, analysisWindowDays),
  ]
    .filter(Boolean)
    .slice(0, MAX_NOTES)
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
  {
    reason: 'overstated',
    pattern:
      /\b(?:always|half|(?:nearly|almost) (?:all|every)|every (?:one|single|migraine)|all (?:of )?(?:your|the|these|those))\b/i,
  },
  {
    reason: 'weekday',
    pattern:
      /\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)s?\b/i,
  },
  { reason: 'placeholder', pattern: /[[\]{}]/ },
]

/** Wording that may appear only when a note says the same thing. */
const SUPPORTED_WORDING = [
  {
    reason: 'most',
    pattern: /\b(?:most(?!\s+(?:often|common|frequent))|mostly|majority)\b/i,
    support: /\bmost of\b/i,
  },
  {
    reason: 'pain-higher',
    pattern:
      /\b(?:higher|worse|stronger|more (?:severe|intense|painful|pain))\b/i,
    support: /rated higher/i,
  },
  {
    reason: 'pain-lower',
    pattern:
      /\b(?:lower|milder|weaker|less (?:severe|intense|painful|pain))\b/i,
    support: /rated lower/i,
  },
  {
    reason: 'more-migraine-days',
    pattern: /\b(?:more migraines?|increas(?:e|ed|ing))\b/i,
    support: /\bmore migraine days\b/i,
  },
  {
    reason: 'fewer-migraine-days',
    pattern: /\b(?:fewer migraines?|decreas(?:e|ed|ing))\b/i,
    support: /\bfewer migraine days\b/i,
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
    reason: 'sleep',
    pattern: /\b(?:sleep|sleeping|slept)\b/i,
    support: /\b(?:sleep|slept)\b/i,
  },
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
      ? '\n- Few migraine days are logged, so say that this is an early impression.'
      : ''
  return `Rewrite these findings from ${period} as one short, natural paragraph for the person who keeps the diary.

Notes:
${notes.map((note) => `- ${note}`).join('\n')}

How to write it:
- One to three sentences, at most 60 words. Fewer notes means fewer sentences.
- Start with the most striking note, not with an introduction. Mention ${period} once.
- Speak to the reader as "you". Tell them what the diary shows; never say what they have noticed, seen or felt.
- Use everyday words. Join related notes smoothly instead of listing them.
- Use no digits, percentages or counts. Keep every comparison intact: what is higher, lower, more or fewer, and compared with what.
- Add nothing that is not in the notes. Do not link one note to another or say that one thing led to another.
- End when the notes are covered. No advice and no closing remark.${tentative}

Bad: "You've noticed a pattern in your migraines. You experienced [symptom] on [number]% of those days, which might be worth exploring further."
Good: "Over ${period}, your pain was rated [higher or lower] on migraine days when [something] than on the others. [Another note, in plain words]."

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
    'It said something the notes do not support. Keep to the comparisons in the notes.'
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

  const notes = buildInsightNotes(body.diaryContext)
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
