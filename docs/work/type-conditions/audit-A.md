---
description: cleanup audit A of type conditions (proposal 22) — what in src/compiler/checker/types/ the branch adds or changes can shrink, merge or go; read before a cleanup fork on checker types
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-05
last_updated: 2026-12-05
tags: [type-conditions, audit, cleanup, proposal-22]
---

# Audit A: checker types (`src/compiler/checker/types/`, diff `47a7fc531..HEAD`)

Report only; no code changed. This is a second opinion, not an instruction: check each entry against
the code before acting, and decide for yourself. Line counts are estimates of net lines removed.
Entries marked **question** may be load-bearing; confirm the behaviour before merging.

Overall: the new code is mostly tidy. The cuts are DRY repairs around the condition constructor's
API, a few wrappers, and one sentinel ("mistaken shape") that every reader checks again. No dead
modules found: every new export has a caller.

## Findings, by lines removed

### 1. Build-a-condition boilerplate: add `allOf` and a one-part constructor (~25 in scope, ~15 more outside)

DRY, Contain complexity. Two wrappings repeat at every call site:

- `conditionOf(xs.map((condition) => ({ kind: 'condition', condition })), rules)`, the `and` of
  conditions: `traits/conditions/known.ts` `known` (l.90–93), `parameterCondition` (l.136–144),
  `associatedCondition` (l.397–407); `conditions/condition/index.ts` `shapeOf` (l.160–168),
  `bothShapes`'s `both` (l.337–341). Outside scope: `constructs/declarations/conditions/{reading,resolve,index,implied}.ts`.
  → `allOf(conditions, rules)` in `conditions/condition/index.ts`, next to `eitherOf` (`or`).
- `conditionOf([{ kind: 'exactly' | 'within' | 'trait' | 'shape', … }], rules)`, a condition of one
  part: `known.ts` l.188, 245, 277 (`exactlyError`), 294, 302, 415; outside scope
  `program-type-rules.ts`, `constructs/declarations/conditions/{resolve,index,reading,shapes/struct-shapes}.ts`.
  One part is already in normal form (a shape part comes from `shapeOf`), so
  `conditionWith(part)` = `keyedCondition([conjunctionOf(part)])` needs no `rules`. `exactlyError`
  in `known.ts` then goes; the same value is built again in `constructs/declarations/conditions/index.ts` l.180.

### 2. Two-way converter `Conjunction` ↔ `ConditionPart` (~22)

No double standards: "a converter you own on both sides is a defect in the boundary".
`conditions/condition/index.ts`: `conjunctionOf` turns a part into a conjunction, and
`conjunctionParts` + `typeParts` turn a conjunction back into parts, only so that
`conditionOfConjunction` can feed `conditionOf`.
→ `conditionOfConjunction(c, rules)` = `normalCondition(defined([joined(emptyConjunction, c, rules)]), rules)`.
For this, `joined` must dedupe traits and variables in the right-hand side too (one
`uniqueBy`-style filter over `[...left, ...right]` instead of filtering the right against the left).
Delete `conjunctionParts` and `typeParts`. Shapes are not normalized again on either path, so that
doesn't change.
Deeper option (see root causes): let `conditionOf` take conjunction parts directly
(`{ exactly: T }`-like partials), which also deletes `conjunctionOf` and the `ConditionPart` union.

### 3. `condition-bounds.ts`: three accessors over one memo (~18)

Deep modules: a shallow wrapper earns nothing. `conditionBoundsOf`, `relatedByConditions` and
`matchedByConditions` each read one field of `conditionsOf(call, rules)`. There are two callers:
`system/index.ts` l.154–157, which reads two of them in a row, and `system-reading.ts` l.252.
→ Export `conditionsOf` (rename it to `callConditionsOf`). Callers read `.relations`, `.matched` and
`.bounds.get(v) ?? noBounds`. Delete the three wrappers and their TSDoc.

### 4. Field lookup in a shape and the "mistaken shape" special case are spread out (~15)

DRY and Contain complexity. AGENTS.md says "one representation per meaning; no punning".

- The lookup by field exists three times: `conditions/reading/guarantees.ts` `entryOf` (returns
  the condition), a local `entryOf` in `condition/index.ts` `bothShapes` (returns the entry), and
  `traits/fields/field-reads.ts` `shapeEntryDeclaring` (`entries.find(...)?.declared`).
  → One `shapeEntryOf(shape, field): ShapeEntry | undefined` in `guarantees.ts`. `entryOf`
  becomes `shapeEntryOf(...)?.condition` or goes.
- `isMistaken(shape)` ("every field is the error type") is checked again beside each lookup:
  `implication.ts` `shapeGap` (`entryOf(...) ?? (isMistaken ? others : undefined)`), `known.ts`
  `fieldConditionOf` and `entryAt` (which returns `exactlyError`), and `field-types.ts`
  `shapeSource` (`mistaken ? errorType : …`). → Do it once inside the lookup: a mistaken shape
  answers `shape.others` for every field. The four callers then drop their branch.
  **Question**: check that `entryAt` returning `shape.others` rather than a fresh
  `exactly <error>` reads the same everywhere (the guaranteed `holdingTypeOf` is error in both).

### 5. `canonical-conditions.ts`: one rule written twice (~12)

DRY. `canonicalRelation` and `inferRelation` both decide "names only traits and shapes through
`boundJoins` → reads as `extends`; names only types through `bareJoins` (and isn't `_`) → reads as
`within`".
→ One `bareReadsAs(written, operand): 'extends' | 'within' | undefined`.
`canonicalRelation` = `relation !== 'bare' && bareReadsAs(...) === relation ? 'bare' : relation`;
`inferRelation` = `relation ?? bareReadsAs(...) ?? 'bare'`. `isTypeKind` and `isConditionKind` fold
into it.

### 6. `narrowed-conditions.ts` `traitsTakenOut` repeats `known.ts`'s `any` handler (~8)

DRY. Both build `conditionOf(type.constraints.map(c => ({ kind: 'trait', bound: constraintOn(c, type, rules) })))` for an `any` type.
→ One exported `anyCondition(rules, type: AnyType)`, called from `knownByKind.any` and
`conditionNarrowed`. Put it in `narrowed-conditions.ts` or below it, since `known.ts` imports that
file.

### 7. Keys: a type-key function and a `sortTraits` boolean travel together; spelled shape keys sort (~10)

E (a boolean that selects behaviour; params that always travel together), and No double standards.
`condition/keys.ts` threads `(key: TypeKey, sortTraits: boolean)` through `conditionKey`,
`conjunctionKey` and `shapeKey`. The real pairs are always (`typeKey`, sorted) and
(`spelledKey`, unsorted). `shapeKeyedBy(shape, key)` is a second entry point for `shapeKey`, and it
defaults to sorted even with `spelledKey` (`constructs/declarations/conditions/index.ts` l.90,
`witness-outcomes.ts` l.310). So a shape's spelled key sorts its traits while a condition's spelled
key (`sameConditionSpelled`) keeps the written order.
→ Two constants, `byMeaning = { type: typeKey, sorted: true }` and `asSpelled = { type: spelledKey, sorted: false }`.
Every key function takes one. Delete `shapeKeyedBy` and the `spelledKey` wrapper.
**Question**: is the sorted spelled shape key intended? If not, fixing it changes when a shape
entry is reused across revisions.

### 8. Bound store: an "items apart" filter repeats and a single-use wrapper (~10)

DRY, Deep modules.

- `settling/settle-order.ts` `hasOwnBounds` filters `isApart !== true` by hand, which is
  `bounds/bound-pairs.ts` `joining`. → Reuse `joining`.
- `bounds/index.ts` l.200 and l.217 both build `[...joining(x.lower), ...(x.equal === undefined ? [] : [asLower(x.equal)])]`.
  → One `checkedLowers(bounds)` in `bound-pairs.ts`.
- `bound-pairs.ts` `checkedAgainst` is `atLeast(bounds, strengthOf(bound))`, with one caller
  (`bounds/index.ts` l.292). → Inline it.

### 9. Two "type a subject is below" readers (~5) — question

No double standards. `guarantees.ts` `holdingTypeOf` = `exactly ?? within`, and `relationBoundOf`
= `exactly ?? memberOf ?? within`. `kind-bounds.ts` `kindBoundOf` rebuilds the second inline
(`holdingTypeOf(c) !== undefined || c.memberOf !== undefined`). `relationBoundOf` has one caller
outside `guarantees.ts` (`shape-traits.ts`).
→ In `kindBoundOf`, use `relationBoundOf(c) !== undefined`. Then ask whether `holdingTypeOf` should
leave out `memberOf` at all: a subject in `U` is a value of `U`. If it shouldn't, one reader is
enough.

### 10. Reading a `DataKind` argument, twice (~5)

DRY. `traits/trait-implication.ts` `marksOf` and `traits/constraints/spelling.ts` `isSimpleKindBound`
both do `[marks] = arguments` plus `isWellKnownTrait(dataKind)`.
→ Export `marksOf`. `isSimpleKindBound` = `marksOf(...)` is exactly the simple mark.

### 11. "Asks witnesses", written twice (~3)

DRY. `inference/complete.ts` `asksWitnesses` (`traits.length > 0 || shape !== undefined` over
alternatives) and `implication.ts` `recordImplying` (the same test on `needed`).
→ One conjunction predicate in `guarantees.ts`, used by both.

### 12. `key-types.ts` struct-type entries resolve the nested position twice (~4)

`entryType` calls `nestedConditionAt(writtenIn, each.condition)`, and the report loop calls it
again for each entry. → Compute it once per entry in one pass: report, then type.

### 13. `text/type-text.ts` `parameterText` (~5) — nit

A wrapper: for a `TypeParameterType`, `textIn(alone, type)` is `typeText(type)`, since a parameter
has no alias spelling. The one caller is `lowering/tables/keys/extern-keys.ts`, outside scope.
→ That caller uses `typeText`. Delete `parameterText`.

### 14. `MatchKind 'related'` ↔ `BoundSource 'related'` (~3) — question

No double standards: one enum translated into another. `rules.ts` `relatingMatch` turns a
condition-strength `BoundRole` into `MatchKind 'related'`, and `binding.ts` `sourceOfMatch` turns
it back into `BoundSource 'related'`. Could `Matching` carry its `BoundSource` and drop the
`related` kind? Check what else reads `MatchKind` before changing it.

**Total ≈ 145 lines in scope, plus about 15 at callers outside it.**

## Root causes

1. **The constructor's input has a second shape for "one relation".** `ConditionPart` is a tagged
   union whose arms mirror `Conjunction`'s fields one to one. Callers wrap (#1), the constructor
   unwraps (`conjunctionOf`), and re-normalizing a conjunction needs the reverse converter (#2).
   A constructor taking conjunction-shaped partials and conditions
   (`conditionOf([{ within: T }, someCondition])`) would remove all three. This is the larger
   change; #1 and #2 are the cheap versions of it.
2. **A sentinel instead of a variant.** A "mistaken shape" is a shape whose `[_]` is `exactly <error>`,
   so every reader of a field asks `isMistaken` again (#4). This breaks AGENTS.md's "one
   representation per meaning; no punning". Hide it inside one lookup, or give it its own variant
   on `Shape`. Either way, readers stop reconstructing it.
3. **Behaviour carried as parallel primitives.** A key style travels as (function, boolean) (#7),
   and the inference role is spelled once as `MatchKind` and once as `BoundSource` (#14). In both
   cases one named value would keep the pairs from drifting apart, which has already happened for
   the spelled shape key.
4. **Phase seams.** #5, #6 and #10 are each a rule written again by a later phase (5c, 6e, 4x)
   next to an earlier one it couldn't see. They are cheap to merge now.
