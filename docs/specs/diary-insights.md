# Diary Insights (narrative v1)

Status: Complete.

## Goal and Scope

A signed-in user can expand an **Insights** panel on the diary calendar and read short, plain-language observations derived from **their own** recorded migraine days and optional wellness details.

**v1 delivers:**

- Deterministic **ranked facts** computed in the browser from diary entries in a **90-day rolling window** ending on the user’s local today (same window as [pattern insights](pattern-insights-mvp.md)), from entries already loaded for the calendar.
- **Template wording** (numbered pattern cards) always shown when facts exist; optional **AI assisted summary** above them via Cloudflare Workers AI on the Pages edge (`POST /api/insights/narrate/`), shown for any diary with migraine days.
- Templates alone whenever the user has too little data, the narrate endpoint is unavailable, free-tier limits apply, or the model returns invalid output.

Separate from the **Pattern insights** statistics tab ([pattern-insights-mvp.md](pattern-insights-mvp.md)).

## Non-goals (v1)

- Conversational chat, user prompts, or MCP tools ([first-mcp-integration.md](first-mcp-integration.md)).
- Mining `personal_note` text or sending acute medication to an LLM.
- Paid LLM APIs or full-diary model reasoning.
- Replacing deterministic stats with model-generated numbers.

## Data and thresholds

- Analyze **migraine days** only for pattern facts. The summary may compare them with recorded migraine-free days.
- Minimum migraine days before any pattern facts (and narrate): **1** (`N_min`).
- Compound sleep-duration × weekday facts still require at least **5** migraine days (`N_compound`) for a stable weekday baseline.
- At most **3** insight lines (`K`), including a reserved slot for common symptoms when symptom data exists. Lines are the highest-scoring ranked facts.
- Compound sleep-duration × weekday facts require at least **3** supporting days and **1.5×** lift over baseline weekday share.

Fields used: calendar date (weekday), `sleep_duration`, `sleep_quality`, `medication_taken` (when answered), `on_period` (when answered), and symptom catalog codes on migraine days. Pattern facts may include **menstruation overlap**: migraine days on a logged period day or the calendar day before a logged period day, when at least two period days are logged in the window.

Narrate payload **`diaryContext`**: date, status, sleep, period, pain, and symptoms per recorded day in the window, plus recorded and migraine days per earlier month (**`earlierMonths`**) and the name and start date of preventive medications started in the window (**`preventives`**).

## Summary statistics

The worker calculates these from the payload and sends them to the AI as JSON, with shares such as "5 of 11 days (45%)". Unanswered fields are left out.

- **Migraine days:** count, pain, pain by sleep and period, symptoms, weekdays, sleep, and period.
- **Migraine-free days:** count, sleep, and period.
- **Over time:** the same per 30 days, migraine days in earlier months, and the longest stretch without a logged migraine day.
- **Preventive medication started in the window:** share of migraine days before and since.

## LLM narration

| Item | Rule |
|---|---|
| Provider | Cloudflare Workers AI on [Pages `_worker.js`](../../frontend/public/_worker.js) (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`, or `@cf/meta/llama-3.1-8b-instruct-fast` when that is unavailable) |
| Input | Only the statistics above; never diary rows. |
| Voice | Warm, clear, and specific, like a thoughtful friend. The most telling things, not a list. No causes, advice, claims that a medication works, filler, or claims about what the user noticed. Uncertain when few days are behind a number; below 8 migraine days, called an early impression. |
| Validation | Code checks the voice and that every number is in the statistics, not that it is used for the right thing. Three attempts, then dropped. |
| Auth | Valid session cookie; CSRF header on POST |
| Budget | Free tier only; per-session daily cap in the worker; client fingerprint cache |
| Fallback | Template cards alone |
| Privacy | UI disclosure; subprocessors include Cloudflare for aggregated narration |

## Acceptance Criteria

| ID | Observable outcome |
|---|---|
| DI1 | On the calendar view, a collapsible Insights panel is available while signed in. |
| DI2 | With no migraine days recorded, the panel asks the user to log migraine days; no narrate request is sent. With one or more migraine days and at least one ranked fact, narrate may run (subject to fallback rules). |
| DI3 | With enough data, the user sees up to three numbered pattern observations (template wording), including common symptoms when logged when it ranks among the top patterns. When narrate succeeds, an **AI assisted summary** paragraph appears above those observations. |
| DI4 | Template wording works without Workers AI (local Vite dev and narrate failures); numbered observations stay visible. |
| DI5 | When narrate succeeds in production, the summary reflects only supplied facts (no new clinical claims); narrate failure omits the summary block without breaking the page or hiding templates. |
| DI6 | Narrate requests never include personal notes or acute medication. The privacy notice names preventive medication. |
| DI7 | Insights update after diary saves without a full page reload. |
| DI8 | Demo sessions see insights from sample data under the same rules, including optional AI summary when narrate succeeds in production. |

## Delivery and Verification

- Frontend unit tests for fact extraction, ranking, templates, and fingerprinting.
- Worker unit tests for narrate routing, session gate, fallback when AI is missing, statistics, and validation.
- Backend pattern-insights tests remain for the statistics tab.

References: [architecture](../architecture.md), [pattern-insights-mvp](pattern-insights-mvp.md), [glossary](../../GLOSSARY.md), [account and privacy](account-and-privacy.md), [workflow](../agents/workflow.md).