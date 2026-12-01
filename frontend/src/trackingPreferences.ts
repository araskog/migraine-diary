import { getSession, isSession, type TrackingPreferences } from './session'

export type { TrackingPreferences }

export function defaultTrackingPreferences(): TrackingPreferences {
  return {
    menstruationTracking: false,
    preventiveMedicationName: '',
    preventiveMedicationStartedOn: null,
  }
}

function fieldErrors(body: unknown): string[] {
  if (typeof body !== 'object' || body === null) return []
  const messages: string[] = []
  for (const value of Object.values(body)) {
    if (typeof value === 'string') messages.push(value)
    else if (Array.isArray(value))
      messages.push(...value.filter((item) => typeof item === 'string'))
  }
  return messages
}

export async function saveTrackingPreferences(
  csrfToken: string,
  preferences: TrackingPreferences,
): Promise<
  | { ok: true; trackingPreferences: TrackingPreferences }
  | { ok: false; errors: string[] }
> {
  const response = await fetch('/api/account/tracking-preferences/', {
    method: 'PATCH',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRFToken': csrfToken,
    },
    body: JSON.stringify({
      menstruationTracking: preferences.menstruationTracking,
      preventiveMedicationName: preferences.preventiveMedicationName.trim(),
      preventiveMedicationStartedOn: preferences.preventiveMedicationStartedOn,
    }),
  })
  const body: unknown = await response.json()
  if (!response.ok) {
    const errors = fieldErrors(body)
    return {
      ok: false,
      errors:
        errors.length > 0 ? errors : ['Unable to save tracking preferences.'],
    }
  }
  if (!isSession(body) || body.user === null) {
    return { ok: false, errors: ['Unexpected response from server.'] }
  }
  return { ok: true, trackingPreferences: body.user.trackingPreferences }
}

export async function refreshTrackingPreferences(): Promise<TrackingPreferences | null> {
  const session = await getSession()
  if (session.user === null) return null
  return session.user.trackingPreferences
}
