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

- Analyze **migraine days** only for pattern facts. Summary findings may compare them with recorded migraine-free days.
- Minimum migraine days before any pattern facts (and narrate): **1** (`N_min`).
- Compound sleep-duration × weekday facts still require at least **5** migraine days (`N_compound`) for a stable weekday baseline.
- At most **3** insight lines (`K`), including a reserved slot for common symptoms when symptom data exists. Lines are the highest-scoring ranked facts.
- Compound sleep-duration × weekday facts require at least **3** supporting days and **1.5×** lift over baseline weekday share.

Fields used: calendar date (weekday), `sleep_duration`, `sleep_quality`, `medication_taken` (when answered), `on_period` (when answered), and symptom catalog codes on migraine days. Pattern facts may include **menstruation overlap**: migraine days on a logged period day or the calendar day before a logged period day, when at least two period days are logged in the window.

Narrate payload **`diaryContext`**: date, status, sleep, period, pain, and symptoms per recorded day in the window, plus recorded and migraine days per earlier month (**`earlierMonths`**) and the name and start date of preventive medications started in the window (**`preventives`**).

## Summary findings

The worker computes these and sends the AI up to three, in this order. With fewer than two, it adds hints, then plain facts. Unanswered fields are ignored. Gaps must also exceed random variation (SE = standard errors).

| Finding | Shown when |
|---|---|
| A stretch without migraine days | 28 days after a migraine day, half of them recorded; 3 migraine days outside it, and 2 expected in it at that rate |
| Otherwise, more or fewer migraine days within the window | 10 recorded days per half; gap of 4 days, 1.5 times, and 2 SE |
| Otherwise, more or fewer per month than in the 3 months before | 15 recorded days a month, in at least 2 of the 3; gap of 2 days a month, 1.5 times, and 2 SE |
| Migraine days before and since a preventive medication was started | 14 days per side, half of them recorded; called a hint below 2 SE, and unchanged below 5 points |
| Sleep or period differs between that stretch or the later half and the rest | 5 answered days per side; gap of 30 points and 2.5 SE |
| Sleep or period differs between migraine and migraine-free days | 5 answered days per side; gap of 30 points and 2.5 SE |
| Pain differs with sleep, period, or a symptom | 4 rated days per side; gap of 1.5 and 3.5 SE |
| A symptom goes with another symptom, sleep, or period | 4 migraine days per side; gap of 50 points and 3 SE; both ways for two symptoms |
| Migraine days come in runs | 30 recorded and 6 migraine days; 60% adjacent, and 25 points above chance |

**Hints** are sleep, period, pain, and symptom comparisons below these limits. The text must call them uncertain.

| Hint | Shown when |
|---|---|
| Migraine and migraine-free days, or the periods compared above, differ | 3 answered days per side; gap of 15 points and 1 SE |
| Pain differs | 2 rated days per side; gap of 1 and 1 SE |
| A symptom goes with something | 3 migraine days per side; gap of 40 points and 1.5 SE |

**Facts:** number of migraine days, pain range and average, and days between migraine days.

## LLM narration

| Item | Rule |
|---|---|
| Provider | Cloudflare Workers AI on [Pages `_worker.js`](../../frontend/public/_worker.js) (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`, or `@cf/meta/llama-3.1-8b-instruct-fast` when that is unavailable) |
| Input | Only the findings, with numbers calculated by the worker; never diary rows. |
| Voice | Natural analysis in the AI's own words, with a number or two where useful. No causes, advice, claims that a medication works, filler, or claims about what the user noticed. Below 8 migraine days, called an early impression. |
| Validation | Code checks the voice and that every number is in the findings. AI checks then test meaning, that numbers belong to the right thing, and additions. Three attempts, then dropped. |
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
- Worker unit tests for narrate routing, session gate, fallback when AI is missing, findings, and validation.
- Backend pattern-insights tests remain for the statistics tab.

References: [architecture](../architecture.md), [pattern-insights-mvp](pattern-insights-mvp.md), [glossary](../../GLOSSARY.md), [account and privacy](account-and-privacy.md), [workflow](../agents/workflow.md).