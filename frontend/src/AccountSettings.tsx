import { useState } from 'react'
import {
  Button,
  Modal,
  Paper,
  PasswordInput,
  ScrollArea,
  Stack,
  Text,
  Title,
} from '@mantine/core'
import ErrorMessages from './ErrorMessages'
import LoadingIndicator from './LoadingIndicator'
import { DEMO_DISPLAY_NAME } from './demo'
import { PrivacyPolicyContent } from './PrivacyNotice'
import TrackingPreferencesForm from './TrackingPreferencesForm'
import { getSession, isSession } from './session'
import type { Session, TrackingPreferences } from './session'

type AccountSettingsProps = {
  email: string
  isDemo: boolean
  csrfToken: string
  trackingPreferences: TrackingPreferences
  disabled: boolean
  onBack: () => void
  onSessionRefreshed: (session: Session) => void
  onSignedOut: (session: Session) => void
}

export default function AccountSettings({
  email,
  isDemo,
  csrfToken,
  trackingPreferences,
  disabled,
  onBack,
  onSessionRefreshed,
  onSignedOut,
}: AccountSettingsProps) {
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])

  async function deleteAccount() {
    if (busy || disabled) return
    setBusy(true)
    setErrors([])
    try {
      const response = await fetch('/api/account/delete/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRFToken': csrfToken,
        },
        body: JSON.stringify({ password }),
      })
      const body: unknown = await response.json()
      if (!response.ok) {
        const current = await getSession()
        if (current.user === null) {
          onSignedOut(current)
          return
        }
        onSessionRefreshed(current)
        throw new Error('Deletion failed')
      }
      if (!isSession(body) || body.user !== null)
        throw new Error('Unexpected response')
      onSignedOut(body)
    } catch {
      setErrors([
        'Unable to delete account. Check your password and try again.',
      ])
    } finally {
      setBusy(false)
    }
  }

  function refreshAfterPreferencesSave() {
    void getSession().then((session) => {
      if (session.user !== null) onSessionRefreshed(session)
    })
  }

  return (
    <Stack gap="lg" className="account-settings">
      <Button variant="subtle" w="fit-content" px={0} onClick={onBack}>
        Back to diary
      </Button>
      <Title order={1}>Account</Title>
      {isDemo && (
        <Text size="sm" c="dimmed">
          You are in a demo session with sample diary data. Create your own
          account from the header to keep a private diary.
        </Text>
      )}
      <Paper withBorder p="lg" radius="md">
        <Stack gap="xs">
          <Text size="sm" c="dimmed">
            {isDemo ? 'Demo session' : 'Signed in as'}
          </Text>
          <Text size="lg" fw={500} style={{ overflowWrap: 'anywhere' }}>
            {isDemo ? DEMO_DISPLAY_NAME : email}
          </Text>
        </Stack>
      </Paper>
      <Paper withBorder p="lg" radius="md">
        <Title order={2} size="h4" mb="md">
          Tracking preferences
        </Title>
        <TrackingPreferencesForm
          key={JSON.stringify(trackingPreferences)}
          initial={trackingPreferences}
          csrfToken={csrfToken}
          disabled={disabled}
          onSaved={refreshAfterPreferencesSave}
        />
      </Paper>
      <Paper withBorder p="lg" radius="md">
        <Title order={2} size="h4" mb="md">
          Privacy
        </Title>
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            How we use your data, where it is stored, and how to withdraw
            consent.
          </Text>
          <Button
            variant="light"
            w="fit-content"
            onClick={() => setPrivacyOpen(true)}
          >
            View privacy policy
          </Button>
        </Stack>
        <Modal
          opened={privacyOpen}
          onClose={() => setPrivacyOpen(false)}
          title="Your privacy"
          size="lg"
          scrollAreaComponent={ScrollArea.Autosize}
        >
          <PrivacyPolicyContent />
        </Modal>
      </Paper>
      {!isDemo && (
        <Paper withBorder p="lg" radius="md">
          <Title order={2} size="h4" mb="md">
            Delete account
          </Title>
          <Stack gap="md">
            <Text size="sm" c="dimmed">
              Permanently remove your account and diary and withdraw health-data
              consent.
            </Text>
            <Button
              color="red"
              variant="light"
              w="fit-content"
              disabled={disabled}
              onClick={() => setDeleting(true)}
            >
              Delete account
            </Button>
          </Stack>
        </Paper>
      )}
      <Modal
        opened={deleting}
        onClose={() => {
          if (!busy) {
            setDeleting(false)
            setPassword('')
            setErrors([])
          }
        }}
        title="Delete your account?"
      >
        <Stack gap="md">
          <Text>
            This withdraws consent and permanently deletes your account and
            diary from the active database. Before continuing, you may request a
            copy of your data through the privacy contact.
          </Text>
          <PasswordInput
            label="Confirm your password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.currentTarget.value)}
            disabled={busy}
          />
          <ErrorMessages messages={errors} />
          <Button
            color="red"
            disabled={busy || disabled || !password}
            onClick={() => {
              void deleteAccount()
            }}
          >
            {busy ? (
              <LoadingIndicator label="Deleting" />
            ) : (
              'Withdraw consent and delete account'
            )}
          </Button>
        </Stack>
      </Modal>
    </Stack>
  )
}
