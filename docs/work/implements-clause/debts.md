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

- [x] Found on main (1cf61f7f6, from 87b3e7423 `refactor(flow)`), fails `npm run lint`: `noImportCycles` in `checker/rules/flow/build/expressions/calls.ts`, `expressions/literals.ts`, `loops.ts`, and `useDestructuring` in `expressions/calls.ts`. Paid: `callsAsyncValue` moved to `flow/build/implicit-calls.ts`, destructured there.
- [x] Found on main, fails `npm run cohesion`: `mayBeFunction` (`checker/types/type/functions/words-taken.ts`) is used only by `checker/rules/words/`; `checker/rules/lifetimes/summaries/summary-items.ts` exports 21, its allowance 20. Paid: `words-taken.ts` is a `unit` in `tsm.json` (`mayBeFunction` reads members as `wordsTakenBy` does); `summary-items.ts` back to 20 with the knip fix.
- [x] Found on main, fails `npm run knip`: `InvokedArgument` (`checker/rules/lifetimes/summaries/summary-items.ts`) is exported and unused. Paid: no longer exported.
- [x] Found on main, hidden there by the main checkout's stale `dist/` and `examples/FormBuilder/build/`: biome `noUnresolvedImports` on the form apps' `build/*.live.js` imports (now in the `built-program.d.ts` override); `form-builder/generator/generate.test.ts` needs the build but sat in the quick tier (now `generate.slow.test.ts`); `test/golden/conformance.json` kept `dropped-resolver`'s frame at line 16 after d576dbe21 shortened its header (now 14).
- [ ] Found on main (fails at 9b2ccdf16 too), fails `npm run test:full`: `checker/revisions.slow.test.ts` "checks only the body edited in std time/time.test.ista" (both routes): an edit inside `suite()` also rechecks `arithmetic()`, the module's second `@Suite` function. A checker-revision dependency to diagnose, not a local fix.
- [ ] Environment, not code: a worktree nested in the main checkout whose `npm install` ran before `dist/` existed has no `node_modules/.bin/ista`, so `build:forms` (`sample.slow.test.ts`) runs the main checkout's `.bin/ista` and its stale `dist`. Re-running `npm install` after the build links it. `sample.slow.test.ts` could build with the worktree's own `dist/cli/main.js` to stop depending on `PATH`.
- [x] The `Tests, 5950–5999` comment in `checker/diagnostics/boundary.ts` claims the block P2 (5955–5957, `implements-clauses.ts`), P3 (5958) and P4 (5959–5960) take codes from; narrow it once the phases merge. Paid: it reads 5950–5954 (P3); 5955–5957 and 5959–5960 are `diagnostics/head-clauses.ts`'s.
- [x] (P2 review) `test/implements-clauses.sweep.test.ts` finds heads with a regex and a hand-written `<…>` matcher (`headPattern`, `pastTypeParameters`); take each top-level struct's/enum's insertion offset from the parsed tree (end of `typeParameters`, else `name`) so same-line annotations, multi-line strings and future head forms can't misplace a clause (clean-dev:robust, B.6 tests are code).
- [ ] (P2 review) `checker/types/written/patterns/pattern-types.ts` declares a local `type GenericDeclaration = NominalDeclaration`, a narrower meaning under the name `syntax/declarations/binders.ts` exports; rename it (clean-dev:no-double-standards, naming).
- [x] (P2 review, for P4) `formatter/declarations.ts` prints the clause through `'implements' in node`; when P4 adds `extends` to trait/shape heads, give the head one typed clause slot instead of a second structural sniff. Paid: one `headClauseOf` (`syntax/declarations/type-declarations.ts`) reads each kind's own typed field with its word, by kind; the formatter and hover print through it.
- [ ] Found on main: `ista fmt` throws `No printer printed the comment` on a body-less shape declaration followed by a comment at the end of the file (`shape A\n# c\n`); a declaration after it, or a body, avoids it (`formatter/`, comment placement).
- [ ] (P4 review) `extends` expansion happens where a written trait is read (`reading.ts` `traitBound` → `withExtendedTraits`), not in a constructor: a `TraitBound` built in TypeScript for a declared trait (today only `convertedTrait`, which can't extend) would hold no parts. Holds while std declares no `extends`; state the invariant in `extended-traits.ts`'s banner, or move expansion behind one constructor if a TS-built bound of an extending trait appears (clean-dev:normalize-at-construction).
- [ ] (P4 review) A trait bound gets what its trait extends only where a written trait is resolved (`withExtendedTraits` in `conditions/reading.ts`); one built in TypeScript for an extending trait would hold no parts. Today the only such bound is a `convertedTrait`'s, which extends nothing.
