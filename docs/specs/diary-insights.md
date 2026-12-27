# Diary Insights (narrative v1)

Status: Complete.

## Goal and Scope

A signed-in user can expand an **Insights** panel on the diary calendar and read short, plain-language observations derived from **their own** recorded migraine days and optional wellness details.

**v1 delivers:**

- Deterministic **ranked facts** computed in the browser from diary entries in a **90-day rolling window** ending on the user’s local today (same window as [pattern insights](pattern-insights-mvp.md)), from entries already loaded for the calendar.
- **Template wording** (numbered pattern cards) always shown when facts exist; optional **AI assisted summary** above them via Cloudflare Workers AI on the Pages edge (`POST /api/insights/narrate/`), using only aggregated fact JSON (no personal notes, no medication names, no raw diary rows). The summary adds what neither the cards nor the Statistics tab show: findings that come from comparing days with each other. It is one to three plain sentences without numbers, and is omitted when nothing stands out clearly.
- Templates alone whenever the user has too little data, the narrate endpoint is unavailable, free-tier limits apply, or the model returns invalid output.

Separate from the **Pattern insights** statistics tab ([pattern-insights-mvp.md](pattern-insights-mvp.md)).

## Non-goals (v1)

- Conversational chat, user prompts, or MCP tools ([first-mcp-integration.md](first-mcp-integration.md)).
- Mining `personal_note` text or sending medication names to an LLM.
- Paid LLM APIs or full-diary model reasoning.
- Replacing deterministic stats with model-generated numbers.

## Data and thresholds

- Analyze **migraine days** only for pattern facts. Summary findings may compare them with recorded migraine-free days.
- Minimum migraine days before any pattern facts (and narrate): **1** (`N_min`).
- Compound sleep-duration × weekday facts still require at least **5** migraine days (`N_compound`) for a stable weekday baseline.
- At most **3** insight lines (`K`), including a reserved slot for common symptoms when symptom data exists. Lines are the highest-scoring ranked facts.
- Compound sleep-duration × weekday facts require at least **3** supporting days and **1.5×** lift over baseline weekday share.

Fields used: calendar date (weekday), `sleep_duration`, `sleep_quality`, `medication_taken` (when answered), `on_period` (when answered), and symptom catalog codes on migraine days. Pattern facts may include **menstruation overlap**: migraine days on a logged period day or the calendar day before a logged period day, when at least two period days are logged in the window.

Optional narrate payload **`diaryContext`**: diary days in the 90-day window (structured fields only), plus **`earlierMonths`** (monthly migraine totals before that window) so the worker may contrast recent months with an earlier period when the difference is clear. Personal notes and medication names are never sent (DI6).

## Summary findings

The worker computes these from `diaryContext` and sends up to three, in this order. Unanswered fields are left out, never counted as "no".

| Finding | Shown when |
|---|---|
| Short, long, or poor sleep, or a period day, is more common on migraine days than on migraine-free days | At least 5 answered days on each side and a gap of 30 percentage points |
| Pain is rated higher or lower on migraine days with a certain sleep, period, or symptom answer | At least 3 rated days on each side and a gap of 1.5 points |
| Migraine days became more or less frequent within the window, or else compared with earlier full months | Within the window: twice as many and at least 4 more, with 5 recorded days in each half. Earlier months: 1.5 times and at least 2 per month, with 2 full months |
| A symptom goes together with another symptom, sleep, or a period day | At least 4 migraine days on each side and a gap of 50 percentage points |
| Migraine days come in runs | At least 60% are next to another migraine day, with 6 or more migraine days covering at most a third of the window |

## LLM narration

| Item | Rule |
|---|---|
| Provider | Cloudflare Workers AI on [Pages `_worker.js`](../../frontend/public/_worker.js) (`@cf/meta/llama-3.1-8b-instruct-fast`) |
| Input | The worker writes each finding as a plain-language note. The model only rephrases those notes. |
| Voice | Describes what the diary shows. No numbers, no claims about what the user has noticed, no causes, advice, or filler. |
| Validation | Output that breaks the voice rules, or reverses or overstates a checked comparison, is retried once and then dropped. |
| Auth | Valid session cookie; CSRF header on POST |
| Budget | Free tier only; per-session daily cap in the worker; client fingerprint cache |
| Fallback | Template cards alone, also when there are no findings (the model is then not called) |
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