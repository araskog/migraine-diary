# Architecture

## Stack and Responsibilities

| Component | Technology and responsibility |
|---|---|
| `frontend/` | React, TypeScript, Vite, and Mantine: diary interaction, display, and user feedback. |
| `backend/` | Python, Django, and Django REST Framework: authentication, authorization, validation, API, and persistence. |
| Database | PostgreSQL: durable records associated with their owners. |
| `docs/` | Architecture, feature specifications, and agent workflow. |

`frontend/src/` contains the React application. `backend/config/` contains Django settings and routing; `backend/health/` contains the readiness API and tests. The foundation uses Node.js 24, Python 3.13, Django 5.2 LTS, and PostgreSQL 17. Dependency versions are locked in `frontend/package-lock.json` and `backend/uv.lock`. See [local development](local-development.md) for setup and verified commands.

The browser calls the backend API, never PostgreSQL directly. Client validation improves feedback; the backend enforces validation and ownership checks.

Local development uses an isolated Python environment managed by uv and local PostgreSQL. A Vite development proxy forwards `/api` to Django on loopback port 8000. `GET /api/health/` checks database readiness without exposing connection details. Accounts use a custom email user, Django password validators, database sessions, and explicit CSRF protection for anonymous account writes. Demo visitors start an isolated session with a sample diary; real accounts are created separately with an empty diary. See [demo mode](specs/demo-mode.md). DRF defaults to authenticated access; the health and account entry endpoints explicitly allow anonymous access.

## Interface Design

Use the approved clear, approachable direction: neutral surfaces and sage accents, with theme-appropriate contrast for primary actions and selected states. Keep typography simple, spacing generous, and forms uncluttered, with visible keyboard focus and a mobile-friendly layout.

For Mantine usage, theming, API clients, and related implementation rules, see [CODING_STANDARDS.md](../CODING_STANDARDS.md) (UI and Theming, Boundaries and Errors).

## Deployment

The React frontend runs on Cloudflare Pages, the Django API runs on Vercel, and Neon PostgreSQL stores accounts, sessions, and diary records. The browser calls `/api/*` on the frontend origin; a Pages Function forwards those requests to Vercel, preserving session cookies, request origins, and CSRF headers. API responses are not cached. The same function forwards `/admin/*` and `/static/admin/*` to the API for Django admin on the Pages origin.

Vercel uses API-only Django settings with explicit allowed hosts and trusted frontend origins. Application traffic uses Neon's pooled connection; migrations use a separate direct connection.

Production traffic uses [Migraine Diary](https://migraine-diary.pages.dev/) on Cloudflare Pages.

On free tiers, Neon suspends compute after about five minutes of inactivity and Vercel serverless cold-starts after idle time. A dedicated Cloudflare Worker ([`workers/keep-warm`](../workers/keep-warm/)) keeps **Vercel only** warm: every ten minutes (`2-52/10 * * * *`) it requests `GET /api/session/` without cookies through the same Cloudflare Pages origin as browsers. That path runs Django without querying the database.

Neon must be left to suspend. The free plan allows 100 CU-hours per project each month; compute that never suspends uses about 180 even at the smallest 0.25 CU size, and exhausting the allowance takes the diary offline until the next billing period. Never poll `GET /api/health/` or any other database-backed endpoint on a short schedule. The first database request after a quiet period therefore waits briefly for Neon to resume.

The [daily health workflow](../.github/workflows/keep-alive.yml) (`17 8 * * *` UTC) smoketests the public path including the database; it is not a keep-alive.

Deploy or update the worker after changing its code:

```sh
cd workers/keep-warm && npx wrangler@4 deploy
```

Use a Cloudflare API token with Workers Scripts edit access for the account that owns the worker. Optional: set `WARM_URL` in `wrangler.toml` `[vars]` or as a Worker secret when using a custom domain.

## Later Direction

Keep diary capabilities API-first. [AI chat and MCP diary tools](specs/first-mcp-integration.md) are the next milestone: shared tool handlers for the in-app assistant and a public MCP endpoint. [Pattern insights MVP](specs/pattern-insights-mvp.md) and [diary insights](specs/diary-insights.md) are shipped.

## References

- [React with a build tool](https://react.dev/learn/build-a-react-app-from-scratch)
- [Vite setup](https://vite.dev/guide/)
- [Django project structure](https://docs.djangoproject.com/en/5.2/intro/tutorial01/) (structural example, not a version pin)
- [Open Knowledge Format](https://cloud.google.com/blog/products/data-analytics/how-the-open-knowledge-format-can-improve-data-sharing): background reference for portable, linked documentation; no format adoption is planned.
