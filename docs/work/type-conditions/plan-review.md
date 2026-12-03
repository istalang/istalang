---
description: cold review of proposal 22 (type conditions) and its plan (plan.md, phases.md, contract.md) against the spec and the code on main — read before revising the plan or forking phase 1
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [type-conditions, review, plan, proposal-22]
---

# Review: proposal 22 and its plan

REVIEW: plan (with proposal)
VERDICT: changes required. The proposal is sound apart from one undecided edge (P1). The plan's
structural phase unifies the records and checks that exist today, not the condition model the
proposal defines, so phase 2 would have to reshape the 2 ∥ 3 contract while phase 3 codes against it.

This is a second opinion. Check each finding against the code before acting on it. The decisions stay
with the tech-lead and the human. Debt items are listed here, not filed in the tracker, because the
brief allows edits to this file only.

Evidence: branch `type-conditions` at `85523db40` (merge base `47a7fc531`). File paths are relative to
`src/compiler/checker/` unless they start with `src/`, `scripts/` or `docs/`. I checked the research
claims I rely on against the code. Some names have drifted since the research ran: `AssociatedBounds`
is now `TypeBounds`, and `impliedConstraints` is now `impliedBounds`
(`constructs/declarations/type-parameters/index.ts:52,68`).

---

## Part 1: the proposal

### Major

**P1. Does `Never` meet a shape? The answer the proposal implies breaks the implication chain.**
*Principle: one rule at every site. The proposal leaves this edge undecided.*
- Evidence: §4.6's "stands for neither `Never` nor a union" is kept "for a parameter whose condition
  is a shape, … which only a struct meets" (P22:320-325). So `Never` does not meet `{ x: Int }`.
- But `within` admits `Never` (P22:320), so `T: Point` admits `Never` and `T extends Point` does not.
- As a result, `within S` (for a struct type `S`) does not imply `extends S`. The implication list
  (P22:285-289) is silent on this. So `fn f<T: Point>(t: T) -> Int: g(t)`, with
  `g<S extends Point>`, is refused, and the only reason is `Never`. A Kotlin, Swift or TypeScript
  developer will not predict that.
- The set view (`within`: inclusion, under which `Never` vacuously stores every field) and the
  capability view (`extends`: "a struct storing them") disagree only at `Never`. The proposal states
  the boundary case by case instead of deriving it.
- Fix: decide it explicitly, one of two ways.
  - (a) `Never` meets every shape (vacuous). §4.6's reduction rule then says "a struct or `Never`",
    and `within S ⇒ extends S` joins the implication chain.
  - (b) Keep the exclusion. Say in Rule 3 that `within S` does not imply `extends S`, and give the
    refusal a hint (`T extends Point`).
- (a) is the smaller rule and keeps the chain whole.

### Minor

**P2. Rule 1's list of type sites names "a type argument of a type", which contradicts
`T: Box<{ x: Int }>`.** *Readability: a rule must read the same everywhere.*
- Evidence: P22:81-85 lists it as a site that assigns a struct type. P22:88-89 makes `{ x: Int }` in
  `T: Box<…>` a shape.
- A type argument is not a site. It inherits its enclosing site's kind, which P22:78-80 already says.
- Fix: drop it from the list. Add one sentence: "a type argument takes its enclosing site's kind".

**P3. The error "a condition only `Never` meets" misses uninhabited types.** *Edge case left undecided.*
- Evidence: P22:168-169. `T: { x: Int } & { x: String }` is met by `struct { x: Never }`, which is a
  type other than `Never`. So the canonical shape conflict raises no error.
- Fix: say "a condition no inhabited type meets", decided by the existing emptiness algebra
  (`types/algebra/emptiness/`).

**P4. Two accepted spellings exist only to be rewritten.** *No double standards: one way per problem.
This is a question, since decision 23 is the human's.*
- Evidence: `case _ extends C:` and `infer K: Int` are parsed only so that `ista fmt` can rewrite
  them (P22:254-264, 585).
- `case _ extends C` does not fall out of the one grammar, because a case has no subject. It is a
  TypeScript habit with its own parser branch.
- An error carrying the same fix-it costs the developer the same and removes a form from parser,
  printer and tests.
- `<T: extends C>` and `T: A and B` are different: they do fall out of the uniform grammar, so
  accepting them costs nothing.

### Nits

- **P5.** The reason for deferring inline traits ("no module, a function requirement could be met only
  from the type's own module", P22:763-766) applies equally to converted traits. The proposal ships
  those with "getters beside the type" (P22:712-714). The remaining reason is identity over
  signatures, so say that.
- **P6.** In Rule 5's example `T: struct { x: Int, y: within Int? }` (P22:404), the keyword says
  nothing: fields of an anonymous struct type already read by inclusion (P22:573), and `ista fmt` would
  delete it. Use `y: exactly Int?` to show what a keyword adds there.

---

## Part 2: the plan

### Major

**M1. Phase 1's "one conditions record" does not fit the proposal's conditions, so the 2 ∥ 3 contract
would be reshaped mid-flight.**
*Principles: contracts carry semantics; step back (these futures are already approved); one shape per
concept; normalize at construction.*
- Evidence:
  - phases.md:24-28 defines the record as per-kind slots: "member union, traits, struct constraints,
    today's bounds only".
  - contract.md:17-18 lets phase 2 add "relation per entry: `within`, `extends`, `exactly`, nested
    shape" to the shape record's entries. That is today's `EntryRule` (`type | meets & ConstraintSet`,
    `types/type/fields/struct-constraint-model.ts:40-42`), grown into a second representation of a
    condition.
- What the slot record cannot hold:
  - Rule 2's `or` (`None or extends Point`), and `|` across kinds (`Status | { id: Int }`).
  - `within`, `exactly`, and the shape-uniqueness rule of a union condition.
  - The fact that an entry is a full condition on `S["x"]` (Rule 5).
- Consequence: phase 2 must restructure the record and every reader written in phase 1, while
  phase 3 codes against the old version.
- Fix: phase 1 defines the final normalized type and fills it only from today's syntax. For example:
  - `Condition = { anyOf: readonly Conjunction[] }`
  - `Conjunction = { member?, within?, exactly?, traits, shapes }`
  - `ShapeEntry = { name | others, condition: Condition }`
- Sort it at construction and give it a key (`type-keys.ts`). That removes:
  - `ConstraintSet`, `TypeBounds`, `ParameterBounds`, `EntryRule`;
  - the special cases in `typesNamedBy`;
  - the two equality modes `equalConstraintBounds` / `sameStructConstraint`
    (`types/parts/struct-constraint.ts:57,72`);
  - the missing memo key for `traitOf` (`report-checker.md` §6: "Missing: a key for `EntryRule`").
- Phase 2 then only adds producers.

**M2. "One satisfaction check" leaves out the second engine, the one that judges entries and
implication.** *Principles: DRY; one home per rule (Rule 3's implication chain).*
- Evidence: phases.md:29-32 names `boundWitnesses`, `boundShortfall`, `admitting` and `variableMeets`.
  It leaves out:
  - the entry and implication engine: `structShortfall`, `ruleShortfall`, `meetsStructModel`,
    `entailed` (`resolution/conformance/shortfalls/index.ts:70-274`) and `rulesImply`
    (`types/traits/fields/common-entry-rules.ts:51`);
  - trait implication: `constraintsImply` and `traitsImply` (`types/traits/constraint-implication.ts:30,56`);
  - "what a body knows" about an opaque type, computed twice and differently, both ignoring shapes:
    emptiness `#boundOf` (`types/algebra/emptiness/emptiness.ts:219`) and `fieldBound`
    (`wiring/program/program-type-rules.ts:278`);
  - `namesOneType`, guarded in three places (`type-parameters/index.ts:342`, `declarations.ts:199`,
    `struct-keys.ts:141`);
  - the fourth path to the same table, `algebraSeams.constraintsOf`
    (`program-type-rules.ts:244`), next to `parameterConstraints`.
- Fix: step 3 owns all of it:
  - one `implies(given, needed)` over `Condition`;
  - entries judged by running the same check on `S["x"]`;
  - one `upperBoundOf(condition)` read by both emptiness and `fieldBound`;
  - the one-type guard inside the resolver.
- Acceptance: `tsm refs` finds none of the names listed above.

**M3. Type match keeps its own matcher, so Rule 7 would grow a third engine for variance and joins.**
*Principles: reduce to existing features; no double standards.*
- Evidence: `resolution/type-matches/type-match-patterns.ts:1-25,155-279`. Matching is exact part by
  part (`matchType`), a repeated variable binds by `sameNormalForm` (`bindVariable` :263), and
  `matchStruct` has its own path.
- Rule 7 now asks for the work inference and fitting already do:
  - variance reading (`pairsFit`, `constraintFits`);
  - a repeated variable that "binds to what all of them give, as §8.1 rule 3 joins" (`BoundStore`);
  - `infer` through trait arguments among declared instantiations (`metInstantiation`,
    `proposedInstantiations`).
- phases.md:56 says only "type match (Rule 7)".
- Fix: a case match relates the pattern to the subject with the `infer` variables as inference
  variables, settles them, and runs the M2 check on each position's condition. `bindVariable`'s
  identity rule and `matchStruct` go.
- This is the riskiest design point, so front-load it as a spike in phase 1. Split `type-matches.ts`
  (480 lines) as a structural commit.

**M4. Phase 2 bundles a structural syntax refactor with the behaviour change and 1,600 migrated
sites.** *Principles: structure and behaviour in separate commits, structural first (B.5);
parallelism.*
- These steps are structural and can be done on today's grammar:
  - one binder node and one condition node;
  - one parse function in place of four hand-built `TypeParameter`s (`report-code.md` §1.2);
  - `RequiredAssociatedType` folded into the binder node;
  - the binder's four `memberOf` walks;
  - the formatter's duplicated ` in U` + `constraintsAfterIs`;
  - `in`/`is`/`memberParameterAlone` ×2.
- The syntax and checker models don't depend on each other.
- Fix: run phase 1 as 1a (checker model) ∥ 1b (syntax model). Phase 2 then holds only the grammar
  change and semantics on a clean base. This directly reduces the plan's own named risk
  (plan.md:31-32).

**M5. The migration has no commit sequence, and "one pass" conflicts with the rewriter.** *Every
acceptance criterion must be falsifiable; keep the suite green between commits.*
- Evidence:
  - The rewriter re-parses every rewritten source with `src/`'s parser and throws if the pass would
    rewrite it again (`scripts/rewrite/engine.ts:7-8,74-77`).
  - A pass that swaps the two case spellings (phases.md:61) cannot be idempotent under one grammar:
    its output `case { … }` is rewritten again.
  - "No old spelling parses" (phases.md:70) means the input cannot be read once the parser switches.
  - "The same reductions before and after" needs a "before" captured on the old semantics. Nothing
    sequences that.
- Fix: state the order.
  1. On the base, record each type-match case's reductions as expectations.
  2. The parser accepts the new spellings beside the old ones, meanings unchanged, and `exactly`
     enters.
  3. Pass A: exact cases and entries become `exactly` (idempotent).
  4. Flip the meanings together with pass B (`case struct {…}` → `case {…}`, `is` → bare).
  5. Remove the old spellings.

**M6. The contract leaves the seam underspecified.** *An unspecified shared contract makes both
partitions invent one and disagree at merge.*
- (a) `traitOf(structTypeOrShape)` (contract.md:19-22) has no signature:
  - its input type (a `Type`? the shape record? both?);
  - its failure shape ("names that entry", the shared or extern struct);
  - its memo key (see M1).
- (b) Rules whose code straddles the seam are assigned to no one:
  - trait arguments by variance and the closest witness (Rule 3; the code is in phase 3's
    `conformance/` and `met-instantiations/`);
  - "a shape implies every trait its conversion meets" (needs `traitOf`);
  - the union-in-a-trait-argument rule, which removes `givenMembers`'s special case (Rule 6;
    `parameter-bounds.ts`);
  - `any(X & Y)` over shapes and struct types.
- (c) Ownership is by concept ("condition side", "witness side") for what phase 1 makes one module.
  Unless phase 1 splits that module into files along the seam, both phases edit the same file.
- (d) The persisted table key of a converted trait is not settled. Trait keys are `qualifiedNameOf`
  a declaration and are persisted (`src/compiler/lowering/tables/keys/names.ts:1-17,95`). A
  converted trait has no declaration, so this is a Definition format change
  (`docs/arch/definition.md`, `formats/`).
- Fix:
  - contract.md gives TypeScript signatures, assigns each straddling rule to a phase, and assigns
    the check's files to an owner;
  - phase 1 delivers those signatures;
  - phase 3's scope and acceptance gain the key and a round trip of a Definition holding `any(Point)`.

### Minor

**m1. `within` already names something else in the code.** *Principle: one representation per
meaning; no punning.*
- Evidence: `TypeParameterType.within` and `VariableType.within` mean the member or key range, which
  is the `in` relation (`types/type/index.ts:313-336,388-400`).
- Phase 2 introduces the `within` relation beside them.
- Fix: in phase 1 step 1, rename these fields as well (`memberOf`, or `keyRange`).

**m2. The code's vocabulary differs from the spec's.**
- The code says `Constraint`, `ConstraintSet` and bounds. §8.5 fixes "condition", "subject",
  "operand", "part", "member" and "entry".
- Only `StructConstraintModel` is renamed (phases.md:28).
- Fix: name the record, the check and the trait bound (`Constraint` → `TraitBound`) in §8.5's words,
  in phase 1. That avoids renaming them a second time later.

**m3. The formatter fact "beside `anyGroupings`" is a second producer of the same per-name fact.**
*Principles: DRY; no double standards.*
- Evidence:
  - `anyGroupingOf` already asks, per name, whether it names a trait. The checker shares it
    (`resolve-type.ts:356`, `report-syntax-fmt.md` §2).
  - phases.md:57-58 adds a second fact, "operand kind".
  - `formatTree(tree, anyGroupings)` and `formatCheckedModule(tree, () => FormattingFacts)` already
    disagree (`src/formatter/format.ts:210,257`).
- Fix:
  - one operand-kind fact (trait, shape or type per name node), from which the formatter derives the
    any-groupings;
  - the checker's bare-form reading reads the same derivation;
  - `formatTree` takes `FormattingFacts`.

**m4. Condition text lives in three places.**
- Evidence: `constraintText` (`types/text/type-text.ts:286`), `structConstraintText` /
  `constraintSetText` (`types/parts/struct-constraint.ts:113,129`), and hover
  (`src/editor/.../hover/index.ts:184`). There are also two `ruleText`s with different output
  (`struct-constraint.ts:121`, `shortfalls/index.ts:227`).
- phases.md:58 says only "use the new spellings".
- Fix: phase 1 makes one printer for `Condition`, and phase 2 changes its spelling once.

**m5. One check with "options as parameters" keeps the mode flags.** *Principles: probes do not
mutate; split behaviour-selecting booleans (E).*
- Evidence: phases.md:30-31. Today the checks return five kinds of output (`report-checker.md` §2).
- Fix: the check returns one pure verdict: holds, fails with a shortfall, or pending, plus the
  witnesses. Callers report or project from it. "Reported or silent" stops being a parameter.

**m6. Phase 1's acceptance criteria contradict each other and one can't be checked mechanically.**
- "Every test passes unchanged" (phases.md:40) conflicts with step 1's change to diagnostic wording
  (:22).
- "No identifier uses 'shape'…" (:41) needs judgment, because group C (`anyShape`, `shapedTake`, …)
  stays.
- Fix: list the expectations the rename re-baselines. Give the acceptance as a `rg` command with the
  group C allow-list.

**m7. Phase 3's tests never exercise a result conversion.**
- Evidence: decision 30 adds per-instantiation conversion of results. Today that conversion exists
  for `any` members only (`report-checker.md` §1.4). `-> 1` meeting `-> Int` (phases.md:87) changes
  no representation.
- Fix: add a runtime or golden test where a witness `-> Array<Int>` meets `-> Array<Int?>` through a
  generic call and through `any`.

**m8. The rewrite property has no oracle.**
- "Met by the same subjects" (phases.md:68) needs a stated universe of subjects (declared and
  anonymous structs, unions, `Never`, literals) and the phase 1 check as the judge.
- Fix: state both, or the property is not falsifiable.

**m9. Phase 2 is still the size of phases 1 and 3 together.**
- Splitting "if its report shows sprawl" (plan.md:31) happens after the cost is paid.
- Fix: with M4 moved out, cut phase 2 now:
  - 2a: grammar flip, semantics and migration, which must land together (M5);
  - 2b: `ista fmt` rewrites, editor features and spec.
- 2b and phase 3 can run in parallel after 2a.

### Nits

- **n1.** The rename target `'anonymous'` alone (`Fit 'anonymous'`, `anonymousOf`) is ambiguous next
  to anonymous functions. Use `anonymousStruct` (phases.md:20-21).
- **n2.** plan.md names `AssociatedBounds` and base `239596e83`. The code has `TypeBounds`, and the
  merge base is now `47a7fc531`.
- **n3.** `docs/arch/architecture.md` already calls `parameter-bounds.ts` "the one place" for judging
  bounds, which isn't true today. Phase 1's doc update should fix that sentence, not just add new
  ones.

### Debt (not blocking; for the tracker)

- `docs/reuse/` has no line for `scripts/rewrite`'s engine or its pass contract
  (`report-migration.md` §6). Phase 2 relies on both.
- The rewriter's file set misses `test/cyclic-programs.ts` and `examples/FormBuilder/*.md`
  (`report-migration.md` §6). Phase 2's migration needs them.

---

## Root causes

1. **The plan unifies from the bottom up.** It merges the four records and four checks that exist
   (the research reports' own grouping) instead of modelling the proposal's condition algebra
   (`and`/`or` over relations, entries as conditions) and making today's code produce it. That one
   choice causes:
   - the slot-shaped record (M1);
   - the half-sized "one check" (M2);
   - type match left beside it (M3);
   - mode flags in place of a verdict (m5).
2. **"Satisfaction" was scoped to the top-level entry points.** The entry engine, the implication
   engine, the bound-of-opaque computations and type-match binding are satisfaction too. The research
   inventoried them but did not count them, so the plan didn't either.
3. **The migration is treated as a work item, not as the critical path.** The grammar flip, the
   meaning swap and the rewriter's idempotence check fix phase 2's commit order. The plan does not
   derive that order (M5), and so phase 2 can't be cut cleanly (m9).
4. **The proposal mixes a set model (`within`) with a capability model (`extends`/shapes) and states
   their boundary case by case.** `Never` and unions sit on that boundary. Deriving the boundary from
   one definition (P1) would also settle the implication chain that M2 implements.
