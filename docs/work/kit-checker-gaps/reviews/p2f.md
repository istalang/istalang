---
description: phase review of kit-checker-gaps p2f (visible copies, F1/F2/F3/F5) — read when fixing p2f's review findings
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-19
last_updated: 2026-12-19
tags: [review, kit-checker-gaps, p2f]
---
# Review: phase p2f

REVIEW: phase p2f (fcb382b50..8122a65ab)
VERDICT: changes required

Treat this as a second witness, not an instruction: check each finding yourself and decide.

Acceptance: all four criteria hold (b500 5230 at the argument; the async twin's 5230; `clone(tail)`
without 5233 and `native-parts.test.ts` without its carve-out; two conversions `==`). Net
simplifications are good: `resolvesFuture` and `closedGiven` are gone, `mayBeLeftOut` became private
to its only user, and `closureTypeOf` gives computation and lowering one answer.

## QUALITY — must fix

1. **No double standards / normalize at construction.** D30's rule (a conversion is transparent to
   `==`) is built only in the runtime's `==` (`definition/values/equality.ts` `seenThrough`). The
   compile-time `==` and map keys (`checker/surface/declared/constant-form.ts` `sameBody`) still
   treat `converted` as a head unequal to `named`. On top of that, `rules/computation/index.ts`
   `#namedFunction` now builds `converted` even where `from` equals `to`: a requirement that closes
   to a witness of exactly its type. That used to give `named`, so this is a **regression**,
   reproduced on this branch's `dist`:
   ```
   trait Loads { live async fn Self.load(id: Int) -> Self }
   struct Home: n: Int
   live async fn Home.load(id: Int) -> Home: Home{n: id}
   struct Page<P: Loads>:
     title: String
     load: live async fn(Int) -> P = P.load
   const m: Map<Page<Home>, Int> = [Page<Home>{title: "t"}: 1, Page<Home>{title: "t", load: Home.load}: 2]
   live async fn main() -> String:
     const r: Map<Page<Home>, Int> = [Page<Home>{title: "t"}: 1, Page<Home>{title: "t", load: Home.load}: 2]
     `${m.size()} ${r.size()} ${Page<Home>{title: "t"} == Page<Home>{title: "t", load: Home.load}}`
   ```
   gives `"2 1 true"`. The compile-time map holds two keys that the runtime's `==` calls equal, so
   the map's invariant is broken. With a plain `live fn Home.load` it gives `"1 1 true"`.
   The design put F5's home at "the built-in `==` over function values (`foundation/language/`)".
   Either the rule lives in `ValueSemantics` as a hook every representation supplies, or both
   representations strip conversions the same way. Also build `converted` only where the
   conversion changes the type (one canonical form per value).
   Cost if unfixed: compile time and run time disagree on `==` for one value. Every later rule
   about function equality gets built twice, and constant maps can hold duplicate keys.

2. **DRY: the type of a function instance as a value has two homes.** `lowering/calls/fitted-calls.ts`
   `emitResolvingCall` builds `from` by hand: its mark from `tables.declared.concreteIn(…,
   kindOfFunction)`, its parameters filtered by `binding[i].kind !== 'default'`. The checker builds
   the same thing in `resolution/choosing/function-values.ts` `closureTypeOf`/`functionValueType`
   (mark `placed(signature.kind())`, parameters `argument | pack`). The two differ on an array
   rest, and a comment explains why. That makes it a variant of one rule, not a second rule. Let
   `functionValueType` take the rest form as its input, or pass a rest's items packed as
   `closureTypeOf` types it, and delete the local construction.
   Cost if unfixed: p3's `Fn` slot rename and any change to function value types must find both
   homes.

3. **DRY: the hand-over rule for a call of a function value is restated.** In `emitResolvingCall`,
   the `handed` map (`handsOver(to.parameters[i].passing) ? handedArgument(…)`) is a third copy of
   `lowering/flow/call-operations.ts` `calledValue` (line 91) and of the checker's
   `handsOverToValue`. Extract one lowering unit that writes a call of a function-value register
   with its arguments handed over by passing. Have `calledValue` and `emitResolvingCall` both call
   it, with its predicate taken from `handsOverToValue`/`handsOver`, not re-derived.
   `docs/reuse/lowering-and-ir.md` already says "never a prediction of lowering's moves of your
   own".
   Cost if unfixed: the next passing word, or a spread rule, has to be fixed in three places.

## QUALITY — filed as debt

1. `lowering/calls/emit-call.ts` `handedTo` restates `handsOverParameter`: `ownsParameter` plus
   `binding[index].kind === 'argument'`. This predates p2f, but p2f created the checker unit right
   beside it. Filed in `debts.md`.

## CORRECTNESS

1. (question, possibly load-bearing) Every static call of a plain witness through an async
   requirement now allocates a wrapper closure and adds a frame per call. Before, it went through
   one shared dispatch entry. "One mechanism" is a fair reason. If the per-call cost was weighed,
   write that next to `emitResolvingCall`, and note the shared-dispatch alternative as rejected.
2. (question) `CodeWriter.#movedAtLastUse` never turns a `clone`'s copy into a move now. Generic
   code is exempt from 5233, so a generic `clone(x)` at `x`'s last use now always copies. If a
   `copy` only shares nodes this costs nothing. Otherwise it is a cost that every generic
   instantiation pays.

## ARCHITECTURE DOC

Still accurate.

## ROOT CAUSES

- **The fix went where the test failed, not where the rule lives.** F5 was fixed in the runtime's
  `==` because the failing case ran there. The rule ("a conversion is transparent to `==`") belongs
  to the language's `==` over every representation. Compile time's representation was left alone,
  so the two `==`s now diverge.
- **Lowering re-derives checker facts instead of reading the checker's one answer.** The witness's
  value type and the hand-over predicate (findings 2, 3 and the debt) are each recomputed locally
  by whichever new lowering path needs them. Each new path then copies the predicate again, and
  the copies drift.
