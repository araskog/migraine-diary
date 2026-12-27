# First Usable Diary

Status: Complete. Password recovery is deferred outside this milestone.

## Goal and Scope

A user can create an account, sign in, record migraine or migraine-free days, and return to their saved private diary. The first version runs locally and works on mobile-sized screens.

Include sign-out and correcting entries. Each saved date has one required migraine status. Optional medication, sleep, and pain answers are defined in [Diary details](diary-details.md). Free-text notes, AI summaries, reports, trigger analysis, deployment, and use of real health data are outside this milestone.

## Acceptance Criteria

| ID | Observable outcome |
|---|---|
| D1 | A user can register, sign in, and sign out. Registration follows [Account and privacy](account-and-privacy.md). Signing out prevents further access to protected diary data until they sign in again. |
| D3 | A user can record either migraine or migraine-free status for today or a past date. Each user/date has one current status; changing it updates that record. Success and failed saves are visibly distinguishable. |
| D4 | Saved entries and corrections remain after closing/reopening the app and signing in again. Verification exercises backend persistence, not only browser state. |
| D5 | Another user cannot read or change these records, including through direct API requests. |
| D6 | Invalid dates and dates later than today are rejected without creating or changing a record. Today follows the device's local timezone, including when travelling. Stored diary dates remain calendar dates and do not shift when the timezone changes. Validation is enforced by the backend using the supplied timezone. |
| D7 | A missing entry has no calendar status icon or legend entry, never implying a confirmed migraine-free day. Its accessible date label identifies it as unrecorded. |
| D8 | A user can clear a recorded migraine or migraine-free day. Clearing removes their entry and returns the date to unrecorded, without a status icon. The change persists after reopening; failed clears retain the saved calendar status and allow retrying. |
| D9 | Registration, sign-in, recording, and correction work on mobile-sized screens and can be demonstrated locally with synthetic accounts and records. |
| D10 | The homepage (introduction, sign-in and registration form, and demo invitation) shows even when the database or API is unavailable. If the session cannot be loaded, a notice says the connection failed and offers a way to try again; a new visitor's session needs no database, so they see the normal homepage. Signing in, registering, or starting a demo during the outage reports the failure and can be retried. A returning user whose session is still valid reaches their diary by trying again. If the connection hangs, the loading indicator stays until the session request fails; no shorter limit is applied. |

## Delivery and Verification

Build in focused increments: runnable local foundation, accounts, then diary recording. Each PR links to the criteria it implements. Agree test boundaries before implementing each feature; check ownership, validation, and persistence through the backend, and verify the core user interactions in the browser. For D10, run the [homepage checks](../../frontend/tests/homepage-offline.browser.mjs) on the Vite dev server.

References: [architecture](../architecture.md), [diary details](diary-details.md), [account and privacy](account-and-privacy.md), [glossary](../../GLOSSARY.md), [coding standards](../../CODING_STANDARDS.md), and [workflow](../agents/workflow.md).
