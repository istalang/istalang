---
description: phase review of kit-checker-gaps p2c (agreeing values and literals) — read when fixing or re-examining p2c
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-18
last_updated: 2026-12-18
tags: [review, kit-checker-gaps, p2c]
---
# p2c review (b1c0a2f0f against 30aa4b6b6)

REVIEW: phase p2c
VERDICT: changes required

A second witness, not an authority: validate each point yourself and decide.

Acceptance (A0–A5) is met in shape: every form the plan names has a conformance case, the tracker
rows and the known-bug file are gone, and the spec text moved with the code. The findings are about
how three of the rules were built: each one re-implements something that already has a home.

## QUALITY: must fix

1. **No double standards / design A5 "one rule"**: `variantTestOf` (`constructs/expressions/operators/decided-conditions.ts`)
   builds `y == E.C`'s proof by hand: its own held/others split, its own "any variant" fallback
   (`variantNames(entity.enum)`, which repeats `checker.variantsOf` and exhaustiveness'
   `variantNamesOf`). `y is C` builds the same proof through `checkPattern` → `variantsLeft` /
   `analyzedCases` / `evidenceOf` (`control/match.ts`). The design asks for one rule, and this is a
   second one that only looks the same.
   Direction: take the `is` proof out of `match.ts` as a function of (subject, pattern shape), and
   have `==` against a unit variant call it with that variant's shape. Then `variantNames` goes.
   Cost if unfixed: any later change to what `is C` teaches (guards, unions of enums, payload
   variants) silently splits `==` from `is`.

2. **No double standards**: "an element going where a one-element tuple is gets built as one" has two
   implementations. One is a per-placeholder step at settling (`settle.ts` `tupledInto`). The other
   is a recursive walk over written tuples for receivers (`receivers.ts` `builtThrough`). Both call
   `tupledFor`, but each owns its own walk and its own `fits` adapter. The `docs/reuse` line
   documents the split ("for a placeholder settling and a receiver … alike"), which confirms it.
   Direction: send the receiver's written tuple through the plain call's argument path (§6.2) and
   delete `builtThrough`. If that is out of reach in this phase, say so to the lead. The root is
   filed as debt (below). Either way, don't merge a second walk without a decision.

3. **DRY, one home for §4.5**: `union-fit.ts` `untupledWhole` re-derives the `'untupled'` case of
   `singleConversion` (`conversions/one-element-tuples.ts`), minus its literal-base rule. So the two
   homes already disagree. Direction: use `singleConversion(found, expected, rules.exact) === 'untupled'`
   (or move the whole-union case into `one-element-tuples.ts`). Also consider whether the spec's
   ordering ("before any conversion into a union") should be the dispatch order, a single-element
   check ahead of `unionFit`, rather than a last fallback inside it.
   Cost if unfixed: the next §4.5 tweak gets made in one place and not the other.

4. **DRY, reuse index**: `widening.ts` `withinBound` builds its parameter→argument map by hand.
   `substitutionFor` (same folder, `parts/substitution.ts`, listed in `docs/reuse/types-and-fitting.md`)
   is that map, and it also handles `Invalid` parameters, which the hand-rolled index alignment does not.

## QUALITY: nits

- **Cohesion**: `branchTails` and `itemPlaces` (`agreement/shared-instances.ts`) are pure syntax
  readings: "the expressions giving an `if`/`match` value", "a literal's items by place". Their home is
  `syntax/statements/readings.ts` / `syntax/expressions/…`, beside `tailExpressionOf` and `casesOf`,
  where flow-building and the branch checkers can find them as well.
- **Question, seam**: `settle.ts` sits in p2b's seam, and the plan says a change there goes to the lead.
  p2b is already released, so this is a process note only. Confirm the lead knows `lowerJoin` changed.

## QUALITY: filed as debt

1. A receiver written of literals is matched through `writtenTuple`, never through the plain
   argument's placeholders, so every literal-in-argument rule gets built twice. → debts.md
   (8c3ebb4f0)

## CORRECTNESS

- None found beyond the above. `partwiseJoin` guards itself with `holdsEach` and refuses function
  types. `withinBound` errs toward widening (`!== 'no'`), which is the safe direction.

## ARCHITECTURE DOC

Still accurate; nothing in this phase changes a layer or a seam.

## ROOT CAUSES

- **Rules keyed by surface form, not by meaning.** `==`-with-a-unit-value and `is`-a-pattern mean the
  same test, but narrowing builds proofs per operator (`valueTestOf`, now `variantTestOf`) instead of
  turning `==` against a unit value into the pattern test once. Each new kind of operand gets a new
  hand-built proof.
- **Two representations of one argument.** Because receivers carry `writtenTuple` beside the
  placeholder path, every literal rule (§4.3, §4.5) needs a receiver twin. This phase paid that
  tax again instead of naming it.
- **Ordering rules expressed as fallbacks.** §4.5 says the tuple conversion comes before any union
  conversion, but the fit dispatches unions first. The rule then gets patched in as a last resort in
  `union-fit.ts`, which is why it ended up with a copy of `singleConversion`.

## Recheck (424d7d11a, 4c667786b)

VERDICT: approve

1. Fixed. `patternTestOf` (`constructs/narrowing/pattern-proofs.ts`) is now the one rule; `is` and
   `==` against a unit variant both read from it, and `variantNames` is gone.
2. Fixed at the root. A literal receiver is now open in its call's scope and taken through the plain
   argument path (`takenBy` … `scope`). `writtenTuple`, `builtThrough` and `tupledFor` are gone, and
   the debt is marked paid.
3. Fixed. `untupledWhole` calls `singleConversion`, and the banner explains why it runs last: `(1,)`
   into `Int | String` must still land in its `Int` member.
4. Fixed. `substitutionFor`.

Nits (not blocking; the second is new in this round):
- `variantTestOf` goes through `checkPattern` with a synthetic `NamePattern`. That records a node
  that is in no tree into the body's `CheckedPatterns`, the record lowering and tools read. Calling
  `walkPattern`, the pure walk, would leave no phantom entry.
- The `readings.ts` banner's line 3 runs past the wrapping width.

## Recheck 2 (8179b28aa, 5afdbe753)

VERDICT: approve

- Both nits paid. `walkedAgainst` walks the pattern without declaring or recording anything, and
  `checkPattern` is now written in terms of it (one walk). The banner is rewrapped.
- B243b (QA) is fixed in the right place. Widening and the part-by-part join both read one
  `argumentBoundOf`, and `holdsEach` still guards the result. The known-bug file has become a passing
  case in `bounded-argument-widening.ista`, and the spec states the `Box<Status>` join.
- Question (not blocking): `withinArgumentBound` substitutes the bound against the first input's
  arguments (`head`). For a bound naming another parameter (`struct P<T, U: T>`) the cap is read
  against one input only; `holdsEach` refuses a wrong result instead of mis-typing it.
