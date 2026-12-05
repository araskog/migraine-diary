import assert from 'node:assert/strict'
import test from 'node:test'
import { runKeepWarm } from '../keep-warm.mjs'

test('runKeepWarm accepts ok JSON', async () => {
  await runKeepWarm('https://example.test/health', async () =>
    Response.json({ status: 'ok' }),
  )
})

test('runKeepWarm rejects non-ok status field', async () => {
  await assert.rejects(
    () =>
      runKeepWarm('https://example.test/health', async () =>
        Response.json({ status: 'unavailable' }, { status: 503 }),
      ),
    /HTTP 503/,
  )
})

test('runKeepWarm rejects bad payload', async () => {
  await assert.rejects(
    () =>
      runKeepWarm('https://example.test/health', async () =>
        Response.json({ status: 'degraded' }),
      ),
    /status degraded/,
  )
})