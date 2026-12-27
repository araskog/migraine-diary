# Diary Insights (narrative v1)

Status: Complete.

## Goal and Scope

A signed-in user can expand an **Insights** panel on the diary calendar and read short, plain-language observations derived from **their own** recorded migraine days and optional wellness details.

**v1 delivers:**

- Deterministic **ranked facts** computed in the browser from diary entries in a **90-day rolling window** ending on the user’s local today (same window as [pattern insights](pattern-insights-mvp.md)), from entries already loaded for the calendar.
- **Template wording** (numbered pattern cards) always shown when facts exist; optional **AI assisted summary** above them via Cloudflare Workers AI on the Pages edge (`POST /api/insights/narrate/`), using structured diary fields only (no personal notes and nothing about medication); the AI model itself receives only the findings, never diary rows. The summary adds what neither the cards nor the Statistics tab show: findings that come from comparing days with each other. It is a short, natural analysis written by the model, without numbers, and is omitted when nothing stands out clearly.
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

Narrate payload **`diaryContext`**: for each recorded day in the 90-day window its date, status, sleep, period, pain, and symptoms, plus **`earlierMonths`** (recorded and migraine days per month before that window). Personal notes and medication are never sent (DI6).

## Summary findings

The worker computes these from `diaryContext` and sends up to three, in this order. Unanswered fields are left out, never counted as "no". Every gap must also be large compared with random variation (SE = standard errors).

| Finding | Shown when |
|---|---|
| Short, long, or poor sleep, or a period day, is more common on migraine days than on migraine-free days | At least 5 answered days on each side and a gap of 30 percentage points and 2.5 SE |
| Pain is rated higher or lower on migraine days with a certain sleep, period, or symptom answer | At least 4 rated days on each side and a gap of 1.5 points and 3.5 SE |
| Migraine days became more or less frequent within the window, or else per month compared with the three calendar months before it | Both the number of migraine days and their share of recorded days differ at least 1.5 times and by 2 SE. Within the window: at least 4 days apart, with 10 recorded days in each half. Earlier months: at least 2 days per month apart, with 15 recorded days a month in the window and in at least 2 of those months |
| A symptom goes together with another symptom, sleep, or a period day | At least 4 migraine days on each side and a gap of 50 percentage points and 3 SE; for two symptoms, both ways |
| Migraine days come in runs | At least 30 recorded days and 6 migraine days, of which at least 60%, and 25 percentage points more than chance would give for the recorded days, are next to another |

## LLM narration

| Item | Rule |
|---|---|
| Provider | Cloudflare Workers AI on [Pages `_worker.js`](../../frontend/public/_worker.js) (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`, or `@cf/meta/llama-3.1-8b-instruct-fast` when that is unavailable) |
| Input | The findings as plain-language notes. The model writes the analysis in its own words and may say what the findings add up to. |
| Voice | Natural and flowing, about what the diary shows. No numbers, no claims about what the user has noticed, no causes, advice, or filler. Below 8 migraine days it says that this is an early impression. |
| Validation | Code checks the voice rules. A second AI call answers questions about the text without seeing the findings, and code compares the answers, so a reversed or missing finding fails. A third call checks for additions and exaggeration. A failed text is retried once and then dropped. |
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
| DI6 | Narrate requests include no personal notes and nothing about medication; only the per-day fields listed above. |
| DI7 | Insights update after diary saves without a full page reload. |
| DI8 | Demo sessions see insights from sample data under the same rules, including optional AI summary when narrate succeeds in production. |

## Delivery and Verification

- Frontend unit tests for fact extraction, ranking, templates, and fingerprinting.
- Worker unit tests for narrate routing, session gate, fallback when AI is missing, findings, and validation.
- Backend pattern-insights tests remain for the statistics tab.

References: [architecture](../architecture.md), [pattern-insights-mvp](pattern-insights-mvp.md), [glossary](../../GLOSSARY.md), [account and privacy](account-and-privacy.md), [workflow](../agents/workflow.md).