---
description: brief every tracker-sweep-2 partition agent received — rules for fixing a set of tracker rows in a worktree and merging into `tracker-sweep`
owner: tech-lead
status: archived
applies_to: docs/work/tracker.md
last_verified: 2026-12-06
last_updated: 2026-12-06
tags: [tracker, sweep]
---

# Tracker sweep partition brief

Why: `docs/work/tracker.md` holds 172 open rows; six agents fix disjoint sets of them in parallel so
the list shrinks and the language's known crashes and unsound spots close. Plan: `plan.md` here.
You own one partition; the tech-lead (`rodo`) sent you its rows and your worktree.

Read clean-dev (`~/.claude/skills/clean-dev/SKILL.md`) and `AGENTS.md` first.

## Per row

1. Read the row in `docs/work/tracker.md`. Older evidence for some rows is in
   `docs/work/done/tracker-triage/research-raw/` (`rg -n '<id>' …`). Code wins over both: rows may be
   stale after proposals 22 (type conditions) and 23 (marks as sets).
2. Bug: write the failing test first, see it red for the right reason, then fix, then green.
3. Fix the cause cleanly. Skip a row, with the reason in your report, when it is already fixed, when
   it needs a language/spec decision the row doesn't settle (send the question to `rodo` with a
   concrete example of today's and the proposed behaviour, then go on with other rows), or when a
   small row grows past ~80 lines. Medium rows have no line cap but the same bar.
4. Don't widen into unrelated refactors; list what you find in your report instead.
5. One commit per row (or tightly coupled pair), one line, Angular style, no body, no attribution,
   the row id at the end: `fix(checker): … (B139)`. Update `docs/reuse/`, `docs/arch/` or
   `docs/spec/` in the same commit when the change touches what they describe.

Don't edit `docs/work/tracker.md`: the tech-lead removes fixed rows once everything merges.

## Worktree rules

- Work only in your worktree `.claude/worktrees/ts-<area>` on branch `ts-<area>`.
- `node_modules` is a symlink to the main checkout: never run `npm ci`/`npm install`.
- Repro programs go under `/tmp/ts-<area>/`, via `node dist/cli/main.js check|run <file>` after
  `npm run build`.
- Tests: only the test files you touched or that cover the code you changed
  (`npx vitest run <paths>`). Never the whole suite: six agents share this machine.

## Before merging

1. `npm run typecheck`, `npm run lint`, `npm run cohesion`, `npx knip` — all clean.
   Lint is false-clean through a symlinked `node_modules`: once, before merging, run
   `rm node_modules && cp -cR /Users/arash/Projects/istalang/node_modules node_modules &&
   ./node_modules/.bin/biome ci --colors=off`, then restore the symlink
   (`rm -rf node_modules && ln -s /Users/arash/Projects/istalang/node_modules node_modules`).
2. `git rebase tracker-sweep`, rerun your touched tests, then fast-forward the integration branch:
   `git push . HEAD:tracker-sweep` (no merge commits; on rejection, rebase again).

## Report

Write it to a file and send it to `rodo` with `hcom send @rodo --intent inform --file <path>`
(inline text loses backticks):

```
TS <area> — done
FIXED:    <row id — one line each, commit hash>
SKIPPED:  <row id — why (stale with evidence / spec decision / not small)> | none
FILED:    <new defects found, one line each, for the tech-lead to add> | none
HEAD:     <tracker-sweep head after your ff>
```

Then stay idle: your reviewer's findings come back to you.
