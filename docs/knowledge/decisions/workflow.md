---
type: decision
title: Development workflow
status: active
date: 2026-11-02
supersedes: [AD-012, AD-013, AD-042, AD-043, AD-045]
enforced_by:
  - package.json#scripts.quality
  - .husky/commit-msg
  - .github/workflows/ci.yml
  - .github/workflows/cd.yml
  - src/app/core/services/app-update.service.spec.ts
  - .github/workflows/gemini-review-comment.yml
  - scripts/adversarial-review.spec.mjs
related: [testing.md]
---

# Development workflow

Spec-Driven Development (spec.md → design.md → tasks.md → validation.md per feature) is retired. The specs went stale after the first change and the executable checks were what actually protected the code. They are kept in git history under the tag `archive/sdd`.

## How a change is made now

1. State the goal and the acceptance check in the issue or PR description (a few lines).
2. Write or adjust the test that proves it (unit, rules or E2E).
3. Implement.
4. Run `npm run quality` (ESLint, Stylelint, `lint:contracts`, Prettier) and `npm run build`.
5. If the change taught something non-obvious, add or update one file in `docs/knowledge/` (`type: decision` or `type: gotcha`). If the rule can be checked by a script, add the check and list it in `enforced_by`.

## Toolchain

- Conventional Commits (commitlint); Husky runs lint-staged on pre-commit.
- `npm run quality` also runs the repository script tests (`npm run test:scripts`).
- `npm run pr:create` pushes the branch and opens the PR with the personal `GH_TOKEN` from `.env.local`, so a corporate `gh` login is never used.
- CI (`ci.yml`) runs `quality`, then the Firestore rules tests and E2E, then `gemini-review` (`scripts/gemini-pr-review.mjs`); markdown-only changes skip the heavy jobs.
- The Gemini review runs once when the PR is opened and again only on a `/review` (or `/gemini review`) comment. It is **adversarial** (`scripts/adversarial-review.mjs`): nobody approves their own work. Three attackers run in parallel, each trying to prove the PR wrong through one lens (it is broken; it solves the wrong problem; it breaks the project's rules, security or accessibility), and answer only claims with file, line and evidence (JSON bound to a schema). A judge checks every claim against the diff (valid, invalid, uncertain), merges duplicates, sets P1/P2/P3 and may not add claims. The comment is written for the author, who decides each valid point (apply, or not and why: valid is not the same as useful); discarded claims stay folded. The verdict comes from the judged findings, pessimistically: any valid or uncertain P1, or 3+ valid P2 (`P2_LIMIT`), is 🔴; anything else open is 🟡; nothing open is 🟢. One attacker answering is enough; with none the job fails. It also turns out-of-scope ideas into short GitHub issues (goal, acceptance check, the test that proves it, and a ready prompt for an agent). It reviews against AGENTS.md, DESIGN.md and this knowledge base, using the PR title and description as the stated goal. It runs with `GEMINI_PR_REVIEWS_API_KEY` (an AI Studio project of its own; the app's assistant uses `GEMINI_API_KEY`) and calls `GEMINI_MODEL` if set, then `gemini-4-hydrogen`, `gemini-4-argon`, `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-flash-latest`, `gemini-pro-latest`, `gemini-3.5-flash-lite` and `gemini-flash-lite-latest` (Pro and Flash-Lite have their own capacity, so they answer when Flash is overloaded), with `thinkingLevel: 'high'` and default sampling. Each model is tried once per round; the ones that answered 429/500/503 are tried again after 30s, then 60s. A model that answers another error, or hangs past 4 min (seen during an outage), is dropped, so the 45 min job never runs out; a cancelled run still comments the log link.
- A `/review` runs only the Gemini review, not CI. `issue_comment` runs are not listed in the PR checks, so the workflow reacts 👀 to the comment and sets a `Gemini Review (/review)` commit status (pending, then success or failure, linking to the run). If it still fails, it comments the log link on the PR. The automatic review fails its `gemini-review` job too, so a review that never ran shows red instead of green.
- CD (`cd.yml`) deploys hosting and Firestore rules/indexes after CI passes on `main`; `cd-preview.yml` deploys PR previews (hosting only, so a preview runs against the rules already in production).
- Both workflows write `public/runtime-config.js` from the `FIREBASE_API_KEY` secret; locally it is a gitignored copy of `runtime-config.example.js` (see [missing-static-file-returns-index](../gotchas/missing-static-file-returns-index.md)).
- They also write the version (`version`, `commit`, `deployedAt`) into `src/environments/build-info.ts` before `npm run build`: production's `version` is the CD run number (one more each run), a preview's is `pr-<number>`. Only the super admins see it, bottom right ("Versão 42 · 3777074 · 25/11 20:30"; "Versão local" without it), to check a change is live (`app.spec.ts`). It is read from the build, never from `runtime-config.js`: that file is always fetched fresh (outside the service worker), so it named the new version while the service worker still ran the old code.
- **New deploys reach people by themselves** (`AppUpdateService`, `app-update.service.spec.ts`). The service worker runs the copy it kept until a new one is downloaded, and then only after a reload, so people needed several refreshes. The app asks for a new version when it opens, when it comes back to the screen and every 15 minutes, and switches at the first safe moment, with no button: at once if the person has not tapped or typed since the page loaded, otherwise on their next change of page or when they come back to the app, so nothing being typed is lost. A broken kept copy (`unrecoverable`) reloads at once.
- Queued fixes are tested and committed locally phase by phase, and pushed once at the end.
