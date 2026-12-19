---
name: review-pr
description: Review an open GitHub PR using Matt Pocock's Standards + Spec axes, then publish axis reports on the PR per docs/agents/reviews.md. Use for PR review, rechecks after new commits, and before merge. Not for uncommitted working-tree-only review.
---

# Review a PR on GitHub

Read `AGENTS.md`, `docs/agents/workflow.md`, and `docs/agents/reviews.md` at the PR head revision. This skill coordinates **analysis** (Matt `code-review` axes) and **publication** (GitHub). It does not authorize merging or editing the repo beyond posting reviews.

## 1. Pin the PR and diff

1. Resolve the PR (`gh pr view <number>` or the branch's open PR). Record **base** and **head** SHAs from `gh pr view <number> --json baseRefOid,headRefOid`.
2. Inspect `git diff <base>...<head>` (three-dot) and `git log <base>..<head> --oneline`. Use only **committed** changes; if the diff is empty, stop.
3. Collect CI status for the head (`gh pr checks <number>` or check runs). Note what was not verified.

## 2. Run Matt `code-review` (analysis only)

Follow the vendored [`code-review`](../code-review/SKILL.md) skill through its analysis steps (pin fixed point = PR base, identify spec source, identify standards sources, spawn **Standards** and **Spec** sub-agents in parallel with fresh contexts, aggregate under `## Standards` and `## Spec`).

Sub-agents must not see each other's reports or implementation chat. Reviewers are read-only (no project file edits).

If [`.agents/skills/code-review/SKILL.md`](../code-review/SKILL.md) is missing, from the repo root run `npx skills@latest experimental_install -a cursor -y --frozen-lockfile` (see `skills-lock.json` and `AGENTS.md`). Re-read `code-review` and continue. If install fails, stop and tell the user; do not substitute an ad-hoc review or publish axis reports without running `code-review`.

## 3. Prepare two GitHub review bodies

Keep reports separate:

| GitHub review title | Axis | Skill sub-agent |
| ------------------- | ---- | --------------- |
| **Standards** | Coding standards, smells, docs consistency | Standards |
| **Spec** | Issue / spec / PR acceptance criteria | Spec |

For each axis:

- Heading: axis name, scope, and short `base`/`head` SHAs.
- Summary ≤ ~60 words, or "No findings."
- One limitations line only for material verification gaps.
- Each finding: file path, line (on the **head** side of the diff), problem, consequence, cited rule or spec line.
- Distinguish defects from optional suggestions.

## 4. Publish to GitHub

Follow [Publish to GitHub](../../../docs/agents/reviews.md#publish-to-github) in `reviews.md` (Cloud Agents vs local `gh` — do not duplicate those steps here).

If publication fails, state the limitation in chat; do not claim reviews were published.

Never merge. Do not request auto-merge.

## 5. Follow-up

After new commits on the PR, repeat from step 1 with updated SHAs. Do not treat an old review as approval for new diff. Builders reply on threads with fix commits or deferral reasons; resolve threads per team practice.

Adapted from [Matt Pocock's code-review skill](https://github.com/mattpocock/skills/blob/main/skills/engineering/code-review/SKILL.md).