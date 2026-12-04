---
description: scope and acceptance criteria of each type-conditions phase (proposal 22, phases 1–7) — read before implementing, examining or reviewing a phase
owner: tech-lead
status: draft
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [type-conditions, plan, phases, proposal-22]
---

# Type conditions: phases

P22 = `docs/proposals/22-type-conditions.md`; the model, homes and owners: `contract.md` (§ below). Every
phase deletes what it replaces in the same phase, keeps the files it touches under 400 lines, and leaves
the area cleaner. Any unit that answers a question about a condition outside `contract.md`'s functions is
a defect to fix, not a variant to keep.

## 1. Names and syntax (structural)

Scope:
- **Renames, first, with `tsm rename`:**
  - "shape" in its old meaning (`report-checker.md` §5, group A) becomes `anonymousStruct…`, in
    identifiers, kind strings, diagnostic wording, `docs/reuse/`, `docs/arch/` and its diagrams, the spec,
    the guide and `test/corpus/shapes/`;
  - the `within` fields become `memberOf`/`keyRange`;
  - `Constraint` becomes `TraitBound`.
- **Nodes (§4).** `TypeBinder` is used by type parameters, `RequiredAssociatedType`, `infer`, mapped keys
  and field-loop keys. `ConditionNode` and `ConditionPartNode` stand at every type position of an operand
  or pattern. `FieldsNode` and `FieldEntry` absorb `StructType`, `StructConstraint`, `FieldTypeEntry`,
  `FieldConstraintEntry`, `ConstraintNode` and `CasePattern`'s struct arm. Every node parses today's
  spellings only.
- **One producer each:** `parseCondition` and `parseTypeBinder`. The four hand-built `TypeParameter`s
  and the duplicated `in`/`is`/`memberParameterAlone` code go.
- **Derived site kind:** `fieldsKindOf` (memoized, never stored).
- **One walk and one printer each:** one binder walk replaces the four `memberOf` walks. The formatter
  gets one printer per node, `formatTree` takes `FormattingFacts`, and the declaration printers share
  one shape.
- **Editor readers** move to the new nodes. Today's checker reads them through one adapter, which
  phase 2 replaces with the resolver.

Acceptance:
- Every test passes. The only re-baselined expectations are the listed wording changes.
- `rg -n -i '\bshape' src docs/reuse docs/arch docs/spec` hits only the group B/C allow-list, which the
  phase writes into this file.
- `tsm refs` finds no `StructConstraint`, `FieldTypeEntry`, `FieldConstraintEntry`, `ConstraintNode` or
  `TypeParameter` node kind.
- `parseCondition` is the only producer of `ConditionNode`, and `parseTypeBinder` the only producer of
  `TypeBinder`.

"shape" allow-list after phase 1 (every other hit is a defect):
- **New meaning (P22):** `syntax/types/conditions.ts` (`FieldsKind 'shape'`), the parser's
  `parts/types/{conditions,any-types,structs}.ts`, `types.ts`, `declarations/type-matches.ts`,
  `syntax/types/type-matches.ts`, `syntax/declarations/fields.ts`, `binder/constructs/types.ts`,
  `checker/types/written/written-conditions.ts` and its callers (`writtenShape`), `formatter/types.ts`,
  editor `navigation/rename.ts`.
- **B, struct literal:** `checker/constructs/expressions/structs/` (`LiteralShape`, `declaredShape`,
  `aliasedShape`, literal kind), formatter `isStructShaped`, parser `literals/collections.ts`.
- **C, unrelated:** match exhaustiveness (`patterns/exhaustiveness/`, `walk/`), `clashes.ts`, runtime
  value views (`foundation/language/values`, `definition/values`, `Shape<Value>`), `starts.ts`, layout and
  cursor regions, test kits (`precedence.test-kit.ts` `shapeOf`, fast-check `tie('shape')`), English
  "shape"/"shaped" in comments and docs (`docs/arch`, `docs/reuse`, `docs/spec`), and `Shape` as a user
  type name in tests and corpus programs.

## 2. Condition model (structural)

Split by size: 2a (done) built the model, the resolver, `knownOf`/`upperBoundOf` and moved every reader
onto `Condition` (`contract.md` §7). 2b is the rest: `meets` with `Met`/`Shortfall`/`Witness`,
`TraitRecord` with getters, `Witness` `'field'`, `implies`, `shortfallText`, the missing normal form
(§7), the properties and the architecture section.

Scope: `contract.md` §1–§3 and §5, in their homes.
- **The model:** `Condition` and its constructor, invariants, `unconstrained`/`unmeetable`, substitution
  and predicates (`admitsUnion`, `isUnconstrained`, `typesNamedBy`).
- **The resolver:** the only reader of condition syntax. It adds the kind bound, and holds the one-type
  guard.
- **The four functions:** `meets` with `Met`/`Shortfall`/`Witness` and the fixed order, `implies`,
  `knownOf`, `upperBoundOf`. Then `conditionText` and `shortfallText`.
- **Traits and witnesses:** `TraitRecord` with getter requirements, a trait field resolving to one, and
  `traitOf` declared to refuse every input. `Witness` `'field'` is read by `conform`,
  `instantiationsMet` and lowering.
- **Seams:** `CheckerContext.conditionOf`/`traitRecordOf` and `TypeRules.knownOf`/`meets`. The
  §5 delete list and the five accessors go, and with them phase 1's adapter
  `checker/types/written/written-conditions.ts` (and its two `tsm.json` entries) and the binder bound
  resolution in `constructs/declarations/type-parameters/resolved-bounds.ts`.

A changed diagnostic order goes in its own commit, with every re-baselined expectation listed.

Acceptance:
- Every test passes, except the listed re-baselines.
- `tsm refs` finds none of §5's replaced units, the five `CheckerContext` accessors, or `TypeRules`'
  `constraintsOf`/`memberUnionOf` (`traitImplies` stays, `contract.md` §7).
- `rg '\.(memberOf|constraints|condition)\b' src/compiler/checker` hits no syntax read outside the
  resolver.
- **Properties (fast-check, generated conditions):**
  - `implies(a, b) ∧ implies(b, a) ⇔ a.key === b.key` for closed conditions;
  - `meets(t, a)` holds ⇒ `meets(t, b)` holds, whenever `implies(a, b)`;
  - substitution builds through the constructor.
- Net lines over phase 2 as a whole go down, or by phase 3's end at the latest (phase 3).
- `docs/arch/architecture.md` has the model's section, and its "the one place" sentence about bounds is
  true.

## 3. Type match on the model (structural)

Split by size. **3a (done):** case patterns are `Condition`s judged by one `meets` (`contract.md` §7),
the matcher and 2a's interim units gone, net −150 lines.

**3b scope:**
- **First, a structural commit:** `resolution/type-matches/meets/` moves to
  `resolution/conformance/meets/`; the trait-only units named `meets` (the `Meets` callback, root
  goals' `meets`, `shortfalls/index.ts`'s `meetsShape`) are renamed, and the two `meetsShape` merge, so
  "meets" names only the one judge.
- **One judge:** `meets` absorbs 2b's `conditionShortfall` and parameter-bounds' `boundWitnesses`,
  probing `or` alternatives without reporting and reporting once through the root goals.
- **Recursive over entries** (Q185): `meets(fieldType, entry.condition)` on the shared matching state,
  replacing the plain/binding split; a variable's own condition is met with every bound variable
  substituted (Q188).
- **Q182–Q184** close: a trait implied by another at construction, `conditionMeetsTrait` restating
  `implyingAt`, string lacks.

Acceptance:
- Every test passes unchanged, plus a test each for a type argument's `exactly`, `within` and `or`,
  through the resolver's record.
- `tsm refs` finds none of `boundWitnesses`, `conditionShortfall`, `conditionMeetsTrait`, or a second
  `meetsShape`; Q182–Q185 and Q188 are closed in the tracker.
- No unit outside `meets` judges a condition: other readers of the record use `reading/guarantees.ts`'s
  predicates, and no unit reads a case's syntax after resolution (body recursion's `bareOperandOf`
  included) (Q187).
- Net lines over phases 2 and 3 together go down.

## 3c. Answers carry what callers need (structural, after 3b)

Scope, from `review-model.md`:
- **Lossless answers:** `Met` carries the witnesses per bound (`contract.md` §2) and the trait ask
  returns them, so `traitWitnesses` and `argumentWitnesses`' re-asks go; a trait's lack is a
  `Shortfall` (Q184), merging `enter`/`enterShape`; `shapeGap` answers a `Shortfall` (`ShapeGap` goes);
  `shapes.ts`' `waiting` channel goes (Q191).
- **One of each:** one `exactly` (Q193), one exact-type reader for the four peeks, one condition
  rebuild for kind bounds (Q192), no `Conjunction`↔`Condition` round-trips (Q194), `KeptGoals` without a
  type parameter, no `shapeAsked`.
- **The review's correctness items:** the `unmetTrait` success path, and `notYet` as a no for a type
  argument stated where `met.kind` is dispatched. Its two questions (`ConditionStage`'s four carriers,
  `standsForOneMember`'s two reads) are answered by deleting what isn't needed.
- **Cohesion:** `inspectsSubject` and `shortfallOf` live with their only users.

Acceptance:
- Every test passes unchanged; `npm run cohesion` and knip clean.
- `tsm refs` finds none of `traitWitnesses`, `ShapeGap`, `shapeAsked`; Q191, Q192 and Q194 closed
  (Q184 moved to phase 4; the review's two questions answered as load-bearing).
- Net non-test `src` lines go down from 3b's head.

## 4. Traits (behaviour; after 3c, beside 5 and 6)

Scope: P22 Rule 1's trait half and `contract.md` §6's phase-4 units.
- **First, trait lacks as `Shortfall`s** (Q184, from 3c), before any new lack: every `lacks()` producer, then one lack answer in
  `SearchGoals`; `enterShape` and `search.endless` go.
- **`TraitBound.trait` becomes a `TraitRecord`**, `Self` keyed by the record (`contract.md` §7); this
  phase starts after 3b merges, since that swap touches `meets` and the witness search.
- **The record completes** (`contract.md` §7, 2c): `name`, `key`, `home`, `parameters`, each
  requirement's `signature`/`condition`, `traitOf`; `requiredFunctions` becomes a filter of the record,
  the declaration-reading readers go, and the two `requirement.kind` switches (`requirementsMention`,
  `partsOf`) become one walk.
- `fn get x(self: Self) -> U` in a trait. Its `x: T` is accepted as the same requirement.
- A getter requirement is met by a getter or a `.`-read field.
- Every requirement's result is met by inclusion, converted per instantiation where the representation
  differs (§8.3).
- `traitOf`'s body and refusals.
- `any(X)` over a struct type or a shape.
- `traitImplication.ts`: a shape implies every trait its conversion meets.
- `any(X & Y)`.
- The converted trait's persisted key (`docs/arch/definition.md`, `formats/`).

Acceptance:
- P22's trait rows hold.
- `price: 1` meets `fn get price(self: Self) -> Int`, and `fn cost(self: P) -> 1` meets `-> Int`.
- A runtime or golden test has a witness `-> Array<Int>` meet `-> Array<Int?>`, both through a generic
  call and through `any`.
- `any(Point)` holds `Point3` and reads `.x`. `any(Lease)` is an error.
- A `Self`-built or `extends` entry refuses `any(X)`, naming that entry.
- A Definition holding `any(Point)` round-trips.
- The `any({ … })` end-to-end tests are written here and run once phase 5 merges.

## 5. Flip and migration (behaviour; after 3)

Scope:
- **Grammar:**
  - the new spellings at every site;
  - braces and blocks by their site (decision 32);
  - the `shape` declaration, joining every hand list of declaration kinds;
  - `operandKindOf`, with `anyGroupingOf` rewritten over it;
  - the resolver fills `or`, `within`, `exactly`, variables and shapes; variables are per alternative
    (Q186, Q181).
- **Semantics of the spellings:**
  - the relations and the bare form;
  - struct type → shape conversion (one level, visible fields);
  - the wrong-kind, "no inhabited type", `in`/`exactly`-with-`or` and named-shape-as-type errors, and
    the hints;
  - only a struct type meets a shape: `f<Never>` is refused for `S: { x: Int }`, and
    `fn f<T: Point>(t: T) -> Int: g(t)` with `g<S extends Point>` is accepted with `S = Point`.
- **Migration, in commit order:**
  1. Record each type-match case's reductions on the base.
  2. Accept the new spellings beside the old, with meanings unchanged.
  3. Pass A: exact entries and exact cases become `exactly`.
  4. Flip the meanings together with pass B (`case struct {…}` → `case {…}`, `is` → bare or keyword).
  5. Remove the old spellings.

  The rewriter's file set gains `test/cyclic-programs.ts` and `examples/FormBuilder/*.md`, and
  `docs/reuse/` documents the engine. Hand edits cover `report-migration.md`'s fragments.

Acceptance:
- The rows of P22's "What changes in behaviour" for spellings, shapes, entries, relations and errors hold,
  as `.test.ista` cases by area, or as checker tests for diagnostics.
- Every migrated case gives its step-1 reductions.
- Every old spelling gives its error.
- The corpus, golden outcomes and spec examples keep their outcomes.

## 6. Semantics (behaviour; after 5)

Scope:
- **Nested positions and `_`** in a condition (`T: Box<Named>`, `T: Box<{ x: Int }>`, `x: _`) as
  inference variables (`contract.md` §7).
- **Rule 4:** `within` bounds join inference through relate, the own-bound discount and the `let`
  decided by use (decision 27).
- **What a body knows:** union narrowing, including the literal field (decision 25), through `knownOf`.
- **Rule 7's additions:**
  - variance at case positions, conditions at every pattern position, joined repeats and `infer`
    through trait arguments;
  - the union-subject `exactly` error;
  - unreachable-case warnings.
- **Elsewhere:**
  - §6.3's overload clash and specificity over conditions;
  - defaults meeting their conditions;
  - shape parameters' variance.

Acceptance: the remaining rows of P22's behaviour table hold, each as a test in its area.

## 7. Surface (behaviour; after 4 and 6)

Scope:
- **`ista fmt`:** the rewrites of decision 23 and decision 32's `struct` drop, plus trait `x: T` →
  getter, all from `FormattingFacts.operandKinds`.
- **Type printer:** writes `struct` only where a condition stands.
- **Editor:** hover through `conditionText`; completion, semantic tokens, outline, rename and the VS
  Code grammar.
- **Spec:** P22's spec changes, the guide and the cheat sheet, against the grep checklist.

Acceptance:
- **Rewrite property (fast-check):** `ista fmt`'s output is met by exactly the subjects its input is,
  judged by `meets`. The subjects are declared and anonymous structs, generic instances, unions,
  literals, enums, `any(C)` and `Never`. Formatting is idempotent.
- Spec examples parse, check and format clean.
- The grep checklist finds no old spelling in `docs/`.
