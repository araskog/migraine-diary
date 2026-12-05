# Code reviews

Reviews are **layer 3** of the workflow: CI (layer 2) runs in GitHub Actions; **Matt `code-review`** plus this repo’s **[`review-pr`](../../.agents/skills/review-pr/SKILL.md)** skill record review history on the PR.

| When | Skill | Output |
| ---- | ----- | ------ |
| During implementation (pre-push) | [`code-review`](../../.agents/skills/code-review/SKILL.md) | Chat report; fix before opening the PR |
| Open PR, before merge / after fixes | [`review-pr`](../../.agents/skills/review-pr/SKILL.md) | **Standards + Spec** on the PR |

## `/code-review` (Standards + Spec)

Matt Pocock’s skill runs **two parallel sub-agents** on `git diff main...HEAD` (or another pinned base):

| Axis | Question |
| ---- | -------- |
| **Standards** | Does the diff follow `CODING_STANDARDS.md` and repo conventions? |
| **Spec** | Does the diff match the linked issue, `docs/specs/`, or PR-agreed behavior? |

Run before opening a PR, after meaningful fixes, and whenever you need a report without publishing to GitHub.

## `review-pr` (publish to GitHub)

The committed [`review-pr`](../../.agents/skills/review-pr/SKILL.md) skill:

1. Pins the PR base and head SHAs.
2. Runs the same **Standards** and **Spec** analysis as `code-review`.
3. Publishes two axis reports on the PR (Standards first, then Spec).

Required before merge for non-trivial work (issue or spec link), and after any push that addresses prior review comments.

### Publish to GitHub

Use the PR head **commit SHA** (`headRefOid` from `gh pr view`).

#### Cloud Agents (`gh` 403)

On Cursor Cloud Agent VMs, shell `gh` uses a restricted GitHub App installation token. Calls such as `gh api …/pulls/…/reviews`, `gh pr review`, and `gh pr comment` often return **403** (`Resource not accessible by integration`). That is expected; do not treat it as a misconfigured repo. **Do not retry** those APIs.

Publish with the agent **ManagePullRequest** tool (`post_comment` on the open PR):

1. Post **two** top-level comments — first **Standards**, then **Spec** — each with the axis heading, short `base`..`head` SHAs, summary, limitations, and the intended verdict (`COMMENT`, `REQUEST_CHANGES`, or `APPROVE` when that axis has no unresolved defects).
2. For inline findings, call `post_comment` with `path`, `line`, and `side=RIGHT` (line on the **head** side of the diff).
3. Confirm the comments appear on the PR before claiming success in chat (`gh pr view <number> --comments` and **Files changed**; an empty `.../pulls/.../reviews` response is normal).

#### Local (`gh` API)

Inspect the diff for line anchors (`gh pr diff <number>` or `git diff <base-sha>...<head-sha>`). Prefer one review submission per axis with inline comments:

```sh
gh api \
  --method POST \
  repos/araskog/migraine-diary/pulls/<PR_NUMBER>/reviews \
  -f commit_id='<HEAD_SHA>' \
  -f event='COMMENT' \
  -f body='## Standards

<base-sha>..<head-sha>

Summary…' \
  -f 'comments[][path]=path/to/file.ts' \
  -f 'comments[][line]=42' \
  -f 'comments[][side]=RIGHT' \
  -f 'comments[][body]=Finding…'
```

Add one `comments[]` entry per inline finding (path, **line on the new file**, `side=RIGHT`, body). Findings without a stable line go in `body` only.

**Events:** `COMMENT` (feedback), `REQUEST_CHANGES` (blocking defects), `APPROVE` (no unresolved defects on that axis).

If inline submission fails (line mismatch), fall back to `gh pr review <number> --comment --body-file <file>` for that axis and note missing inlines in the body.

Confirm with `gh pr view <number> --comments` and `gh api repos/araskog/migraine-diary/pulls/<PR_NUMBER>/reviews`.

## CI (layer 2)

GitHub Actions **Checks** is a hard gate (format, lint, test, build). Do not claim tests passed without CI or documented local runs in the PR.