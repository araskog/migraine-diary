import { Suspense, useEffect, useState } from 'react'
import { Button, Container, Stack, Text, Title } from '@mantine/core'
import LoadingIndicator from './LoadingIndicator'
import AccountForm from './AccountForm'
import AppHeader from './AppHeader'
import DemoInvite from './DemoInvite'
import { DiaryPage, importDiaryPage } from './diaryPageImport'
import { startDemoSession } from './demo'
import { getSession } from './session'
import type { Session } from './session'
import './App.css'

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [page, setPage] = useState<
    'loading' | 'account' | 'diary' | 'unavailable'
  >('loading')
  const [attempt, setAttempt] = useState(0)
  const [accountMode, setAccountMode] = useState<'sign-in' | 'register'>(
    'sign-in',
  )
  const [demoBusy, setDemoBusy] = useState(false)
  const [demoErrors, setDemoErrors] = useState<string[]>([])
  const [formBusy, setFormBusy] = useState(false)
  const [diaryLoadMessage, setDiaryLoadMessage] = useState('Loading diary')

  useEffect(() => {
    let active = true
    async function restoreSession() {
      try {
        const [next] = await Promise.all([getSession(), importDiaryPage()])
        if (active) {
          setSession(next)
          setPage(next.user ? 'diary' : 'account')
        }
      } catch {
        if (active) setPage('unavailable')
      }
    }
    void restoreSession()
    return () => {
      active = false
    }
  }, [attempt])

  useEffect(() => {
    if (page === 'account' && session) void importDiaryPage()
  }, [page, session])

  function openDiary(next: Session) {
    void importDiaryPage()
    if (!next.user?.isDemo) setDiaryLoadMessage('Loading diary')
    setSession(next)
    setPage(next.user ? 'diary' : 'account')
  }

  function finishSignOut(next: Session, options?: { register?: boolean }) {
    setSession(next)
    setAccountMode(options?.register ? 'register' : 'sign-in')
    setPage('account')
  }

  async function handleStartDemo() {
    if (!session || demoBusy || formBusy) return
    setDemoBusy(true)
    setDiaryLoadMessage('Setting up demo')
    setDemoErrors([])
    const [result] = await Promise.all([
      startDemoSession(session.csrfToken),
      importDiaryPage(),
    ])
    if (result.ok) {
      openDiary(result.session)
    } else {
      setDemoErrors(result.errors)
      setSession(await getSession())
    }
    setDemoBusy(false)
  }

  const isDemoDiary = page === 'diary' && session?.user?.isDemo

  return (
    <Container
      component="main"
      size={960}
      px={{ base: 'md', sm: 'lg' }}
      py="xl"
      pt={isDemoDiary ? 0 : undefined}
      className={isDemoDiary ? 'app app--demo-active' : 'app'}
    >
      {page !== 'diary' && (
        <AppHeader
          brandExtra={
            page === 'account' && session ? (
              <DemoInvite
                busy={demoBusy || formBusy}
                onStart={() => {
                  void handleStartDemo()
                }}
              />
            ) : undefined
          }
        />
      )}
      {page === 'loading' && <LoadingIndicator fullPage />}
      {page === 'unavailable' && (
        <Stack component="section" gap="lg" className="page">
          <Title order={1}>Unable to connect</Title>
          <Text c="dimmed">Please try again in a moment.</Text>
          <Button
            size="md"
            variant="light"
            onClick={() => {
              setPage('loading')
              setAttempt((value) => value + 1)
            }}
          >
            Try again
          </Button>
        </Stack>
      )}
      {page === 'account' && session && (
        <AccountForm
          key={accountMode}
          initialMode={accountMode}
          csrfToken={session.csrfToken}
          demoBusy={demoBusy || formBusy}
          demoErrors={demoErrors}
          onAuthenticated={openDiary}
          onSessionRefreshed={setSession}
          onBusyChange={setFormBusy}
        />
      )}
      {page === 'diary' && session?.user && (
        <Suspense
          fallback={<LoadingIndicator fullPage label={diaryLoadMessage} />}
        >
          <DiaryPage
            email={session.user.email}
            isDemo={session.user.isDemo}
            csrfToken={session.csrfToken}
            trackingPreferences={session.user.trackingPreferences}
            initialDiaryEntries={session.diaryEntries}
            onSignedOut={finishSignOut}
            onSessionRefreshed={setSession}
            onDiaryVisible={() => setDiaryLoadMessage('Loading diary')}
          />
        </Suspense>
      )}
      {import.meta.env.DEV && (
        <Text c="dimmed" size="xs" mt="xl" ta="center">
          Local preview · synthetic data only
        </Text>
      )}
    </Container>
  )
}
export default App
