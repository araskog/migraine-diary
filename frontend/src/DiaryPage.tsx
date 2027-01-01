import { lazy, Suspense, useEffect, useState } from 'react'
import { ActionIcon, Menu, Stack, Tabs, Text } from '@mantine/core'
import { IconUser } from '@tabler/icons-react'
import LoadingIndicator from './LoadingIndicator'
import AppHeader from './AppHeader'
import ErrorMessages from './ErrorMessages'
import DiaryEntries from './DiaryEntries'
import AccountSettings from './AccountSettings'
import DiarySectionTabs, { type DiarySection } from './DiarySectionTabs'

const DiaryInsights = lazy(() => import('./DiaryInsights'))
import ConfirmDialog from './ConfirmDialog'
import { DemoModeBanner } from './DemoNotice'
import { DEMO_DISPLAY_NAME } from './demo'
import type { DiaryEntry } from './diary'
import { getSession, isSession } from './session'
import type { Session, TrackingPreferences } from './session'

type DiaryPageProps = {
  email: string
  isDemo: boolean
  csrfToken: string
  trackingPreferences: TrackingPreferences
  initialDiaryEntries?: DiaryEntry[]
  onSignedOut: (session: Session, options?: { register?: boolean }) => void
  onSessionRefreshed: (session: Session) => void
  onDiaryVisible?: () => void
}

export default function DiaryPage({
  email,
  isDemo,
  csrfToken,
  trackingPreferences,
  initialDiaryEntries,
  onSignedOut,
  onSessionRefreshed,
  onDiaryVisible,
}: DiaryPageProps) {
  useEffect(() => {
    onDiaryVisible?.()
  }, [onDiaryVisible])

  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [statusSaving, setStatusSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState<
    false | 'sign-out' | 'create-account'
  >(false)
  const [errors, setErrors] = useState<string[]>([])
  const [section, setSection] = useState<DiarySection>('calendar')
  const [accountOpen, setAccountOpen] = useState(false)

  const activityDisabled = busy || saving || statusSaving

  function requestLeave(intent: 'sign-out' | 'create-account') {
    if (activityDisabled) return
    if (dirty) setConfirmLeave(intent)
    else void leaveDemo(intent)
  }

  async function leaveDemo(intent: 'sign-out' | 'create-account') {
    if (busy) return
    setBusy(true)
    setErrors([])
    try {
      const response = await fetch('/api/sign-out/', {
        method: 'POST',
        headers: { 'X-CSRFToken': csrfToken },
      })
      const body: unknown = await response.json()
      if (!response.ok) {
        const current = await getSession()
        if (current.user === null) {
          onSignedOut(current, { register: intent === 'create-account' })
          return
        }
        onSessionRefreshed(current)
        throw new Error('Sign-out failed')
      }
      if (!isSession(body) || body.user !== null)
        throw new Error('Unexpected response')
      onSignedOut(body, { register: intent === 'create-account' })
    } catch {
      setErrors(['Unable to sign out. Please try again.'])
    } finally {
      setBusy(false)
    }
  }

  function openAccount() {
    if (activityDisabled) return
    setAccountOpen(true)
  }

  return (
    <>
      <ConfirmDialog
        opened={confirmLeave !== false}
        title="Unsaved details"
        message={
          confirmLeave === 'create-account'
            ? 'Discard your unfinished details and continue to create your account?'
            : 'Discard your unfinished details and sign out?'
        }
        confirmLabel={
          confirmLeave === 'create-account'
            ? 'Continue to create account'
            : 'Discard and sign out'
        }
        onClose={() => setConfirmLeave(false)}
        onConfirm={() => {
          const intent = confirmLeave === false ? 'sign-out' : confirmLeave
          setConfirmLeave(false)
          void leaveDemo(intent)
        }}
      />
      {isDemo ? (
        <DemoModeBanner
          busy={activityDisabled}
          onCreateAccount={() => requestLeave('create-account')}
        />
      ) : null}
      {accountOpen ? (
        <AppHeader bleed={isDemo} onBrandClick={() => setAccountOpen(false)}>
          <Menu position="bottom-end" width={260} shadow="md">
            <Menu.Target>
              <ActionIcon aria-label="Account menu" aria-expanded={accountOpen}>
                <IconUser size={22} stroke={1.8} aria-hidden />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>
                {isDemo ? 'Demo account' : 'Signed in as'}
                <Text
                  size="sm"
                  c="var(--mantine-color-text)"
                  style={{ overflowWrap: 'anywhere' }}
                >
                  {isDemo ? DEMO_DISPLAY_NAME : email}
                </Text>
              </Menu.Label>
              <Menu.Divider />
              <Menu.Item disabled={activityDisabled} onClick={openAccount}>
                Account settings
              </Menu.Item>
              <Menu.Item
                disabled={activityDisabled}
                onClick={() => requestLeave('sign-out')}
              >
                {busy ? <LoadingIndicator label="Signing out" /> : 'Sign out'}
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </AppHeader>
      ) : null}
      {accountOpen ? (
        <Stack component="section" gap="md" className="page diary-page">
          <AccountSettings
            email={email}
            isDemo={isDemo}
            csrfToken={csrfToken}
            trackingPreferences={trackingPreferences}
            disabled={activityDisabled}
            onSessionRefreshed={onSessionRefreshed}
            onSignedOut={onSignedOut}
          />
          <ErrorMessages messages={errors} />
        </Stack>
      ) : (
        <DiarySectionTabs
          value={section}
          disabled={busy || statusSaving}
          onChange={setSection}
          headerBleed={isDemo}
          headerActions={
            <Menu position="bottom-end" width={260} shadow="md">
              <Menu.Target>
                <ActionIcon aria-label="Account menu">
                  <IconUser size={22} stroke={1.8} aria-hidden />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>
                  {isDemo ? 'Demo account' : 'Signed in as'}
                  <Text
                    size="sm"
                    c="var(--mantine-color-text)"
                    style={{ overflowWrap: 'anywhere' }}
                  >
                    {isDemo ? DEMO_DISPLAY_NAME : email}
                  </Text>
                </Menu.Label>
                <Menu.Divider />
                <Menu.Item disabled={activityDisabled} onClick={openAccount}>
                  Account settings
                </Menu.Item>
                <Menu.Item
                  disabled={activityDisabled}
                  onClick={() => requestLeave('sign-out')}
                >
                  {busy ? <LoadingIndicator label="Signing out" /> : 'Sign out'}
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          }
        >
          <Stack
            component="section"
            gap="md"
            className="page diary-page diary-page--with-dock"
          >
            <Tabs.Panel value="calendar">
              <DiaryEntries
                csrfToken={csrfToken}
                disabled={busy || statusSaving}
                saving={saving || statusSaving}
                menstruationTracking={trackingPreferences.menstruationTracking}
                preventives={trackingPreferences.preventiveMedications}
                initialEntries={initialDiaryEntries}
                onStatusSavingChange={setStatusSaving}
                dirty={dirty}
                onDirtyChange={setDirty}
                onSavingChange={setSaving}
                onSignedOut={onSignedOut}
                onSessionRefreshed={onSessionRefreshed}
              />
            </Tabs.Panel>
            <Tabs.Panel value="insights">
              <Suspense
                fallback={<LoadingIndicator label="Loading pattern insights" />}
              >
                <DiaryInsights active />
              </Suspense>
            </Tabs.Panel>
            <ErrorMessages messages={errors} />
          </Stack>
        </DiarySectionTabs>
      )}
    </>
  )
}
