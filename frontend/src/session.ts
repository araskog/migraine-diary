export type TrackingPreferences = {
  menstruationTracking: boolean
  preventiveMedicationName: string
  preventiveMedicationStartedOn: string | null
}

export function isTrackingPreferences(
  value: unknown,
): value is TrackingPreferences {
  return (
    typeof value === 'object' &&
    value !== null &&
    'menstruationTracking' in value &&
    typeof value.menstruationTracking === 'boolean' &&
    'preventiveMedicationName' in value &&
    typeof value.preventiveMedicationName === 'string' &&
    'preventiveMedicationStartedOn' in value &&
    (value.preventiveMedicationStartedOn === null ||
      typeof value.preventiveMedicationStartedOn === 'string')
  )
}

export type SessionUser = {
  email: string
  isDemo: boolean
  trackingPreferences: TrackingPreferences
}

export type Session = { user: SessionUser | null; csrfToken: string }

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
  return value.user === null || isSessionUser(value.user)
}

export async function getSession(): Promise<Session> {
  const response = await fetch('/api/session/', { cache: 'no-store' })
  const body: unknown = await response.json()
  if (!response.ok || !isSession(body)) throw new Error('Session unavailable')
  return body
}
