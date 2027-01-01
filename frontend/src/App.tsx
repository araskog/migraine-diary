import { Suspense, useEffect, useState } from 'react'
import { Container, Text } from '@mantine/core'
import LoadingIndicator from './LoadingIndicator'
import AccountForm from './AccountForm'
import AppHeader from './AppHeader'
import ConnectionNotice from './ConnectionNotice'
import DemoInvite from './DemoInvite'
import { DiaryPage, importDiaryPage } from './diaryPageImport'
import { startDemoSession } from './demo'
import { getSession } from './session'
import type { Session } from './session'
import './App.css'

const SESSION_WAIT_MS = 5000

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [page, setPage] = useState<'loading' | 'account' | 'diary'>('loading')
  const [reconnecting, setReconnecting] = useState(false)
  const [accountMode, setAccountMode] = useState<'sign-in' | 'register'>(
    'sign-in',
  )
  const [demoBusy, setDemoBusy] = useState(false)
  const [demoErrors, setDemoErrors] = useState<string[]>([])
  const [formBusy, setFormBusy] = useState(false)
  const [diaryLoadMessage, setDiaryLoadMessage] = useState('Loading diary')

  useEffect(() => {
    let active = true
    const request = new AbortController()
    // Do not hold back the homepage when the connection hangs.
    const limit = setTimeout(() => {
      stop()
      setPage('account')
    }, SESSION_WAIT_MS)
    function stop() {
      active = false
      clearTimeout(limit)
      request.abort()
    }
    async function restoreSession() {
      try {
        const [next] = await Promise.all([
          getSession(request.signal).finally(() => clearTimeout(limit)),
          importDiaryPage(),
        ])
        if (active) {
          setSession(next)
          setPage(next.user ? 'diary' : 'account')
        }
      } catch {
        // The homepage needs no saved data, so show it without a session.
        if (active) setPage('account')
      }
    }
    void restoreSession()
    return stop
  }, [])

  useEffect(() => {
    if (page === 'account' && session) void importDiaryPage()
  }, [page, session])

  const accountBusy = demoBusy || formBusy || reconnecting

  function openDiary(next: Session) {
    void importDiaryPage()
    if (!next.user?.isDemo) setDiaryLoadMessage('Loading diary')
    setDemoErrors([])
    setSession(next)
    setPage(next.user ? 'diary' : 'account')
  }

  // A visitor who is still signed in keeps "Try again" as the way to their diary.
  function refreshAccountSession(next: Session) {
    setSession(next.user ? null : next)
  }

  function finishSignOut(next: Session, options?: { register?: boolean }) {
    setSession(next)
    setAccountMode(options?.register ? 'register' : 'sign-in')
    setPage('account')
  }

  async function handleReconnect() {
    if (accountBusy) return
    setReconnecting(true)
    setDemoErrors([])
    try {
      const [next] = await Promise.all([getSession(), importDiaryPage()])
      openDiary(next)
    } catch {
      // The connection notice stays visible, so the visitor can try again.
    } finally {
      setReconnecting(false)
    }
  }

  async function handleStartDemo() {
    if (accountBusy) return
    setDemoBusy(true)
    setDiaryLoadMessage('Setting up demo')
    setDemoErrors([])
    try {
      const current = session ?? (await getSession())
      if (current.user) {
        openDiary(current)
        return
      }
      setSession(current)
      const [result] = await Promise.all([
        startDemoSession(current.csrfToken),
        importDiaryPage(),
      ])
      if (result.ok) {
        openDiary(result.session)
      } else {
        setDemoErrors(result.errors)
        // Keep the demo's own errors if the session cannot be refreshed.
        setSession(await getSession().catch(() => null))
      }
    } catch {
      setDemoErrors(['Unable to connect. Please try again.'])
    } finally {
      setDemoBusy(false)
    }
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
            page === 'account' ? (
              <DemoInvite
                busy={demoBusy}
                disabled={formBusy || reconnecting}
                onStart={() => {
                  void handleStartDemo()
                }}
              />
            ) : undefined
          }
        />
      )}
      {page === 'loading' && <LoadingIndicator fullPage />}
      {page === 'account' && !session && (
        <ConnectionNotice
          busy={reconnecting}
          disabled={demoBusy || formBusy}
          onRetry={() => {
            void handleReconnect()
          }}
        />
      )}
      {page === 'account' && (
        <AccountForm
          key={accountMode}
          initialMode={accountMode}
          csrfToken={session?.csrfToken}
          demoBusy={demoBusy || reconnecting}
          demoErrors={demoErrors}
          onAuthenticated={openDiary}
          onSessionRefreshed={refreshAccountSession}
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
