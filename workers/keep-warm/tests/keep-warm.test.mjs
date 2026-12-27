import assert from "node:assert/strict";
import test from "node:test";
import worker from "../index.js";
import { runKeepWarm } from "../keep-warm.mjs";

test("runKeepWarm accepts ok JSON", async () => {
  await runKeepWarm("https://example.test/session", async () =>
    Response.json({ user: null, csrfToken: "synthetic" }),
  );
});

test("runKeepWarm passes abort signal with configured timeout", async () => {
  await runKeepWarm(
    "https://example.test/session",
    async (_url, options) => {
      assert.ok(options?.signal);
      return Response.json({ user: null, csrfToken: "synthetic" });
    },
    12_000,
  );
});

test("runKeepWarm rejects HTTP errors", async () => {
  await assert.rejects(
    () =>
      runKeepWarm("https://example.test/session", async () =>
        Response.json({ status: "unavailable" }, { status: 503 }),
      ),
    /HTTP 503/,
  );
});

test("runKeepWarm rejects bad payload", async () => {
  await assert.rejects(
    () =>
      runKeepWarm("https://example.test/session", async () =>
        Response.json({ user: null }),
      ),
    /unexpected session payload/,
  );
});

test("scheduled run never requests the database-backed health check", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ user: null, csrfToken: "synthetic" }),
  );
  await worker.scheduled({}, {});
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.equal(
    fetchMock.mock.calls[0].arguments[0],
    "https://migraine-diary.pages.dev/api/session/",
  );
});
