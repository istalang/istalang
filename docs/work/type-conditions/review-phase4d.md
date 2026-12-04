---
description: Review of type-conditions phase 4d (converted traits, any(X) over shapes and struct types), diff 7095b9451..3d4c4df37 — read before fixing 4d or merging phase 4
owner: type-conditions
status: active
applies_to: src/compiler/checker/types/type/traits/trait.ts, src/compiler/checker/constructs/declarations/type-parameters/conditions, src/compiler/checker/resolution/conformance, src/compiler/lowering/synthesized
last_verified: 2026-12-04
last_updated: 2026-12-04
tags: [review, type-conditions, traits, any, shapes]
---

# Review: phase 4d

REVIEW: phase 4d (diff `7095b9451..3d4c4df37`)
VERDICT: changes required (one small structural item; the rest is debt and nits)

This is a second witness, not an instruction: validate each item yourself and decide.

The design is sound, and it reuses what exists rather than building beside it:
- **One converted trait per field.** This gives `any(Point)`, `any({ x: Int } & { y: Int })` and
  `any({ x }) & any({ y })` one normal form through the existing `anyOf`, so `any(X & Y)` came free.
- **The record, variance (derived from the getter, so covariant), keys and implication take it as
  any trait.** I probed `any({ x: Int })` into `any({ x: Int? })`, a union into `any({ x: Int })`,
  and a wider `any` into a narrower one, and all behave correctly. A union into `<S: { x: Int }>` is
  refused, per decision 26.
- **The plumbing was prepared by 4b and is now used.** `traitOriginOf` and `traitModuleOf` answer
  `undefined`, `traitSite` gives the placement, and `languageSite` deduplicates `conversionSite`.
- **The parser's `traitOnly` and the checker's `notTrait` are deleted,** because reading `any`'s
  operand as `extends` reads one replaces them (`resolveAnyOperand`).
- **The `anyField` identity now includes `result`, with its reason.** That was the contract's open
  check.

Acceptance holds, with one exception: `any(Point)` holds `Point3` and reads `.x` (corpus and
Definition), `any(Lease)` is 5838, the round trip is pinned with its key `any{{ x }<Int>&{ y }<Int>}`,
the end-to-end corpus runs, and getter bodies and a non-`Self` `self` give 5811 and 5812. The
exception is "a `Self`-built entry refuses": `Self` in a shape is still undeclared (4000) until 5c,
so that row can't hold yet, and nothing says so. I filed it → **Q203**. Say so in the hand-off.

## QUALITY — must fix

1. **Contain complexity: rule code branches on the trait's kind, against `trait.ts`'s own banner**
   ("substitution, variance … treat it as any trait").
   - `met-instantiations/index.ts` `defaultsToSelf` and `union-traits.ts` `traitAsCalled` both
     branch on `parameter.kind === 'ConvertedParameter'`. They ask the same question: what this
     trait parameter's written default is (a converted one has none). Answer it once with an
     identity reader in `trait.ts`, for example `traitParameterDefaultOf(parameter): TypeNode |
     undefined`, or let `defaultArgument` take a `TraitParameter`. Then both sites drop the branch,
     and `traitAsCalled`'s `declared` local goes.
   - The converted parameter's spelling, `` `${traitNameOf(trait)}.${field}` ``, is written twice:
     `types/algebra/keys.ts` `convertedName` and `types/text/type-text.ts` `variableText`. Give it
     one reader beside `traitNameOf`.

   **Cost if unfixed:** each new rule over trait parameters re-learns that one kind has no default,
   which is how 4b's "never as syntax" turns back into a per-call-site check.

## QUALITY — filed as debt

1. The `Self`-built entry refusal waits on 5c. → **Q203**

## CORRECTNESS

Nothing found. My probes, all in a scratch test outside the repo, matched P22:
- covariant field;
- union into converted `any`;
- `any` into `<S: { x: Int }>` refused (table row 576);
- `any(Box<T>)` over a type parameter.

## Nits

- **Cohesion: three refusals sit away from the other `any` refusals.** `entryNotConverted`,
  `othersNotConverted` and `noFieldConverted` refuse an `any` operand for object safety, as
  `notObjectSafe` and `repeatedTrait` do, and those live in `trait-objects.ts` ("`any` types, the
  traits they take"). Moving them there leaves `requirements.ts` with getter-requirement form only
  (5810–5812), so its name and banner say one thing. The cap raise stays justified either way.
- **`shapeTraits` answers `readonly TraitBound[] | ShapeRefusal`, told apart by `'kind' in converted`.**
  Shaping the answer as `{ kind: 'converted', constraints }`, a member of the refusal union, makes
  it one discriminated union (no punning).
- **`GetterRequirement.declaration` is now `| undefined` for every trait.** So
  `refuseGettersRequiredTwice`, which only sees declared traits, filters out an `undefined` that
  can't occur there. This is acceptable; if it spreads, split the record's getter type by trait kind.
- **Messages name a converted trait `{ x }` (`traitNameOf`, as in `notConforming`), while type text
  writes `{ x: Int }`.** A lack such as "doesn't meet { x }" drops the type the reader needs.
  Consider `slotText`'s form in messages.

## Root cause / design

- **What a converted trait answers is decided per call site, not per reader.** Placement got one
  reader (`traitSite`), and that is the pattern to follow. The parameter default and the spelling
  (item 1) and the hint subject (`meetings.ts`: `origin === undefined ? undefined : subjectOf(…)`)
  are still decided where they are used. The rule: a question asked of every trait gets its answer
  in `trait.ts`, and callers never ask which kind they hold.

## ARCHITECTURE DOC

- `architecture.md` and `definition.md` follow the build.
- `formats/` needs no change: the key travels as a type entry's name. State that against the
  acceptance row's "and `formats/`".
- `contract.md` §7's 4d entry still says "memoized by shape key, its own `Self` key". The build is
  one per field, keyed by field name. This is for the root tech-lead, who owns contract.md.

## Re-review: `e430cbcac`

REVIEW: phase 4d, fixes (diff `3d4c4df37..e430cbcac`)
VERDICT: approve

This is a second witness, not an instruction: validate each item yourself and decide.

- **Item 1: fixed.** `writtenDefaultArgument(checker, parameter: TraitParameter, …)` is the one answer
  to "this parameter's written default". It also replaced `settlingOf`'s own `defaultType` guard, a
  third copy, and `defaultArgument` is now private. `defaultsToSelf` has no branch.
  `traitAsCalled` and `traitCallsOn` take a `TraitDeclaration`, which `visibleTraits` gives anyway,
  so the converted case is ruled out by type rather than by a branch. `convertedParameterNameOf` is
  the one spelling.
- **Nits:** `ShapeConversion` is one discriminated union, and 5813–5815 moved to `trait-objects.ts`
  beside `notObjectSafe`. `shape-values.ista` adds cover: a union, a literal field, a getter, array
  widening, `==`, a downcast and copy semantics.
- **Q203** is in the tracker.

Left as is, and fine: messages name a converted trait `{ x }` (that's message wording, for phase 7),
and contract §7's "memoized by shape key" is the lead's.

Tiny nit: `ShapeConversion`'s TSDoc line in `shape-traits.ts` runs past the 100-column width.
