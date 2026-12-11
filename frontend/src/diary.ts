export type DiaryStatus = 'migraine' | 'migraine_free'

export type DiaryDetails = {
  medication_taken: boolean | null
  medication_name: string
  sleep: '' | 'poor' | 'okay' | 'good'
  sleep_duration: '' | 'less' | 'usual' | 'more'
  pain_severity: number | null
  symptoms: string[]
  personal_note: string
  on_period: boolean | null
}

export type DiaryEntry = { date: string; status: DiaryStatus } & DiaryDetails

export function emptyDetails(): DiaryDetails {
  return {
    medication_taken: null,
    medication_name: '',
    sleep: '',
    sleep_duration: '',
    pain_severity: null,
    symptoms: [],
    personal_note: '',
    on_period: null,
  }
}

export function localDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function isDiaryDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false
  const date = new Date(`${value}T00:00:00Z`)
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  )
}

export function dateLabel(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(
    new Date(`${value}T12:00:00`),
  )
}

export function statusLabel(status?: DiaryStatus): string {
  return status === 'migraine'
    ? 'Migraine'
    : status === 'migraine_free'
      ? 'Migraine-free'
      : 'Unrecorded'
}

function isSymptoms(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === 'string' && item.length > 0)
  )
}

export function isDiaryEntry(value: unknown): value is DiaryEntry {
  return (
    typeof value === 'object' &&
    value !== null &&
    'date' in value &&
    isDiaryDate(value.date) &&
    'status' in value &&
    (value.status === 'migraine' || value.status === 'migraine_free') &&
    'medication_taken' in value &&
    (value.medication_taken === null ||
      typeof value.medication_taken === 'boolean') &&
    'medication_name' in value &&
    typeof value.medication_name === 'string' &&
    'sleep' in value &&
    typeof value.sleep === 'string' &&
    ['', 'poor', 'okay', 'good'].includes(value.sleep) &&
    'sleep_duration' in value &&
    typeof value.sleep_duration === 'string' &&
    ['', 'less', 'usual', 'more'].includes(value.sleep_duration) &&
    'pain_severity' in value &&
    (value.pain_severity === null ||
      (typeof value.pain_severity === 'number' &&
        Number.isInteger(value.pain_severity) &&
        value.pain_severity >= 0 &&
        value.pain_severity <= 10)) &&
    'symptoms' in value &&
    isSymptoms(value.symptoms) &&
    'personal_note' in value &&
    typeof value.personal_note === 'string' &&
    value.personal_note.length <= 2000 &&
    'on_period' in value &&
    (value.on_period === null || typeof value.on_period === 'boolean')
  )
}

export async function loadEntries(signal: AbortSignal): Promise<DiaryEntry[]> {
  const response = await fetch('/api/diary/entries/', {
    cache: 'no-store',
    signal,
  })
  const body: unknown = await response.json()
  if (!response.ok || !Array.isArray(body) || !body.every(isDiaryEntry))
    throw new Error('Unable to load diary days.')
  return body
}

export async function saveEntry(
  date: string,
  status: DiaryStatus,
  csrfToken: string,
  details?: DiaryDetails,
): Promise<DiaryEntry> {
  const response = await fetch('/api/diary/entries/', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRFToken': csrfToken,
    },
    body: JSON.stringify({
      date,
      status,
      ...details,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  })
  const body: unknown = await response.json()
  if (!response.ok || !isDiaryEntry(body))
    throw new Error('Unable to save diary day.')
  return body
}

export async function clearEntry(
  date: string,
  csrfToken: string,
): Promise<void> {
  const response = await fetch('/api/diary/entries/', {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRFToken': csrfToken,
    },
    body: JSON.stringify({
      date,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  })
  if (response.status !== 204) throw new Error('Unable to clear diary day.')
}
