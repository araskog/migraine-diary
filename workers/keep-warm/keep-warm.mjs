/** @param {string} healthUrl @param {typeof fetch} fetchFn */
export async function runKeepWarm(healthUrl, fetchFn = fetch) {
  const response = await fetchFn(healthUrl, { method: 'GET' })
  if (!response.ok) {
    throw new Error(`health check failed: HTTP ${response.status}`)
  }
  let body
  try {
    body = await response.json()
  } catch {
    throw new Error('health check failed: invalid JSON')
  }
  if (body?.status !== 'ok') {
    throw new Error(`health check failed: status ${body?.status ?? 'missing'}`)
  }
}