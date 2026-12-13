---
status: done
---
PHASE p2a — done

SHIPPED:
- **Release at last use.** A variable whose type reaches no disposable lets go at its last use (`letGo` marked `lastUse`), right after the operation that uses it last, or entering a block it is dead in. Where a copy of it was just made, that copy becomes a move (`functions/code/last-use-moves.ts`). Its scope's end no longer lets go of it a second time (`lowering/flow/life-ends.ts` `LastUses`, over K1's `lifeEndsOf`).
- **Disposable-reaching variables.** A variable whose type may reach a disposable keeps letting go at its block's end. At its last use it hands its value over only to a receiver that is let go of no earlier: its own next value, the flow's return, or a variable let go of no earlier on every path. This rule is K1's, `checker/surface/flow/hand-overs.ts` `handsOverAt`, which P4a reads too.
- **`mut` and `esc` parameters are owned.** Their registers own the argument, which the call hands over (`handed` argument; `functions/owned-parameters.ts` `ownsParameter`, `handedArgument`). Direct calls hand over exactly what the callee's entry owns. A call through a function value hands over by the words of its type; `Run.callValue` (`run/compiled/handed-arguments.ts`) then holds what the entry owns but wasn't handed, and lets go after the call of what was handed but borrowed. Async starts hold only borrowed parameters (`given`). P1b's copy at entry is gone. Handed registers are emptied before the call.
- **Definition.** Format 19: a function type carries `reachesDisposable` (its `Send`); `letGo` can carry `lastUse`; a call argument can be `handed`. Run tables v4 carry each entry's `owns`.
- **Verifier.**
  - Owned parameters start out owning, and handed arguments are moved.
  - It refuses a read past a last use, a borrow read after its source was moved or ended (`borrowSourceOf`, one reading beside `operandsOf`), and a last-use let-go of a disposable-reaching register.
  - New sweep mutants: an early let-go, and a disposable let go at its last use. A dropped-hold mutant now stops at a let-go.
- **Variable cells are counted** (role `cell`), so a cell's last holder lets go of its value.
- **Tests.**
  - `last-use.test.ts`, counting copies: `let b = a; b.push` with `a` dead, a `reduce`-style accumulator through `fn(mut A, T)`, `x = g(x)`, a value read after a hand-over, and disposable hand-over to the same block and to an enclosing block.
  - QA's `last-use-paths.test.ts`.
  - S20: `test/corpus/holders/lease-to-block-end.ista`.
  - Verifier unit cases.
- **Docs.** Spec §6.1 and §16; definition.md, runtime.md, codegen.md, architecture.md, docs/reuse.
- **Structure.** `lowering/functions/code/` (code-writer, written-code, code-entry, last-use-moves).

DEVIATED:
- **Supplier-form p50 not recovered.** 0.785 ms before P1c, 1.014 ms with P1c merged, 1.02–1.05 ms with P2a. The cost is P1c's exact counting. The tech-lead dropped the criterion; debts.md has the numbers and the candidate optimizations.
- **Variable cells are counted.** Without that, a local passed by `&` stayed over-counted after its first write, so a later write copied.
- **The Send check is on the let-go.** The verifier checks release timing through the `lastUse` mark: a last-use let-go may not release a disposable-reaching register. It can't see block ends.
- **Moved copies are a rewrite.** A copy is turned into a move after it is written, the one exception to append-only code. A field loop whose passes then differ isn't re-rolled.
- **Some parameters aren't owned.** A `mut` or `esc` parameter that may be left out (it has a default) still copies at entry.
- **Moving out of a register empty on some path** is now judged like a read: legal where some path owns it and none moved or ended it.

PLAN IMPACT:
- **P4a:** read `handsOverAt` and `lifeEndsOf`. Lowering's release is concrete per instantiation; a generic `T` counts as reaching a disposable.
- **P3a/P3b:** a new borrowing instruction (`lend`'s `into`) goes into `borrowSourceOf` alone.
- **P3c:** natives' `esc`/`mut` words change no convention, since an extern borrows every argument and a value call lets go of a handed one afterwards.

DEFERRED: none

DEBT FILED: docs/work/visible-copies/debts.md — the counting cost on the supplier form (numbers and three candidate optimizations)

QA: "P2a re-check at 9a83c2028: approve recorded. typecheck+depcruise clean; lowering/definition/aliasing tests (245) and test/sweep (2396) pass, incl my last-use-paths tests. One non-spec nit: `biome ci` fails on format in src/compiler/lowering/flow/last-use.test.ts (the "enclosing block" it() ~line 123); run `npm run fix` before verify." (fixed). First run: "VERDICT fail (recorded changes). Only violation: plan P2a last criterion, supplier-form p50 not back within main."

REVIEW: "P2a re-review of 78237c031: APPROVE (recorded). … All 3 must-fix items and the correctness items are done well. (1) hand-overs.ts sits next to liveness in surface/flow, and the path walk now covers receivers in enclosing blocks; a test pins that. (2) There is one borrowSourceOf, read by both the verifier and last-use-moves. (3) Handed registers are emptied before the call through a local, and calledTaking routes a throw through unwound. The nits and architecture.md are fixed, and the banner explains the copy rewrite. One criterion is still unmet: p50 is 1.05ms against main at 0.785ms. … No debt filed." First review: changes required (receiver table in lowering, duplicated borrow list, double let-go of a handed argument on a panic, narrower receivers).

RISK:
- **Pre-existing cohesion failure.** `keptOutcome` (P1c, `runtime/run/instances/instances.ts`) is a misplaced export, so `npm run verify` fails cohesion until it moves.
- **Edge let-gos run on every path.** A let-go entering a block runs on every path into it, including paths where the variable already ended (a call on an empty register).
- **Runtime adaptation.** Value calls whose type has `mut` or `esc` items take the array path (`callValue`).

---

PHASE p2a REOPEN: held reads let go at their last use. Done.
SHIPPED:      A held read lets go of its copy at its last use (`lastUse`) where the copy is in a register of its own and its type reaches no disposable. Before, nothing let go of a held read at a name until the return: the flow builder treats it as the variable's register and no statement releases it. `lifeEndsOf` (K1) now ends held reads too, and their uses count those of the parts read out of them that hold nothing. `handsOverAt` answers only for variables. `fn f(xs: &Array<Int>): const n = xs.length(); xs.push(n)`, `xs.push(xs.length())` and prelude `pop` copy nothing (last-use.test.ts).
DEVIATED:     none
PLAN IMPACT:  K1 is now `Map<holder, LifeEnd[]>` (contracts.md). One rule covers every read's liveness, so the copy demands' `liveAfter` counts a borrowing read alive through the parts read out of it.
DEFERRED:     A held read whose type may reach a disposable still lets go only at the return. §16 puts it at its statement's end. This predates the reopen: before it, every held read let go only at the return. It is in debts.md as "tech-lead to assign", with QA's repro.
DEBT FILED:   the row above, filed by the reviewer, and QA's repro row below it
QA:           p2a QA: pass (recorded approve). Notes: held-read disposal debt (§16 temporaries) pre-existing, repro appended to debts.md; 6 suites/aliasing golden fails are known p4a->p4c debts. Added held-read value-semantics cases to last-use-paths.test.ts (already in 4018a8b0b).
REVIEW:       p2a re-review of 4018a8b0b: APPROVE (recorded). Q1-Q3, C1 and C2 are done as asked. C3: keeping the instrumented guard is sound, since it is load-bearing by construction. The debt row is in debts.md for you to assign. Validate this yourself.
RISK:         The `!isVariable(register)` guard in life-ends.ts `#endsHere` covers a held read bound to its variable's own register. No program in the corpus reaches it: instrumented to throw, it never fired. Sweep slice 2 fails 6 suites/aliasing golden cases, the same as the branch head before this fix.

---

PHASE p2a REOPEN, part 2: held-read disposal at the statement's end. Done.
SHIPPED:      A held read whose type may reach a disposable lets go where its construct releases it (§16). Before, that was the return. A release lists reads of variables at a name apart, in `namedReads` (flow-ir.ts); the builder splits them once (scopes.ts `Made`, `madeIn`). Lowering lets go of the held ones there (`endsAtRelease`). holder-ends.ts keeps a held read reaching a disposable holding until that release (`heldRead`, lingering), so the checker and the run agree. A release of named reads alone runs code (held-reads.ts) only where a read's type may reach a disposable. QA's lease repro is pinned (last-use.test.ts) and disposes "first" before "mid"; mesuza added a loop case and a branch case (last-use-paths.test.ts); held-reads.test.ts covers the header case.
DEVIATED:     The aliasing suite's `readsPastAsyncReferences` now expects "disposed 1" before "got 11", as §16 says. It had encoded the old release at the return.
PLAN IMPACT:  The flow IR's `release` gains `namedReads`, and every builder of a release sets it.
DEFERRED:     none
DEBT FILED:   Both held-read disposal rows are paid. New, pre-existing, for the tech-lead to assign: the nodes grain doesn't record a held read of a replaced variable as a holder of the old value, so the copy demands miss a copy the run makes (repro in debts.md; the same before the reopen).
QA:           p2a re-exam at 5da725954: pass (approve recorded). 499 tests in last-use/surface-flow/copies/rules-flow/validation pass, incl. lease held-read disposal cases (loop, branch) and the new held-reads header case. No violations; runsCode now conservative when a read type is unknown. | at bb7868f7e: approve re-recorded; diff vs 5da725954 is comments only (no code lines).
REVIEW:       p2a re-review of 5da725954: APPROVE (recorded). The question is answered by the runsCode precision, which the header test pins. The one-home nit is done, since Made splits once in madeSince and claim/leave/exit/releaseMade carry it. The naming nit is done with namedReads. Cosmetic only: three rewrapped comment lines now run past the wrap width (flow-ir.ts namedReads bullet, held-reads.ts runsCode doc, writer.ts heldReadsEnding doc). | bb7868f7e: APPROVE (recorded). The diff is comment-only rewrapping and every non-comment line is unchanged.
RISK:         Sweep slice 2 still fails the 6 known aliasing golden cases (p4c).
