export const INSIGHTS_NARRATE_PATH = '/api/insights/narrate/'
const MAX_NARRATE_DAYS = 400
const MAX_EARLIER_MONTHS = 4
const MAX_PREVENTIVES = 20
const MAX_PREVENTIVE_NAME = 200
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

const MAX_NOTES = 3
const FEW_MIGRAINE_DAYS = 8
// Fewer clear findings than this are filled up with hints and facts.
const ENOUGH_FINDINGS = 2
const MAX_ATTEMPTS = 3
// Minimum days per side, gap, and standard errors, so that chance rarely passes.
const CLEAR = {
  contrast: { days: 5, gap: 0.3, deviations: 2.5 },
  pain: { days: 4, gap: 1.5, deviations: 3.5 },
  pair: { days: 4, gap: 0.5, deviations: 3 },
}
// May be chance, so the text must say so.
const HINT = {
  contrast: { days: 3, gap: 0.15, deviations: 1 },
  pain: { days: 2, gap: 1, deviations: 1 },
  pair: { days: 3, gap: 0.4, deviations: 1.5 },
}
const MIN_RUN_MIGRAINE_DAYS = 6
const MIN_RUN_RECORDED_DAYS = 30
const MIN_RUN_SHARE = 0.6
const MIN_RUN_SHARE_ABOVE_CHANCE = 0.25
const MIN_BREAK_DAYS = 28
const MIN_RECORDED_SHARE = 0.5
// Migraine days outside the break, and expected in it at that rate.
const MIN_BREAK_OTHER_MIGRAINE_DAYS = 3
const MIN_BREAK_EXPECTED_DAYS = 2
// Days with and without a preventive medication.
const MIN_PREVENTIVE_DAYS = 14
const MIN_PREVENTIVE_GAP = 0.05
const MIN_TREND_RECORDED_DAYS = 10
const MIN_TREND_DAYS_GAP = 4
const MIN_MONTH_RECORDED_DAYS = 15
const MIN_MONTH_DAYS_GAP = 2
const MIN_CHANGE_RATIO = 1.5
const MIN_CHANGE_DEVIATIONS = 2
const DAY_MS = 86_400_000

/** `has` returns null for unanswered days. */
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

/** The gap between two shares, in standard errors. */
function shareDeviations(a, b) {
  const total = a.answered + b.answered
  const pooled = (a.share * a.answered + b.share * b.answered) / total
  const error = Math.sqrt(
    pooled * (1 - pooled) * (1 / a.answered + 1 / b.answered),
  )
  return error === 0 ? 0 : (a.share - b.share) / error
}

const percent = (share) => `${Math.round(share * 100)}%`
const oneDecimal = (value) => String(Math.round(value * 10) / 10)

const mean = (values) =>
  values.reduce((sum, value) => sum + value, 0) / values.length

/** The gap between two averages, in standard errors. */
function meanDeviations(a, b) {
  const squares = (values) =>
    values.reduce((sum, value) => sum + (value - mean(values)) ** 2, 0)
  // Few, near-equal ratings would look too certain.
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

// Notes hold a finding and a question that checks a text about it.

/** What sets migraine days apart from migraine-free days. */
function contrastNote(migraineDays, freeDays, limits) {
  return strongest(
    DAY_TRAITS.flatMap((trait) => {
      const migraine = shareWith(migraineDays, trait)
      const free = shareWith(freeDays, trait)
      if (
        Math.min(migraine.answered, free.answered) < limits.days ||
        migraine.share - free.share < limits.gap
      ) {
        return []
      }
      const deviations = shareDeviations(migraine, free)
      if (deviations < limits.deviations) return []
      const note = {
        text: `On days with an answer, ${trait.clause} on ${percent(migraine.share)} of migraine days but ${percent(free.share)} of migraine-free days.`,
        question: `On which days was it more common that ${trait.clause}?`,
        options: ['migraine-free days', 'migraine days'],
        answer: 'B',
      }
      return [{ deviations, note }]
    }),
  )
}

/** What the more or less painful migraine days have in common. */
function painNote(migraineDays, limits) {
  const rated = migraineDays.filter((day) => day.pain_severity !== null)
  const ratings = (days) => days.map((day) => day.pain_severity)
  return strongest(
    [...DAY_TRAITS, ...symptomTraits(rated)].flatMap((trait) => {
      const { withTrait, without } = splitByTrait(rated, trait)
      if (Math.min(withTrait.length, without.length) < limits.days) return []
      const average = mean(ratings(withTrait))
      const otherAverage = mean(ratings(without))
      const deviations = Math.abs(
        meanDeviations(ratings(withTrait), ratings(without)),
      )
      if (
        Math.abs(average - otherAverage) < limits.gap ||
        deviations < limits.deviations
      ) {
        return []
      }
      const note = {
        text: `Pain averaged ${oneDecimal(average)} out of 10 on migraine days when ${trait.clause}, but ${oneDecimal(otherAverage)} on other migraine days.`,
        question: `How was pain on migraine days when ${trait.clause}, compared with other migraine days?`,
        options: ['higher', 'lower'],
        answer: average > otherAverage ? 'A' : 'B',
      }
      return [{ deviations, note }]
    }),
  )
}

/** How clearly `trait` goes with `other`, in standard errors; 0 if unclear. */
function pairDeviations(days, trait, other, limits) {
  const { withTrait, without } = splitByTrait(days, other)
  const together = shareWith(withTrait, trait)
  const apart = shareWith(without, trait)
  if (
    Math.min(together.answered, apart.answered) < limits.days ||
    together.share - apart.share < limits.gap
  ) {
    return 0
  }
  return shareDeviations(together, apart)
}

/** A symptom that goes together with another symptom, sleep or period. */
function pairNote(migraineDays, limits) {
  const symptoms = symptomTraits(migraineDays)
  return strongest(
    symptoms.flatMap((symptom, index) =>
      [...DAY_TRAITS, ...symptoms.slice(index + 1)].flatMap((other) => {
        const oneWay = pairDeviations(migraineDays, symptom, other, limits)
        // Two symptoms "go together" only when it holds both ways.
        const deviations = other.label
          ? Math.min(
              oneWay,
              pairDeviations(migraineDays, other, symptom, limits),
            )
          : oneWay
        if (deviations < limits.deviations) return []
        const first = symptom.label.toLowerCase()
        const { withTrait, without } = splitByTrait(migraineDays, other)
        const together = shareWith(withTrait, symptom).share
        const apart = shareWith(without, symptom).share
        const note = other.label
          ? {
              text: `${symptom.label} and ${other.label.toLowerCase()} tended to come on the same days: ${withTrait.filter(symptom.has).length} migraine days had both.`,
              question: `How did ${first} and ${other.label.toLowerCase()} tend to be logged?`,
              options: ['on different days', 'on the same days'],
              answer: 'B',
            }
          : {
              text: `On days with symptoms, ${first} was logged on ${percent(together)} of migraine days when ${other.clause} but ${percent(apart)} of the others.`,
              question: `On which migraine days was ${first} logged more often?`,
              options: [
                'the other migraine days',
                `the days when ${other.clause}`,
              ],
              answer: 'B',
            }
        return [{ deviations, note }]
      }),
    ),
  )
}

const dayNumber = (date) => Math.round(Date.parse(date) / DAY_MS)

/** Whether migraine days come in runs, beyond chance. */
function runNote(migraineDays, recordedDays) {
  if (
    migraineDays.length < MIN_RUN_MIGRAINE_DAYS ||
    recordedDays < MIN_RUN_RECORDED_DAYS
  ) {
    return null
  }
  const numbers = new Set(migraineDays.map((day) => dayNumber(day.date)))
  const adjacent = [...numbers].filter(
    (number) => numbers.has(number - 1) || numbers.has(number + 1),
  )
  const share = adjacent.length / numbers.size
  const byChance = 1 - (1 - numbers.size / recordedDays) ** 2
  if (share < Math.max(MIN_RUN_SHARE, byChance + MIN_RUN_SHARE_ABOVE_CHANCE)) {
    return null
  }
  return {
    text: `${adjacent.length} of your ${numbers.size} migraine days came right before or after another migraine day.`,
    question: 'How did most migraine days come?',
    options: ['on their own', 'right before or after another migraine day'],
    answer: 'B',
  }
}

/** The longest stretch without migraine days after one, when unusual. */
function findBreak({ days, windowStart, analysisWindowDays }) {
  const start = dayNumber(windowStart)
  const end = start + analysisWindowDays
  const numbers = days
    .filter((day) => day.status === 'migraine')
    .map((day) => dayNumber(day.date))
    .sort((a, b) => a - b)
  const longest = numbers
    .map((from, index) => ({ from, to: numbers[index + 1] ?? end }))
    .reduce((a, b) => (b.to - b.from >= a.to - a.from ? b : a), {
      from: 0,
      to: 0,
    })
  const { from, to } = longest
  const length = to - from - 1
  const isInside = (day) =>
    dayNumber(day.date) > from && dayNumber(day.date) < to
  const inside = days.filter(isInside)
  const rate = numbers.length / (analysisWindowDays - length)
  if (
    length < MIN_BREAK_DAYS ||
    // Unrecorded days are not known to be migraine-free.
    inside.length < length * MIN_RECORDED_SHARE ||
    numbers.length < MIN_BREAK_OTHER_MIGRAINE_DAYS ||
    rate * length < MIN_BREAK_EXPECTED_DAYS
  ) {
    return null
  }
  return {
    inside,
    outside: days.filter((day) => !isInside(day)),
    during: 'the stretch without migraine days',
    otherwise: 'the rest of this period',
    note: {
      text: `You logged no migraine days ${to === end ? `in the last ${length} days` : `for ${length} days in a row`}, but ${numbers.length} in the rest of this period.`,
      question: 'Was there a long stretch without logged migraine days?',
      options: ['no', 'yes'],
      answer: 'B',
    },
  }
}

/** What else was different when migraine days stopped or changed. */
function changeNote({ inside, outside, during, otherwise }, limits) {
  return strongest(
    DAY_TRAITS.flatMap((trait) => {
      const now = shareWith(inside, trait)
      const then = shareWith(outside, trait)
      if (
        Math.min(now.answered, then.answered) < limits.days ||
        Math.abs(now.share - then.share) < limits.gap
      ) {
        return []
      }
      const deviations = Math.abs(shareDeviations(now, then))
      if (deviations < limits.deviations) return []
      const note = {
        text: `During ${during}, ${trait.clause} on ${percent(now.share)} of days with an answer, but on ${percent(then.share)} in ${otherwise}.`,
        question: `During ${during}, how often was it that ${trait.clause}, compared with ${otherwise}?`,
        options: ['more often', 'less often'],
        answer: now.share > then.share ? 'A' : 'B',
      }
      return [{ deviations, note }]
    }),
  )
}

/** Compares counts and shares of recorded days. A: more, B: fewer. */
function clearChange(before, after, minGap, months = 1) {
  const deviation = Math.sqrt(
    (before.migraineDays + after.migraineDays) / months,
  )
  const share = (period) => ({
    answered: period.recordedDays * months,
    share: period.migraineDays / period.recordedDays,
  })
  const moreThan = (a, b) =>
    a.migraineDays - b.migraineDays >=
      Math.max(minGap, deviation * MIN_CHANGE_DEVIATIONS) &&
    a.migraineDays >= b.migraineDays * MIN_CHANGE_RATIO &&
    a.migraineDays / a.recordedDays >=
      (b.migraineDays / b.recordedDays) * MIN_CHANGE_RATIO &&
    shareDeviations(share(a), share(b)) >= MIN_CHANGE_DEVIATIONS
  if (moreThan(after, before)) return 'A'
  return moreThan(before, after) ? 'B' : null
}

const countDays = (days) => ({
  recordedDays: days.length,
  migraineDays: days.filter((day) => day.status === 'migraine').length,
})

/** Migraine days before and since a preventive medication was started. */
function preventiveNote({
  days,
  preventives,
  windowStart,
  analysisWindowDays,
}) {
  const first = dayNumber(windowStart)
  const end = first + analysisWindowDays
  const starts = [...new Set(preventives.map(({ startedOn }) => startedOn))]
  return strongest(
    starts.flatMap((startedOn) => {
      const start = dayNumber(startedOn)
      const compare = (from, to) => {
        const { recordedDays, migraineDays } = countDays(
          days.filter(
            (day) => dayNumber(day.date) >= from && dayNumber(day.date) < to,
          ),
        )
        return {
          usable:
            to - from >= MIN_PREVENTIVE_DAYS &&
            recordedDays >= (to - from) * MIN_RECORDED_SHARE,
          answered: recordedDays,
          share: migraineDays / recordedDays,
        }
      }
      const before = compare(first, start)
      const since = compare(start, end)
      if (!before.usable || !since.usable) return []
      // Medications started on the same day cannot be told apart.
      const names = preventives
        .filter((preventive) => preventive.startedOn === startedOn)
        .map(({ name }) => name.trim().replace(/\s+/g, ' '))
        .join(' and ')
      const deviations = Math.abs(shareDeviations(since, before))
      const changed = Math.abs(since.share - before.share) >= MIN_PREVENTIVE_GAP
      const note = {
        text: `You logged migraine on ${percent(since.share)} of recorded days since you started ${names} ${end - 1 - start} days ago, against ${percent(before.share)} before.`,
        question: `Since ${names} was started, how often did migraine days come, compared with before?`,
        options: changed
          ? ['more often', 'less often']
          : ['clearly more or less often', 'about as often'],
        answer: changed && since.share > before.share ? 'A' : 'B',
      }
      return [
        {
          deviations,
          note:
            changed && deviations < MIN_CHANGE_DEVIATIONS ? asHint(note) : note,
        },
      ]
    }),
  )
}

/** Whether migraine days became more or less frequent within the window. */
function findTrend({ days, windowStart, analysisWindowDays }) {
  const middle = dayNumber(windowStart) + analysisWindowDays / 2
  const outside = days.filter((day) => dayNumber(day.date) < middle)
  const inside = days.filter((day) => dayNumber(day.date) >= middle)
  const early = countDays(outside)
  const late = countDays(inside)
  if (
    Math.min(early.recordedDays, late.recordedDays) < MIN_TREND_RECORDED_DAYS
  ) {
    return null
  }
  const answer = clearChange(early, late, MIN_TREND_DAYS_GAP)
  return (
    answer && {
      inside,
      outside,
      during: 'the later half of this period',
      otherwise: 'the earlier half',
      note: {
        text: `You logged ${late.migraineDays} migraine days in the later half of this period, against ${early.migraineDays} in the earlier half.`,
        question:
          'Compared with before, how often did migraine days come lately?',
        options: ['more often', 'less often'],
        answer,
      },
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
  // Skips the month that the window splits.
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
  const answer = clearChange(before, after, MIN_MONTH_DAYS_GAP, months.length)
  return (
    answer && {
      text: `You logged ${oneDecimal(after.migraineDays)} migraine days per month in this period, against ${oneDecimal(before.migraineDays)} in the months before it.`,
      question:
        'Compared with before, how often did migraine days come lately?',
      options: ['more often', 'less often'],
      answer,
    }
  )
}

const asHint = (note) => ({
  ...note,
  hint: true,
  text: `${note.text} This is only a hint and may be chance.`,
})

/** Plain facts, which the text may leave out but not get wrong. */
function factNotes(migraineDays) {
  const count = migraineDays.length
  if (count === 0) return []
  const ratings = migraineDays
    .map((day) => day.pain_severity)
    .filter((pain) => pain !== null)
  const [low, high] = [Math.min(...ratings), Math.max(...ratings)]
  const pain =
    ratings.length === 0
      ? ''
      : low === high
        ? `, with pain rated ${low} out of 10`
        : `, with pain rated from ${low} to ${high} out of 10 and ${oneDecimal(mean(ratings))} on average`
  const facts = [
    {
      text: `You logged ${count} migraine ${count === 1 ? 'day' : 'days'} in this period${pain}.`,
      question: 'How many migraine days were logged in total?',
      options: [`a number other than ${count}`, String(count)],
      answer: 'B',
      optional: true,
    },
  ]
  if (count >= 3) {
    const numbers = migraineDays
      .map((day) => dayNumber(day.date))
      .sort((a, b) => a - b)
    const gaps = numbers.slice(1).map((number, i) => number - numbers[i])
    const [shortest, longest] = [Math.min(...gaps), Math.max(...gaps)]
    facts.push({
      text: `Logged migraine days came ${shortest === longest ? '' : `${shortest} to `}${longest} ${longest === 1 ? 'day' : 'days'} apart.`,
      question: 'What was the longest time between two migraine days?',
      options: [`something other than ${longest} days`, `${longest} days`],
      answer: 'B',
      optional: true,
    })
  }
  return facts
}

/** What to write about: changes first, then patterns, hints and facts. */
export function buildInsightNotes(diaryContext) {
  const { days } = diaryContext
  const migraineDays = days.filter((day) => day.status === 'migraine')
  const freeDays = days.filter((day) => day.status === 'migraine_free')
  const contrast = contrastNote(migraineDays, freeDays, CLEAR.contrast)
  const pain = painNote(migraineDays, CLEAR.pain)
  const pair = pairNote(migraineDays, CLEAR.pair)
  const shift = findBreak(diaryContext) ?? findTrend(diaryContext)
  const change = shift && changeNote(shift, CLEAR.contrast)
  const notes = [
    shift ? shift.note : earlierMonthsNote(diaryContext),
    migraineDays.length > 0 && preventiveNote(diaryContext),
    change,
    contrast,
    pain,
    pair,
    runNote(migraineDays, days.length),
  ].filter(Boolean)
  if (notes.length < ENOUGH_FINDINGS) {
    const hints = [
      shift && !change && changeNote(shift, HINT.contrast),
      !contrast && contrastNote(migraineDays, freeDays, HINT.contrast),
      !pain && painNote(migraineDays, HINT.pain),
      !pair && pairNote(migraineDays, HINT.pair),
    ].filter(Boolean)
    notes.push(...hints.map(asHint), ...factNotes(migraineDays))
  }
  return notes.slice(0, MAX_NOTES)
}

/** Wording that is never allowed, with the hint for a second attempt. */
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
    pattern:
      /\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)s?\b/i,
    hint: 'It named a weekday that is not in the findings.',
  },
  {
    pattern: /\b(?:help(?:s|ed|ing)|work(?:s|ed|ing)|effective\w*)\b/i,
    hint: 'It said that something helped or worked. Only describe what was logged.',
  },
  { pattern: /[[\]{}]/, hint: 'It contained a placeholder in brackets.' },
]

const TENTATIVE_WORDS =
  /\b(?:early|so far|first (?:impression|signs?)|tentative\w*|hints?|by chance|be chance|uncertain|too soon|only a few|few migraine days)\b/i

const numbersIn = (text) => text.match(/\d+(?:[.,]\d+)?/g) ?? []

/** Returns what code can tell is wrong with the text, or null. */
export function findTextProblem(text, notes, tentative) {
  if (text === '') return 'It was empty or had no complete sentence.'
  const broken = VOICE_RULES.find(({ pattern }) => pattern.test(text))
  if (broken) return broken.hint
  const known = new Set(notes.flatMap((note) => numbersIn(note.text)))
  const unknown = numbersIn(text.replace(/\b3 months\b/g, '')).find(
    (number) => !known.has(number.replace(',', '.')),
  )
  if (unknown) return `The number ${unknown} is not in the findings.`
  return tentative && !TENTATIVE_WORDS.test(text)
    ? 'It did not say that this is an early impression or only a hint.'
    : null
}

const NARRATE_SYSTEM_PROMPT =
  'You write the analysis at the top of a personal migraine diary. You write like a thoughtful friend who has read the whole diary: warm, clear and specific. You never diagnose, explain causes or give advice.'

const noteList = (notes) => notes.map((note) => `- ${note.text}`).join('\n')

export function narratePrompt(notes, tentative) {
  return `Here is what someone's migraine diary shows for the last three months:

${noteList(notes)}

Write a short analysis of this for them.

- Write two to four flowing sentences, at most 90 words. With one finding, two sentences are enough.
- Put the findings in your own words. Do not copy their phrasing or list them one by one.
- Begin with what stands out most, and let the sentences follow naturally from each other. Where it follows from the findings, say in everyday words what they add up to.
- Cover every finding and keep its meaning exact: what was higher, lower, more or fewer, and compared with what.
- Speak to the reader as "you" and describe what the diary shows. Never say what they have noticed or felt.
- Use a number or two where it helps. Copy it exactly as digits, and only for the thing and days it belongs to. Never calculate or estimate.
- Add no new facts, causes, advice or closing remark.${
    tentative
      ? '\n- There are few migraine days so far, so make clear that this is an early impression.'
      : ''
  }${
    notes.some((note) => note.hint)
      ? '\n- Where a finding is only a hint, say so in your own words, such as "this is only a hint so far".'
      : ''
  }

Return only the analysis.`
}

/** Asks what the text says, without giving away the findings. */
export function narrateQuizPrompt(text, notes) {
  const questions = notes.map(
    ({ question, options: [a, b] }, index) =>
      `${index + 1}. ${question}\nA: ${a}\nB: ${b}\nC: the text does not say`,
  )
  return `Read this text about a migraine diary:
"${text}"

Answer each question using only the text.

${questions.join('\n\n')}

Reply with one line per question, holding only its number and letter, such as "1: C".`
}

/** Returns the first note that the quiz answers do not confirm, or null. */
export function findMisstatedNote(reply, notes) {
  const answers = new Map(
    [...reply.matchAll(/^\W*(\d+)\W+([ABC])\b/gm)].map((match) => [
      Number(match[1]),
      match[2],
    ]),
  )
  return (
    notes.find((note, index) => {
      const answer = answers.get(index + 1)
      return answer !== note.answer && !(note.optional && answer === 'C')
    }) ?? null
  )
}

export function narrateCheckPrompt(text, notes) {
  return `Findings from a migraine diary:
${noteList(notes)}

Text written about them:
"${text}"

The text may use different words and may carefully sum up what the findings mean. It is WRONG only if it gives a number to the wrong thing or days, mentions a symptom, habit or pattern that is not in the findings, exaggerates or contradicts a finding, says that one thing causes another, or gives advice.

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

/** Returns what is wrong with the text, or null when it can be shown. */
async function findProblem(env, model, text, notes, tentative) {
  const textProblem = findTextProblem(
    text,
    notes,
    tentative || notes.some((note) => note.hint),
  )
  if (textProblem) return textProblem
  const ask = (content, max_tokens) =>
    runModel(env, model, [{ role: 'user', content }], {
      max_tokens,
      temperature: 0,
    })
  const misstated = findMisstatedNote(
    await ask(narrateQuizPrompt(text, notes), 30),
    notes,
  )
  if (misstated) return `It did not clearly say this: "${misstated.text}"`
  const verdict = await ask(narrateCheckPrompt(text, notes), 5)
  return /^\W*OK\b/i.test(verdict)
    ? null
    : 'It said something that the findings do not support.'
}

/** Null when every attempt fails the checks. */
async function writeWithModel(env, model, notes, tentative) {
  const messages = [
    { role: 'system', content: NARRATE_SYSTEM_PROMPT },
    { role: 'user', content: narratePrompt(notes, tentative) },
  ]
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const reply = await runModel(env, model, messages, {
      max_tokens: 220,
      temperature: 0.6,
    })
    const text = parseNarrateText(reply)
    const problem = await findProblem(env, model, text, notes, tentative)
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

async function writeAnalysis(env, notes, diaryContext) {
  const tentative =
    countDays(diaryContext.days).migraineDays < FEW_MIGRAINE_DAYS
  let lastError
  for (const model of NARRATE_MODELS) {
    try {
      return await writeWithModel(env, model, notes, tentative)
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
