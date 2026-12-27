const DEFAULT_TIMEOUT_MS = 55_000;

/** @param {string} warmUrl @param {typeof fetch} fetchFn @param {number} timeoutMs */
export async function runKeepWarm(
  warmUrl,
  fetchFn = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
) {
  const response = await fetchFn(warmUrl, {
    method: "GET",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`keep-warm failed: HTTP ${response.status}`);
  }
  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error("keep-warm failed: invalid JSON");
  }
  if (typeof body?.csrfToken !== "string") {
    throw new Error("keep-warm failed: unexpected session payload");
  }
}
