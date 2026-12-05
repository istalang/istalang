---
description: Quality audit part B of the type-conditions feature — size/simplicity findings in src/compiler/checker/constructs/ (diff 47a7fc531..HEAD); read before a cleanup pass on conditions/ or the decision-recording call sites
owner: type-conditions
status: active
applies_to: src/compiler/checker/constructs
last_verified: 2026-12-05
last_updated: 2026-12-05
tags: [audit, conditions, dry]
---

# Audit B: `checker/constructs/` (type conditions)

Scope: code under `src/compiler/checker/constructs/` that the diff adds or changes. Report only.
This is a second opinion, not an instruction. Check each finding yourself before you act on it.
Ordered by estimated lines removed. Line counts are rough and include doc comments.

Overall: most of the diff outside `conditions/` is renames (`TypeParameter` → `TypeBinder`,
shape → anonymous struct) or net deletions (`alias-signatures.ts` −23, `type-parameters/index.ts`
−260). The surplus is in `declarations/conditions/`. The condition API grew along two axes,
binder vs nested and `whole` vs `bounds`, and each axis was added in its own shape.

## 1. One binder-condition API per stage, like the nested one (~25 lines, ~12 in scope)

- **Files:** `conditions/index.ts` (`#written`, `#bounds`, `boundsConditionOf`, `boundCycleReport`).
  Outside scope: `types/traits/conditions/known.ts` (`declaredCondition`), `contexts/context.ts`
  and `wiring/program/program-checker.ts` (`boundsConditionOf`).
- **Two standards:** nested conditions use one `Record<ConditionStage, table>` built by
  `nestedTable(stage)` and read through `nestedConditionOf(key, stage)`. Binder conditions use two
  hand-written tables with identical config, a second method (`boundsConditionOf`), and a
  dispatcher in known.ts (`declaredCondition`) that maps a stage back onto the two methods.
- **Merge:**
  - Build `#written` as `Record<ConditionStage, …>` with a `binderTable(stage)` factory, as
    `#nested` is built.
  - Inline `boundCycleReport` as that factory's `reportMember`.
  - Give `conditionOf` a stage (`'whole'` reads `#conditions`, `'bounds'` reads
    `#written.bounds`). Its second parameter would become an options object `{ stage, resolve }`.
    Only `key-types.ts` passes `resolve`.
  - Delete `boundsConditionOf` from all three layers, and `declaredCondition`. Its callers pass the
    stage straight through.

## 2. No `and` counterpart to `eitherOf` (~20 lines, ~14 in scope)

- **Files:** `reading.ts` `joined`, `index.ts` `#resolved`, `implied.ts` `impliedCondition` and
  `conditionAt`. Outside scope: `types/conditions/condition/index.ts` (`both` in the shape meet)
  and `known.ts:92`.
- **Duplication:** each of these spells
  `conditionOf(xs.map((condition) => ({ kind: 'condition' [as const], condition })), rules)`.
  `eitherOf` exists for `or`, but nothing exists for `and`.
- **Merge:** add `allOf(conditions, rules)` beside `eitherOf` in `condition/index.ts`. Delete
  `joined` and `both`, and call `allOf` at every site. The `as const` casts in implied.ts also go.

## 3. Resolve a binder's site once; meet the implied part only where it applies (~10 lines)

- **Files:** `conditions/resolve.ts` (`resolveBinderCondition`, `subjectOf`),
  `conditions/index.ts` (`#resolved`), `conditions/implied.ts` (`impliedCondition`,
  `casePatternOf`).
- **Redundant work:**
  - `resolveBinderCondition` calls `subjectOf`, which computes `parentOf(tree, binder)`. The next
    line computes the same `parentOf` again as `site`.
  - `#resolved` meets the written condition with `impliedCondition` for every binder.
  - `impliedCondition` computes `parentOf` a third time, only to return `unconstrained` for
    anything but an `infer`.
- **Merge:**
  - Pass `site` into `subjectOf`.
  - In `resolveBinderCondition`, meet `impliedCondition` only when `site.kind === 'InferType'`, and
    drop the `parentOf` guard in `casePatternOf`.
  - `#resolved` then shrinks to its `module === undefined` guard plus one call.

## 4. Wrappers that earn nothing (~10 lines)

- `resolve.ts` `resolveDeclaredShape`: one line, one caller (`index.ts` `#shapes`). Inline it as
  `resolveShape(readingIn(checker, module), declaration.fields)` and delete it and its doc.
- `reading.ts` `resolveAnyOperand`: one caller (`any-types.ts`). Export `extendsCondition` and
  pass `{ keyword: 'any', inUnion: false }` there, or keep it, since it names a site. Low value
  either way.
- `control/match.ts` `literalsOnly`: one call, a one-line body. Inline it.

## 5. Test fixtures repeated across spec files (~10 lines)

- `shared-fields-layouts.spec.test.ts` and `literal-equality-shared.spec.test.ts` open with the
  same four structs (`Circle`, `Rect`, `Arc`, `Frame`). `shared-fields.spec.test.ts` has a
  variant whose field order differs on purpose, so leave that one. Move the shared four lines into
  `conditions.test-kit.ts` as one named fixture.
- `nested-conditions.test-kit.ts` (44 lines) exists only to add `nestedDeclarations`, `takes` and
  `reduction` beside `codesOf` and `spansOf`. Merge it into `conditions.test-kit.ts`, so there is
  one kit per folder and one less banner and import block.

## 6. `checkedCondition` takes a closure every caller writes the same way (~5 lines)

- **Files:** `statements/loops.ts:40`, `expressions/control/control.ts:95`,
  `expressions/operators/operators.ts:85` and `:122`, all as
  `checkedCondition(x, (n) => context.sugars.coreOf(n))`. Also `narrowing/index.ts:284`.
- **Simplify:** type the parameter as `Pick<Sugars, 'coreOf'>` and pass `context.sugars`
  (narrowing passes `this.#reads`). The local `checked` closure in `checkLogic` goes too.

## 7. `decidedByUses` rebuilds half of `openPlaceholder` (~4 lines)

- **Files:** `statements/variables.ts` `decidedByUses`, `agreement/placeholders.ts`
  `openPlaceholder`.
- **Duplication:** both run `variableOf({ of: 'expression', node })`, then
  `new Inference([placeholder], fitting, undefined, { site })`, then `open(variableType(…))`.
  The only difference is that `openPlaceholder` commits to the scope and expects.
- **Merge:** split `openPlaceholder` into an uncommitted part, which `decidedByUses` reuses, and
  the commit.

## 8. Splitting a type by one value is written twice (~4 lines)

- **Files:** `access/optionals.ts` `optionalOperand`, `operators/decided-conditions.ts`
  `valueTestOf`.
- **Duplication:** both compute `meetOf(type, value)` and `differenceOf(type, value)`, for `none`
  and for a literal, to build holding/failing. `optionalOperand` is the `value = noneType` case.
- **Merge:** add one `splitBy(type, value, rules) -> { held, others }` and use it at both sites.
- **Related:** `failing: []` is spelled at three `decisions.test` sites (`iteration.ts`,
  `match.ts`, `roots.ts`). Making `failing` optional is a nit.

## 9. Small redundancies (~6 lines)

- `type-parameters/defaults.ts` `checkDefault`: calls `checker.conditionOf(parameter)` twice, once
  inside the `checkWrittenKeys` callback and once as `condition`. Hoist it above both.
- `bodies/body-standings.ts`: the `ConditionType` case inlines
  `partsOf(node.condition).map((part) => part.operand)`, which is exactly `writtenOperands`
  defined below it. Call it. `writtenOperands` arguably belongs beside `partsOf` in
  `syntax/types/conditions.ts`.
- `conditions/reading.ts` `extendsPart`: the `reading.stage === 'whole' ? … : []` guard is
  repeated for `shape` and `type`. Use one early return for the bounds stage.
- `conditions/checks/divided-parts.ts`: `relation !== undefined` is always true once `divided` is
  found, because the predicate requires `in` or `exactly`. Destructure `[node]` and report
  `node.relation`.

## Root causes

- **The API grew per axis.** Stages were added to nested conditions as a parameter and to binder
  conditions as a second method, so a dispatcher (`declaredCondition`) had to translate between
  them (#1). When a dimension is added, add it as a parameter on the existing API, not as a
  sibling method.
- **The algebra has an asymmetric surface.** `eitherOf` exists but `allOf` does not, so every
  caller hand-builds `{ kind: 'condition' }` parts (#2). A constructor module that offers one
  combinator should offer its dual.
- **Derived facts are re-derived per question.** A binder's site is recomputed by each function
  that needs it, and each function guards on it again (#3). Read the site once at the entry
  (`resolveBinderCondition`) and pass it down.

Nothing in scope found dead code or unreachable branches beyond #9.
