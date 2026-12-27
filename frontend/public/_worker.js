export const INSIGHTS_NARRATE_PATH = '/api/insights/narrate/'
const MAX_NARRATE_DAYS = 400
const MAX_EARLIER_MONTHS = 4
const MAX_NARRATE_WORDS = 110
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

function isEarlierMonth(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.month === 'string' &&
    typeof value.recordedDays === 'number' &&
    typeof value.migraineDays === 'number'
  )
}

function isNarrateDiaryDay(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.date === 'string' &&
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

export function isDiaryContext(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.analysisWindowDays === 'number' &&
    value.analysisWindowDays > 0 &&
    typeof value.windowStart === 'string' &&
    Array.isArray(value.earlierMonths) &&
    value.earlierMonths.length <= MAX_EARLIER_MONTHS &&
    value.earlierMonths.every(isEarlierMonth) &&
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
  const lastStop = Math.max(
    limited.lastIndexOf('.'),
    limited.lastIndexOf('!'),
    limited.lastIndexOf('?'),
  )
  return limited.slice(0, lastStop + 1)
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

const MAX_NOTES = 3
const FEW_MIGRAINE_DAYS = 8
// Minimum days on each side of a comparison, and the gap that counts as clear.
const MIN_CONTRAST_DAYS = 5
const MIN_CONTRAST_GAP = 0.3
const MIN_PAIN_DAYS = 4
const MIN_PAIN_GAP = 1.5
const MIN_PAIR_DAYS = 4
const MIN_PAIR_GAP = 0.5
const MIN_RUN_MIGRAINE_DAYS = 6
const MIN_RUN_SHARE = 0.6
const MIN_RUN_SHARE_ABOVE_CHANCE = 0.25
const MIN_TREND_RECORDED_DAYS = 10
const MIN_TREND_DAYS_GAP = 4
const MIN_MONTH_RECORDED_DAYS = 15
const MIN_MONTH_DAYS_GAP = 2
const MIN_CHANGE_RATIO = 1.5
// How many standard errors a gap must be, so that random variation rarely
// passes. Higher where more combinations are tried.
const MIN_CHANGE_DEVIATIONS = 2
const MIN_CONTRAST_DEVIATIONS = 2.5
const MIN_PAIN_DEVIATIONS = 3.5
const MIN_PAIR_DEVIATIONS = 3
const DAY_MS = 86_400_000

const SLEEP_WORDS = /\b(?:sle(?:ep|pt)|nights?)/i

/**
 * `has` returns null when the day holds no answer, so gaps never count as
 * "no". `mentions` are the ideas a summary must contain to state the trait.
 */
const DAY_TRAITS = [
  {
    clause: 'you slept less than usual',
    has: (day) => day.sleep_duration && day.sleep_duration === 'less',
    mentions: [SLEEP_WORDS, /\b(?:less|short\w*|fewer|little|lack)\b/i],
  },
  {
    clause: 'you slept more than usual',
    has: (day) => day.sleep_duration && day.sleep_duration === 'more',
    mentions: [
      SLEEP_WORDS,
      /\b(?:more than (?:you )?usual\w*|more sleep|long\w*|extra)\b/i,
    ],
  },
  {
    clause: 'you slept poorly',
    has: (day) => day.sleep && day.sleep === 'poor',
    mentions: [
      SLEEP_WORDS,
      /\b(?:poor\w*|bad\w*|worse|rough\w*|restless|broken)\b/i,
    ],
  },
  {
    clause: 'you were on your period',
    has: (day) => day.on_period,
    mentions: [/\b(?:your periods?|period days?|menstrua\w+)\b/i],
  },
]

function symptomTraits(migraineDays) {
  const labels = new Set(migraineDays.flatMap((day) => day.symptoms))
  return [...labels].sort().map((label) => {
    // "Light sensitivity" may be reworded as "sensitivity to light".
    const words = label.match(/[a-z]+/gi) ?? []
    return {
      label,
      clause: `${label.toLowerCase()} was logged`,
      has: (day) =>
        day.symptoms.length > 0 ? day.symptoms.includes(label) : null,
      mentions: words
        .slice(0, 1)
        .map((word) => new RegExp(`\\b${word.slice(0, 5)}`, 'i')),
    }
  })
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

/** The gap between two shares, in standard errors. */
function shareDeviations(a, b) {
  const total = a.answered + b.answered
  const pooled = (a.share * a.answered + b.share * b.answered) / total
  const error = Math.sqrt(
    pooled * (1 - pooled) * (1 / a.answered + 1 / b.answered),
  )
  return error === 0 ? 0 : (a.share - b.share) / error
}

const mean = (values) =>
  values.reduce((sum, value) => sum + value, 0) / values.length

/** The gap between two averages, in standard errors. */
function meanDeviations(a, b) {
  const squares = (values) =>
    values.reduce((sum, value) => sum + (value - mean(values)) ** 2, 0)
  // Few, nearly equal ratings would otherwise look unrealistically certain.
  const variance = Math.max(
    1,
    (squares(a) + squares(b)) / (a.length + b.length - 2),
  )
  return (
    (mean(a) - mean(b)) / Math.sqrt(variance * (1 / a.length + 1 / b.length))
  )
}

/** Returns the note least likely to be chance, or null. */
function strongest(candidates) {
  const best = candidates.reduce(
    (current, candidate) =>
      current === null || candidate.deviations > current.deviations
        ? candidate
        : current,
    null,
  )
  return best && best.note
}

/** What sets migraine days apart from migraine-free days. */
function contrastNote(migraineDays, freeDays) {
  return strongest(
    DAY_TRAITS.flatMap((trait) => {
      const migraine = shareWith(migraineDays, trait)
      const free = shareWith(freeDays, trait)
      if (
        Math.min(migraine.answered, free.answered) < MIN_CONTRAST_DAYS ||
        migraine.share - free.share < MIN_CONTRAST_GAP
      ) {
        return []
      }
      const deviations = shareDeviations(migraine, free)
      if (deviations < MIN_CONTRAST_DEVIATIONS) return []
      const note = {
        text: `It was more common that ${trait.clause} on migraine days than on migraine-free days.`,
        expects: [
          ...trait.mentions,
          /\b(?:more(?! than (?:you )?usual)|often|frequently|tend\w*)\b/i,
        ],
      }
      return [{ deviations, note }]
    }),
  )
}

const HIGHER_PAIN =
  /\b(?:higher|worse|stronger|harsher|harder|tougher|hurt more|more (?:severe|intense|painful|pain))\b/i
const LOWER_PAIN =
  /\b(?:lower|milder|weaker|gentler|easier|hurt less|less (?:severe|intense|painful|pain))\b/i

/** What the more or less painful migraine days have in common. */
function painNote(migraineDays) {
  const rated = migraineDays.filter((day) => day.pain_severity !== null)
  const ratings = (days) => days.map((day) => day.pain_severity)
  return strongest(
    [...DAY_TRAITS, ...symptomTraits(rated)].flatMap((trait) => {
      const { withTrait, without } = splitByTrait(rated, trait)
      if (Math.min(withTrait.length, without.length) < MIN_PAIN_DAYS) return []
      const difference = mean(ratings(withTrait)) - mean(ratings(without))
      const deviations = Math.abs(
        meanDeviations(ratings(withTrait), ratings(without)),
      )
      if (
        Math.abs(difference) < MIN_PAIN_GAP ||
        deviations < MIN_PAIN_DEVIATIONS
      ) {
        return []
      }
      const higher = difference > 0
      const note = {
        text: `Pain was rated ${higher ? 'higher' : 'lower'} on migraine days when ${trait.clause} than on other migraine days.`,
        expects: [...trait.mentions, higher ? HIGHER_PAIN : LOWER_PAIN],
      }
      return [{ deviations, note }]
    }),
  )
}

/** How clearly `trait` goes with `other`, in standard errors; 0 if unclear. */
function pairDeviations(days, trait, other) {
  const { withTrait, without } = splitByTrait(days, other)
  const together = shareWith(withTrait, trait)
  const apart = shareWith(without, trait)
  if (
    Math.min(together.answered, apart.answered) < MIN_PAIR_DAYS ||
    together.share - apart.share < MIN_PAIR_GAP
  ) {
    return 0
  }
  return shareDeviations(together, apart)
}

/** A symptom that goes together with another symptom, sleep or period. */
function pairNote(migraineDays) {
  const symptoms = symptomTraits(migraineDays)
  return strongest(
    symptoms.flatMap((symptom, index) =>
      [...DAY_TRAITS, ...symptoms.slice(index + 1)].flatMap((other) => {
        const oneWay = pairDeviations(migraineDays, symptom, other)
        // Two symptoms "go together" only when it holds both ways.
        const deviations = other.label
          ? Math.min(oneWay, pairDeviations(migraineDays, other, symptom))
          : oneWay
        if (deviations < MIN_PAIR_DEVIATIONS) return []
        const mentions = [...symptom.mentions, ...other.mentions]
        const note = other.label
          ? {
              text: `${symptom.label} and ${other.label.toLowerCase()} tended to be logged on the same migraine days.`,
              expects: [
                ...mentions,
                /\b(?:together|same|both|alongside|accompan\w+|pair\w*|hand in hand|side by side|along with)\b/i,
              ],
            }
          : {
              text: `${symptom.label} was logged more often on migraine days when ${other.clause} than on other migraine days.`,
              expects: [
                ...mentions,
                /\b(?:more(?! than (?:you )?usual)|often|frequently|tend\w*)\b/i,
              ],
            }
        return [{ deviations, note }]
      }),
    ),
  )
}

const dayNumber = (date) => Math.round(Date.parse(date) / DAY_MS)

/** Whether migraine days come in runs, clearly more than chance would give. */
function runNote(migraineDays, windowDays) {
  if (migraineDays.length < MIN_RUN_MIGRAINE_DAYS) return null
  const numbers = new Set(migraineDays.map((day) => dayNumber(day.date)))
  const adjacent = [...numbers].filter(
    (number) => numbers.has(number - 1) || numbers.has(number + 1),
  )
  const share = adjacent.length / numbers.size
  const byChance = 1 - (1 - numbers.size / windowDays) ** 2
  if (share < Math.max(MIN_RUN_SHARE, byChance + MIN_RUN_SHARE_ABOVE_CHANCE)) {
    return null
  }
  return {
    text: 'Most of your migraine days came right before or after another migraine day, rather than on their own.',
    expects: [
      /\b(?:before or after|next to|back[- ]to[- ]back|in a row|consecutive|runs?|clusters?|clustered|close together|followed|stretches)\b/i,
    ],
  }
}

const MORE_FREQUENT =
  /\b(?:more|increas\w+|ris(?:e|en|ing)|rose|climb\w*|picked up|went up|gone up)\b/i
const LESS_FREQUENT =
  /\b(?:fewer|less|decreas\w+|declin\w+|drop\w*|eas(?:ed|ing)|went down|gone down|quieter)\b/i

/**
 * Compares two periods. Both the number of migraine days and their share of
 * the recorded days must differ, so patchy logging does not read as change. `months` is how many months the
 * averages cover, when the counts are per month.
 */
function clearChange(before, after, minGap, months = 1) {
  const deviation = Math.sqrt(
    (before.migraineDays + after.migraineDays) / months,
  )
  const moreThan = (a, b) =>
    a.migraineDays - b.migraineDays >=
      Math.max(minGap, deviation * MIN_CHANGE_DEVIATIONS) &&
    a.migraineDays >= b.migraineDays * MIN_CHANGE_RATIO &&
    a.migraineDays / a.recordedDays >=
      (b.migraineDays / b.recordedDays) * MIN_CHANGE_RATIO
  if (moreThan(after, before)) {
    return { word: 'more', expects: [MORE_FREQUENT] }
  }
  if (moreThan(before, after)) {
    return { word: 'fewer', expects: [LESS_FREQUENT] }
  }
  return null
}

const countDays = (days) => ({
  recordedDays: days.length,
  migraineDays: days.filter((day) => day.status === 'migraine').length,
})

/** Whether migraine days became more or less frequent within the window. */
function trendNote(days, windowStart, windowDays) {
  const middle = dayNumber(windowStart) + windowDays / 2
  const early = countDays(days.filter((day) => dayNumber(day.date) < middle))
  const late = countDays(days.filter((day) => dayNumber(day.date) >= middle))
  if (
    Math.min(early.recordedDays, late.recordedDays) < MIN_TREND_RECORDED_DAYS
  ) {
    return null
  }
  const change = clearChange(early, late, MIN_TREND_DAYS_GAP)
  return (
    change && {
      text: `You logged ${change.word} migraine days in the later part of this period than in the earlier part.`,
      expects: change.expects,
    }
  )
}

/** The `count` calendar months before the given one, as "YYYY-MM". */
function monthsBefore(yearMonth, count) {
  const [year, month] = yearMonth.split('-').map(Number)
  return Array.from({ length: count }, (_, index) =>
    new Date(Date.UTC(year, month - 2 - index, 1)).toISOString().slice(0, 7),
  )
}

/** Compares the window, per month, with the full months right before it. */
function earlierMonthsNote({
  days,
  earlierMonths,
  windowStart,
  analysisWindowDays,
}) {
  // The month in which the window starts is only partly "earlier".
  const recentMonths = monthsBefore(windowStart.slice(0, 7), 3)
  const months = earlierMonths.filter(
    (month) =>
      recentMonths.includes(month.month) &&
      month.recordedDays >= MIN_MONTH_RECORDED_DAYS,
  )
  if (months.length < 2) return null
  const perMonth = (key) =>
    months.reduce((sum, month) => sum + month[key], 0) / months.length
  const before = {
    recordedDays: perMonth('recordedDays'),
    migraineDays: perMonth('migraineDays'),
  }
  const total = countDays(days)
  const windowMonths = analysisWindowDays / 30
  const after = {
    recordedDays: total.recordedDays / windowMonths,
    migraineDays: total.migraineDays / windowMonths,
  }
  if (after.recordedDays < MIN_MONTH_RECORDED_DAYS) return null
  const change = clearChange(before, after, MIN_MONTH_DAYS_GAP, months.length)
  return (
    change && {
      text: `You logged ${change.word} migraine days per month in this period than in the months before it.`,
      expects: change.expects,
    }
  )
}

/**
 * Findings that need days to be compared with each other, which neither the
 * numbered cards nor the Statistics tab do. The model puts them into words.
 * Empty when nothing stands out clearly.
 */
export function buildInsightNotes(diaryContext) {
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

/** Wording that is never allowed, with the hint for a second attempt. */
const VOICE_RULES = [
  {
    pattern: /\d|%|\bper ?cent\b/i,
    hint: 'It used a number or percentage. Use none.',
  },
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
      /\b(?:caus(?:e|es|ed|ing)|trigger\w*|leads? to|led to|due to|because)\b/i,
    hint: 'It suggested a cause. Only describe what was logged.',
  },
  {
    pattern:
      /\b(?:always|(?:about|around|roughly|nearly) half|half of your|every (?:one|single|migraine))\b/i,
    hint: 'It overstated how often something happened.',
  },
  {
    pattern:
      /\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)s?\b/i,
    hint: 'It named a weekday that is not in the findings.',
  },
  { pattern: /[[\]{}]/, hint: 'It contained a placeholder in brackets.' },
]

/** Returns what is wrong with the text, or null when it can be shown. */
export function findNarrateProblem(text, notes) {
  if (text === '') return 'It was empty or had no complete sentence.'
  const broken = VOICE_RULES.find(({ pattern }) => pattern.test(text))
  if (broken) return broken.hint
  const unclear = notes.find(
    ({ expects }) => !expects.every((pattern) => pattern.test(text)),
  )
  return unclear ? `It did not clearly say this: "${unclear.text}"` : null
}

const NARRATE_SYSTEM_PROMPT =
  'You write the analysis at the top of a personal migraine diary. You write like a thoughtful friend who has read the whole diary: warm, clear and specific. You never diagnose, explain causes or give advice.'

const noteList = (notes) => notes.map((note) => `- ${note.text}`).join('\n')

export function narratePrompt(notes, diaryContext) {
  const period =
    diaryContext.analysisWindowDays === 90
      ? 'the last three months'
      : 'the recent period'
  const migraineDays = countDays(diaryContext.days).migraineDays
  const tentative =
    migraineDays < FEW_MIGRAINE_DAYS
      ? '\n- There are few migraine days so far, so make clear that this is an early impression.'
      : ''
  return `Here is what stands out in someone's migraine diary from ${period}:

${noteList(notes)}

Write a short analysis of this for them.

- Write two to four flowing sentences, at most 90 words. With one finding, two sentences are enough.
- Put the findings in your own words. Do not copy their phrasing or list them one by one.
- Begin with what stands out most, and let the sentences follow naturally from each other. Where it follows from the findings, say in everyday words what they add up to.
- Cover every finding and keep its meaning exact: what was higher, lower, more or fewer, and compared with what.
- Speak to the reader as "you" and describe what the diary shows. Never say what they have noticed or felt.
- Use no digits, percentages or counts, and add no new facts, causes, advice or closing remark.${tentative}

Return only the analysis.`
}

export function narrateCheckPrompt(text, notes) {
  return `Findings from a migraine diary:
${noteList(notes)}

Text written about them:
"${text}"

Check the text strictly against the findings. It is WRONG if it reverses or exaggerates a finding, compares the wrong days, mentions a symptom, habit or pattern that is not in the findings, says that one thing causes another, or gives advice. Different wording and a careful plain-language summary of the findings are fine.

Answer with one word: OK or WRONG.`
}

async function runModel(env, model, messages, options) {
  const result = await env.AI.run(model, { ...options, messages })
  const text =
    typeof result === 'string'
      ? result
      : (result?.response ?? result?.result?.response)
  return typeof text === 'string' ? text : ''
}

/** Has the model write the analysis, then checks it. Null when it fails. */
async function writeWithModel(env, model, notes, diaryContext) {
  const messages = [
    { role: 'system', content: NARRATE_SYSTEM_PROMPT },
    { role: 'user', content: narratePrompt(notes, diaryContext) },
  ]
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const reply = await runModel(env, model, messages, {
      max_tokens: 220,
      temperature: 0.6,
    })
    const text = parseNarrateText(reply)
    let problem = findNarrateProblem(text, notes)
    if (!problem) {
      const verdict = await runModel(
        env,
        model,
        [{ role: 'user', content: narrateCheckPrompt(text, notes) }],
        { max_tokens: 5, temperature: 0 },
      )
      if (/^\W*OK\b/i.test(verdict)) return text
      problem = 'It said something that the findings do not support.'
    }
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

async function writeAnalysis(env, notes, diaryContext) {
  let lastError
  for (const model of NARRATE_MODELS) {
    try {
      return await writeWithModel(env, model, notes, diaryContext)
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

  const notes = buildInsightNotes(body.diaryContext)
  if (!env.AI?.run || notes.length === 0) {
    return Response.json({ useFallback: true })
  }

  try {
    const text = await writeAnalysis(env, notes, body.diaryContext)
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
