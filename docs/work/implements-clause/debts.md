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
- [x] (P2 review) `test/implements-clauses.sweep.test.ts` finds heads with a regex and a hand-written `<…>` matcher (`headPattern`, `pastTypeParameters`); take each top-level struct's/enum's insertion offset from the parsed tree (end of `typeParameters`, else `name`) so same-line annotations, multi-line strings and future head forms can't misplace a clause (clean-dev:robust, B.6 tests are code).
- [ ] (P2 review) `checker/types/written/patterns/pattern-types.ts` declares a local `type GenericDeclaration = NominalDeclaration`, a narrower meaning under the name `syntax/declarations/binders.ts` exports; rename it (clean-dev:no-double-standards, naming).
- [ ] (P2 review, for P4) `formatter/declarations.ts` prints the clause through `'implements' in node`; when P4 adds `extends` to trait/shape heads, give the head one typed clause slot instead of a second structural sniff.
