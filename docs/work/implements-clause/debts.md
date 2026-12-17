---
description: debts the implements-clause task made or found — each paid before the task is done
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-17
last_updated: 2026-12-17
tags: [debts, implements-clause]
---

# Debts

- [ ] Found on main (1cf61f7f6, from 87b3e7423 `refactor(flow)`), fails `npm run lint`: `noImportCycles` in `checker/rules/flow/build/expressions/calls.ts`, `expressions/literals.ts`, `loops.ts`, and `useDestructuring` in `expressions/calls.ts`.
- [ ] Found on main, fails `npm run cohesion`: `mayBeFunction` (`checker/types/type/functions/words-taken.ts`) is used only by `checker/rules/words/`; `checker/rules/lifetimes/summaries/summary-items.ts` exports 21, its allowance 20.
- [ ] Found on main, fails `npm run knip`: `InvokedArgument` (`checker/rules/lifetimes/summaries/summary-items.ts`) is exported and unused.
- [ ] The `Tests, 5950–5999` comment in `checker/diagnostics/boundary.ts` claims the block P2 (5955–5957, `implements-clauses.ts`), P3 (5958) and P4 (5959–5960) take codes from; narrow it once the phases merge.
