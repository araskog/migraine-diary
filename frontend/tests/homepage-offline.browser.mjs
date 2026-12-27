// Open /static/app/tests/homepage-offline.html with the Vite dev server running.
// Render the real app against a synthetic API that fails the way Django does
// when the database is down. No backend or real diary data is used.
import { createElement, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MantineProvider } from '@mantine/core'
import '@mantine/core/styles.css'
import '@mantine/dates/styles.css'
import '../src/index.css'
import App from '../src/App'
import { theme, cssVariablesResolver } from '../src/theme'

const anonymous = { user: null, csrfToken: 'recovered' }
const signedIn = {
  csrfToken: 'signed-in',
  user: {
    email: 'test@example.test',
    isDemo: false,
    trackingPreferences: {
      menstruationTracking: false,
      preventiveMedications: [],
    },
  },
  diaryEntries: [],
}
const down = () => new Response('<h1>Server Error (500)</h1>', { status: 500 })

let sessionResponse = down
let writes = []
let demoRejected = false
window.fetch = async (url, options) => {
  if (url === '/api/session/') return sessionResponse()
  if (options?.method === 'POST') {
    writes.push({ url, token: options.headers['X-CSRFToken'] })
    if (url === '/api/demo/start/' && demoRejected) {
      sessionResponse = down
      return Response.json({ detail: 'Demo rejected.' }, { status: 400 })
    }
    return url === '/api/sign-in/'
      ? Response.json({ detail: 'Synthetic rejection.' }, { status: 400 })
      : down()
  }
  if (url === '/api/diary/entries/') return Response.json([])
  throw new Error(`Unexpected request: ${url}`)
}

let root
function open(response) {
  root?.unmount()
  sessionResponse = response
  writes = []
  demoRejected = false
  root = createRoot(document.getElementById('root'))
  root.render(
    createElement(
      StrictMode,
      null,
      createElement(
        MantineProvider,
        { theme, cssVariablesResolver, defaultColorScheme: 'dark' },
        createElement(App),
      ),
    ),
  )
}

async function waitFor(check, message, limit = 3000) {
  const deadline = performance.now() + limit
  while (!check()) {
    if (performance.now() > deadline) throw new Error(message)
    await new Promise((resolve) => setTimeout(resolve, 16))
  }
}
function assert(condition, message) {
  if (!condition) throw new Error(message)
}
const shows = (text) =>
  document.getElementById('root').textContent.includes(text)
const action = (label) =>
  [...document.querySelectorAll('#root button')].find(
    (button) => button.textContent.trim() === label,
  )
const homepage = () =>
  shows('Get to know your migraine patterns.') &&
  document.querySelector('#email')
const idle = (label) => {
  const button = action(label)
  return button && !button.disabled && !button.hasAttribute('data-loading')
}
function signIn() {
  document.querySelector('#email').value = 'test@example.test'
  document.querySelector('#password').value = 'synthetic-password'
  document.querySelector('#root form').requestSubmit()
}

const checks = {
  'Homepage shows with a connection notice': async () => {
    open(down)
    await waitFor(homepage, 'Homepage is missing')
    assert(shows('Unable to connect'), 'Connection notice is missing')
    assert(action('Try the demo'), 'Demo invitation is missing')
  },
  'Homepage shows within about five seconds when the API hangs': async () => {
    const answers = []
    open(() => new Promise((resolve) => answers.push(resolve)))
    await waitFor(homepage, 'Homepage is missing', 6000)
    assert(shows('Unable to connect'), 'Connection notice is missing')
    answers.forEach((resolve) => resolve(Response.json(signedIn)))
    await new Promise((resolve) => setTimeout(resolve, 200))
    assert(homepage(), 'A late answer interrupted the visitor')
  },
  'Signing in reports the outage and sends no credentials': async () => {
    open(down)
    await waitFor(homepage, 'Homepage is missing')
    signIn()
    await waitFor(
      () => shows('Unable to connect. Please try again.'),
      'Sign-in failure is not reported',
    )
    await waitFor(() => idle('Sign in'), 'Sign-in cannot be retried')
    assert(writes.length === 0, 'Credentials were sent without a session')
  },
  'Starting a demo reports the outage and can be retried': async () => {
    open(down)
    await waitFor(homepage, 'Homepage is missing')
    action('Try the demo').click()
    await waitFor(
      () => shows('Unable to connect. Please try again.'),
      'Demo failure is not reported',
    )
    await waitFor(() => idle('Try the demo'), 'Demo cannot be retried')
  },
  'A demo that fails after the page loaded can be retried': async () => {
    open(() => Response.json(anonymous))
    await waitFor(homepage, 'Homepage is missing')
    assert(!shows('Unable to connect'), 'Notice shown while connected')
    sessionResponse = down
    action('Try the demo').click()
    await waitFor(
      () => shows('Unable to connect. Please try again.'),
      'Demo failure is not reported',
    )
    await waitFor(() => idle('Try the demo'), 'Demo cannot be retried')
  },
  'A rejected demo keeps its own error when the connection drops': async () => {
    open(() => Response.json(anonymous))
    await waitFor(homepage, 'Homepage is missing')
    demoRejected = true
    action('Try the demo').click()
    await waitFor(() => shows('Demo rejected.'), 'Demo error was replaced')
    await waitFor(() => idle('Try the demo'), 'Demo cannot be retried')
  },
  'Signing in is not replaced by an existing session': async () => {
    open(down)
    await waitFor(homepage, 'Homepage is missing')
    sessionResponse = () => Response.json(signedIn)
    signIn()
    await waitFor(() => shows('Synthetic rejection.'), 'Sign-in was not sent')
    assert(writes[0].token === 'signed-in', 'Sign-in used a stale token')
    await waitFor(() => idle('Try again'), 'The way back to the diary is gone')
    action('Try again').click()
    await waitFor(
      () => document.querySelector('[aria-label="Diary calendar"]'),
      'Diary did not open',
    )
  },
  'Signing in works once the connection returns': async () => {
    open(down)
    await waitFor(homepage, 'Homepage is missing')
    sessionResponse = () => Response.json(anonymous)
    signIn()
    await waitFor(() => shows('Synthetic rejection.'), 'Sign-in was not sent')
    assert(writes[0].token === 'recovered', 'Sign-in used a stale token')
    assert(!shows('Unable to connect'), 'Connection notice remained')
  },
  'Trying again keeps typed input and clears the notice': async () => {
    open(down)
    await waitFor(homepage, 'Homepage is missing')
    const email = document.querySelector('#email')
    email.value = 'typed@example.test'
    let fail
    sessionResponse = () =>
      new Promise((resolve) => {
        fail = () => resolve(down())
      })
    action('Try again').click()
    await waitFor(() => !idle('Try again'), 'Retry shows no progress')
    fail()
    await waitFor(() => idle('Try again'), 'Retry cannot be repeated')
    sessionResponse = () => Response.json(anonymous)
    action('Try again').click()
    await waitFor(() => !shows('Unable to connect'), 'Notice remained')
    assert(
      email.isConnected && email.value === 'typed@example.test',
      'Typed input was lost',
    )
  },
  'Trying again reopens a signed-in diary': async () => {
    open(down)
    await waitFor(homepage, 'Homepage is missing')
    sessionResponse = () => Response.json(signedIn)
    action('Try again').click()
    await waitFor(
      () => document.querySelector('[aria-label="Diary calendar"]'),
      'Diary did not open',
    )
  },
}

document.getElementById('run').onclick = async (event) => {
  event.currentTarget.disabled = true
  const output = document.getElementById('results')
  const results = []
  for (const [name, check] of Object.entries(checks)) {
    try {
      await check()
      results.push(`PASS ${name}`)
    } catch (error) {
      results.push(`FAIL ${name}: ${error.message}`)
    }
    output.textContent = results.join('\n')
  }
  results.push('Finished')
  output.textContent = results.join('\n')
}
