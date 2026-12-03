---
description: review of type-conditions phase 2a (Condition model, resolver, knownOf, seams), f7c1166c8..74c97d574. Read before fixing 2a or starting 2b/3.
owner: reviewer
status: active
applies_to: checker
last_verified: 2026-12-04
last_updated: 2026-12-04
tags: [type-conditions, review]
---

# Review: phase 2a

This is a second opinion, not an instruction. Check each finding against the code and decide for yourself.

```
REVIEW: phase 2 (first half, "2a")
VERDICT: changes required
```

## QUALITY: must fix

1. **Contract rule "no syntax read after resolution", and DRY.** The phase-1 adapter was moved, not
   removed. `written-conditions.ts` is deleted, but its four readers (`writtenMemberOf`, `writtenBounds`,
   `writtenShape`, `writtenPattern`) now live in `syntax/types/conditions.ts`, with a new `tsm.json`
   exception ("peeks… without resolving it") and a raised export cap. About 15 checker sites outside
   the resolver still read condition syntax:
   `constructs/declarations/declarations.ts:77,198`, `constructs/expressions/access/names.ts:205`,
   `types/traits/fields/struct-keys.ts:161`, `types/fitting/member-arguments.ts:133,162`,
   `types/inference/complete.ts:92`, `types/variance/variance.ts:237`,
   `constructs/loops/field-passes.ts:62,73`, `types/written/keys/key-types.ts:132`, plus the type-match
   readers (`bodies/index.ts:180,192-193`, `traits/struct-constraints.ts:53,93,99`, `type-match.ts:165`,
   `written-matches.ts:109`, `body-recursion.ts:290`). The acceptance `rg` still hits
   `bodies/index.ts:180` and `struct-constraints.ts:93,99`. The other sites pass the `rg` only because
   they call a named function instead of reading `.condition`.
   - Type-match readers: phase 3 owns them. Bound them by name in `phases.md` phase 3's acceptance:
     `resolveConstraintSet`, `#formOf`/`#patternOf`, `struct-constraints.ts`, `struct-constraint-model.ts`,
     `shapeOfStructModel`, `resolution/type-matches/struct-constraint.ts`.
   - Binder readers (`is` bounds, `in` unions): they have no bound. Move each onto `conditionOf`/`knownOf`.
     Where a cycle really forces a syntax read (the `tsm.json` comment says one does), name that site,
     keep it in the resolver's folder rather than in `syntax/`, and say in its banner which cycle forces it.
   - `bodies/index.ts:180` already resolves an `infer` variable's `is` bounds a second way
     (`resolveConstraintSet`). The new resolver resolves the same binder through `conditionOf`, so one
     node has two resolvers (no double standards). Read `checker.conditionOf(parameter)` there now.

   cost if unfixed: the "one resolver" invariant is false from the first phase that claims it. Phases
   3–6 will each read syntax "like the existing code does".

2. **Contain complexity, and one representation per meaning: the shapeless mode is spread over six units.**
   To break the cycle `T is struct { next: T? }`, each binder is resolved twice (`#written` and
   `#shapeless`, and `impliedCondition` twice). The mode is threaded through:
   - `ResolvedParts` (in `resolve.ts` and `implied.ts`);
   - `TypeParameters#shapeless`;
   - a sixth seam, `CheckerContext.shapelessConditionOf`, which the contract doesn't have;
   - `Knowing.shapes: boolean` and `knownBoundsOf` (`known.ts`);
   - `TypeRules.knownOf`.

   The mode has two representations (`'whole' | 'shapeless'` and `shapes: boolean`). Worse,
   `TypeRules.knownOf(t)` is `knownBoundsOf`, not `knownOf`: two functions share a name and answer
   differently for the same type, which breaks local reasoning.

   The real cause is a contract gap: the contract assumed one resolution per binder, but set questions
   need a binder's union and traits while its shapes are still resolving. Take it to the tech-lead.
   Options:
   - (a) Resolve shapes in their own entry table keyed by `FieldsNode`, so set questions never enter
     shape resolution and one condition per binder remains. Check whether folding at construction allows it.
   - (b) Keep the split, but contain it. One mode type. Name the `TypeRules` seam for what it is
     (`boundsOf`/`setBoundsOf`, not `knownOf`). Record it in `contract.md`.

   cost if unfixed: every later reader must know which of two conditions it holds. Phases 5–6 (`meets`,
   `implies` over `TypeRules`) inherit a seam whose name lies.

3. **Seam contract: the contract drifted and nobody recorded it, while phases run concurrently.**
   The code and `contract.md` disagree on:
   - Homes: `known.ts` is at `types/traits/conditions/`, not `types/conditions/`; the resolver is at
     `type-parameters/conditions/resolve.ts`, not `declarations/conditions/`; the record is in
     `types/type/conditions.ts`; there is an extra layer, `types/conditions/reading`.
   - Signatures: `eitherOf` takes no `rules`; neither does `upperBoundOf`;
     `conditionText(condition, hidden)` takes `hidden`, not `standing`; `ConditionPart` gains `'condition'`.
   - Seams: `shapelessConditionOf` is extra, and `TypeRules.knownOf` has different semantics.
   - `unmeetable` is not exported (finding 7).

   Most deviations look justified by layering. They still go into `contract.md`, through the tech-lead,
   before phases 3–6 code against the stale names.

   cost if unfixed: partitions invent different seams and disagree at merge.

4. **Reduce: the "net lines go down" acceptance fails.** Non-test `src` is +2059/−1709, so +350.
   Deleted modules come to about 747 lines. New ones come to about 1424 (`known.ts` 418, `condition.ts` 391,
   `resolve.ts` 217, `kind-bounds.ts` 143, `guarantees.ts` 105, …). Part of the growth is interim code
   that dies in phase 3: `shapeOfStructModel`, a new file `resolution/type-matches/struct-constraint.ts`
   that only hosts `substituteStructConstraint`, and `entryWords` beside `conditionText`. Item 2(a)
   would delete a table, a seam and a mode. Either get the count down or have the tech-lead restate
   the criterion for 2a explicitly. Don't leave it silently failed.

5. **Contract §1 "kind bound added by the resolver; no reader adds it later".** The kind bound is
   added in three places:
   - `TypeParameters#kinded`, a third entry table;
   - `known.ts` for mapped types;
   - `shapeOfStructModel`.

   `withKindBounds(checker, condition, ofSubject, simpleOnly)` takes two behaviour-selecting booleans
   (Clean Dev §E). Mapped types never pass through the resolver, so that one may be load-bearing
   (question). The other two should be one adder with named entry points.

6. **DRY: the one-type guard has two homes.** The resolver's `memberUnionWritten` decides the error
   type, and its banner says the mistake is "reported where it is written", but it reports nothing.
   `declarations.ts:77-82,198-201` re-reads the `in` operand from syntax and reports it, with
   `namesMemberParameter` for parameters and `namesOneType` for requirements. The contract puts the
   guard and the report in the resolver. Report there and delete the re-read. Under finding 2's double
   resolution, the report must still happen once.

7. **Dead code (Clean Dev B.7).** `const _unmeetable` in `condition.ts:50` is unused, and the
   underscore only silences lint. The contract requires the export, so export it or delete it.

## QUALITY: filed as debt

1. Functions over `TraitBound` are still named for constraints, and this phase adds more
   (`constraintsDeclaring`, `DeclaringConstraint`). → Q179
2. The constructor imports `emptyConjunction` from a reader one layer down. `guaranteedBy` keeps the
   shape for one alternative and drops it for several, undocumented. → Q180

## CORRECTNESS

1. The normal form is incomplete against contract §1:
   - no `exactly`-beside-`within` fold;
   - no dropping of an implied alternative;
   - `eitherOf` doesn't normalize across alternatives.

   So equal meanings can have different keys. That's harmless while tables compare
   `sameConditionSpelled`, but 2b's `implies` property (`key` equality ⇔ mutual implication) will
   fail unless 2b closes it. Add it to 2b's acceptance explicitly.
2. `conditionOf(binder, resolve)` (loop key pass) re-resolves and re-runs `impliedCondition` on every
   call, unmemoized. The old `memberUnionOf(…, resolve)` was cheaper, since it resolved only the union.
   Check that it isn't hot in field loops.

## ARCHITECTURE DOC

Needs updates. The folder tree has no `types/conditions/` and no `types/conditions/reading`
(dependency-layers.mjs now lists both), and it doesn't mention the resolver's folder. The model
section is 2b's, but the folder lines belong to this half.

## Root cause

- **The criteria were met to the letter, not in substance.** The adapter was moved into `syntax/`
  and its exception carried over. A sixth seam replaces five. The net-lines criterion was left failing.
  Every grep passes, but the invariant the greps stand for ("one resolver, no syntax reads, no mirrored
  seams") does not hold. A check that a rename can pass doesn't test the invariant. A future
  acceptance should state the invariant and list the allowed exceptions by name.
- **A design gap was patched locally instead of being escalated.** The shape ↔ set-question cycle is a
  contract-level fact: the contract's "one condition per binder" can't be built naively. Solving it
  with a mode flag inside the phase, and not amending the contract, is how the drift in findings 2
  and 3 arose. When the contract can't be built as written, stop and take it to the tech-lead
  (Clean Dev B.2: an approved plan is a contract).
