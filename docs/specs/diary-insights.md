# Diary Insights (narrative v1)

Status: Complete.

## Goal and Scope

A signed-in user can expand an **Insights** panel on the diary calendar and read short, plain-language observations derived from **their own** recorded migraine days and optional wellness details.

**v1 delivers:**

- Deterministic **ranked facts** computed in the browser from diary entries in a **90-day rolling window** ending on the user’s local today (same window as [pattern insights](pattern-insights-mvp.md)), from entries already loaded for the calendar.
- **Template wording** (numbered pattern cards) always shown when facts exist; optional **AI assisted summary** above them via Cloudflare Workers AI on the Pages edge (`POST /api/insights/narrate/`), using only aggregated fact JSON (no personal notes, no medication names, no raw diary rows). The summary is one to three plain sentences that tie the patterns together without numbers; the exact counts stay on the numbered cards.
- Templates alone whenever the user has too little data, the narrate endpoint is unavailable, free-tier limits apply, or the model returns invalid output.

Separate from the **Pattern insights** statistics tab ([pattern-insights-mvp.md](pattern-insights-mvp.md)).

## Non-goals (v1)

- Conversational chat, user prompts, or MCP tools ([first-mcp-integration.md](first-mcp-integration.md)).
- Mining `personal_note` text or sending medication names to an LLM.
- Paid LLM APIs or full-diary model reasoning.
- Replacing deterministic stats with model-generated numbers.

## Data and thresholds

- Analyze **migraine days** only for pattern facts.
- Minimum migraine days before any pattern facts (and narrate): **1** (`N_min`).
- Compound sleep-duration × weekday facts still require at least **5** migraine days (`N_compound`) for a stable weekday baseline.
- At most **3** insight lines (`K`), including a reserved slot for common symptoms when symptom data exists. Lines are the highest-scoring ranked facts.
- Compound sleep-duration × weekday facts require at least **3** supporting days and **1.5×** lift over baseline weekday share.

Fields used: calendar date (weekday), `sleep_duration`, `sleep_quality`, `medication_taken` (when answered), `on_period` (when answered), and symptom catalog codes on migraine days. Pattern facts may include **menstruation overlap**: migraine days on a logged period day or the calendar day before a logged period day, when at least two period days are logged in the window.

Optional narrate payload **`diaryContext`**: diary days in the 90-day window (structured fields only), plus **`earlierMonths`** (monthly migraine totals before that window) so the worker may contrast recent months with an earlier period when the difference is clear. **`allFacts`** sends every ranked pattern fact, not only the cards shown. Personal notes and medication names are never sent (DI6).

## LLM narration

| Item | Rule |
|---|---|
| Provider | Cloudflare Workers AI on [Pages `_worker.js`](../../frontend/public/_worker.js) (`@cf/meta/llama-3.1-8b-instruct-fast`) |
| Input | The worker turns facts into short plain-language notes, with frequencies already in words ("most of", "about half of"). The model only rephrases those notes. |
| Voice | Describes what the diary shows. No numbers, no claims about what the user has noticed, no causes, advice, or filler. |
| Validation | Output that breaks the voice rules, or uses a weekday, sleep direction, or checked frequency wording the notes do not support, is retried once and then dropped. |
| Auth | Valid session cookie; CSRF header on POST |
| Budget | Free tier only; per-session daily cap in the worker; client fingerprint cache |
| Fallback | Mandatory template sentences from the same facts |
| Privacy | UI disclosure; subprocessors include Cloudflare for aggregated narration |

## Acceptance Criteria

| ID | Observable outcome |
|---|---|
| DI1 | On the calendar view, a collapsible Insights panel is available while signed in. |
| DI2 | With no migraine days recorded, the panel asks the user to log migraine days; no narrate request is sent. With one or more migraine days and at least one ranked fact, narrate may run (subject to fallback rules). |
| DI3 | With enough data, the user sees up to three numbered pattern observations (template wording), including common symptoms when logged when it ranks among the top patterns. When narrate succeeds, an **AI assisted summary** paragraph appears above those observations. |
| DI4 | Template wording works without Workers AI (local Vite dev and narrate failures); numbered observations stay visible. |
| DI5 | When narrate succeeds in production, the summary reflects only supplied facts (no new clinical claims); narrate failure omits the summary block without breaking the page or hiding templates. |
| DI6 | Narrate requests include no personal notes or medication names; only structured fact objects and per-day optional fields listed above (including `on_period` when answered). |
| DI7 | Insights update after diary saves without a full page reload. |
| DI8 | Demo sessions see insights from sample data under the same rules, including optional AI summary when narrate succeeds in production. |

## Delivery and Verification

- Frontend unit tests for fact extraction, ranking, templates, and fingerprinting.
- Worker unit tests for narrate routing, session gate, and fallback when AI is missing.
- Backend pattern-insights tests remain for the statistics tab.

References: [architecture](../architecture.md), [pattern-insights-mvp](pattern-insights-mvp.md), [glossary](../../GLOSSARY.md), [account and privacy](account-and-privacy.md), [workflow](../agents/workflow.md).