---
description: Review of type-conditions phase 4b (a trait read by identity and through its record), commit 3d096108a — read before fixing 4b or starting 4c's converted traits
owner: type-conditions
status: active
applies_to: src/compiler/checker/types/type/index.ts, src/compiler/checker/types/traits, src/compiler/checker/resolution/conformance, src/compiler/lowering
last_verified: 2026-12-04
last_updated: 2026-12-04
tags: [review, type-conditions, traits, identity]
---

# Review: phase 4b

REVIEW: phase 4b (diff `705718063..3d096108a`)
VERDICT: changes required

This is a second witness, not an instruction: validate each item yourself and decide.

The direction is right, and most of the sweep is clean:
- `Trait` as an identity, with `traitNameOf`, `traitParametersOf` and `isTrait` as its readers;
- `selfBoundOf` as the one self constraint (the two copies in `known.ts` and `witness-overlaps.ts`
  are gone);
- `boundKeyOf` as the one bound key (the three spellings in `type-keys.ts`, `condition/keys.ts` and
  `witness-outcomes.ts` are gone);
- `requiredFunctionsOf` as a filter of the record;
- `constraintOn` for `Self` substitution in `known.ts`.

The scope's central claim, "never the declaration", isn't met yet, though. The gap sits exactly
where 4c's converted trait (one with no declaration) will break first.

## QUALITY — must fix

1. **Scope / Local reasoning: a trait's home and span are still read from its declaration.**
   The scope covers "lowering's … entry names and modules", and the plan names `home` among what the
   record owes. Still reading the declaration:
   - `checker.moduleOf(trait)`: `types/traits/fields/field-reads.ts:85`,
     `resolution/choosing/candidates.ts:267`, `lowering/synthesized/trait-objects.ts:156` and `:189`.
   - `first.trait.name` as the synthesized entry's span: `lowering/synthesized/trait-objects.ts:136`.
   - `subjectOf(constraint.trait, …)` (`witnesses/meetings.ts:77`), which reads
     `declaration.typeParameters` and keeps the declaration as the diagnostic's subject.

   A converted trait has no module node, name span or `typeParameters`, so each of these is a
   crash waiting for 4c. Give each its own identity reader, beside `traitNameOf`: a home
   (`traitHomeOf`, the module a converted trait's requirements resolve in) and a span for
   diagnostics and synthesized entries. Then `subjectOf` takes `traitParametersOf` (or a
   `DiagnosticSubject` built for a trait). Decide now what a converted trait answers for each, since
   that is what 4c needs.
   Cost if unfixed: 4c's first test hits these one at a time, and its behaviour commit fills up
   with structural edits (B.5).

2. **Stable dependencies / Cohesion: the trait identity lives in the `Type` union's root file,
   paid for with a raised `tsm.json` cap (47 → 50).** `types/type/index.ts` is the
   highest-fan-in file in the checker. `Trait` is a concept of its own, and 4c turns it into a union
   with its own constructors and more readers. Move the `Trait` alias, `isTrait`, `traitNameOf`,
   `traitParametersOf` and the home and span readers from item 1 into `types/type/trait.ts`. `index.ts`
   imports it for `TraitBound` and `ParameterKey`; type `isTrait`'s argument structurally to avoid a
   cycle. Then revert the cap. AGENTS.md: a new hit is fixed by a move first. The cost is one move
   now, versus a growing root later.

3. **The plan has drifted from what was built: the contract still says "the record completes
   (`name`, `key`, `home`, `parameters`…)"** (contract.md §7, phases.md §4). The build reads name and
   parameters from the identity instead, which is the right call given §7's own cycle argument (the
   record resolves types that need the bound). Update contract §7 and phases §4 to say what is
   built: identity readers for name, parameters and home; the record for requirements only. As it
   stands, the next phase reads two contradicting homes for "a trait's name".

## QUALITY — filed as debt

None. Items 1–3 are cheap now and should land in 4b.

## CORRECTNESS

Nothing found. `constraintSubstitution` now filters type parameters twice (`traitParametersOf`, then
`substitutionFor`'s own `typeParametersOf`). That is harmless and the result is identical.

## Nits

- `type-keys.ts` `spelledKindKeys.any`: `(trait) => String(identityOf(trait))`. `boundKeyOf`
  already takes `string | number`, so pass `identityOf` as `goalKey` does. The line also exceeds the
  width.
- `qualifiedTraitNameOf` (`names.ts`) only forwards to `qualifiedNameOf`. It is acceptable as 4c's
  named seam (a converted trait has no declaration to qualify), but its TSDoc should say so, or it
  reads as a shallow wrapper.
- `parameter-bounds.ts:144` still tests `declaration.kind === 'TraitDeclaration'` on a
  `GenericDeclaration`. `isTrait` exists for that question.

## Root cause / design

- **`Trait = TraitDeclaration` is an alias, so "never as syntax" is enforced by grep, not the
  compiler.** This is why the item-1 sites slipped through: `trait.name`, `trait.members` and
  `moduleOf(trait)` all still type-check. Making `Trait` opaque now (a brand, or 4c's
  `{ kind: 'declared', declaration } | …` shape with one interned value per declaration) turns
  acceptance into a compile error list rather than a search. If that is too much for 4b, at least
  brand it temporarily to list the readers, then decide. Either way, the rule "only `trait.ts` and
  the record read the declaration" should be stated where `Trait` is defined and checked by the
  type system, not by review.

## ARCHITECTURE DOC

Mostly updated (the `traits/` row and `docs/reuse/types-and-fitting.md`). It needs:
- the home and span readers once added;
- the move of `Trait` to `types/type/trait.ts`, if done;
- contract §7 / phases §4 as in item 3.

## Re-review: `bc7f9ef67` (amended)

REVIEW: phase 4b, fixes (diff `3d096108a..bc7f9ef67`)
VERDICT: changes required (two small items; approve once they land)

This is a second witness, not an instruction: validate each item yourself and decide.

### Fixed

- **Item 2:** `Trait` and its readers moved to `types/type/traits/trait.ts`, with the record type
  beside it. The `tsm.json` cap is back to 47, and `isTrait` takes `{ kind }` structurally, so there
  is no cycle.
- **All three nits:** `boundKeyOf(bound, identityOf, key)`; `qualifiedTraitNameOf`'s TSDoc names it
  4c's seam; `isTrait` in `parameter-bounds.ts`.
- **Item 1, mostly:** every declaration read now goes through one named funnel, `traitOriginOf`,
  which the banner limits to tools, spans and placement. When 4c widens its return type, the
  compiler lists the callers. That is an acceptable answer to "decide what a converted trait
  answers", and it also answers the root-cause note well enough for 4b.

### QUALITY — must fix

1. **DRY / No double standards: there are two ways to get a trait's home.** `traitHomeOf`
   (`types/traits/trait-record.ts`) is used once, in `candidates.ts`, while the other three sites
   spell `checker.moduleOf(traitOriginOf(…))` by hand: `field-reads.ts:86` and
   `lowering/synthesized/trait-objects.ts:157` and `:190`. `field-reads.ts` already imports from
   `trait-record.ts`. Lowering presumably can't, given the surface layer list, which is likely why it
   inlined the call.
   Fix: move `traitHomeOf` into `types/type/traits/trait.ts`, typed structurally
   (`checker: { moduleOf(declaration: TraitDeclaration): ModuleId }`), and have all four sites call
   it. A converted trait's home then changes in one place, not four.
2. **The plan still contradicts the build (item 3, not done).** contract.md §7 (line 301) and
   phases.md §4 (line 158) still say "the record completes (`name`, `key`, `home`,
   `parameters`…)". The build, rightly, puts name, parameters and home on the identity (trait.ts's
   banner says why: the record's getters may name the trait again). Rewrite both lines to what is
   built: identity readers `traitNameOf`, `traitParametersOf`, `traitHomeOf`, `traitOriginOf`
   (tools and placement only), the key through `boundKeyOf`, and the record for requirements only.
   4c's implementer reads these first.

### Note, not a finding

- `traitOriginOf`'s banner should say what a converted trait's origin will be: the struct
  declaration it was converted from, or the written shape's node. Then 4c widens the type to a
  known answer instead of inventing one. Optional.

ARCHITECTURE DOC: `architecture.md` and `docs/reuse/types-and-fitting.md` should list
`traitHomeOf`/`traitOriginOf` with the other identity readers once item 1 lands.

## Re-review 2: `8d34166be`

REVIEW: phase 4b, fixes (diff `bc7f9ef67..8d34166be`)
VERDICT: approve

This is a second witness, not an instruction: validate each item yourself and decide.

- **Item 1: fixed.** `traitModuleOf` in `types/type/traits/trait.ts` is the one home, typed
  structurally so lowering reaches it. All four sites call it (`candidates.ts`, `field-reads.ts`,
  `trait-objects.ts` ×2), `traitHomeOf` is gone, and no `moduleOf(traitOriginOf(…))` is left.
  `architecture.md` and `docs/reuse/types-and-fitting.md` follow.
- **Item 2 (contract.md §7:301, phases.md §4:158) is open, handed to the root tech-lead (tc-rimavo).**
  It is a doc fix with no code effect. It should land before 4c starts, since 4c's implementer reads
  those lines first.
