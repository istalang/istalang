---
description: brief given to the pass-2 tracker triage verifiers (2026-11-30) — read to know what the pass-2 reports in this folder were asked
owner: tech-lead
status: active
applies_to: docs/work/tracker.md
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [tracker, triage, research]
---

# Tracker triage — pass 2 brief

**Why:** `docs/work/tracker.md` (~229 open rows) is being shrunk. Pass 1 scouts classified each row
(reports `pass1-*.md` beside this file). Before the human cancels rows or schedules a "quick fixes"
batch, each pass-1 verdict below is checked by a second, independent agent. A wrong STALE verdict loses a
real defect for good; a wrong EASY verdict sends an implementer into a design problem. Your job is to
try to prove pass 1 wrong, and only agree when you fail.

**Scope:** the tracker rows your instruction names. Read the row in `docs/work/tracker.md` and pass 1's
line for it. Read-only: change no code, no tracker. Repo: /Users/arash/Projects/istalang (`AGENTS.md`,
`docs/arch/architecture.md`, spec `docs/spec/`).

**How:** check today's code (`rg`, `tsm --help`, `git log -S/--grep`). Reproduce behaviour with programs
under /tmp and `node dist/cli/main.js check|run <file>` (`dist` is current main), or ONE
`npx vitest run <file> -t '<name>'`. Never run whole suites or `npm run verify` (shared machine).
Reproduce every half of a row, not just the first example: a row is stale only if ALL of it is gone.

**Verdict per row:**
- For a pass-1 `STALE` row: `CONFIRM-STALE` (cancel it) | `PARTLY` (some part still holds — state the
  remaining part as a rewritten row text) | `REJECT` (still real — evidence).
- For a pass-1 `EASY` row: `CONFIRM-EASY` with the concrete fix (files, what changes, the test that
  proves it, net LOC) | `NOT-EASY` (needs a design choice, crosses layers, or is bigger — say why and
  re-bucket MEDIUM/GROWS) | `STALE` (already fixed — evidence).

**Output:** write to the file your instruction names, one markdown table in tracker order:
`| id | pass-1 | verdict | confidence | evidence | fix / remaining row text / reason |`
then "Notes" for rows that should merge or share one fix. Reply to your caller with only the path and
the verdict counts.
