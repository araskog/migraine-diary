# Repository Guidelines

## How agents work

`AGENTS.md` is the entry point for every agent that works in this repo. **All agents share one process** — the ordered steps live in [workflow](docs/agents/workflow.md); follow that file for implementation, review, and PRs. Read it at the start of those tasks; do not skip steps unless the user limits scope (for example, questions only, no PR).

When [workflow](docs/agents/workflow.md) names a skill, or the user invokes one (for example `/implement` or the `review-pr` skill on an open PR), read **`.agents/skills/<skill-name>/SKILL.md`** and follow it. A slash command is one way to invoke a skill; the workflow step still means read that skill file even when nobody typed a slash.

## Project and Navigation

Migraine Diary tracks migraine days. The application lives in `frontend/` (React/TypeScript/Vite) and `backend/` (Django REST Framework/PostgreSQL). See [local development](docs/local-development.md) for verified setup and checks.

- [Workflow](docs/agents/workflow.md) — plan → implement → review → PR → merge (layer 1).
- [Reviews](docs/agents/reviews.md) — **`/code-review`** (local) and [`review-pr`](.agents/skills/review-pr/SKILL.md) (Standards + Spec on GitHub).
- [Architecture](docs/architecture.md), [coding standards](CODING_STANDARDS.md), [specifications](docs/specs/), [glossary](GLOSSARY.md).
- Shipped milestones include [First Usable Diary](docs/specs/first-usable-diary.md), [Diary details](docs/specs/diary-details.md), [Account and privacy](docs/specs/account-and-privacy.md), [Demo mode](docs/specs/demo-mode.md), [Pattern insights MVP](docs/specs/pattern-insights-mvp.md), and [Diary insights](docs/specs/diary-insights.md). Planned: [Expanded diary fields](docs/specs/expanded-diary-fields.md), [AI chat and MCP](docs/specs/first-mcp-integration.md).

`docs/local-development.md` covers setup and checks; specifications define agreed behavior; PR descriptions cover the problem, final behavior, and scope. Commit messages and review comments hold rationale, verification results, and review follow-ups. Avoid duplicating these sources.

## Working Rules

Use English for repository content and Conventional Commits, such as `feat(diary): record migraine days`.

Keep changes within the agreed task. Ask the user about unresolved product decisions before implementing affected behavior, then record agreed answers in the specification.

Never push directly to `main`. Agents never merge PRs or enable auto-merge; the owner performs merges.

Never include secrets or real health data in repository files, logs, screenshots, issues, or PRs. Use synthetic development data.

## Verification and Guidance

Check relevant official guidance when changing tools, frameworks, or agent workflows. Cite guidance actually checked and explain deliberate departures.

Agree test boundaries per feature. Completion requires acceptance criteria and required checks to pass, and review findings to be resolved or explicitly accepted by the owner. Report unavailable checks and remaining limitations; do not claim they passed.

Keep this guide current as the repository develops. When changing agent instructions, follow [`writing-for-agents`](.agents/skills/writing-for-agents/SKILL.md).

## Agent skills

Workflow skills from [Matt Pocock’s collection](https://github.com/mattpocock/skills) are **vendored in git** (pinned via [`skills-lock.json`](skills-lock.json)) so Cloud Agents have them after `git checkout`. Other skills in the lockfile stay optional and install into `.agents/skills/` (gitignored).

**Committed for agents** (see [`docs/agents/workflow.md`](docs/agents/workflow.md)): [`triage`](.agents/skills/triage/SKILL.md), [`to-spec`](.agents/skills/to-spec/SKILL.md), [`to-tickets`](.agents/skills/to-tickets/SKILL.md), [`implement`](.agents/skills/implement/SKILL.md), [`implement-spec`](.agents/skills/implement-spec/SKILL.md), [`tdd`](.agents/skills/tdd/SKILL.md), [`code-review`](.agents/skills/code-review/SKILL.md), [`pr`](.agents/skills/pr/SKILL.md), [`review-pr`](.agents/skills/review-pr/SKILL.md) (repo-specific), [`writing-for-agents`](.agents/skills/writing-for-agents/SKILL.md).

**Refresh vendored copies** after updating `skills-lock.json`: from the repo root run `npx skills@latest experimental_install -a cursor -y --frozen-lockfile`, then `git add -f` the committed skill directories above.

**Optional extras:** `npx skills@latest add mattpocock/skills` or full lockfile restore. [`.cursor/environment.json`](.cursor/environment.json) may run restore during environment builds for local tooling.

### Issue tracker

Issues and specs live as GitHub issues in `araskog/migraine-diary`. See `docs/agents/issue-tracker.md`.

### Triage labels

Five canonical triage roles use GitHub label strings with the same names. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: root `GLOSSARY.md` and `docs/adr/` when present. See `docs/agents/domain.md`.