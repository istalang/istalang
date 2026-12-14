---
status: done
---
PHASE p7a — done
SHIPPED:
- An entry's catch lists only the counted registers that may own where an instruction may panic,
  and each lend register. An entry listing none has no `try`. A moved-out or let-go register is
  emptied only where a path after reads it: the catch at a may-panic instruction, a let-go codegen
  writes, or a `park`, which saves every register. This also covers `letGo`'s own `a = letGo(a, b)`
  and `endLend`'s clear (82a188e16).
- Release modules, base 68c94e3fe vs tip (`ista build --release --start served`):
  - supplier: 583,725 → 538,754 B (−44,971), brotli 65,282 → 61,313, catches 557 → 347;
  - order: 271,127 → 248,188 B (−22,939), brotli 40,351 → 37,811, catches 293 → 199.

  That is about 13% of release code against js-minify's base (supplier ~347K, order ~178K), inside
  the plan's 12% ± 2%.
- "May panic" is a row field of the effect table, asked through `mayPanic(code, subject)`. It
  defaults to true, so a new kind starts out conservative. Every panic-free row calling a runtime
  helper says why it can't panic.
- Shared Definition dataflow beneath the verifiers:
  - `definition/instructions/effects.ts`: the effect table;
  - `definition/analysis/forward.ts`: the forward solver, moved out of validation/;
  - `definition/analysis/liveness.ts`: `liveBefore`, a new backward worklist solver;
  - `definition/analysis/empty-registers.ts`: `emptyBefore` and `mayOwning`;
  - `validation/borrows.ts`: the verifiers' borrow walk.

  Depcruise rule `definition-analysis-imports-validation` holds the direction. `codegen/unwinding.ts`
  holds only codegen's reader model (`Unwinding.readsAt`), which the sweep reads too.
- Tests:
  - `codegen/panicking-kinds.test.ts`: each of the 13 may-panic kinds panics with a register owning a
    value. Turning a kind's `mayPanic` off fails exactly its own case. The expected kinds come from
    the effect table, so a may-panic kind with no case fails it (dara's debt, paid).
  - `runtime/run/compiled/terminated-unwinding.test.ts`: a termination's `dispose` panics at a call,
    a remainder by zero, a native's index, and a lend's write. `call` and `primitive` are isolated
    there.
  - Sweep row `exactCatches`: the catch is held to the verifier's `mayOwnBefore`, and the emptyings
    to a forward walk over the reader model. All 6 slices pass. Shortening the catch, or emptying
    nothing, fails all 44 slice-1 subjects.
  - `codegen/unwinding.test.ts` and `definition/analysis/liveness.test.ts`.
- Commits:
  - e6e200e71: structural, the move;
  - 82a188e16: behaviour;
  - baf8b5533: structural, the effect table and the forward solver beneath validation;
  - 0d13b8d8d: refactor, liveness and one reader model, release output byte-identical;
  - 1886f5dfb: fix, context constants may panic and a park never does;
  - 70cbd9bee: test and docs;
  - 5b6c3cfe7: `mayPanic` as one query, the test's kinds derived from it, tracker B268; release
    output byte-identical to 1886f5dfb.
DEVIATED:
- `analysis/` is a folder in the `definition` depcruise layer, not a new layer in
  `dependency-layers.mjs`: `definition` has no sublayers. One forbidden rule holds the direction.
- `unwinding.ts` sits in `codegen/`, not `definition/analysis/`. Its readers are codegen's own
  conventions: the catch, the let-gos it writes, and `park`'s saved frame.
- `tsm.json`:
  - `empty-registers.ts` and `liveness.ts` are contracts (one user today; js-minify's optimizer is
    the named next one);
  - `src/definition=11`;
  - instruction.ts's contract entry was dropped, since tsm called it unneeded.
- Criterion "a test throws from every may-throw kind": met at codegen level with stubbed run helpers.
  Array, map and append panic only past the host's length limits. `rebound` can't run in a
  `dispose`. Indexing goes through a native call or a lend. So the end-to-end termination test
  reaches only some kinds.
PLAN IMPACT: js-minify replans on main with `effectOf` at `definition/instructions/effects.ts`,
`forwardAnalysis`/`liveBefore` in `definition/analysis/`, and `mayPanic` on the effect table.
DEFERRED: none
DEBT FILED: tracker B268 (medium): the host's stack running out inside a runtime helper is not
modelled by `mayPanic`; signed off by dara. mihu's row (effect table and solvers under validation/)
paid in this phase, ticked.
QA: (nobu, first, at 82a188e16) "VERDICT: fail … Plan § P7a, 2nd criterion — a test must throw from every may-throw instruction kind with an owned value live. Only 2 of the 12 kinds that default to `mayPanic: true` are covered: `call` and `primitive`. … UNCOVERED … `contextConstant` and `makeContextConstant` have `mayPanic: false` although the runtime can panic there … ROOT CAUSES — A claim with no oracle." (at 1886f5dfb) "VERDICT: fail. This is a small lint fix … the earlier violation is resolved … On a clean copy of `1886f5dfb` I forced `mayPanic` to false for each of the 13 kinds in turn. Each time exactly one test failed. … UNCOVERED — The list of kinds in `panicking-kinds.test.ts` is hand-kept." (at 70cbd9bee) "VERDICT: pass, recorded with `herd verdict p7a approve` at tip `70cbd9bee`. … Still open, unchanged from before: the list of kinds in `panicking-kinds.test.ts` is hand-kept … I left the plan's 'new layer in `dependency-layers.mjs`' wording unresolved." (at 5b6c3cfe7) "VERDICT: pass … `panicking-kinds.test.ts` now takes its list of kinds from the effect table, so a may-panic kind with no test case fails … the full `test/sweep` passes including `exactCatches` (2940 tests)."
REVIEW: (mihu, first) "VERDICT: changes required … QUALITY — must fix 1. clean-dev:cohesion + clean-dev:no-double-standards — `readsBefore` … is a generic backward dataflow solver … hand-rolled … 2. clean-dev:dry — the reader model is written twice … CORRECTNESS … 3. Question (may be load-bearing): before this phase, a host stack overflow inside any helper still unwound exactly … If yes, this narrows an existing guarantee and needs the human's sign-off. … QUALITY — filed as debt 1. `effectOf` … and `forwardAnalysis` live in validation/ … ROOT CAUSES The Definition's dataflow infrastructure … grew inside the ownership verifier." (at 0d13b8d8d) "APPROVE. Both must-fix items are fixed … The stack-overflow trade-off going to the lead as a RISK is the right call." (at 1886f5dfb) "APPROVE … Nit (scout rule): the Effect.mayPanic TSDoc … still lists 'a resumed wait'" (fixed). (at 70cbd9bee) "APPROVE." (at 5b6c3cfe7) "APPROVE. mayPanic is one query, the completeness test derives its kinds from the table, and B268 is filed."
RISK:
- Signed off by dara, filed as B268: the host's stack running out inside a runtime helper leaks the
  innermost frame's unlisted registers on a termination, where it let go of an unheld value before.
- The `mayPanic: false` rows are the soundness claim, and they have no runtime oracle: a wrong
  `false` leaks on termination, a wrong `true` only costs bytes.
- QA's mutation runs reverted my uncommitted edit once, and leaked `array: mayPanic: false` into a
  commit, which I caught and squashed out. Examiners and the implementer share one worktree.
