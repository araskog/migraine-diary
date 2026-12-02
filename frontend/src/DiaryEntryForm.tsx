import { useEffect, useRef, useState } from 'react'
import { Box, Button, Group, Loader, Stack, Text } from '@mantine/core'
import DiaryDetailsFields from './DiaryDetailsFields'
import ErrorMessages from './ErrorMessages'
import { localDate, saveEntry } from './diary'
import type { DiaryDetails, DiaryEntry } from './diary'
import { getSession } from './session'
import type { Session } from './session'

type DiaryEntryFormProps = {
  date: string
  entry: DiaryEntry
  csrfToken: string
  disabled: boolean
  menstruationTracking: boolean
  onSaved: (entry: DiaryEntry) => void
  onDirtyChange: (dirty: boolean) => void
  onSavingChange: (saving: boolean) => void
  onSignedOut: (session: Session) => void
  onSessionRefreshed: (session: Session) => void
}

function detailsOf(entry: DiaryEntry): DiaryDetails {
  const {
    medication_taken,
    medication_name,
    sleep,
    sleep_duration,
    pain_severity,
    symptoms,
    personal_note,
    on_period,
  } = entry
  return {
    medication_taken,
    medication_name,
    sleep,
    sleep_duration,
    pain_severity,
    symptoms,
    personal_note,
    on_period,
  }
}

export default function DiaryEntryForm({
  date,
  entry,
  csrfToken,
  disabled,
  menstruationTracking,
  onSaved,
  onDirtyChange,
  onSavingChange,
  onSignedOut,
  onSessionRefreshed,
}: DiaryEntryFormProps) {
  const status = entry.status
  const [details, setDetails] = useState(() => detailsOf(entry))
  const [savedDetails, setSavedDetails] = useState(() => detailsOf(entry))
  const [saving, setSaving] = useState(false)
  const latest = useRef(details)
  const pending = useRef<DiaryDetails | null>(null)
  const savingRef = useRef(false)
  const [errors, setErrors] = useState<string[]>([])
  const dirty =
    saving ||
    errors.length > 0 ||
    JSON.stringify(details) !== JSON.stringify(savedDetails)

  useEffect(() => {
    onDirtyChange(dirty)
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
    }
    if (dirty) window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      onDirtyChange(false)
    }
  }, [dirty, onDirtyChange])

  async function save(value = latest.current) {
    if (disabled) return
    pending.current = value
    if (savingRef.current) return
    if (date > localDate()) {
      setErrors(['Choose today or a past date.'])
      return
    }
    savingRef.current = true
    setSaving(true)
    onSavingChange(true)
    setErrors([])
    try {
      while (pending.current) {
        const submitted = pending.current
        pending.current = null
        const saved = await saveEntry(date, status, csrfToken, submitted)
        const confirmed = detailsOf(saved)
        setSavedDetails(confirmed)
        if (latest.current === submitted) {
          latest.current = confirmed
          setDetails(confirmed)
        }
        onSaved(saved)
      }
    } catch {
      setErrors([
        'Unable to save your changes. Your answers are kept; please try again.',
      ])
      try {
        const session = await getSession()
        if (session.user === null) onSignedOut(session)
        else onSessionRefreshed(session)
      } catch {
        // Keep answers available for retry when the connection returns.
      }
    } finally {
      pending.current = null
      savingRef.current = false
      setSaving(false)
      onSavingChange(false)
    }
  }

  function applyChange(value: DiaryDetails, commit = true) {
    latest.current = value
    setDetails(value)
    const changed = JSON.stringify(value) !== JSON.stringify(savedDetails)
    if (commit && changed) void save(value)
    else if (commit && !changed) setSavedDetails(value)
  }

  return (
    <Stack gap="md">
      <DiaryDetailsFields
        status={status}
        value={details}
        disabled={disabled}
        menstruationTracking={menstruationTracking}
        onChange={applyChange}
      />
      <ErrorMessages messages={errors} />
      {errors.length > 0 && status && (
        <Button
          variant="light"
          disabled={saving || disabled}
          onClick={() => void save()}
        >
          Try again
        </Button>
      )}
      <Box className="diary-save-status" role="status" aria-live="polite">
        {saving && (
          <Group gap="xs" align="center" wrap="nowrap">
            <Loader size="sm" aria-hidden />
            <Text size="sm" className="diary-details-secondary">
              Saving
            </Text>
          </Group>
        )}
      </Box>
    </Stack>
  )
}
