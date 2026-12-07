import assert from "node:assert/strict";
import test from "node:test";
import { runKeepWarm } from "../keep-warm.mjs";

test("runKeepWarm accepts ok JSON", async () => {
  await runKeepWarm("https://example.test/health", async () =>
    Response.json({ status: "ok" }),
  );
});

test("runKeepWarm passes abort signal with configured timeout", async () => {
  await runKeepWarm(
    "https://example.test/health",
    async (_url, options) => {
      assert.ok(options?.signal);
      return Response.json({ status: "ok" });
    },
    12_000,
  );
});

test("runKeepWarm rejects non-ok status field", async () => {
  await assert.rejects(
    () =>
      runKeepWarm("https://example.test/health", async () =>
        Response.json({ status: "unavailable" }, { status: 503 }),
      ),
    /HTTP 503/,
  );
});

test("runKeepWarm rejects bad payload", async () => {
  await assert.rejects(
    () =>
      runKeepWarm("https://example.test/health", async () =>
        Response.json({ status: "degraded" }),
      ),
    /status degraded/,
  );
});
