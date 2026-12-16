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
