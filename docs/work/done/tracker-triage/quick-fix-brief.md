---
description: brief every quick-fix agent of 2026-11-30 received — rules for fixing a batch of tracker rows in a worktree and merging into `quick-fixes`
owner: tech-lead
status: archived
applies_to: docs/work/tracker.md
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [tracker, triage, quick-fixes]
---

# Quick-fix batch brief

Why: `docs/work/tracker.md` grew to ~190 open rows. A triage (`triage.md` here) found ~45 rows a
verifier confirmed as small (≲ 50 lines). Seven agents fix them in parallel so the tracker shrinks
fast. You own one batch of rows; the tech-lead (`rodo`) sent you the row ids and your worktree.

## Per row

1. Read the row in `docs/work/tracker.md`, then its evidence and suggested fix in
   `docs/work/done/tracker-triage/research-raw/` (`rg -n '<id>' docs/work/done/tracker-triage/research-raw/`;
   pass 2 is the verified one). Code wins over the research.
2. Bug: write the failing test first, see it red for the right reason, then fix, then green.
3. Fix the cause, cleanly (clean-dev, AGENTS.md). A row that turns out not small (> ~80 lines, or a
   design choice the row doesn't settle) — or already fixed — skip it and say why in your report.
   Don't widen into unrelated refactors; file what you find instead (list it in your report).
4. One commit per row (or per tightly coupled pair), one line, Angular style, no body, no
   attribution; name the row id at the end: `fix(checker): … (B139)`.

Don't edit `docs/work/tracker.md`: the tech-lead removes fixed rows once everything merges.
Update `docs/reuse/` or `docs/arch/` in the same commit when a change touches what they describe.

## Worktree rules

- Work only in your worktree `.claude/worktrees/qf-<area>` on branch `qf-<area>`.
- `node_modules` is a symlink to the main checkout: never run `npm ci`/`npm install`.
- Repro programs go under `/tmp/qf-<area>/`, via `node dist/cli/main.js check|run <file>` after
  `npm run build`.
- Tests: run only the test files you touched or that cover the code you changed
  (`npx vitest run <paths>`). Never the whole suite: seven agents share this machine.

## Before merging

1. `npm run typecheck`, `npm run lint`, `npm run cohesion`, `npx knip` — all clean.
   Lint is false-clean through a symlinked `node_modules`: once, before merging, run
   `rm node_modules && cp -cR /Users/arash/Projects/istalang/node_modules node_modules &&
   ./node_modules/.bin/biome ci --colors=off`, then restore the symlink
   (`rm -rf node_modules && ln -s /Users/arash/Projects/istalang/node_modules node_modules`).
2. `git rebase quick-fixes`, rerun your touched tests, then fast-forward the integration branch:
   `git push . HEAD:quick-fixes` (no merge commits; on rejection, rebase again).

## Report

Send to `rodo` with `hcom send @rodo --intent inform --file <path>` (inline text loses backticks):

```
QF <area> — done
FIXED:    <row id — one line each, commit hash>
SKIPPED:  <row id — why (not small / already fixed / needs decision)> | none
FILED:    <new defects found, one line each, for the tech-lead to add> | none
HEAD:     <quick-fixes head after your ff>
```

Then stay idle: a reviewer's findings may come back to you.
