---
status: done
---
PHASE p4a — done

SHIPPED:
- **Rule 2 demands** (`checker/rules/copies/`, a module rule after mock fits, `wiring/program/module-rules.ts`): 5230 a second holder a later write, a call or code running meanwhile copies, reported where it appeared, with the write as related span (blame.ts); 5231 an uncaused copy with no such site, fixed by rebinding the opened variable (`x = clone(x)` before the write); 5232 a value kept twice in one holder, state counting as one leaving holder (also through a value the flow made and state then keeps); 5233 a `clone` counting for nothing (a handle's, or one handing its source on), keyed reasons; 5234/5235 hint marks at a causing `clone` and its paying write.
- **Openings** noted by the `nodes` grain's recording run (`analysis/copy-openings.ts`, `CopyRecord`): writes and calls opening nodes, code nobody sees (unseen calls, function inputs, waits). The run stamps each operation's notes after running it (no ambient state). Disposal-run code is not modelled (DEFERRED).
- **One holder-ends unit** (`rules/copies/holders/holder-ends.ts`), rule 3's table: whole-run holders, temporaries to their last use, variables by liveness, disposable-reaching variables to block end unless `handsOverAt` (asked at `lifeEndsOf`'s ends, as lowering), async frames until their future is awaited alone or dropped (S16 verbatim errors). `isAsyncCall` the one async test.
- **What holds**: a value an element/part/cursor item was read out of holds it (`readOutOf`), a function value holds its captures, a handle holds through its state, a future's value is the future's; keeps of a variable's parts count (`keptByHolding`); holders given one variable's value by keeps hold one node (`keptAlike`); clones of a holder are partners; a copy through a part assigned from `clone` is caused (`holders/cloned-parts.ts`, over K2's `overlaps`); a variable reaching a disposable holds to its block end unless lowering moves its whole value (`copiesWhole`).
- **Quick fixes** (`quick-fixes/clones.ts`): wrap in `clone` (5230, 5232), rebind (5231), unwrap (5233); `cloneEdit` the one writer of a `clone`.
- **Migration**: `scripts/rewrite/passes/clones` over `checkerFixesPass` (shared with parameter-words); corpus, suites, TS literals; std by hand (iterate lambdas return `clone(self[position])` / `clone(_entryAt)`, settled values, state iterated while callbacks run); FormBuilder by its project (clean, 55/55 suites); the aliasing generator writes `clone` at every second holder; lifetimes-soups fragment iterates `clone(w->watchers)`.
- **Docs**: spec §7.2 "Visible copies"; architecture.md `copies/`; reuse index (`isCloneFunction`/`isCloneCall`, `liveAfterOf`, clone fixes, `checkerFixesPass`); tsm.json/dependency-layers.mjs entries with reasons.
- **Checker time on the corpus** (248 programs, one process, warm std): P4a 16.1 s, its base 15.1 s (+6%); main 12.4 s for 242 programs (task branch +27% per program vs main). Sweeps not timed.

DEVIATED:
- **K1 not "summary-backed"** (lead approved, amends plan/contracts): the demands read the flow fact-free as lowering does (`readFactsOf`, `liveAfterOf`, `lifeEndsOf`), taking summaries only for what calls keep, give and open.
- **S1 conservative** (lead approved): `let (a, b) = pair([1]); a.push(2)` reports 5231 (now with the rebind fix); summaries relate the whole result, not each part. Debt filed.
- **Holder provenance stays in copies** (lead approved): narrowing of the grain's "may hold" consolidated in one holder unit; grain-provenance redesign filed as debt.

PLAN IMPACT:
- p4c (lead adds): disposal-run code in the copy rule. A first cut is in the reverted wip commit 60eb41c60 (a release of a disposable not handed on, or a replacement, noting a state opening; closure-captured variables and transients as state). Reverted in the final commit: it flooded std (20 demands), FormBuilder (9) and a corpus program, and it over-rejected `rules/lifetimes/commute.test.ts` "disposable generic handle copies a non-handle T? field", `rules/lifetimes/copies.test.ts` "keeps none of the other parts of a struct whose handle part a call keeps", `lowering/flow/last-use-paths.test.ts` "a closure capturing the variable keeps it past the last direct read". Open besides: exit-time disposals (no operation at exit; `CopyOpening` is keyed by `Operation`) and a transient a recursive call changes. Reviewer's note for it: `isHandedOnOrSettled` there was a second, path-insensitive hand-over test; fold into `handsOverAt`.

DEFERRED:
- -> p4c: the above, and with it 6 `test/suites/aliasing.test.ista` golden panics (slice-2 sweep): part read as argument replaced, value read behind a handle replaced, transient read, one-element tuple element, part of a block's temporary, part out of a branching expression. (`blockValueAfterDefer`, the 7th, is migrated with `clone`.)
- S16 is tested verbatim (QA's stress-lines.test.ts); copies.test.ts keeps a plain-await variant too.

DEBT FILED:
- S1 per-part result relations.
- Spread of a generic call in an unannotated array literal types as its type parameter (5302).
- Holder provenance in the `nodes` grain instead of narrowing in copies.

QA: (third round) VERDICT: pass (recorded `herd verdict p4a approve` on 65c1a33b9): the two-roots case gets 5230 at `x`, `b.push(clone(x))` no longer warns; copy-guarantee.test.ts now 30 programs, all pass. Not flagged, no runtime copy: a callee returning two roots holding `x` gets no error; a caller writing through either gets 5231. (Second round) VERDICT: fail — one value kept by two local holders (`a.push(x); b.push(x); a[1].push(5)`) not demanded, and `b.push(clone(x))` then warned unneeded. Fixed: `keptAlike` holders; a `clone` of a variable kept elsewhere before isn't unneeded (`handsItsSourceOn`). (First round) VERDICT: fail — local array elements read into variables and loop items not demanded; keeps into handle state not counted (two fields, pushed twice, struct field, element); S16 verbatim no error; 5231 no fix. All four fixed in 78f2b597e; QA's stress-lines.test.ts, copy-guarantee.test.ts and copy-fixes.test.ts pass. Re-verdict on the final commit: see below.

REVIEW: (third round) APPROVE with debt: disposable-reaching holder fixed and tested; filed `handsItsSourceOn` using `heldThroughout || liveAfter` instead of `copy.holdsAt` — fixed in the last commit and ticked. Noted for p4c: `copiesWhole`/`keptBefore` add whole-flow chain walks. (Second round) changes required — a variable reaching a disposable whose part is read into another (`let b = a.xs; b.push(2)`) not demanded; nits (`dropClone` arg type, `holdsOn` forwarder, 5231 fix asserting removal). Fixed: hand-over only for a copy of the whole value (`copiesWhole`), rule-3 tests in copies.test.ts, nits. (First round) changes required — two holder models (grain reach vs flow narrowing), holder ends open-coded four times without futures/`handsOverAt`, ambient `running`, per-opening rescans; S16 wrong; 5231 no fix; K1 departure unrecorded; stray probe file; nits (async test ×3, handle guard ×5, JSON.stringify path compare, prose `why`, message wording, mixed commit). Fixed: holder-ends unit, explicit stamping, per-flow memo of keeps and clone pairs, S16, rebind fix, nits; finding 1 and K1 by the lead's decisions (debt / DEVIATED). Re-verdict on the final commit: see below.

RISK:
- Red at the end of p4a (lead accepted, p4c owns): the 6 suite panics in the slow golden sweep. The quick suite is green (551 files).
- Conservative demands in FormBuilder and std (state read while callbacks run, `rows.find`/element reads, map entries deleted later) write `clone`s that cost a share each.
- An awaited value's state holders are taken as the future's; a future also kept by state could miss a demand (the test build's check catches it).
