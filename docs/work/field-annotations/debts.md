---
description: debts field-annotations made or found — each paid before the task is done, or decided by the human
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-21
last_updated: 2026-12-21
tags: [debts, annotations]
---

# Debts

- [ ] Pre-existing, found in P1: `test/conformance/08-generics-and-traits/02-traits/never.ista` fails on main as of ab969f562 (its marked 5101 at `use12(xs)`, line 111, is no longer reported). Not caused by this task; for the human to decide.
- [ ] Found in P2 review: `noneOf`/`oneValueIn` (`lowering/values/members/index.ts`) writes `none` (and any one-value member) as a constant wrapped into its union by an instruction, not as one union-member constant, so instances or field-loop passes differing only in `none` vs a value never fold. P2 patched this for `annotation` alone (a second, folding path in `annotation-values.ts`); the cause is `oneValueIn`. Pay by making a one-value member held in a union a member constant there, so every `none` folds and `annotationValue` reduces to the existing paths.
