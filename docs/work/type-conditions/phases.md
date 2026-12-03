---
description: scope and acceptance criteria of each type-conditions phase (proposal 22) — read before implementing, examining or reviewing a phase
owner: tech-lead
status: draft
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [type-conditions, plan, phases, proposal-22]
---

# Type conditions: phases

P22 = `docs/proposals/22-type-conditions.md`. Evidence paths: `research-raw/`.

## Phase 1 — One model (structural)

Scope, one commit each, in this order:

1. **Rename "shape" out of its old meaning.** Group A of `report-checker.md` §5: the anonymous-struct
   meaning becomes "anonymous" (`shapeType` → `anonymousStructType`, `Fitting.shapeOf` → `anonymousOf`,
   `Fit`/`Conversion`/`MatchKind`/`PatternKind` `'shape'` → `'anonymous'`, …). Also `docs/reuse/`,
   `docs/arch/` (+ class diagrams), the spec and guide (P22 "rename checklist"), the diagnostics' wording,
   and `test/corpus/shapes/`. Groups B (struct literals) and C (unrelated) stay.
2. **One conditions record.** `ConstraintSet`, `AssociatedBounds`, `ParameterBounds`, the record in
   `required-members.ts` and `InferVariable`'s constraints become one record (member union, traits, struct
   constraints, today's bounds only). It is resolved once, by one resolver, from the syntax that exists
   today. Bound presence is read from the record, never from syntax (the 9+ sites of `report-checker.md` §2).
   `StructConstraintModel` is renamed to the shape record now.
3. **One satisfaction check.** `boundWitnesses`, `boundShortfall`, `admitting` and `variableMeets` (and the
   three per-kind "known constraints" dispatches) become one check over the record, with its options
   (reported or silent, skipping open parameters) as parameters of that one check. A changed diagnostic order
   goes in its own commit, with every re-baselined expectation listed.
4. **Trait records apart from syntax.** `Constraint.trait` holds a trait record: requirements, type
   parameters, a name for messages and table keys, a home module or none, and identity. A declared trait
   builds one record, memoized per declaration. A trait with no declaration is now representable; none exists yet.
5. **One stored-field-or-getter witness.** A stored field meets a field requirement as a witness entry.
   `conform`, `instantiationsMet` and lowering's `readMetField` read that entry, instead of each choosing again.

Acceptance:
- Every test passes unchanged, except the expectations a commit-3 order change lists.
- No identifier, kind string, diagnostic or doc line uses "shape" for an anonymous struct type.
- One home each for the conditions record, its resolver, the satisfaction check, the trait record and the
  stored-field witness. `tsm refs` finds none of the replaced names.
- `docs/arch/architecture.md` describes the record, the check and the trait record, which is the 2 ∥ 3
  contract (`contract.md`).

## Phase 2 — Conditions (behaviour)

Scope: P22 Rules 2–8 and everything they need, minus `contract.md`'s phase-3 items:

- **Syntax.** One condition node and one binder node, parsed by one function at every site (P22
  implementation notes). Braces and indented blocks are one node, given their kind by their site (P22 decision
  32). `shape` is a contextual keyword before a declaration name.
- **Checker.** Shapes, inline and declared, met by struct types only, with conversion from a struct type.
  Then `within`, `extends`, `exactly`, `in`, the bare form, joins, the "only `Never`" and wrong-kind errors,
  the hints, `within` bounds in inference (Rule 4), and type match (Rule 7).
- **`ista fmt`** rewrites through a binder fact on each operand's kind (trait, shape or type), keyed by node
  beside `anyGroupings` (`report-syntax-fmt.md` §2). The type printer, hover, completion, semantic tokens,
  outline and rename use the new spellings. VS Code grammar too.
- **Migration** is a `scripts/rewrite` pass plus hand edits (`report-migration.md`), with `exactly` per its
  §4 rule. The two case spellings swap in one pass.
- **Spec.** P22's spec changes outside §8.2/§8.3: new §8.5 and §8.6, the grep checklist, the guide and
  cheat sheet.

Acceptance:
- Each row of P22's "What changes in behaviour" table holds, as a `.test.ista` case grouped by area,
  or as a checker test where it is a diagnostic.
- **Rewrite property:** for generated conditions, `ista fmt`'s output is met by the same subjects as its
  input (fast-check), and formatting is idempotent.
- **Migration:** no old spelling parses (each one gives its error). Every migrated type-match case gives
  the same reductions before and after on the corpus subjects (one test per case). The corpus, golden
  results and spec examples are unchanged in outcome.
- No module named in P22's implementation notes goes over 400 lines (`type-matches.ts` is split).

## Phase 3 — Traits (behaviour)

Scope: P22 Rule 1's trait half. A trait declares `fn get x(self: Self) -> U`; its `x: T` is accepted as
that requirement and `ista fmt` writes the getter. A getter requirement is met by a getter or a `.`-read
field. Every requirement's result is met by inclusion, with per-instantiation conversion where the
representation differs (§8.3). A struct type or a shape converts to a trait record (`contract.md`), and
the entries that don't convert are named in the errors. `any(X)` over a struct type or a shape is `any`
of that trait. The spec gets §8.2, §8.3, and the trait-field sentences in §4.2, §5.4 and §10.2.

Acceptance:
- P22's trait rows of "What changes in behaviour" hold.
- A field `price: 1` meets `fn get price(self: Self) -> Int`.
- A function `fn cost(self: P) -> 1` meets `-> Int`.
- `any(Point)` holds `Point3` and reads `.x`; `any(Lease)` (shared) is an error.
- A shape entry built from `Self`, or an `extends` entry, refuses `any(X)` and names that entry.
- Lowered `any(X)` calls and reads give the same results as through a declared trait with the same getters
  (golden or runtime test).
- `any({ … })` end-to-end tests are written but run only after phase 2 merges (interface split).
