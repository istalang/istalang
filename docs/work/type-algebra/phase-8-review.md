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

---

# Round 2

```
REVIEW: phase 8, round 2 (fixes 2040a7ba..HEAD; whole phase 546fd7bd..HEAD)
VERDICT: changes required (one small correctness fix; the rest resolved or nits)
```

## Round 1 status

| Round 1 | Status |
| --- | --- |
| Quality 1: recorded fits reachable from an instance | **Resolved.** The record is a `FitStep { from, to, fit }`. Each view answers `fitsAt`, and an assigned part answers its `fits`, in its own types. No raw `Fit` is reachable from an instance. Both readers compose nothing, and the dead branches are gone. The property test covers `fitsAt` and whole assigned parts again. |
| Quality 2: Q92 two lists | **Resolved.** `requiredTypes` holds the associated bounds. `typesNamedBy` is the one walk of a bound's types, `memberOf` included. `boundParameters` reads it, and `parametersInStructConstraint` is deleted. |
| Quality 3: Q91 fifth copy | **Resolved.** `recursion.ts` maps through `mappedItems`. |
| Quality 4: `holdsOneValue` in the descriptor file | **Resolved.** The form walk lives in `type/primitives.ts`, and `holdsOneValue` in `questions.ts`. Nothing outside the algebra imports `descriptors.ts`. |
| Quality 5: helpers in `algebra/` for the allow-list | **Resolved.** `traitAsAny` sits beside `constraintOn` (`parts/substitution.ts`), and `anyOfTrait` and `soleConstraint` beside `AnyType`. |
| Quality 6: stale docs | **Resolved.** The reuse index, `architecture.md`'s `memberWitnesses`, `requiredTypes` and `typesNamedBy` in the reuse index, and the spelled-key banner are all updated. |
| Debt: B139's type `match` half | **Kept**: the row is committed, and design 1.2 marks the half open. |
| Correctness 1: production code shrinks | **Still unmet**: +43 non-comment lines (was +77); raw lines +698 −590. Still the tech-lead's call. |
| Correctness 2: `givenWitness` swallows `-1` | **Resolved**, with a test. |
| Correctness 3: Q94 products | **Implemented**, but see the new correctness item 1. |
| Correctness 4: two refit copies with a disposable value | QA is adding that case (in progress in the worktree). |

## QUALITY — must fix

None.

## QUALITY — nits

1. **Two forms of one type in one view.**
   - On an instance view, `instantiatedFits` reads a step's types through `substituted.type`, which
     leaves a recursive type folded.
   - `expectedOf` and the flow's values read through `by.concrete`, which unfolds it.
   - So a refit copy's temporary is now typed folded, where both before the phase and in round 1
     it was typed as `expectedOf` (unfolded). `Instantiation`'s own doc says an expression's type
     is read as `concrete`.
   - It runs: I checked generic functions returning a recursive alias (`Tree<T>`, `List<T>`) at
     instances.
   - Read the steps through `concrete`, or say in `instantiated-fits.ts` why the declared form is
     the one to read (local reasoning; one representation per meaning).
2. **`FlowBuilder.converted`'s `last` parameter exists for one caller.** It types an assignment's
   last temporary as the part's type, not the place's type the value now holds. The typing
   predates the phase, but it is now an API parameter. Say why in its doc, or drop it and type the
   temporary by the step's `to`.
3. **`FlowBuilder.fittedTo` re-tests `from === undefined || type === undefined`** after computing
   `fit` from the same test. One early return reads more simply.

## CORRECTNESS

1. **Must fix: `holdsOneValue`'s guard counts siblings as recursion** (`types/algebra/questions.ts`).
   - **Defect.** The `reached` set is filled for the whole walk and never emptied. So the second
     time one declaration appears, even beside itself rather than inside itself, it reads as
     "reached again" and holds "more than one, or none".
   - **Verified.** With `struct W { u: Unit }`, `W == W` gives 5421. But `(W, W) == (W, W)` and
     `Pair == Pair`, for `struct Pair { a: W, b: W }`, are not decided.
   - **Against the spec.** Round 2's own sentence in §11.1 says tuples, and structs whose fields
     each hold one value, are decided.
   - **Fix.** Guard the path, not the walk: remove the entity once its fields are walked, or
     memoize per entity.
   - QA's in-progress test "products naming one declaration twice" reproduces it.
2. **Production code shrinks**: still unmet as written (above).
3. **Question: does 3c3cb24f reach further than its title?**
   - **The change.** `layoutDecided` is now false for every computed type over unknown types
     (`associated`, `keys`, `mapped`, `match`), not only the `S[K]` the commit names.
   - **Effect.** Such a type now fits by `isBelow`, with an `undecided` conversion, wherever
     `ownConversion` fails. It fits as it is only where the expected type is the very same type.
   - **Possibly right more widely:** `keyof(S)` at an instance is a union of literals, laid out by
     tag, so its old as-is fit into `String` looks like a latent layout bug.
   - **Ask.** The commit and its one test pin only `S[K]`. A row for `keyof(S)` into `String` and
     one for an associated type would pin how far it reaches.

## ARCHITECTURE DOC

Still accurate: the `fitsAt`/`FitStep` contract and `memberWitnesses(through, member)` match the
code.

---

# Round 3

```
REVIEW: phase 8, round 3 (fixes 64da32ba..HEAD; whole phase 546fd7bd..HEAD)
VERDICT: approve with debt (the one open item is the plan's "production code shrinks", the tech-lead's call)
```

## Round 2 status

| Round 2 | Status |
| --- | --- |
| Correctness 1: `holdsOneValue`'s guard counted siblings | **Resolved** (8586b06e). The guard is now per path: a type key is removed once its fields are walked. Keying by type, not entity, also lets `Box<Box<Unit>>` through. It terminates: the expansion rule cuts every endlessly growing generic recursion (`rules/expansion/types.ts`), so the walk meets finitely many instantiations. Tests now cover `(Marker, Marker)`, `Two`, `(Box<Marker>, Box<None>)` and `Box<Box<Unit>>`. |
| Correctness 2: production code shrinks | **Still unmet**: +50 non-comment lines over the phase. Still the tech-lead's call, and no plan change records one. |
| Correctness 3: how far 3c3cb24f reaches | **Answered by QA's probes.** `keyof(S)` into `any(Stringable)`, refused before, now runs. No test row pins `keyof(S)` or an associated type yet (a nit, below). |
| Nit 1: refit steps folded, `expectedOf` unfolded | **Resolved** (eaac54a6). Steps are read through `concrete`, as an expression's type is. |
| Nit 2: `converted`'s `last` | **Resolved**: its doc says why. Static lifetimes relates an assignment's part to the part of the value it was taken from. |
| Nit 3: `fittedTo` re-tests | **Resolved**: one early return. |

## New in round 3

f6a4cd46 makes `leftSideFit` apply only where `layoutDecided(found)`. A difference over unknown
types, such as `T - None`, now fits only where it is below the expected type (`undecidedFit`), and
never as its left side.

This is the right rule. Rule 6 lays a difference out as its left side only where every
instantiation does. The generic check now refuses what no instance can fit:
`fn z<T>(x: T - None) -> (T,): x` at `T = Int?` would put an `Int` into `(Int?,)`, which concrete
code refuses (5001). Before, it crashed the compiler at `stepInto`. The fits a `T - None` needs
(`T`, `T?`, `T | String`, an `any` of `T`'s traits, `Array<T>`) are all below, so they still fit.

## QUALITY — must fix

None.

## QUALITY — nits

1. **3c3cb24f's reach is not pinned by a test.** It widened `layoutDecided` from `S[K]` to every
   computed type over unknown types (`keyof`, associated, mapped, `match`), but its one test pins
   only `S[K]`. QA's `keyof(S)` probe is not a committed row. Add one row each for `keyof(S)` and
   an associated type `T.Data` fitted where only `isBelow` relates them. Otherwise a later change
   to `layoutDecided` could narrow it again unseen.

## QUALITY — filed as debt

None new. B139's type `match` half stays filed.

## CORRECTNESS

1. **Production code shrinks:** still unmet as written (+50 lines). Either the tech-lead records
   that B139's, Q92's, Q94's and B151's added behaviour excuses it, or it stays a failed
   criterion. It is not a code defect.

The targeted suites pass on HEAD: `ruled-out-code`, `layout-at-instantiation` and
`instantiation.test`, 272 tests. Knip is clean.

## ARCHITECTURE DOC

Still accurate.
