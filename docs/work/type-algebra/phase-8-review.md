---
description: review of type-algebra phase 8 (layout at instantiation, Q99, and the branch's code-quality debt) — read before fixing phase 8 or merging it
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [review, proposal-21, type-algebra, phase-8]
---

# Phase 8 review: layout at instantiation

```
REVIEW: phase 8
VERDICT: changes required
```

Diff `546fd7bd..HEAD`, 13 commits. Q99's core is right. An instantiation fits its own two types
again, keeping the member the generic check chose. Every flow copy lowering reads then holds a
concrete fit. `Fit.mergedInto`, the `instantiated` kind and `substitutedFit` are gone, and lowering
reads no recorded fit. Q96 and most of Q91, Q94 and Q97 are clean. Knip passes, and behaviour
commits are separate from structural ones.

What blocks: the contract Q99 creates is enforced only by convention, and three debt items are
closed only partly.

## QUALITY — must fix

1. **One representation per meaning (AGENTS) and local reasoning: an instance view hands out fits
   in the generic body's types, beside types in its own.**

   **Where.** `wiring/body/facts/index.ts` keeps `fitAt: { instantiated: asChecked }`, and
   `instantiatedPart` keeps `AssignedPart.fit` as recorded. So on an instance view:
   - `typeOf`, `expectedOf`, `AssignedPart.type` and `.place` are substituted;
   - `fitAt(site)` and `AssignedPart.fit` are still `T`-typed.

   Both share the one type `Fit`, so nothing tells them apart.

   **Example.** `fn f<T>(x: T) -> T?: x` at `T = Int`. The instance's `fitAt` answers
   `{ into: { union: T | None, member: T } }`. Any reader that applies it, as every reader did
   before this phase, rebuilds Q99's bug and type-checks fine.

   **The risk is live already:**
   - `rules/computation/index.ts:400` reads `isExact(checked.fitAt(spread))` on instance views,
     against the generic fit.
   - The two readers that compose the refit protocol (`fitAt` + `expectedOf` + `fitsOf`) disagree
     on its edge:
     - `FlowBuilder.fitted` copies the raw recorded fit when `found` or `expected` is undefined,
       which puts a generic fit into an instance flow;
     - `Computation.#fitted` silently drops the conversion.

     `BodyChecker.fit` records the expected type and the fit together, so both branches are dead,
     and each consumer guards against them differently. This is Contain complexity: the protocol
     is smeared across its readers.
   - `asChecked`'s contract ("nothing it answers holds a type") is false for `fitAt`.
   - The instantiation property test now strips `fit` from `assignedOf` and drops `fitAt`, so the
     invariant "an instance names none of its type parameters" no longer covers them.

   **Fix:** make the raw recorded fit unreachable from an instance view. Either:
   - a view-level fact `fitsAt(site): readonly FitStep[]`, the expected type read inside the view
     (the checked view gives the recorded fit, an instance gives the refit), with assigned parts
     going through `fitsOf` in one place; or
   - a distinct `RecordedFit` type that only `fitsOf` accepts.

   Either way, delete the dead undefined branches and restore the property test to full coverage.

   **Cost if unfixed:** the guarantee this phase exists for (AC 8: "no lowering module patches a fit
   recorded in a generic body") rests on each future reader knowing a convention that neither the
   types nor the tests state.

2. **DRY: Q92 is still two lists.**
   - `requiredTypes` (`types/traits/constraints.ts`) shares functions and fields but not the
     associated types. `requirementParts` (`associated: requiredAssociatedTypes(…).map(associatedBoundsOf)`)
     and variance's `partsOf` (`program-type-rules.ts`, the same read again) each walk them on
     their own.
   - The new `typesNamedBy` (`type/struct-constraint-model.ts`) re-walks the bound shape that
     `boundParameters` + `parametersInStructConstraint` (`resolution/conformance/parameter-bounds.ts`,
     `types/parts/struct-constraint.ts`) already walk: traits' arguments, then struct entries
     recursively, plus `memberOf`. `boundParameters(b)` is exactly
     `[memberOf?, ...typesNamedBy(b)].flatMap(openKeysIn)`, and variance copies the `memberOf` part
     by hand.

   **Fix:**
   - Put `associated` in `requiredTypes`.
   - Give the bound shape one walker returning the types it names, `memberOf` included.
   - Express `boundParameters` through it and delete `parametersInStructConstraint`'s copy.

   **Cost if unfixed:** the next bound form (proposal 19's facts) is added to one walker and missed
   in the other, which is Q92's own failure mode.

3. **DRY: Q91 missed a fifth copy, in the file its commit edited.**
   - `types/algebra/recursion.ts:44-56` (`merged`) maps `typeChildren(type)`, then compares each item
     by identity before deciding whether to rebuild. This is `mapParts`' logic, written inline.
   - It also calls `typeChildren(type)` again for every index inside the `every`.

   **Fix:** use `mappedItems` (and compare the union branch's members the same way).

4. **Information hiding (design 3.4: "the representation stays private to `types/algebra/`"):
   Q94's predicate is exported from the representation file.**
   - `resolution/calls/equality.ts` imports `holdsOneValue` from `types/algebra/descriptors.ts`.
     Nothing in it reads a descriptor.
   - `holdsOneValueByForm` reads only a `Type`, which is what tracker Q94 asked to move down to
     `type/primitives.ts`.

   **Fix:** `holdsOneValueByForm` goes to `type/primitives.ts` (the algebra imports it from there),
   and `holdsOneValue` goes to the algebra's surface (`questions.ts`). No caller outside
   `types/algebra/` should import `descriptors.ts`.

5. **Cohesion by feature: `traitAsAny`, `soleConstraint` and `anyOfTrait` moved into
   `algebra/index.ts`, which looks like a move for its import permission, not for what they do.**
   - B151 made lowering call `traitAsAny`, and `algebra/index.ts` is on lowering's allow-list
     (`.dependency-cruiser.mjs`), whereas `traits/constraints.ts` is not.
   - None of the three is algebra: `traitAsAny` maps a constraint's arguments to `Self`, which is
     trait knowledge, and the banner of `algebra/index.ts` says nothing of them.
   - This undoes design-review R4-3, which moved non-algebra helpers out of `algebra/`.

   **Fix, either of:**
   - give them a module named for what they do (beside `Constraint` in `type/`, or a small
     `traits/` module) and allow-list that module;
   - have the checker's records carry `through` where `on` is an `any` type, as `MembersRequirement`
     already does, so lowering derives nothing.

6. **Docs (D): stale after the phase.**
   - `docs/reuse/types-and-fitting.md` (the `fitsAsIs`/`layoutDecided` line) still says such a value
     fits "as a `Fit` of kind `instantiated` … (`substitutedFit`, …)". Both names are deleted.
   - `docs/arch/architecture.md`'s check contract still lists
     `memberWitnesses(any type, constraint, member type)`. It is now `(through, member)`.
   - `requiredTypes`, Q92's "one list", is missing from `docs/reuse/`, and so is its walker after
     item 2. These are the units that stop a third list.
   - The banner of `types/identity/type-keys.ts` (spelled key) lists "an `any`'s constraints and a
     union's members in written order". Q97 made a meet's parts written-order too.

## QUALITY — filed as debt

1. **B139's type-`match` half.** The phase deleted B139, but `boundOf` answers only `keyof(S)` and
   `S[K]`. Design 1.2's "a type `match` below the union of its cases" is undone (phases.md scoped
   only `S[K]`). I re-filed it narrowed as **B139** in `docs/work/tracker.md`; the row is uncommitted
   in this worktree, so commit it with the fixes. Design v2's 1.2 row should mark that half open.

## CORRECTNESS

1. **AC 8 "production code shrinks" fails as written.** Non-comment, non-blank lines in changed
   production files went from 8,743 to 8,820 (+77); raw lines are +605 −478.
   - Part of it is behaviour the phase owns: B139's `fieldBound`, Q92's associated bounds, Q94's
     fieldless struct, B151's `givenWitness`.
   - Items 1–3 would take some back.
   - Whether that behaviour excuses the criterion is the tech-lead's call; as written, it is not
     met.
2. **`givenWitness` (`surface/witness-closing.ts`) swallows a broken invariant.**
   - `findIndex(sameConstraint)` returning `-1` reads the same as "the parameter is another
     function's": `within.witnesses.get(on)?.[-1]` is undefined, and the call is left unclosed.
   - Where `within` holds witnesses for `on` but none matches `constraint`, that is a bug to throw
     on (`unreachable`), not a call to return unclosed.
3. **Question: Q94's "products of these".** The AC lists "a fieldless struct, and products of
   these". `holdsOneValue` takes tuples only:
   - `struct Tag { kind: "a" }` holds one value, but `a == b` on two `Tag`s is not decided true;
   - nor is the shape `{ kind: "a" }`.

   If tuples only is intended, the AC's wording should say tuples.
4. **Question for QA (not verified here).**
   - An instance now emits two fitted copies through an intermediate temporary where the old fit
     was one. Example: `T` into `any(Show) | None` at `T = Int` gives `Int → any(Show)`, then
     `→ union`.
   - Worth a run with a disposable member, to confirm the intermediate is moved, not also released.

## ARCHITECTURE DOC

Needs one update: the `memberWitnesses` signature (QUALITY 6). The new checker-to-lowering fit
contract it states is accurate.
