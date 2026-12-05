---
description: review of type-conditions debt fork d3 (Q200, Q199, Q211, B255) — read before fixing d3 or merging it
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-05
last_updated: 2026-12-05
tags: [review, type-conditions, debt]
---

# Review: debt fork d3 (`aa2d3c3c6..d09a08385`)

```
REVIEW: phase d3 (debt pass)
VERDICT: changes required (two small, local must-fixes)
```

This report is a second opinion, not an instruction. Check each finding against the code yourself
and decide.

All four rows are addressed. Q200 does what the tracker asked: the first fit step is gone,
`memberSignatures` became `meetsThroughVariance`, and the existing variance-dispatch test ("calls the
closest of the instantiations that fit, converting what it takes") covers the composed fit. Q199
and Q211 are clean and placed well. The structural finding is in B255.

## QUALITY — must fix

1. **DRY / No double standards.** `checker/types/fitting/fit/wider-structs.ts` `widerPairIn` is a
   second, hand-written walker over the parts of two types. For nominal arguments it matches
   `entity.declaration`, zips `arguments` with a fallback (`expected.arguments[index] ?? argument`),
   and calls `sameNormalForm` to decide that a part is "alike". The project already pairs parts in
   one place: `pairedFitParts` / `pairedParts` (`fit/paired-parts.ts`), which also carries variance,
   tuples, functions and `any`. Fitting already decides whether a pair fits (`PartsRelation.fits`,
   `pairsFit`, `fit/parts.ts`). Only the union-member pairing belongs to this module.
   - Cost if unfixed: the decided scope has holes (see CORRECTNESS 1), and each later fix adds a
     case to a walker that duplicates fitting's own rules.
   - Direction, and smaller: keep the union branch. Get every other part pair from
     `pairedFitParts(found, expected, fitting)`. Treat a pair as "alike" when it fits, not only when
     it is identical. The declaration check, the `??` fallback and the nominal-only branch go away,
     and tuples and function slots come free.
   - Alternatively (a question, not a demand): ask fitting itself whether `found` would fit if struct
     types accepted wider structs, and capture the leaf pair through the relation. Then no walker
     exists outside fitting at all.

2. **Dead code / One representation per meaning.** `lowering/functions/fits/index.ts`
   `fittedArguments` has one caller left, `wrappingEntry`, after Q200. Its signature still serves
   the removed dispatch caller:
   - `MemberConversion<FunctionType | undefined>` is the checker's "called / met through an `any`"
     pair. The wrapping fills it as `{ called: to, met: from }`, so the type now means two things.
   - The `called?.` / `met?.` and `| undefined` handling is never needed: `wrappingEntry` always
     passes both function types.
   - Fix: take `(to: FunctionType, from: FunctionType)`, or inline it into `wrappingEntry`. Lowering
     then no longer imports `MemberConversion` from `checker/check.ts`.
   - Cost if unfixed: a reader goes looking for an `any` dispatch that isn't there.

## QUALITY — nits (fix in passing or ignore)

1. `synthesized/trait-objects.ts` `memberCalled` still handles index 0 apart in two parallel
   expressions: `passedAs` is `index === 0 ? undefined : …` and `passed` is `slice(1)` with
   `index + 1`. The tracker named this "index-0 case" as residue. One destructured
   `[, ...rest]`-style shape for both would remove the offset arithmetic.
2. In the direct case 5882's new message repeats itself: "Expected Point, found Point3: Point3 has
   more fields than Point". Word the `wider/narrower` clause only where the pair is nested
   (`wider.found !== found`).

## QUALITY — filed as debt

- B256: own-line comment inside a broken type argument escapes its declaration, to column 0 of the
  function body. This was there before d3: it is reproduced identically on `aa2d3c3c6`. It sits in
  the area Q199 touched, but d3 did not cause it. (Other d-forks may also take B256. Renumber at
  merge if they collide.)

## CORRECTNESS

1. Confirmed on the built CLI. B255's decided scope ("inside an optional, a union or a type
   argument") misses wherever another part fits without being identical. All three report a plain
   5001:
   - `fn f(q: Point3 | "a") -> Point | String: q`: `"a"` fits `String` but is not the same normal
     form.
   - `fn f(q: Pair<Point3, Int>) -> Pair<Point, Int?>: q`: `Int` fits `Int?` by covariance.
   - Tuples (`(Point3, Int)` → `(Point, Int)`) are outside the decided wording. Must-fix 1 would
     cover them anyway.

   The fallback is conservative (never a wrong hint), so this is a gap rather than a lie. The fix is
   must-fix 1, not more cases.

## ARCHITECTURE DOC

Still accurate. `docs/reuse/lowering-and-ir.md` correctly drops `fittedArguments`. If must-fix 1
lands, the reuse line for `pairedFitParts` (types-and-fitting) gains a caller and needs no edit.

## Root causes and spec language

- **The report rebuilds the failure instead of reading it.** `misfitOf` runs after fitting has
  already failed, and each specialized hint (numeric, wider struct) walks the types again by its
  own rules. That is where B255's duplication comes from. Over time, hints should ask fitting under
  a relaxed relation rather than hold their own walkers.
- **§8.5 / P22 Rule 3 wording is vaguer than the rule implemented.** "A body using neither gets a
  hint" frames the condition as body usage. Q211 correctly decides it from the signature: `T` is
  the whole type of exactly one non-rest parameter, and nothing else names it. The body cannot use
  "steering", and under `any(C)` it cannot call statics, so the body never matters. Consider
  rewording the spec to the signature rule, e.g. "where a call gives `T` one argument's type only,
  a hint suggests `T: C`". The banner of `traits-for-any.ts` already says this. (Surface-spec
  simplification, per the human's standing preference.)

## Re-review (`aa2d3c3c6..2f22717a5`)

```
REVIEW: phase d3 (debt pass), re-review
VERDICT: approve
```

This is still a second opinion. Check it against the code yourself.

- **Must-fix 1: resolved.** `widerPairIn` now gets every pair of non-union parts from
  `pairedFitParts`. `flowing` reads which way a value moves from the variance. A part counts as
  alike when fitting would fit it (`fitsAsPart`); an invariant part must still be the same normal
  form. The `declaration` check and the `??` fallback are gone. The three misses from the first
  review (`Point3 | "a"`, `Pair<Point3, Int>` into `Pair<Point, Int?>`, the tuple) are now tests.
  The `fits` closure passed in from `misfitOf` (`WiderFitting`) is a justified seam: importing
  `fitOf` from `fit/index.ts` would make an import cycle.
- **Must-fix 2: resolved.** `fittedArguments` takes the wrapping entry's `{ from, to }`, with no
  dead `undefined` handling left. `MemberConversion` is gone from `check.ts`, and the trait-objects
  pair is now a private `MemberConstraints` in `trait-objects.ts`, where it is used.
- **Nit 2: resolved.** 5882 names the inner pair only when the wider struct is nested (`inside`),
  and two new tests pin both wordings.
- **Q199 follow-up:** a leading comment now finds indented fields that start where the following
  node starts (`indentedFieldsOpening`), and the nested case is tested. I probed it on the built CLI
  with a bare `struct` block, `struct { … }` braces in a parameter, a comment before a field whose
  type is indented, and a trailing comment. Each keeps its place, and braces written in the source
  are left alone.
- **Left as is (nit, fine to skip):** `memberCalled` still handles index 0 twice (`passedAs`,
  `slice(1)` with `index + 1`).

No new findings.
