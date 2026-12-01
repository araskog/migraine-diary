import { useState } from 'react'
import {
  ActionIcon,
  Button,
  Group,
  Modal,
  Stack,
  Switch,
  Text,
  TextInput,
} from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { IconTrash } from '@tabler/icons-react'
import ErrorMessages from './ErrorMessages'
import LoadingIndicator from './LoadingIndicator'
import { localDate } from './diary'
import type { PreventiveMedication } from './session'
import {
  MAX_PREVENTIVE_MEDICATIONS,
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

function emptyPreventiveRow(): PreventiveMedication {
  return { name: '', startedOn: null }
}

function editablePreventiveRows(
  medications: PreventiveMedication[],
): PreventiveMedication[] {
  if (medications.length === 0) return [emptyPreventiveRow()]
  return medications.map((medication) => ({ ...medication }))
}

function TrackingPreferencesForm({
  initial,
  csrfToken,
  disabled,
  onClose,
  onSaved,
}: Omit<TrackingPreferencesModalProps, 'opened'>) {
  const [form, setForm] = useState({
    menstruationTracking: initial.menstruationTracking,
    preventiveMedications: editablePreventiveRows(
      initial.preventiveMedications,
    ),
  })
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])

  function updateMedication(
    index: number,
    patch: Partial<PreventiveMedication>,
  ) {
    setForm((current) => ({
      ...current,
      preventiveMedications: current.preventiveMedications.map(
        (medication, rowIndex) =>
          rowIndex === index ? { ...medication, ...patch } : medication,
      ),
    }))
  }

  function addMedication() {
    setForm((current) => {
      if (current.preventiveMedications.length >= MAX_PREVENTIVE_MEDICATIONS) {
        return current
      }
      return {
        ...current,
        preventiveMedications: [
          ...current.preventiveMedications,
          emptyPreventiveRow(),
        ],
      }
    })
  }

  function removeMedication(index: number) {
    setForm((current) => {
      const next = current.preventiveMedications.filter(
        (_, rowIndex) => rowIndex !== index,
      )
      return {
        ...current,
        preventiveMedications: next.length > 0 ? next : [emptyPreventiveRow()],
      }
    })
  }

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
      <Stack gap="md">
        <Text size="sm" fw={500}>
          Preventive medications (optional)
        </Text>
        {form.preventiveMedications.map((medication, index) => {
          const nameEnabled = medication.name.trim().length > 0
          return (
            <Stack key={index} gap="sm">
              <Group align="flex-end" wrap="nowrap" gap="xs">
                <TextInput
                  label={index === 0 ? 'Name' : undefined}
                  placeholder="Medication name"
                  maxLength={200}
                  value={medication.name}
                  disabled={busy || disabled}
                  style={{ flex: 1 }}
                  onChange={(event) => {
                    const name = event.currentTarget.value
                    updateMedication(index, {
                      name,
                      startedOn: name.trim() ? medication.startedOn : null,
                    })
                  }}
                />
                {form.preventiveMedications.length > 1 && (
                  <ActionIcon
                    aria-label={`Remove preventive medication ${index + 1}`}
                    variant="subtle"
                    color="gray"
                    disabled={busy || disabled}
                    onClick={() => removeMedication(index)}
                  >
                    <IconTrash size={18} stroke={1.8} aria-hidden />
                  </ActionIcon>
                )}
              </Group>
              <DatePickerInput
                label="Started on (optional)"
                value={medication.startedOn ? medication.startedOn : null}
                valueFormat="YYYY-MM-DD"
                maxDate={localDate()}
                clearable
                disabled={busy || disabled || !nameEnabled}
                onChange={(value) =>
                  updateMedication(index, { startedOn: value })
                }
              />
            </Stack>
          )
        })}
        <Button
          variant="light"
          size="xs"
          w="fit-content"
          disabled={
            busy ||
            disabled ||
            form.preventiveMedications.length >= MAX_PREVENTIVE_MEDICATIONS
          }
          onClick={addMedication}
        >
          Add another preventive
        </Button>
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
