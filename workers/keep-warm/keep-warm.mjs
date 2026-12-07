const DEFAULT_HEALTH_TIMEOUT_MS = 55_000;

/** @param {string} healthUrl @param {typeof fetch} fetchFn @param {number} timeoutMs */
export async function runKeepWarm(
  healthUrl,
  fetchFn = fetch,
  timeoutMs = DEFAULT_HEALTH_TIMEOUT_MS,
) {
  const response = await fetchFn(healthUrl, {
    method: "GET",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`health check failed: HTTP ${response.status}`);
  }
  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error("health check failed: invalid JSON");
  }
  if (body?.status !== "ok") {
    throw new Error(`health check failed: status ${body?.status ?? "missing"}`);
  }
}
