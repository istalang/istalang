---
description: scope and acceptance criteria of each type-conditions phase (proposal 22: 1a, 1b, 2a, 3, 2b) — read before implementing, examining or reviewing a phase
owner: tech-lead
status: draft
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [type-conditions, plan, phases, proposal-22]
---

# Type conditions: phases

P22 = `docs/proposals/22-type-conditions.md`. The model: `contract.md`. Evidence: `research-raw/`.
Every phase leaves the area it touches cleaner (DRY, cohesion, files under 400 lines). A replaced unit is
deleted in the same phase, never left beside its replacement.

## Phase 1a — Condition model (structural)

Scope, one commit each, in this order:
1. **Renames.**
   - "Shape" in its old meaning (`report-checker.md` §5, group A) becomes `anonymousStruct…`: identifiers,
     kind strings, diagnostics' wording, `docs/reuse/`, `docs/arch/` and its diagrams, spec and guide,
     `test/corpus/shapes/`.
   - The `within` fields meaning a member or key range become `memberOf`/`keyRange`.
   - The checker's words become §8.5's: `Constraint` becomes `TraitBound`, and the record, the check and
     the entry are named as `contract.md` names them.
2. **Model.** `Condition` and its constructor, key and printer (`contract.md`), resolved once from today's
   syntax. These go: `ConstraintSet`, `TypeBounds`, `ParameterBounds`, `EntryRule`, the
   `required-members.ts` record, `InferVariable`'s constraints, the two equality modes, the three
   condition-text homes, and both `ruleText`s. Bound presence is read from the `Condition`, never from
   syntax.
3. **One check and one implication.** `meets`, `implies` and `upperBoundOf` replace:
   - `boundWitnesses`, `boundShortfall`, `admitting`, `variableMeets`;
   - `structShortfall`, `ruleShortfall`, `meetsStructModel`, `entailed`, `rulesImply`;
   - `constraintsImply`, `traitsImply`;
   - the per-kind "known constraints" dispatches, `algebraSeams.constraintsOf` and `parameterConstraints`;
   - emptiness `#boundOf` and `fieldBound`.

   The one-type guard (`namesOneType` ×3) moves into the resolver. If one of today's diagnostics changes
   order, that goes in its own commit, with every re-baselined expectation listed.
4. **Trait record.** `TraitBound.trait` is a `TraitRecord`, one per declaration (memoized). `traitOf` is
   declared and refuses every input. The stored-field witness is one entry, read by `conform`,
   `instantiationsMet` and lowering.
5. **Type match on the model.** `type-matches.ts` is split, as a structural commit. A case then relates
   its pattern to the subject with its `infer` variables as inference variables, settles them, and judges
   each position by `meets`, with today's exactness kept as invariance. `bindVariable`'s identity rule and
   `matchStruct` go. This is the riskiest step: if it can't keep behaviour, report before finishing the
   phase.

Acceptance:
- Every test passes. The only re-baselined expectations are the diagnostic wording from step 1 and the
  order changes from step 3, each one listed.
- `rg -n -i '\bshape' src docs/reuse docs/arch docs/spec` hits only the group B/C allow-list, which the
  phase writes down.
- `tsm refs` finds none of the replaced names listed in steps 2–5.
- `docs/arch/architecture.md` describes the model, and its "the one place" sentence about bound
  judgment is true.

## Phase 1b — Syntax model (structural, ∥ 1a)

Scope:
- One binder node, which absorbs `RequiredAssociatedType` and `infer`'s parameter, and one condition node
  (`contract.md`). One parse function replaces the four hand-built `TypeParameter`s and the duplicated
  `in`/`is`/`memberParameterAlone` code.
- The binder's four `memberOf` walks become one.
- The formatter prints the nodes through one path: no repeated ` in U` + `constraintsAfterIs`, and the
  declaration printers keep one shape. `formatTree` takes `FormattingFacts`.
- The editor readers move to the new nodes.
- 1b ports the resolver to read the new nodes after 1a's resolver lands. Of 1a and 1b, the second to
  merge does it.

Acceptance:
- Every test passes unchanged.
- `tsm refs` finds no `RequiredAssociatedType`, `ConstraintNode` or `StructConstraint` node kind outside
  the new nodes.
- One parse function is the only producer of the condition node.

## Phase 2a — Conditions (behaviour)

Scope: P22 Rules 2–8 except `contract.md`'s phase-3 rules.
- **Grammar.** Braces and blocks are one node, whose kind comes from its site (decision 32). The `shape`
  declaration is added. The resolver fills every part of `Condition` (`or`, `within`, `exactly`, forms,
  shapes). Old spellings become errors.
- **Semantics.**
  - The relations, the bare form, joins, the wrong-kind error, the "no inhabited type" error and the
    hints.
  - Struct type → shape conversion.
  - `within` bounds in inference (Rule 4).
  - Rule 7 on 1a's matcher: variance, conditions at every position, `infer` through trait arguments,
    and joined repeats.
  - Never and shapes: *pending the human's decision on review finding P1*.
- **Migration, in this commit order** (the rewriter checks idempotence under the current parser):
  1. Record each type-match case's reductions as expectations, on the base.
  2. The parser accepts the new spellings beside the old ones, meanings unchanged, and `exactly`
     enters.
  3. Pass A: exact entries and exact cases become `exactly`.
  4. Flip the meanings together with pass B: `case struct {…}` → `case {…}`, and `is` → bare or
     keyword.
  5. Remove the old spellings.

  The rewriter's file set gains `test/cyclic-programs.ts` and `examples/FormBuilder/*.md`, and
  `docs/reuse/` gains its engine and pass contract. Hand edits cover the fragments
  `report-migration.md` lists.

Acceptance:
- Each condition row of P22's "What changes in behaviour" holds, as a `.test.ista` case by area, or as a
  checker test where the row is a diagnostic.
- Every migrated type-match case gives the step-1 reductions.
- Every old spelling gives its error.
- The corpus, the golden outcomes and the spec examples keep their outcomes.

## Phase 3 — Traits (behaviour, ∥ 2a)

Scope: P22 Rule 1's trait half and `contract.md`'s phase-3 rules.
- A trait declares `fn get x(self: Self) -> U`, and its `x: T` is accepted as that requirement.
- A getter requirement is met by a getter or a `.`-read field.
- Every requirement's result is met by inclusion, converted per instantiation where the representation
  differs (§8.3).
- `traitOf`'s body: the refusals name the entry. `any(X)` over a struct type or a shape is `any` of the
  converted trait.
- The converted trait's persisted table key, in `docs/arch/definition.md` and `formats/`.

Acceptance:
- P22's trait rows hold.
- A field `price: 1` meets `fn get price(self: Self) -> Int`, and `fn cost(self: P) -> 1` meets
  `-> Int`.
- A runtime or golden test has a witness `-> Array<Int>` meet `-> Array<Int?>`, both through a generic
  call and through `any`.
- `any(Point)` holds `Point3` and reads `.x`. `any(Lease)` is an error.
- A shape entry built from `Self`, or an `extends` entry, refuses `any(X)` and names that entry.
- A Definition holding `any(Point)` round-trips through its format.
- The `any({ … })` end-to-end tests are written here, and run after 2a merges.

## Phase 2b — Surface (behaviour, after 2a and 3)

Scope:
- `ista fmt` rewrites (P22 decision 23, decision 32's `struct` drop, trait `x: T` → getter). They come from
  one operand-kind fact per name node (trait, shape or type), from which the formatter also derives the
  any-groupings. The checker's bare-form reading uses the same derivation.
- The type printer writes `struct` only where a condition stands.
- Hover, completion, semantic tokens, outline, rename and the VS Code grammar follow.
- The spec: P22's spec changes (§8.5, §8.6, §8.2, §8.3 and the checklists), the guide and the cheat sheet.

Acceptance:
- **Rewrite property:** for generated conditions, `ista fmt`'s output is met by exactly the subjects its
  input is met by, judged by `meets`. The subjects are declared and anonymous structs, generic struct
  instances, unions, literals, enums, `any(C)` and `Never` (fast-check). Formatting is idempotent.
- The spec examples parse, check and format clean.
- No old spelling remains in `docs/`, as the P22 grep checklist shows.
