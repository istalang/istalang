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
- [ ] Made in P1, found in P3: knip reports `isAnnotatedField` (`src/formatter/layout/item-lines.ts`) as an unused export: it is used only in its own file, so the `export` goes.
- [ ] Pre-existing, found in P3: knip reports `nestedContext` (`src/compiler/checker/constructs/closures/nested-functions.ts`, from c420c882d on main) as an unused export. Not caused by this task; for the human to decide.
