---
description: brief given to the pass-1 tracker triage scouts (2026-11-30) — read to know what the pass-1 reports in this folder were asked
owner: tech-lead
status: active
applies_to: docs/work/tracker.md
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [tracker, triage, research]
---

# Tracker triage — pass 1 brief

**Why:** `docs/work/tracker.md` holds ~229 open rows (F, P, Q, B) and keeps growing. The human wants it
shrunk to a manageable list: fix the quick ones fast, cancel the stale ones, and know which are big
code-growing work and which matter for the language. Your report decides which rows a second, deeper
pass verifies before any row is cancelled, so evidence beats opinion.

**Scope:** only the rows your instruction names (by line range in `docs/work/tracker.md`). Read-only:
change no code, no tracker. Repo: /Users/arash/Projects/istalang (TypeScript compiler/runtime for
Istalang; `AGENTS.md`, `docs/arch/architecture.md`, spec in `docs/spec/`).

**For each row, check it against today's code** (paths, function names and behaviour it cites may have
moved, been renamed, fixed, or deleted). Use `rg`, `tsm` (TS queries: `tsm --help`), git log
(`git log -S`, `git log --grep`). Where a row states a reproducible behaviour, try it cheaply: write the
program to a temp file under /tmp and run `node dist/cli/main.js check <file>` (or `run`; `dist` is
current main), or run the ONE relevant `npx vitest run <file> -t '<name>'`. Never run whole suites or
`npm run verify` — several scouts share the machine.

**Classify each row** into exactly one primary bucket:
- `STALE` — already fixed, the cited code/concept no longer exists, superseded by later work or a
  decision, or no longer relevant. Give the concrete evidence (commit, missing symbol, passing repro).
- `EASY` — still real, fix is small and local (≲ 50 changed lines, ≲ 3 files, no design decision), so it
  can be done quickly; say what the fix is in one line.
- `GROWS` — still real, but fixing will most likely add substantial code (new feature, new machinery,
  >150 net added lines) rather than remove/clean up.
- `MEDIUM` — still real, neither easy nor clearly growing (cleanup/refactor of moderate size, or a
  bounded fix needing a design choice).

And add two independent marks:
- `importance`: `high` (wrong results, crashes, unsound typing, spec violation users will hit, or a
  language feature users clearly need), `mid`, `low` (internal tidiness, rare corner, tooling nicety).
- `loc`: estimated net production-line change (e.g. `-40`, `+10`, `+300`).

**Output:** write your report to the file your instruction names, as one markdown table, one row per
tracker row, in tracker order:

`| id | bucket | importance | loc | confidence (high/mid/low) | evidence (paths, symbols, repro result, commits) | fix or reason (one line) |`

Then a short "Notes" section for anything cross-cutting (rows sharing a root cause, rows duplicating
each other or a row elsewhere in the tracker, rows that should be merged). Reply to your caller with
only the file path and the bucket counts.
