---
description: debts the todo-backlog reviews filed, by phase — read before closing the task or its merge review
owner: tech-lead
status: active
applies_to: todo-backlog
last_verified: 2026-12-25
last_updated: 2026-12-25
tags: [todo-backlog, debt]
---

# todo-backlog: debts

| Id | Debt | Size | From |
|---|---|---|---|
| D-P1-1 | 5232 and 5233 can contradict at a third keep: in `examples/orm/library/sql/cells.test.ista` (`columns`, before f0a0beaf62), `inner` kept in three `ResultColumn`s with `clone` on the last two gave 5232 at the last keep without `clone` and 5233 (unneeded clone) with it; the phase moved the `clone`s to the first two keeps. Not reproduced smaller: `[inner, clone(inner), clone(inner)]` of a local list is clean. Reproduced small by p1's QA: `fn wrap(r: Array<Int>) -> Array<Array<Int>>: [r]`, then `const row = [0]`, `let grid = wrap(row)`, `grid.push(row)`, `grid[0].push(1)` gives 5232 at the second `row`; written `grid.push(clone(row))` as it asks, it gives 5230 at `wrap(row)` and 5233 on the `clone`; only `wrap(clone(row))` settles it (`src/runtime/testing/kept-twice.test.ts`, "a call's result"). Find which rule is wrong (kept-twice counting a keep at the variable's last use, or `clone-uses` calling a needed clone unneeded) and make them agree; a conformance case under 7.2. | small | p1 review, seen by the implementer, 2026-12-25 |
| D-P1-2 | "A call's result holds its argument" is spelled three times: `heldInResult` (copies/keeps.ts), `BackSteps.result` of `temporarySteps` (copies/flow-values.ts) and of `sharing` (lifetimes/analysis/grains/nodes.ts), each its own test of `relation` and `input`. One named predicate per meaning in `value-sources.ts`. P3 rewrites that file: fold it there. | small | p1 review 2026-12-25 |
