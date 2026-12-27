export type PreventiveMedication = {
  name: string
  startedOn: string | null
}

export type TrackingPreferences = {
  menstruationTracking: boolean
  preventiveMedications: PreventiveMedication[]
}

export function isPreventiveMedication(
  value: unknown,
): value is PreventiveMedication {
  return (
    typeof value === 'object' &&
    value !== null &&
    'name' in value &&
    typeof value.name === 'string' &&
    'startedOn' in value &&
    (value.startedOn === null || typeof value.startedOn === 'string')
  )
}

export function isTrackingPreferences(
  value: unknown,
): value is TrackingPreferences {
  return (
    typeof value === 'object' &&
    value !== null &&
    'menstruationTracking' in value &&
    typeof value.menstruationTracking === 'boolean' &&
    'preventiveMedications' in value &&
    Array.isArray(value.preventiveMedications) &&
    value.preventiveMedications.every(isPreventiveMedication)
  )
}

export type SessionUser = {
  email: string
  isDemo: boolean
  trackingPreferences: TrackingPreferences
}

import { isDiaryEntry, type DiaryEntry } from './diary'

export type Session = {
  user: SessionUser | null
  csrfToken: string
  diaryEntries?: DiaryEntry[]
}

export function isSessionUser(value: unknown): value is SessionUser {
  return (
    typeof value === 'object' &&
    value !== null &&
    'email' in value &&
    typeof value.email === 'string' &&
    'isDemo' in value &&
    typeof value.isDemo === 'boolean' &&
    'trackingPreferences' in value &&
    isTrackingPreferences(value.trackingPreferences)
  )
}

export function isSession(value: unknown): value is Session {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('csrfToken' in value) ||
    typeof value.csrfToken !== 'string' ||
    !('user' in value)
  )
    return false
  if (value.user !== null && !isSessionUser(value.user)) return false
  if ('diaryEntries' in value && value.diaryEntries !== undefined) {
    if (
      !Array.isArray(value.diaryEntries) ||
      !value.diaryEntries.every(isDiaryEntry)
    ) {
      return false
    }
  }
  return true
}

export async function getSession(signal?: AbortSignal): Promise<Session> {
  const response = await fetch('/api/session/', { cache: 'no-store', signal })
  const body: unknown = await response.json()
  if (!response.ok || !isSession(body)) throw new Error('Session unavailable')
  return body
}
