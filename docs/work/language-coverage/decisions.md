---
description: decisions the lead made on the human's behalf on autopilot in language-coverage — review after the task
owner: language-coverage lead
status: active
applies_to: language-coverage
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [decisions, autopilot]
---
# Autopilot decisions

## P4b moves P2-owned combination sets
- **Question:** P4b's review asked to move `forms.ts`'s per-category sets into the P4b equivalence files, and to point the `shape.test.ts` floor at the whole equivalence generation instead of `forms.ts`. Contracts assigned those files to P2.
- **Decided:** yes.
- **Why:** P2 is merged; P4a and P4c touch neither file; one home per category serves DRY.
- **Alternatives:** keep the sets in `forms.ts` (two homes per category).
- **Shows in:** P4b's diff (`combinations/equivalences/*`, `combinations/spellings.ts`, `shape.test.ts`).

## P4c's checker fix cherry-picked to the task branch ahead of P4c's merge
- **Question:** chapter 8's quick test ran for more than 5 minutes on the task branch, because `question-budget.ista` exposed exponential substitution through nested aliases. P4c fixed the checker in 7b385309d. Should the fix wait for P4c's merge?
- **Decided:** cherry-picked it now (10c0667f9). Chapter 8 now runs in 17 s.
- **Why:** P4a and P5 need a quick tier they can run. P4c's examiners and the merge review still examine the fix.
- **Alternatives:** wait for P4c, leaving the quick tier stalled for every phase until then.
- **Shows in:** `src/compiler/checker/types/parts/substitution.ts`.

## P4c also narrows the editor corpus sweeps
- **Question:** the editor/LSP corpus sweeps open every conformance file (now 1378) in one server. They take 87 min of CPU, OOM 4 workers at 4 GB and time out 20 files. This is outside P4c's written scope (sweep modes). Take it in P4c, or file a debt?
- **Decided:** take it in P4c. Sample each chapter by a stable hash of the path (a quarter, at least one file) plus every std module, with one sampling unit shared with the formatter's sample.
- **Why:** it is the slow tier's largest cost, and it is the same rule you asked for on the formatter. A debt would leave the slow tier red.
- **Alternatives:** debt only; a separate phase (the same files as P4c, so conflicting).
- **Shows in:** P4c's diff (`src/editor/**/corpus-client.test-kit.ts`, the sampling unit).

## New phase P4d: slow-tier failures
- **Question:** P4c found slow-tier checks failing on the task branch, unrelated to its own work: lookup/resolved-call/revisions sweeps, corpus isolation, fmt-corpus, incremental reuse, `visibility.test.ts`, and a ch13 suite. Every debt must be paid before the task is done.
- **Decided:** add P4d (own worktree, parallel to P4c) to fix each one at its cause. P5 now waits for it.
- **Why:** these are fixes in checker, parser, formatter and conformance files, while P4c owns the sweep infrastructure. Splitting them keeps P4c's diff measurable, and P5 needs a green slow tier.
- **Alternatives:** have P4c fix them (mixes cost work with bug fixes); fix them at the end before `task done` (late and serial).
- **Shows in:** `plan.md § P4d`, `task.yaml`.
