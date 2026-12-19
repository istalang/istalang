---
status: done
---
PHASE p2f — done

SHIPPED:
- F1 (B500): a call handing a value to a `mut` parameter while the caller still reads it gives 5230 at the argument. This holds whether the callee writes the parameter in its body, through a closure it calls, or through a closure it makes and gives back. A `mut x = base` default reading another parameter also gives 5230.
- F2 (B901, D26): `clone` is demanded in every mark; the `ista async` twin gives 5230.
- F3 (B903): `clone(tail)` gets no 5233, and `native-parts.test.ts` runs every value-semantics way with no carve-out.
- F5 (Qk-1, D30): two conversions of one function are `==`, at run time and in constants alike (`app.load == built().load`, and a constant map keyed by them holds one key). A plain witness of a live async requirement, called or named through a type parameter or a field default, runs as the requirement's async function. Spec §6.4 Equality gained the clause.

DEVIATED (each was approved by zona, or the cause was found in the code):
- F1 cause:
  - Summaries already opened `mut` parameters; the caller's binding merged the callee's copy with its own variable.
  - Fixed with `Bound.handed` (`handsOverParameter`, `handsOverToValue`). A closure cell no write filled now reads its parameter as given.
  - A closure made that writes a captured `mut` parameter now opens it in the summary (`openedLater`; QA's case).
  - A default named in `opens` opens at the exit.
- F2 cause: no rule read the mark. An awaited future's value was never related to its async call's `Summary.gives`. `sourcesOf` now relates a `given` read to the calls behind the future (`futuresOf`).
- F3 runtime: copy-causes.ts needed no change. Lowering moved a `clone` at its source's last use, which dropped the cause. A clone's copy is now never made a move (`CodeWriter.#movedAtLastUse`).
- F5 (zona (a)): one conversion mechanism, the wrapping entry.
  - The `resolvesFuture` any-dispatch path and `closedGiven` are gone.
  - `emitResolvingCall` and the `function` value path wrap the witness.
  - `==` sees a converted value as its source in every representation (`ValueSemantics` `seenAs`).
  - A constant converts only where its type changes (`convertedFunction`).
- Defaulted `mut`/`esc` parameters (zona (a)): they are owned like any other parameter (`ownsParameter`). The prologue takes what the call handed over and computes the default only where the call gave none. Before, a written defaulted `mut` parameter panicked in a test build whenever an argument was given.

PLAN IMPACT:
- `sourcesOf`/`SourceReading` require `flow`.
- `Bound` carries `handed`.
- `ownsParameter` covers defaulted parameters (`mayBeLeftOut` is now private to frame-variables.ts).
- A `clone`'s copy is never moved at last use.
- `Checker.closureTypeOf({instance, binding}, takes?)` is the one home of a function instance's value type (`TakenParameters`: `positional` | `filled`).
- `ValueSemantics` has a `seenAs` hook.
- Lowering's hand-over to a function value is `argumentPassed`.
- `functionValueType` takes `{ mark, takes? }`.
- Programs that passed a value to a `mut` parameter and read it after now need `clone`. The combinations grid and the last-use tests were updated.

DEFERRED: none

DEBT FILED (paid in p2f, fc291645c: `handedTo` reads `handsOverParameter`):
- [x] (p2f review, pre-existing) `lowering/calls/emit-call.ts` `handedTo` restates the checker's `handsOverParameter` (`surface/flow/hand-overs.ts`: `ownsParameter` and a parameter filled by an argument), so lowering predicts its own moves beside the checker's answer (`docs/reuse/lowering-and-ir.md`). Route it through `handsOverParameter`, or a shared predicate over a closed call.

QA:
(r76, first run)
VERDICT: fail
VIOLATIONS
1. design F1 / §6.1, §7.2: a closure a callee makes that writes its `mut` parameter should have its call refused with 5230 when the caller still reads the argument. Instead it is accepted, and the test build panics at the closure's write. […repro: `mk(mut xs)` returning `go`; also when stored in a struct and returned…]
2. Ambiguity, not a verdict: the spec doesn't say whether the same shape may differ between a sync call and an awaited one. `const held: any(Named) = Tag; const kept = keeps(held); "x"` gives no diagnostic; the `await keepsLater(held); "x"` twin gives 5230, with the "disposal running meanwhile" wording. Both functions never read `held` after the call. F2 says no mark-dependent branch remains, and the difference here is async versus sync rather than mark. It may be the intended disposal opening, but nothing in the spec or design states it.
E2E TESTS ADDED
- test/conformance/06-functions/01-function-declarations/invalid-mut-parameter-closure-copies.ista (returned closure and struct-stored closure over a `mut` parameter)

(r76, recheck of 1a3f81f64)
VERDICT: pass
I re-checked commit `1a3f81f64`. The returned-closure and struct-stored-closure forms now report 5230 at the argument. The `known-bug: B500b` marker is gone and the case file is updated. The `06-functions` conformance suite passes (234 tests).
Extra probes now behave as expected:
- **Refused with 5230:** a returned lambda, a closure inside an array, a closure returned by a closure, a closure passed on in the body, and a defaulted `mut` parameter.
- **Accepted:** the argument wrapped in `clone`, a last-use call, and a closure that doesn't write (5184 "drop `mut`").
- **Runs:** the `clone`d and last-use forms give the right values under all three audit ways.
- **Conservative case:** a closure the caller never calls still gets 5230. I read this as acceptable.
The sync-versus-async ambiguity from my first report is unchanged and still open.

REVIEW:
(r75, first run) VERDICT: changes required. The full report is in docs/work/kit-checker-gaps/reviews/p2f.md. Must fix:
- (1) D30's `==` was built only at runtime. #namedFunction built `converted` for exact-type witnesses, a regression: a const map gave 2 keys at compile time and 1 at runtime.
- (2) emitResolvingCall rebuilt the witness value type beside closureTypeOf.
- (3) emitResolvingCall copied the calledValue/handsOverToValue hand-over rule.
(r75, recheck) "p2f re-review: approve. 220acce08 puts the == rule in ValueSemantics seenAs for every representation, builds converted only where the type changes, and pins the const/runtime map case. 265b3b5dc reads closureTypeOf(filled) and adds one argumentPassed. All three must-fix findings resolved; the handedTo debt stays filed."
(r75, recheck of 1a3f81f64) "p2f re-review of 1a3f81f64: approve. When a closure is made that writes a captured mut parameter, it now opens that parameter, through the existing summary opens (capturesWrittenBy plus the note opened always ran). No new event kind, and the case covers a returned closure and a stored one. This over-reports a closure that is made but never escapes and never runs, which is conservative and in line with the lifetimes rule. Nit, no fix needed: openedLater is named for its caller rather than for what it does (it notes opens without copy openings)."

ADDENDUM (zona #138932):
- handedTo debt paid (fc291645c).
- QA item 2 is a real rule, not an accident. Spec §7.2 already counts an async call's frame as a holder until its future is awaited, and a wait as code running meanwhile. So `keeps(held)` followed by a wait while `held` lives gives 5230 inside an async function too; the difference is a wait, not sync versus async.
  - §7.2 now spells this out (07addc917), and `invalid-kept-trait-objects.ista` pins it with `keepsUnread`, `keepsUnreadThenWaits` and `keepsLaterUnread`.
  - It was settled as implied by the existing spec, with no new decision: tell the human it was settled that way.
- REVIEW (r75, recheck of 07addc917, fc291645c, c666b8b8f): "approve. fc291645c pays the handedTo debt: it now calls handsOverParameter, and the debt is closed. 07addc917 adds a §7.2 sentence that follows from rules already there (an async frame keeps holding its argument, and a wait counts as code running), and three cases pin it. It settles the QA open question as implied by the spec rather than through a recorded decision, so tell the human it was settled that way."
- QA (r76, recheck): "VERDICT: pass. I recorded the approve verdict again with `herd verdict p2f approve`. The two new commits don't change it. 07addc917 (spec §7.2) settles the sync-versus-async ambiguity from my first report: a call keeping its argument needs no `clone` where the caller never reads it again and nothing runs meanwhile, while a wait with two holders remaining needs one, the async call's frame counting as a holder. invalid-kept-trait-objects.ista pins this with keepsUnread, keepsUnreadThenWaits and keepsLaterUnread. fc291645c (lowering refactor): the 06-functions and 07-variables-and-references conformance suites, the lowering and holders tests, and the golden tests all pass (454 tests)."

RISK:
- Every static call of a plain witness through an async requirement now makes a wrapper closure and frame. The rejected alternative is recorded beside `emitResolvingCall`.
- A closure made writing a captured `mut` parameter gives 5230 even when it never escapes and never runs. This over-rejects conservatively; `clone` is the workaround.
