---
description: merge review part 1 of 4 for type-conditions (proposal 22) — src/compiler/checker/types/ only; read before closing the merge review's findings
owner: tech-lead
status: active
applies_to: checker/types
last_verified: 2026-12-05
last_updated: 2026-12-05
tags: [review, type-conditions, merge]
---

# Merge review 1 of 4: `src/compiler/checker/types/`

REVIEW: merge (part 1 of 4: `src/compiler/checker/types/`, diff `47a7fc531..type-conditions`)
VERDICT: approve with debt. Fix the three must-fix items before merge. Each one is small.

This review is a second opinion, not an instruction. Check every finding against the code and decide for yourself.

The shape of the change is sound:

- One `Condition` record, built only through one constructor (`conditions/condition/`).
- One implication rule, with its judge passed in (`Implying`).
- One dispatch of what a type is known to meet (`traits/conditions/known.ts`).
- Bound strength as a three-level order (`strengths`) instead of the old `advice` boolean.
- `Trait` as an identity union, so a converted trait can stand wherever a trait does.

The old four bounds records, four checkers and the hand-built `StructConstraintModel` are all gone. Nothing below is structural.

## QUALITY — must fix

1. **DRY: the condition readers are re-implemented by hand.**
   - `conditions/reading/guarantees.ts` already has `holdingTypeOf` (`exactly ?? within`). `inference/settling/condition-bounds.ts` re-implements it three times, at lines 135, 174 and 200.
   - `entryBoundsOf` and `entryMatchesOf` in that file walk the same shape entries with the same setup: `guaranteedBy(knownOf(parameterType(p))).shape`, then per entry `guaranteedBy(condition)`, `named = exactly ?? within`, `call.freshened`. Make that one walk returning both, or one entry reader both call.
   - The same drift exists next door. `traits/fields/field-types.ts` writes `guaranteedBy(entry).exactly ?? field` twice (line 102 in `shapeSource`, line 132 in `recordRowOfPart`). `constructs/…/conditions/shape-traits.ts:61` copies `typeBoundOf` for a single conjunction.
   - Cost if unfixed: Rule 3's precedence (which relation bounds the subject) has five homes. The next relation added to `Conjunction` will be read differently by each. The root cause is under "Root causes" below.

2. **Make illegal states unrepresentable, and DRY: each condition operand is resolved twice, and the second time asserts what the first already found.**
   - `traits/constraints/index.ts` `resolveConstraint` takes any `TypeNode`. It resolves the name again (`namedPathOf` → `namedOperandOf`) and then makes two `unreachable` assertions that it names a trait.
   - Its only caller (`constructs/…/conditions/reading.ts` `traitBound`) already found that through `kindOf` → `operandKindOf`. `shapeNamed` in the same file does the same re-resolve-and-assert for shapes.
   - Fix: have `operand-kinds.ts` give the `NamedOperand` (declaration included) once, dispatch on it, and pass the `TraitDeclaration` or `ShapeDeclaration` in. `resolveConstraint` then cannot be handed a non-trait, and both `unreachable`s go away.
   - In the same files, `WrittenIn` was introduced as the bundle of `(bindings, tree, module)`, but the readers it was made for still take the three values positionally:
     - `operandKindOf(bindings, tree, module, node)`
     - `anyGroupingOf(bindings, tree, module, node)`
     - `anyGroupingsIn(bindings, module, tree)`, which has a *different argument order* from its sibling
     - `canonicalConditionsIn(bindings, module, tree)`

     `reading.ts` `kindOf` also builds the triple by hand when `writtenInOf` exists.
   - Rules broken: micro-convention E (bundle arguments that travel together) and No double standards (one bundle, two calling shapes).
   - Cost if unfixed: every new operand reader re-resolves, and the swapped `module`/`tree` order is a typo waiting to happen.

3. **Readability, and decision 3 ("rename in the same change"): the mechanical "shape → anonymous struct" rename damaged comments and left the old sense of "shape" in place.**
   - `type/index.ts:328` points to `../../constructs/agreement/head-anonymous structs.ts`, which doesn't exist. The real file is `head-shapes.ts`.
   - `type/index.ts:179`: "A struct without a name, its anonymous struct (§5.2)" is now a tautology.
   - `type/fields/field-defaults.ts:4` still names `takesShape`, which is now `takesAnonymousStruct`.
   - `constructs/agreement/head-shapes.ts` (outside this part) still uses "shape" in its old sense. That is the "two shapes in the checker" the proposal's implementation notes forbid.
   - A grep sweep of `anonymous struct` in the added comment lines (89 lines in this part) will catch the rest. The rename was not reviewed as prose.
   - Cost if unfixed: the next reader follows a dead path, or reads `head-shapes` as being about proposal 22's shapes.

## QUALITY — filed as debt

The worktree is read-only for this review, so these are **to be filed by the tech-lead** (next free ids: Q212 and on):

1. **Local reasoning: `text/type-text.ts` `bracesSite` is a third piece of mutable module state**, beside `printing` and `spelling`, set and restored around `typeTextAt` and `constraintText`.
   - It works (try/finally), but whether a nested type prints `struct { … }` now depends on which caller is up the stack.
   - Fix: carry one printing context (site, spelling, recursion guard) through the handler table instead of three globals. → Q212.
2. **Question, not a defect: two inclusion relations.** `conditions/implication.ts` `isWithin` (meet equals the type, layout-sensitive) sits beside the algebra's `isBelow`. Settling then picks between `isWithin` and `fits` by bound strength (`settle.ts` `takes`). The banner justifies the split ("equivalent types laid out apart are not within each other"). This is the `within` counterpart of Q193 (`exactly`'s two definitions). If Q193's property check shows the relations agree on closed, variable-free pairs, fold `within` the same way. → append to Q193 rather than a new id.
3. **DRY nit: `fitting/fit/index.ts` `uninhabitedFit` inlines `mustHold(isEmpty(found, rules), 'fails')`**, which is `algebra/questions.ts` `holdsNoValue`, added in this same branch. Fix on the next touch. → Q213, or fold into item 1's sweep.
4. **Stale or misleading comment: `conditions/implication.ts` `shapeImpliesField`** says a declared trait's getters met by a shape "would be the general rule, replacing this one".
   - The checker's judge already covers that case: `fn pass<T: { label: String }>(t: T) -> String: show(t)` with `show<U: Labeled>` checks clean, through the witness search on `T`'s stored field.
   - Only the record-only judge (`recordImplying`) lacks it, and it is conservative by design.
   - Reword the comment to say the converted-trait case exists so the record alone can decide it, with no witness search; otherwise it reads as an open spec gap. → Q214 (easy).

## CORRECTNESS

QA covers behavior, so this list is only what reading the code surfaced:

1. `traits/conditions/narrowed-conditions.ts` `conditionNarrowed` builds `rootImplying(checker)` inside the per-alternative `takenOut` closure. It is cheap per call, but hoist it.
2. Already tracked, confirmed still present: `isWithin` follows `openTypeBoundOf` with no cycle guard (B243), and the normal form is exponential in groups of distinct alternatives (Q204). Neither needs new work here.

## INTEGRATION (seams this part shares with others)

1. **`TypeRules.knownBoundsOf` and `knownOf` against the readers.** Every consumer reads a `Condition` through `guaranteedBy` plus one of `holdingTypeOf`, `typeBoundOf`, `upperBoundOf`, `memberUnionOf`, `unionStoodFor` or `openTypeBoundOf`. Outside this part (`rules/disposal`, `rules/parametricity`, `resolution/conformance/parameter-bounds.ts`, `constructs/…/type-matches.ts`), they mostly use the readers. Inside it, inference reads the raw fields (must-fix 1). Reviewers of the other parts: check `shape-traits.ts` and `parameter-bounds.ts` for the same pattern.
2. **Operand resolution crosses the seam** between `types/written/names/operand-kinds.ts` and `constructs/…/conditions/reading.ts` (must-fix 2). Whoever owns `reading.ts` should take the `NamedOperand` change with it.
3. **The rename seam:** `head-shapes.ts` (constructs) against `anonymousStruct*` (types). See must-fix 3.

## ARCHITECTURE DOC

Needs these updates to `docs/arch/architecture.md`, in the folder table:

- **`types/type/` row:** "a field's order, defaults and projections and a shape condition's model (fields/)" is stale, since `struct-constraint-model.ts` is gone. Add `conditions/` (the `Condition` record and `Shortfall`) and `traits/` (`Trait` identity, converted traits, the `TraitRecord` contract types).
- **`types/traits/` row:** "`any` types" no longer lives here. `resolveAnyType` moved to `constructs/declarations/type-parameters/conditions/any-types.ts`. Also name `derived/kind-bounds.ts` (the kinds a condition implies) and `constraints/spelling.ts`.
- **`types/properties/` row:** "a shape entry's read through the checker from its bounds (traits/derived/data-kind.ts)" should now point at `kind-bounds.ts` and `conditions/known.ts`. Add `closed-types.ts` and the handle readers (`valuesBehind`, decision 38).
- The "Conditions (proposal 22)" section is accurate for this part.

## Root causes

- **The record exposes its relations as raw optional fields, and its readers take different inputs.** `holdingTypeOf` takes a `Conjunction` and `typeBoundOf` a `Condition`, and the two read different precedences (`exactly ?? within` against `exactly ?? memberOf ?? within`). A caller holding the "wrong" one writes the precedence inline instead of converting. Give each reader both forms, or one reader over `Conjunction` with `guaranteedBy` applied by the caller, and the inline copies have nowhere to grow.
- **Classification and resolution were split into two passes over the same name.** The bare-form reading needs the kind before it resolves, so a kind-only function (`operandKindOf`) was written. Every resolver then had to rediscover the declaration and assert it. Classify once into a value that carries the declaration (`NamedOperand` already exists) and dispatch on that.
- **Process artifact: the "shape" rename was applied textually, and nothing reviewed the prose it produced.** The proposal made the rename a structural step precisely so the checker never holds two "shape"s. The code is consistent, but the comments and one file name are not.

## Re-review of fixes (`fb00f9cf7..86ff35c08`, worktree tc-m1)

VERDICT: approve. Check this against the code yourself; it is a second opinion.

- **Must-fix 1 (DRY): fixed.**
  - `condition-bounds.ts` now reads through `holdingTypeOf`, and one walk (`entryReadsOf`) gives both the entry bounds and the matches.
  - `relationBoundOf` is the per-conjunction reader, with `typeBoundOf` built on it, and `shape-traits.ts` uses it.
  - `emptyConjunction` moved beside the record.
  - Correction to the original finding: the two `field-types.ts` sites (`exactly ?? field`) are not copies of `holdingTypeOf`. A field reads its exact type, else stays the opaque field type, so leaving them is right.
- **Must-fix 2 (double resolution, `WrittenIn`): fixed.**
  - `operandOf` returns an `Operand` that carries the declaration and the name node.
  - `resolveConstraint` takes the trait operand, and `shapeNamed` takes `NamedShape | FieldsNode`. Both `unreachable`s and the second lookup are gone.
  - `anyGroupingOf`, `anyGroupingsIn` and `canonicalConditionsIn` take `WrittenIn`, with one builder in `compile.ts`.
  - Removing the `isMissingName` check is safe: a cut-short name already reads as a type (`members.length > 0`), so the trait branch was never reached.
- **Must-fix 3 (rename damage): fixed.** `head-shapes.ts` is now `shared-instances.ts` and the tracker's Q174 follows it. The broken path, the tautology and the stale `takesShape` are corrected, and nothing of the old sense is left in `src`, `docs/arch` or `docs/reuse`.
- **Debt: all resolved in the change rather than filed.**
  - `type-text.ts` prints through one `Printing` context (`printing.ts`), with precedence split out to `precedence.ts`. No mutable module state is left.
  - Q193 now covers `within`.
  - `uninhabitedFit` uses `holdsNoValue`.
  - The `shapeImpliesField` comment is reworded.
- **Correctness 1: fixed.** `rootImplying` is hoisted.
- **Architecture doc:** the `type/`, `text/`, `properties/`, `traits/` and agreement rows, and the Conditions section, are updated and accurate.
- **Nit, not blocking:** `type/fields/field-defaults.ts:4` is a 112-character comment line, made by the rename fix. Rewrap it on the next touch.
