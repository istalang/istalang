---
status: done
---
PHASE p2c (reopen) — done
SHIPPED:
- The checker emits the alias hint (5146) itself, from committed calls (`hintAliasSpellings` beside `noteFunctionUses`), once per call site. `aliasHintsOf` and its `compile.ts` line are gone.
- `aliasTargetOf` (resolved-call.ts) is the one predicate for "spelled through an alias". `calleeNameOf` (syntax readings) is the name a call spells.
- alias-rewrites reads the hinted call: `aliasOccurrenceAt(program, module, offset)`. The quick fix and the formatter share `occurrenceOf`. `aliasOccurrencesOf` is gone.
- A file with syntax errors keeps its hints. The fix is refused with a reason instead of the editor throwing. The formatter still rewrites nothing there.
- `checkerSurface` lists the checker catalog's part files (`diagnostics/[^/]+.ts`). This fixes depcruise's `clones.ts` → `diagnostics/copies.ts` error.
- Debts ticked: "→ p2c reopen" (5146 placement) and "P3b reopen QA" (the depcruise error).
DEVIATED:     none
PLAN IMPACT:  A tool that wants alias calls reads the checker's 5146 hints, or `aliasOccurrenceAt` at a hint's offset. Tests that list a module's full checker codes now see 5146 wherever a call goes through an alias (function-aliases.test.ts updated).
DEFERRED:     none
DEBT FILED:   none
QA:           ludu, first pass at 704ecb59f: "VERDICT: fail … `npm test` fails at HEAD `704ecb59f`. Moving 5146 into the checker's `diagnosticsOf` broke an existing test that still expects no codes … `codes: [5146, 5146]` … I made that one-line fix in the worktree." Added e2e: "stands once at each call spelling the alias, wherever it sits, each answered by one fix entry" (11 spellings). Re-check at b028a084e: "VERDICT: pass (recorded `approve`). At `b028a084e`, 67 tests pass across alias-rewrites, quick-fixes and function-aliases. Biome is clean on the touched folders. The formatter tests also pass…"
REVIEW:       fonu, first pass: "VERDICT: changes required … two independent derivations of 'which calls are spelled through an alias', synced only by a crash … direction: make the checker's hint the only enumeration. Replace `aliasOccurrencesOf` with `aliasOccurrenceAt(program, module, nameSpan)`" plus the multi-target question and nits (`aliasSpelledAt` → `aliasTargetOf`). Re-review at b028a084e: "APPROVE. Mirror resolved: hints are the one enumeration, aliasOccurrenceAt reads the hinted site, occurrenceOf/aliasTargetOf shared by fix and formatter. The prefilter kept in aliasReplacementsOf is justified (formatting must not force checking), documented as a superset, and a miss there only skips a respelling, never crashes. The multi-target question is answered (only field loops, never respelled). Nit, optional: the test helper hardcodes 5146."
RISK:
- Formatting keeps a syntactic name gate (`aliasSpellingsOf`, the old superset), because it was measured to matter. Without the gate, `test/condition-rewrites.test.ts` "formats again unchanged" took 42s; with it, 12.5s. On the base it took 22.6s and already went over its 20s limit under load.
- Failures in `npm test` (run before dara's no-heavy-runs rule) that are unrelated to this change:
  - `src/live/browser-bundle.test.ts` also fails on the base.
  - The FormBuilder `tsc --strict` example fails because the cloned node_modules has no `typescript/bin/tsc`.
  - The other failures were timeouts under load, and they passed alone.
- Rebased onto feat/visible-copies after p3b merged. Since then: tsc and depcruise ran under the lock, and the targeted tests passed (66).
