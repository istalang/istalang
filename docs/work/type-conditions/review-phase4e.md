---
description: Review of type-conditions phase 4e (a witness meets a requirement as a function value fits its type), diff b9e8c21a7..ffe8dbdf1 — read before fixing 4e or merging phase 4
owner: type-conditions
status: active
applies_to: src/compiler/checker/resolution/conformance, src/compiler/checker/surface/calls/witness-closing.ts, src/compiler/lowering/calls/fitted-calls.ts, src/compiler/lowering/functions/fits/index.ts, src/compiler/lowering/synthesized/trait-objects.ts
last_verified: 2026-12-04
last_updated: 2026-12-04
tags: [review, type-conditions, traits, witnesses, variance]
---

# Review: phase 4e

REVIEW: phase 4e (diff `b9e8c21a7..ffe8dbdf1`)
VERDICT: changes required (one item)

This is a second witness, not an instruction: validate each item yourself and decide.

The core move is right, and it removes a seam rather than adding one:
- **One relation on both sides.** The checker judges a witness's result with `resultFitBetween`,
  which is `fitOf`, the relation lowering converts by. 4c's open seam (`isWithin` accepts, then
  `fitValue` must convert) is gone by construction, not just by a test.
- **Parameters are chosen by the existing value binding**, `chooseAsValue` with `exact: false`, so
  "closest of several" is §8.3's existing ranking, not a new one.
- **`fittedResult` is the one home of "a function's result made another's"**, shared by the
  wrapper entry, witness calls and stored-field reads. `resultConversion` now takes the two results
  rather than two function types, which is what its callers had.
- **`witness-fitting.test.ts` covers each acceptance bullet:** contravariant parameter, closest
  witness, composed variance (both ways), a future's value, `&` exact, and refusals.
  `result-inclusion.test.ts`, which this phase replaces, is deleted.

## QUALITY — must fix

1. **One representation per meaning (no punning): `takenExactly` decides "this is the `Self` slot"
   by comparing the substituted parameter type with the type**
   (`witnesses/declared-witness.ts`, `sameNormalForm(slot.type, self)`). A parameter that only
   happens to equal the type is then taken exactly, so whether a witness meets a trait depends on
   which instantiation is asked. Reproduced in a scratch test outside the repo:
   ```
   trait Mix<T> { fn mix(self: Self, other: T) -> Int }
   fn mix(self: P, other: Q?) -> Int   // meets Mix<Q>: `other` fits contravariantly
   fn mix(self: P, other: P?) -> Int   // refused for Mix<P> (5101): `other` = P = Self, so exact
   ```
   The same witness shape is accepted for one argument and refused for another. Decide from the
   requirement as declared, before substitution: the slot is written `Self`, or written as a trait
   parameter that defaults to `Self` (`Addable<T = Self>`). That question already has a home:
   `defaultsToSelf` in `met-instantiations/index.ts`. Move it beside `writtenDefaultArgument` and
   call it from both places. Add the `Mix<P>` pair above as a test.
   **Cost if unfixed:** conformance becomes instantiation-dependent in a way no message explains,
   and the same rule is answered two ways (`defaultsToSelf` by declaration, `takenExactly` by
   coincidence).

## QUALITY — filed as debt

1. **The dispatch entry now converts arguments in two chained steps by two mechanisms.**
   `fittedArguments` over `memberSignatures` (called → met instantiation), then `emitWitnessCall`
   (met → witness). `passedAs` is reconstructed with an index-0 case and a "which signature
   converted" case. This is Q200 grown, so I added the note to Q200 rather than filing a new row:
   one fit from what the call passes to what the witness takes deletes the first step (check first
   that fitting composes there).

## CORRECTNESS

1. **Question (design): a plain witness for an async requirement is re-routed through a synthesized
   `any` dispatch** (`closedGiven`: `traitAsAny` over a concrete type, a `members` requirement), to
   get an async entry that can return the plain value as its future. `wrappingEntry` already does
   exactly that for function values ("a plain result resolving the wrapper's own future"). Is the
   dispatch entry the cheaper adapter here, or are these two adapters for one job (no double
   standards)? If it is kept, `dispatchEntry`'s banner should say it also serves a concrete `on`
   for this, since a reader of it expects an `any` value.
2. **Note:** `resolvesFuture` recomputes at closing what `witnessChosen` judged at conformance. That
   is acceptable: it is per instantiation, derived and not stored. It does add a sixth question to
   `TraitObjects`, which lowering-facing closing now asks.

## Nits

- `fittedArgument` returns `undefined` for "no conversion" and for "a place, never converted"
  alike. Its doc says so, but `emitWitnessCall`'s loop would read more directly if the `&` and
  rest exclusions sat in one place. The checker's `takenExactly` already says the same thing
  (`&` and rest taken exactly). Name the shared predicate once and use it on both sides.
- Unexporting `ProductSplit` is an unrelated drive-by. Harmless, but mention it in the hand-off.

## Root cause / design

- **A role is read off a value that only coincidentally carries it.** Item 1 is the same shape as
  4c's original `isWithin`/`fitValue` gap: a decision made from what a type happens to be after
  substitution, instead of from what the declaration says it is. The rule: a requirement slot's
  role (the receiver, `Self`, a `&`, a rest) is a property of the declared signature, so it is read
  there and carried, never re-inferred from instantiated types.

## ARCHITECTURE DOC

- `docs/reuse/` follows (`fittedResult`, `resultFitBetween`, `emitWitnessCall`).
- contract §7's 4c entry ("results by inclusion, `isWithin`") is superseded. The 4e line says so,
  but the 4c bullet should be trimmed by the lead so the next reader doesn't take `isWithin` as
  current.

## Re-review: `ae1a78f75`

REVIEW: phase 4e, amended (diff `ffe8dbdf1..ae1a78f75`)
VERDICT: approve

This is a second witness, not an instruction: validate each item yourself and decide.

- **Item 1: fixed.** `selfSlotsOf` reads each slot's role off the declared signature (written
  `Self`, or a trait parameter defaulting to it), so the decision no longer depends on what an
  instantiation makes the type. `selfDefaultOf` is the one home, shared with met-instantiations.
  Keeping it in `declared-witness.ts` because only conformance uses it is the right call, over my
  suggestion. `RequiredSignature.declaration` carries the declaration the role is read from. The
  `Mix<P>`/`Mix<Q>` pair is a test, red before and green after.
- **Adapter question: answered.** A dispatch entry is shared per requirement and type, while a
  wrapping entry needs a closure per call. The banner now says it serves a concrete `on`. Accepted.
- **Shared `&`/rest predicate nit:** declined with a reason (lowering sees rest items as
  non-argument sources). Accepted.

Note, not a finding: a `Self`-defaulted parameter written explicitly as another type
(`Addable<Int>` met by `P`) is taken exactly too. That follows the declared-role rule and is
consistent, and it is stricter than contravariance there. Worth one line in the spec pass (phase 7)
if P22's wording is read otherwise.
