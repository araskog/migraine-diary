import { useState } from 'react'
import { Button, Modal, Stack, Switch, Text, TextInput } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import ErrorMessages from './ErrorMessages'
import LoadingIndicator from './LoadingIndicator'
import { localDate } from './diary'
import {
  saveTrackingPreferences,
  type TrackingPreferences,
} from './trackingPreferences'

type TrackingPreferencesModalProps = {
  opened: boolean
  initial: TrackingPreferences
  csrfToken: string
  disabled: boolean
  onClose: () => void
  onSaved: () => void
}

function TrackingPreferencesForm({
  initial,
  csrfToken,
  disabled,
  onClose,
  onSaved,
}: Omit<TrackingPreferencesModalProps, 'opened'>) {
  const [form, setForm] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])

  async function handleSave() {
    if (busy || disabled) return
    setBusy(true)
    setErrors([])
    const result = await saveTrackingPreferences(csrfToken, form)
    if (result.ok) {
      onSaved()
      onClose()
    } else {
      setErrors(result.errors)
    }
    setBusy(false)
  }

  const preventiveEnabled = form.preventiveMedicationName.trim().length > 0

  return (
    <Stack gap="lg">
      <Text size="sm" c="dimmed">
        Optional account settings. Cycle-related diary fields appear only when
        menstruation tracking is on.
      </Text>
      <Switch
        label="Track menstruation on diary dates"
        checked={form.menstruationTracking}
        disabled={busy || disabled}
        onChange={(event) =>
          setForm((current) => ({
            ...current,
            menstruationTracking: event.currentTarget.checked,
          }))
        }
      />
      <Stack gap="sm">
        <TextInput
          label="Preventive medication (optional)"
          description="One ongoing preventive you take for migraine."
          placeholder="Medication name"
          maxLength={200}
          value={form.preventiveMedicationName}
          disabled={busy || disabled}
          onChange={(event) => {
            const preventiveMedicationName = event.currentTarget.value
            setForm((current) => ({
              ...current,
              preventiveMedicationName,
              preventiveMedicationStartedOn: preventiveMedicationName.trim()
                ? current.preventiveMedicationStartedOn
                : null,
            }))
          }}
        />
        <DatePickerInput
          label="Started on (optional)"
          description="When you began this preventive."
          value={
            form.preventiveMedicationStartedOn
              ? form.preventiveMedicationStartedOn
              : null
          }
          valueFormat="YYYY-MM-DD"
          maxDate={localDate()}
          clearable
          disabled={busy || disabled || !preventiveEnabled}
          onChange={(value) =>
            setForm((current) => ({
              ...current,
              preventiveMedicationStartedOn: value,
            }))
          }
        />
      </Stack>
      <ErrorMessages messages={errors} />
      <Button
        disabled={busy || disabled}
        onClick={() => {
          void handleSave()
        }}
      >
        {busy ? <LoadingIndicator label="Saving" /> : 'Save preferences'}
      </Button>
    </Stack>
  )
}

export default function TrackingPreferencesModal({
  opened,
  initial,
  csrfToken,
  disabled,
  onClose,
  onSaved,
}: TrackingPreferencesModalProps) {
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title="Tracking preferences"
      size="md"
    >
      {opened ? (
        <TrackingPreferencesForm
          key={JSON.stringify(initial)}
          initial={initial}
          csrfToken={csrfToken}
          disabled={disabled}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </Modal>
  )
}
