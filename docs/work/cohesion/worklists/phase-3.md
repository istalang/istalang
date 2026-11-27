---
description: "cohesion 2 work list for phase 3 — checker: root, wiring/, contexts/, surface/, lookup/, desugaring/, constructs/ (and diagnostics/ size); read when executing that phase"
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [cohesion, worklist]
---

# Phase 3: checker, the rest

## Scope

- Rows of `scan-p0` whose home is `src/compiler/checker/` (root), `wiring/**`, `contexts/`, `surface/`, `lookup/**`, `desugaring/`, `constructs/**`: **92 rows** (numbered R1–R92 below, in scan order). Crowded: 8 folders. Wide: 14 files. Source: [research-raw/checker-a.md](../research-raw/checker-a.md); [decisions.md](../decisions.md) overrides it.
- Runs after phase 2 ([phase-2.md](phase-2.md)). `C=src/compiler/checker`. Paths are **post-phase-2**; where phase 2 moves a file, today's path is given with "(p2 Sn)".
- Coverage: FIX 26 rows · ENCODE here 36 rows (unit 35, root 1) · covered by phase 1 entries 22 rows (21 ENCODE + FIX 4.1) · covered by phase 2 units 8 rows. Crowded: FIX 7, ENCODE 1. Wide: FIX 12, FIX+ENCODE 2.
- **Proof (dry run).** The whole list was replayed on a copy of today's tree (phase 2's S7 `reach.ts` move simulated; other phase-2 moves don't touch these files). Results: `tsc -p tsconfig.json` and `tsconfig.declarations.json` green; `depcruise src` clean (with the edits below); `biome ci` clean on all 432 changed files; knip clean; `tsm cycles --runtime` empty (as on main). Scan with this list's flags: under these homes no row is left but syntax/binder/program rows (phase 1 E-entries) and `questions.ts#holdsOneValue` (phase 2 E23); no misplaced unit; no crowded folder or wide file in scope. Every row the moves re-home elsewhere is a syntax/binder row phase 1 covers, or phase 2's E23. Phase 2's units (E1–E27, at today's paths) still pass after these moves.
- Conventions: [README.md](README.md) §Conventions. After each batch: `tsc`, `depcruise src`, `tsm cycles --runtime`, `tsm mentions --moved docs AGENTS.md src tsm.json`, then hand-fix the rows left.

## ENCODE

Kinds and keys as in tsm.json. "Rows" = R-numbers cleared (see §Row map).

| # | Kind | Entry (post-phase-3 path) | Rows | Reason (tsm.json comment) |
|---|---|---|---|---|
| N1 | root (not added: dead, the moves clear R31) | `$C/constructs/declarations/module-checks.ts` | R31 | A module's check: every item's check, then each module-wide rule (clashes, witness overlaps, expansion, noted constraints, lifetimes). |
| N2 | unit | `$C/resolution/applying/implicit.ts` | R10, R66 | Implicit calls: one rule for the calls the language makes for a construct, and their records. |
| N3 | unit | `$C/resolution/calls/resolve/index.ts` | R15 | Overload resolution's entry: written calls, value calls and constructs resolve through it. |
| N4 | unit | `$C/rules/disposal` | R19, R55 | Disposal (§9.4): dispose, must-use and `drop`, one feature folder. |
| N5 | unit | `$C/constructs/declarations/functions/signatures.ts` | R23 | A function's signature as written: one rule for declared functions, lambdas and local fns. |
| N6 | unit (narrowed, see Executed) | `$C/constructs/patterns` | R24, R53, R54, R64, R65 (and A2's equality.ts) | Patterns: one walk for every pattern, its targets, matching and exhaustiveness. |
| N7 | unit | `$C/types/parts/struct-constraint.ts` | R32, R35 | A struct constraint's parts and how two compare, in one home. |
| N8 | unit | `$C/types/written/resolve-type.ts` | R34, R86 | Resolving a written type: the type-node table, every pass reads it. |
| N9 | unit | `$C/resolution/choosing/members/keyed-indexes.ts` (p2 S21; today `choosing/keyed-indexes.ts`) | R40, R48, R77 | Keyed indexes (§10.2): one rule for reads, calls and tools. |
| N10 | unit | `$C/resolution/choosing/members/member-meaning.ts` (p2 S21) | R41, R78 | What a member access means: one rule for checking and tools. |
| N11 | unit | `$C/resolution/choosing/members/receivers.ts` (p2 S21) | R49 | Which receivers a method takes as `self`. |
| N12 | unit | `$C/constructs/expressions/structs/variants.ts` | R47 | Variant values: by name, qualified, or called, one construct. |
| N13 | unit | `$C/constructs/closures/own-calls.ts` | R52 | A function's own calls (§6.4): declared by its nest, read by `select`. |
| N14 | unit | `$C/constructs/expressions/access/optionals.ts` | R56 | Optional chains and `??`: the one test for none. |
| N15 | unit (not added: dead, R57 clears without it) | `$C/constructs/expressions/literals` | R57 | Literals, one construct folder; the operators read a literal's type through it. |
| N16 | unit | `$C/constructs/loops/field-passes.ts` | R59 | A field loop's passes, read by loops and struct comprehensions. |
| N17 | unit | `$C/constructs/expressions/structs/literal-sources.ts` | R61 | Where a struct literal's fields come from, and its records. |
| N18 | unit | `$C/constructs/expressions/structs/struct-comprehensions.ts` | R62 | Struct comprehensions, one construct; literal fields read its parts. |
| N19 | unit (not added: dead, R63 clears without it) | `$C/types/traits/fields/field-types.ts` | R63 | A struct's field types and keys. |
| N20 | unit | `$C/types/traits/fields/field-reads.ts` | R80 | Already added by phase 2 (S27c): do not add again. |
| N21 | unit | `$C/types/type/value-guarantees.ts` | R81 | Already added by phase 2 (S27c): do not add again. |
| N22 | unit | `$C/types/written/keys/field-visibility.ts` (p2 S19b; today `types/written/field-visibility.ts`) | R85 | Field visibility (§13.1): one rule for names and keys. |
| N23 | unit | `$C/rules/flow/build/index.ts` | R87 | Building a body's flow: its entry and the sources it reads. |
| N24 | unit | `src/compiler/binder/function-names.ts` | R2 | NamedFunction operations: the binder's, read by the checker and tools. |
| N25 | unit | `$C/constructs/expressions/operators/operator-calls.ts` (after A10) | R68 | Operator calls: one resolution for expressions and compound assignments. |
| N26 | unit | `$C/constructs/declarations/expansion` (after A6) | keeps A6's rows clear | Expansion (§8.1): endless instantiation, one feature folder. |
| N27 | unit | `$C/constructs/agreement` (after A3) | keeps A3's rows clear | Producers agreeing on a type, and the placeholders an open agreement settles. |
| N28 | unit | `$C/constructs/narrowing` (after A4) | keeps A4's row clear | Narrowing (proposal 19): facts carried forward, for expressions and statements. |
| N29 | unit | `$C/constructs/expressions/access/function-values` (after B2) | keeps B2's rows clear | A function named as a value: its candidates, choice and check. |
| N30 | unit | `$C/types/written/written-literals.ts` | new row (after A12: `isWrittenLiteralOrNone` home → constructs/) | Literals as written types, read by every phase that types a literal. |
| N31 | unit | `$C/constructs/expressions/access/member-access.ts` | new row (after B1: `callClash` → calls/) | Member access: one construct; a callee read through it shares its clash rule. |
| N32 | unit | `$C/constructs/expressions/collections/collections.ts` | new row (after B1: `spreadArgumentType` → calls/) | Collection literals and spreads; call arguments read a spread's type here. |
| N33 | unit | `$C/surface/calls/call-sites.ts` (after F1) | new row (`isCalling` → resolve/) | Where a call stands: the nodes it resolves at, what names a function. |
| N34 | unit | `$C/surface/calls/call-requirements.ts` (after F1) | new row (`witnessCallsOf` → contexts/) | A call's requirements and the witness calls meeting them. |
| N35 | unit | `$C/surface/body/sugars.ts` (after F2) | new row (`childrenRunning` → rules/) | A body's sugars as checked and the core each stands for. |
| N36 | contract | `$C/surface/calls/call-bindings.ts`, `$C/surface/declared/checked-layout.ts`, `$C/surface/patterns/checked-tests.ts`, `$C/surface/patterns/checked-steps.ts`, `$C/surface/flow/flow-graph.ts`, `$C/surface/declared/literal-forms.ts`, `$C/surface/fields/checked-keys.ts` (one entry each) | wide splits F1–F7; depcruise needs them (lowering, alias-rewrites, editor import them) | The checker's surface: models later phases read (checkerSurface derives from these). |
| N37 | max-entries-for | `src/compiler/checker/diagnostics=11` | crowded diagnostics | One catalog split by code block; every part's one user is index.ts. |
| N38 | max-exports-for | `$C/surface/flow/flow-ir.ts=13` (after F5) | wide flow-ir | The flow IR's node vocabulary: its ids, values, operations, blocks and function. |
| N39 | max-exports-for | `$C/constructs/patterns/exhaustiveness/shape-forms.ts=12` (after G3) | wide shape-forms | The Shape union, its variants and their constructors. |
| N40 | remove | phase 2's `max-entries-for rules=16` (E32) | — | rules/ ends at 10 entries after A3/A4/A6/A7 (phase 2 C5). |

Existing tsm.json entries `contexts/**` (covers goals, narrowing-facts, body/, passes/) and the per-file surface contracts (tsm rewrites their paths in F8) stay.

Covered elsewhere (no entry here): phase 1 E5 (R6, R22, R37), E16 (R71), E17 (R21), E18 (R4), E24 (R60), E27 (R3), E49 (R7), E53 (R70), E54 (R5, R83), E57 (R36), E60 (R73), E61 (R8, R72), E69 (R9), E72 (R74), E74 (R1, R82), E79 (R92), FIX 4.1 (R75); phase 2 E2 (R14), E3 (R27), E6 (R76), E9 (R79), E10 (R26), E12 (R50), E15 (R84), E25 (R45). Phase 2 C6: not re-encoded here.

Re-homed by this phase, still covered: `positions.ts#diagnosticIn` → program/ (N1; phase 1 E68), `encloses`, `precedes` (E69), `tailNodeOf`, `droppedName`, `passedParts` (E60), `functionsOf` (E57), `synthesizedVariable` (E72), `CallingBinary/UnaryOperator` (E17), `holdsOneValue` → constructs/patterns/ (phase 2 E23).

## FIX

Batches are commits. Step ids are labels; run in order.

### A. Engines and call rules up to their users (decisions.md: engines move up; ruling on narrowing)

| Step | Operation(s) | Clears | Notes, checks |
|---|---|---|---|
| A1 | `.dependency-cruiser.mjs` `checkerLayers`: insert `'constructs/agreement'` after `'rules'`; insert `'constructs/narrowing'` after `'constructs/patterns'`; `'desugaring'` → `'constructs/desugaring'`. Same commit as A2–A12. | layer for new folders | Dry run: depcruise clean. Order rules < agreement < patterns < narrowing (narrowing reads `enumOf`, A5) < loops… Agreement and narrowing import only types/, contexts/, surface/, diagnostics/. |
| A2 | `tsm move $C/resolution/calls/equality.ts $C/resolution/calls/equality.test.ts $C/constructs/patterns/` | R11 | Users: patterns/walk/kinds/comparisons, expressions/operators/decided-conditions (above patterns). Imports ≤ resolution/calls. Covered by N6. |
| A3 | `tsm move $C/rules/agreement.ts $C/rules/open-agreement.ts $C/rules/placeholders.ts $C/rules/open-agreement.test.ts $C/rules/numeric-agreement.test.ts $C/constructs/agreement/` | R18, R20, R51, R69 | + N27. placeholders travels: its users are open-agreement, structs, assignment-destinations (+roots). Nothing in rules/ imports the three. |
| A4 | `tsm move $C/rules/narrowing $C/constructs/narrowing` | R44 | + N28. Users: control, match, decided-conditions, statements, wiring. Hand-edit the `contexts/narrowing.ts` banner ("The operations and the state are constructs/narrowing/"). |
| A5 | `tsm move $C/types/algebra/constructors-of.ts $C/constructs/patterns/exhaustiveness/constructors-of.ts` (phase 2 leaves it at the algebra root) | prevents a new misplaced unit | After A4 all its users are constructs/patterns (3) and constructs/narrowing (1). Banner: "What exhaustiveness splits a type into". algebra/patterns/ keeps coverage, samples. |
| A6 | `tsm move $C/rules/expansion $C/constructs/declarations/expansion` | R30, R33, R38 | + N26. External users: aliases/index, layout/index, module-checks (N1), program-checker (root). `rules/reach.ts` (p2 S7) stays the layer below it (ruling). |
| A7 | `tsm move-symbol $C/rules/getters.ts CalledRead,readGetter,readKeyed $C/constructs/expressions/access/getter-reads.ts --banner '/** Reading a getter or a keyed member (§10.2): the read resolved as the method call it is. */'`; `tsm move $C/rules/keyed-reads.test.ts $C/constructs/expressions/access/`; `tsm move $C/rules/getters.ts $C/rules/getters.test.ts $C/constructs/declarations/functions/` | R43; rules/ 11→10 | Private `selfOf`, `readByCall` travel. checkGetter's only user is declarations.ts (root): the getter declaration rule sits with function declarations. Hand-split getters.ts's banner (declaration half stays, read half → getter-reads.ts). functions/ = 10 entries. |
| A8 | `tsm move $C/resolution/calls/stopped-operations.ts $C/constructs/expressions/stopped-operations.ts` | R16 | Users: expressions ×12, statements/assignments. Imports contexts, type/. |
| A9 | `tsm move $C/resolution/calls/inside-optional.ts $C/constructs/expressions/access/inside-optional.ts` | R12 | Users: access/*, calls, literals/tuples, value-calls. |
| A10 | `tsm move $C/resolution/calls/operators.ts $C/constructs/expressions/operators/operator-calls.ts` | R13, R58 | Users: operators/operators, statements/assignments. |
| A11 | `tsm move $C/resolution/calls/distinct-places.ts $C/constructs/statements/distinct-places.ts` | R67 | Only user assignments.ts. Imports resolution/calls/places (phase 2 E2). |
| A12 | `tsm move $C/desugaring $C/constructs/desugaring` | crowded `checker/` 11→10 | constructs/ = agreement, closures, declarations, desugaring, expressions, loops, narrowing, patterns, statements (9). Carries `constantTextOf` (phase 1 4.1). Adds N30's row. |
| A13 | tsm.json: N1, N40 | R31 | — |

### B. Expressions and closures regroup

| Step | Operation(s) | Clears | Notes |
|---|---|---|---|
| B1 | `tsm move $C/constructs/expressions/{calls.ts,calls.test.ts,call-arguments.ts,callee-reads.ts,method-receivers.ts} $C/constructs/closures/{value-calls.ts,callable-structs.ts,callable-structs.test.ts} $C/constructs/expressions/calls/` | R39; crowded closures, expressions | callable-structs' only user is value-calls. Adds N31, N32 rows (callClash, spreadArgumentType). expressions/ = access, calls, collections, control, literals, operators, structs, expressions.ts, postponed.ts, stopped-operations.ts (10). |
| B2 | `tsm move $C/constructs/closures/function-values.ts $C/constructs/closures/function-values.test.ts $C/resolution/choosing/named-functions.ts $C/resolution/choosing/named-candidates.ts $C/constructs/expressions/access/function-values/` | R17, R25, R42, R46; crowded closures | + N29. All users are constructs/expressions (names, member-access, variants, calls, postponed root). named-functions is 475 wc, biome passes. closures/ = 9. |
| B3 | `tsm move $C/constructs/declarations/type-parameters.ts $C/constructs/declarations/type-parameters/index.ts`; `tsm move $C/constructs/declarations/type-parameters.test.ts $C/constructs/declarations/type-parameters/type-parameters.test.ts`; `tsm move $C/resolution/type-matches/implied-constraints.ts $C/resolution/type-matches/reduction-requirements.ts $C/constructs/declarations/type-parameters/` | R28, R29 | Only importer: type-parameters.ts. declarations/ = 10. resolution/type-matches keeps type-matches, type-match-patterns. |

### C. Entry tables beside their rules (decisions.md, D4)

| Step | Operation | Clears | Notes |
|---|---|---|---|
| C1 | `tsm move $C/wiring/program/program-disposals.ts $C/rules/disposal/disposal-entries.ts` | R88 | Imports check.ts, contexts/context, rules/disposal, types/*: legal from rules/. |
| C2 | `tsm move $C/wiring/program/program-kinds.ts $C/types/properties/kind-entries.ts` | R89, R90 | Imports marks, parts, properties, contexts/context (not the body contract). qualifiers.ts then has its one user beside it. |
| C3 | `tsm move $C/wiring/program/program-resolved-types.ts $C/types/written/resolved-type-entries.ts` | R91 | written/ root after p2 S19b + this = 10. |
| C4 | `tsm move $C/wiring/program/program-sendability.ts $C/types/traits/derived/sendability-entries.ts` | (double standard, no row) | Phase 2 C4. |

wiring/program/ keeps program-checker, program-type-rules, program-parametricity (roots), program-inputs, standard-names, value-producers.

### D. wiring/body (crowded 13 → 8)

| Step | Operation | Notes |
|---|---|---|
| D1 | `tsm move $C/wiring/body/{body-scopes,body-locals,constraint-scope,open-locals,conflicting-uses,scope-protocol}.ts $C/wiring/body/{constraint-scope.test,open-locals.test,open-locals.test-kit,settled-records.test,scope-protocol.test}.ts $C/wiring/body/scopes/` | A closed cluster entered through body-scopes. Root: body-checker/, body-kinds, body-records, facts/, reported-fits, scopes/, written-field-names, written-types. |
| D2 | `tsm move $C/wiring/body/facts/record-settling.ts $C/wiring/body/facts/settling.ts` | Cleanup: the contract `contexts/.../record-settling.ts` and its implementation shared a name. |

### E. contexts (crowded 12 → 8; wide body-context 15, context 13, narrowing 16)

| Step | Operation | Clears |
|---|---|---|
| E1 | `tsm move-symbol $C/contexts/body-context.ts CallRecord,DecisionRecord,ImplicitRecord,CollectionRecord,ValueCallRecord,IterationRecord,FieldReadRecord,PatternRecord,LabelRecord $C/contexts/unit-records.ts --banner '/** What each unit of a checked body records: the records its facts answer with (BodyContext’s tables). */'` | wide body-context (15→6) |
| E2 | `tsm move-symbol $C/contexts/context.ts TraitGoal,StructGoal,RootGoals $C/contexts/goals.ts --banner '/** Conformance’s root goals: what the program’s checker asks a trait or a struct constraint to meet. */'` | wide context (13→10). conformance.ts (biome 400) only swaps its import line: checked. |
| E3 | `tsm move-symbol $C/contexts/narrowing.ts PathStep,ValuePath,Variants,Known,Facts,Outcomes,NotedTest,Evidence,PartProof,BoundPart $C/contexts/narrowing-facts.ts --banner '/** Narrowing’s facts (proposal 19): what the tests known to hold prove of the values they test. */'` | wide narrowing (16→6; facts 10). Private `Proof` travels. |
| E4 | `tsm move $C/contexts/{body-context,unit-records,record-settling,scopes,locals,function-frames}.ts $C/contexts/body/`; `tsm move $C/contexts/{passes,pass-views,holding-body}.ts $C/contexts/passes/`; `.dependency-cruiser.mjs`: `bodyContract = '^src/compiler/checker/contexts/body/(body-context\|scopes\|locals)\\.ts$'` | crowded contexts. Root: context, goals, narrowing, narrowing-facts, synthesized, use-site, body/, passes/. |

### F. surface (crowded 20 → 7; six wide files)

| Step | Operation | Clears |
|---|---|---|
| F1 | From `$C/surface/resolved-call.ts`, `tsm move-symbol` in this order: `Binding,PartialBinding,RestItem,PassedItem,argumentsInOrder,passedOf,argumentsOf,parameterOfArgument,parameterOfWrittenArgument,passesAll` → `call-bindings.ts`; `RequirementOrigin,ConstraintRequirement,MembersRequirement,witnessCallsOf` → `call-requirements.ts`; `ValueCallMade,MadeCall,callsMadeWith,functionCallsWithin,instantiatingTypesOf` → `call-walks.ts`; `ResolvedSite,isCalling,FunctionNaming,ImplicitRole` → `call-sites.ts` (each `--banner`) | wide resolved-call (30→7: ResolvedCall, CallCandidate, callCandidate, writtenFunctionOf, FunctionCall, RequirementCall, Witnesses; WrittenAs stays private). Keep `RequirementCall` (a ResolvedCall variant) and `Witnesses` here: moving Witnesses adds an import line to conformance.ts (biome 400, phase 2 cleanup). |
| F2 | `checked-body.ts`: `SugarKind,Sugar,CoreExpression,isSugar,checkedChildrenOf,childrenRunning` → `sugars.ts`; `Iteration,IterationForm,FieldPass,CollectionForm` → `checked-iteration.ts` | 19→9 |
| F3 | `checked-pattern.ts`: `PartStep,StructStep,FieldStep,TargetStep,ArrayStep,ArraySite` → `checked-steps.ts`; `PatternTest,TypeTest,neverTest,cantMatch` → `checked-tests.ts` | 17→7 |
| F4 | `checked-field.ts`: `KeySource,LiteralKey,distinctFields,nameableField` → `checked-keys.ts` | 14→10 |
| F5 | `flow-ir.ts`: `transientsOf,successorsOf,valuesReadBy` → `flow-graph.ts` (+N38) | 16→13 |
| F6 | `constant-form.ts`: `literalForm,literalTypeForm,numericType,numericForm,unitForm` → `literal-forms.ts` | 11→6 |
| F7 | `$C/check.ts`: `LaidOutField,VariantMember,MetField` → `$C/surface/checked-layout.ts` | check.ts 13→10 |
| F8 | `tsm move --batch`: `body/` ← checked-body, sugars, checked-iteration, checked-function, chosen-names, propagation, checked-fit, equality-fit; `patterns/` ← checked-pattern, checked-steps, checked-tests; `fields/` ← checked-field, checked-keys, struct-items, named-variants; `calls/` ← resolved-call (+test), call-bindings, call-requirements, call-walks, call-sites, witness-closing (+test), wait-calls; `flow/` ← flow-ir, flow-graph; `declared/` ← constant-form (+test), literal-forms, json-form, host-externs, checked-layout, checked-annotation. Root: denotation.ts. | crowded surface. tsm rewrites tsm.json's contract paths (checked in the dry run). |
| F9 | tsm.json: N33–N36 | depcruise `checker-internals-imported` passes only with N36. |

### G. patterns (crowded walk 13 → 6; wide parts, takes, shapes, shape-forms)

| Step | Operation | Clears |
|---|---|---|
| G1 | `tsm move-symbol $P/walk/parts.ts elementParts,structParts,structFieldStep,fieldPart $P/walk/element-parts.ts --banner …` (`P=$C/constructs/patterns`) | parts 12→8 |
| G2 | `tsm move-symbol $P/walk/takes.ts rowsOf,rowOf,surelyOf $P/walk/rows.ts --banner …`; un-export `ByHead` (no outside user) | takes 12→8 (rows→takes is type-only) |
| G3 | `tsm move-symbol $P/exhaustiveness/shapes.ts structKey,tupleKey $P/exhaustiveness/shape-keys.ts --banner …`; `tsm move-symbol $P/exhaustiveness/shape-forms.ts ConstructorKey,NamedKey,LiteralKey,lengthKey,sameConstructorKey,ConstructorOf,Signature $P/exhaustiveness/shape-keys.ts`; `tsm move-symbol $P/exhaustiveness/shape-forms.ts preparedRows $P/exhaustiveness/prepared-rows.ts --banner …` then move `const reaching` above `covering`/`outsideSpace` by hand (TS2448) and `biome format` | shapes 11→9; shape-forms 19→12 (`ArrayShape` becomes exported: prepared-rows reads it) + N39. A merge into exhaustiveness.ts would make it 436 wc: rejected. |
| G4 | `tsm move --batch`: `walk/taking/` ← taking, takes (+test), parts, covers, element-parts, rows; `walk/outcomes/` ← pattern-tests, proofs, refusals; `walk/selecting/` ← selections, members, named-members | crowded walk. Root: index, pattern-kinds, kinds/, taking/, outcomes/, selecting/. Directions: outcomes → taking; selecting → taking, outcomes; taking → none (covers sits in taking/ for that). |

### H. Encoding

tsm.json in the batch that makes each entry true: N2–N24, N37 with A; N25–N28, N30 with A; N29, N31, N32 with B; N33–N36, N38 with F; N39 with G. Each with its reason comment. Then the scan: under these homes only phase-1-covered rows until phase 1's entries exist.

### Docs (hand edits beyond tsm's rewriting)

- `docs/arch/architecture.md`: checker tree (contexts/ body/ passes/; surface/ sub-folders; rules/ loses agreement, narrowing/, getters, expansion/; constructs/ gains agreement/, narrowing/, desugaring/, declarations/expansion/ and type-parameters/, expressions/calls/ and access/function-values/, patterns/walk/ sub-folders; wiring/body/scopes/); the Layers bullet (§ "Inside the checker, folders are layers too": `constructs` (`agreement`, `patterns`, `narrowing`, `loops`, …, `desugaring`), drop the separate `desugaring`; body contract paths `contexts/body/…`).
- `docs/reuse/`: symbol rows `tsm mentions --moved` left in the dry run: calls-and-resolution.md l.17, 27, 41, 61, 62 (call-bindings, getter-reads, call-sites, call-walks); syntax-and-trees.md l.47, 72 (sugars); types-and-fitting.md l.135, 137 (checked-steps, flow-graph); values-and-equality.md l.29 (literal-forms). Pre-existing stale rows are not this phase's.
- Banners: getters.ts / getter-reads.ts (A7), contexts/narrowing.ts (A4), constructors-of.ts (A5, "the algebra's" wording if any), placeholders.ts ("of what several producers agree on (open-agreement.ts)": still true).

## Crowded / wide

All in FIX above: checker/ (A12), contexts (E4), surface (F8), wiring/body (D1), constructs/closures (B1, B2), constructs/expressions (B1), patterns/walk (G4); diagnostics → N37. Wide: resolved-call (F1), checked-body (F2), checked-pattern (F3), checked-field (F4), constant-form (F6), check.ts (F7), body-context (E1), context (E2), contexts/narrowing (E3), walk/parts (G1), walk/takes (G2), shapes (G3), flow-ir (F5 + N38), shape-forms (G3 + N39).

Side effects on phase-2 folders (checked): rules/ 16→10 (N40); types/algebra/patterns/ 3→2; types/properties 5→6; types/written root 9→10; types/traits/derived 3→4; resolution/choosing root 6→4 (+3 folders).

## Row map

R1–R9 (home `checker/`): R1 VariantNaming, R3 AliasDeclaration, R4 isComparison, R5 numbers, R6 defaultValuesOf, R7 readings, R8 wholeBindingName, R9 encloses → phase 1; R2 uniqueFunctions → N24.
R10–R22 (`constructs/`): R10 N2 · R11 A2 · R12 A9 · R13 A10 · R14 p2 E2 · R15 N3 · R16 A8 · R17 B2 · R18 A3 · R19 N4 · R20 A3 · R21, R22 phase 1.
R23–R26 (`closures/`): R23 N5 · R24 N6 · R25 B2 · R26 p2 E10.
R27–R32 (`declarations/`): R27 p2 E3 · R28, R29 B3 · R30 A6 · R31 N1 · R32 N7.
R33–R38: R33 A6 · R34 N8 · R35 N7 · R36, R37 phase 1 · R38 A6.
R39–R45 (`expressions/`): R39 B1 · R40 N9 · R41 N10 · R42 B2 · R43 A7 · R44 A4 · R45 p2 E25.
R46–R49 (`access/`): R46 B2 · R47 N12 · R48 N9 · R49 N11.
R50–R51: R50 p2 E12 · R51 A3. R52–R55 (`control/`): R52 N13 · R53, R54 N6 · R55 N4.
R56–R58 (`operators/`): R56 N14 · R57 N15 · R58 A10. R59–R60: R59 N16 · R60 phase 1. R61 N17 · R62 N18 · R63 N19 · R64, R65 N6 · R66 N2.
R67–R72 (`statements/`): R67 A11 · R68 N25 · R69 A3 · R70–R72 phase 1.
R73–R75: R73, R74 phase 1 · R75 phase 1 FIX 4.1. R76–R81 (`lookup/`): R76 p2 E6 · R77 N9 · R78 N10 · R79 p2 E9 · R80 N20 · R81 N21. R82, R83 phase 1. R84 p2 E15.
R85 N22 · R86 N8 · R87 N23 · R88 C1 · R89, R90 C2 · R91 C3 · R92 phase 1 E79.

## Superseded (rows of checker-a.md)

| Report row | Now | By |
|---|---|---|
| D1 (1F/U): per-export `--keep` / contract fallback | `unit` N2–N24 (and phase 2's E2, E3, E6, E9, E10, E12, E15, E25) | decisions.md D2 (`--unit` shipped) |
| §5 contract globs `checker/*.ts`, `surface/**`, `syntax/**`, `binder/entities.ts`, `program/program.ts` | per-file contracts (tsm.json today; N36); syntax/binder/program per phase 1 | ruling: contracts per file |
| D2 equality "→ cs/patterns, or keep" | A2 | ruling: engines move up |
| D2 agreement + open-agreement → `cs/closures/agreement/` | `constructs/agreement/` (own layer) with placeholders.ts | ruling: common folder of the users; placeholders' users are the same family |
| D2 rules/narrowing → `cs/expressions/narrowing/` | `constructs/narrowing/` (own layer) | ruling |
| D2 getters SPLIT, check stays in rules/ | reads → access/getter-reads.ts; check → declarations/functions/getters.ts | rules/ crowding: lets phase 2's E32 go |
| D3 `max-exports-for contexts/narrowing.ts=16` | split E3 | brief: max-exports only for one vocabulary |
| D4 file names kept-kinds.ts, disposal-entries.ts, resolved-types.ts, sendability-entries.ts | `*-entries.ts` for all four; sendability-entries in traits/derived/ | one naming; phase 2 C4 |
| §1 rows R (wiring roots), lookup 1F "layering working" | roots already in tsm.json (phase 0); lookup rows → units | phase 0; D2 |
| §1 R30/R31 not in report (new since phase 0 roots) | N1 root module-checks; A6 | reconciliation |
| §1 templates.ts "C, flag to syntax researcher" | phase 1 FIX 4.1 | phase 1 |
| §2 wiring/body: reported-fits, written-field-names → body-checker/ | stay at wiring/body root | moving written-field-names re-homes `bodyRecords` to body-checker/ (new row); the folder is 8 without it |
| §2 contexts: record-settling in passes/ | contexts/body/ | it settles a body's records (proposal 21 Rule 3) |
| §2 surface `program/` group, checked-annotation in body/ | `declared/` group, checked-annotation in it | "program" collides with compiler/program; annotations are declared |
| §2 surface `calls/` holds reach | reach.ts → rules/reach.ts | ruling (phase 2 S7, C3) |
| §2 walk `outcomes/` holds covers | covers in taking/ | taking ↔ outcomes would import each other |
| §3 resolved-call: Witnesses and RequirementCall → call-requirements | stay in resolved-call; new call-sites.ts | conformance.ts line cap; RequirementCall is a ResolvedCall variant (WrittenAs stays private) |
| §3 shape-forms: preparedRows → exhaustiveness.ts; OrShape un-exported | prepared-rows.ts; OrShape stays; N39 =12 | merge would be 436 wc; the union's variants stay exported |
| §3 contexts/narrowing D3 | E3 split | brief |
| §4 un-export OrShape, ParameterBounds | OrShape: no (vocabulary). ParameterBounds: phase 2's file | — |

## Conflicts

| # | Subject | checker-a / this list | Other | Recommendation |
|---|---|---|---|---|
| K1 | named-functions.ts, named-candidates.ts | MOVE → constructs/expressions/access/function-values/ (B2) | checker-b.md §2: choosing root / choosing/candidates/ | This list: as a unit the file's users are all constructs/expressions, so it is still misplaced. Phase 2 S21 already leaves both at the choosing root. |
| K2 | rules/agreement.ts, open-agreement.ts | constructs/agreement/ (A3) | checker-b.md §2: `rules/agreement/` sub-folder | Ruling (common folder). Phase 2 already dropped the sub-folder. |
| K3 | rules/ size entry | remove (N40), rules/ = 10 | phase 2 E32 `rules=16` | Remove in A13 (phase 2 C5 asks phase 3 to lower it). |
| K4 | types/algebra constructors-of.ts | → constructs/patterns/exhaustiveness/ (A5) | checker-b.md §2 / phase 2 S20: `algebra/patterns/` | Ruled: phase 2 leaves it at the algebra root, and A5 moves it from there. Without A5, A4 makes it a misplaced unit. |
| K5 | rules/getters.ts checkGetter | → declarations/functions/getters.ts (A7) | checker-b.md §2, report: stays in rules/ | Move: only declarations.ts (root) uses it; rules/ then needs no size exception. |
| K6 | value-walk `heldTypes` | covered by phase 2 E15 | checker-b.md §1: MOVE into reach.ts | Phase 2 C1 already keeps it (E15). |
| K7 | `rules/lifetimes/lifetimes.ts` Lifetimes (phase 2 C7, open) | stays; N1 root module-checks.ts clears R31 | — | Root: module-checks runs every module-wide rule; moving lifetimes/ (40 files) into declarations/ would follow one type import. N1 re-homes `positions.ts#diagnosticIn` to program/, which phase 1 E68 covers. |
| K8 | `literals/templates.ts` constantTextOf | phase 1 FIX 4.1 → checker/desugaring/templates.ts | compiler.md: C-syn | Phase 1's move; A12 carries the file to constructs/desugaring/. |
| K9 | written/ root after p2 S19b | +resolved-type-entries.ts (C3) → 10 | phase 2 S19b root count 9 | No action; at the limit. |

## Cleanup

| Step | Operation | Kind |
|---|---|---|
| I1 | Un-export `PassedItem` (call-bindings), `CheckedSubject` (patterns/matching.ts), `OperatorCall` (operator-calls.ts) | unused exports (dry run: tsc, declaration emit, knip, biome green) |
| G2 | Un-export `ByHead` | unused export (needed for width) |
| D2 | facts/record-settling.ts → facts/settling.ts | name clash with the contract |
| — | Lines: named-functions 475, program-checker 430, walk/index 429, resolve-type 418, facts/index 408 (wc) all pass biome; body-context shrinks (E1). No merge here creates a file over the cap (G3 avoids one). | check |
| — | New type-only cycles: surface/calls/{resolved-call, call-requirements, call-walks, call-bindings}, surface/patterns/{checked-pattern, checked-tests}. No runtime cycle. | check |

## Executed differently (phase 3)

- **Base:** replayed onto main `89a940115` (phases 0, 1, 2, 4, 5 merged). Scan there: 61 misplaced, 8 crowded, 14 wide; after this phase: no violations.
- **N24 not added:** `binder/function-names.ts` is already a contract (phase 1), which clears R2.
- **G3:** no hand move of `const reaching` was needed; tsm's move-symbol now places code above its first module-load reader.
- **Banners split by hand:** `getters.ts`/`getter-reads.ts` (A7), `contexts/narrowing.ts`/`narrowing-facts.ts` (E3).
- **Stale comments fixed in files this phase touched:** `body-context.ts` (indented values are `constructs/desugaring/`), `checked-annotation.ts` (`rules/annotations/`), the corpus comment of `invalid-keyed-members.ista` (`keyed-reads.test.ts`), the reuse rows of `checkDistinctPlaces` and `CheckedBody.propagationOf`, and architecture's surface paragraph, which still listed `reach.ts` (phase 2 moved it to `rules/reach.ts`).
- **Docs:** each batch's commit carries its architecture.md and docs/reuse edits.
- **Review round 1 (encoding):** every unit this phase adds was removed alone and the scan re-run; each one left is needed. N1, N15 and N19 were dead and are not added. N6's folder unit `constructs/patterns` hid five misplacements the walk regroup made, so it is replaced by units on `constructs/patterns/exhaustiveness` (folder), `matching.ts` and `walk/outcomes/pattern-tests.ts`; a unit on `equality.ts` proved dead too.
- **Review round 1 (walk):** walk's sub-folders now import one way, taking ← outcomes ← kinds ← selecting. `ItemTaking` moves to `taking/taking.ts`, the braced-variant refusal (`refusedBraces`) to `kinds/variant-calls.ts` beside the rest of that misspelling's rule, `partWithin` to `selecting/members.ts`, `downcasts.ts` to `selecting/`. `kinds/ranges.ts` is a unit: the tests a range asks and whether a value lies inside it read its bounds one way, for the walk and for member selection.
- **Surface contracts:** the seven new ones sit in tsm.json's surface block, after `wait-calls.ts`.

## To file

- None behaviour-level from this scope. (algebra.test.ts and laws.test.ts import constructs/patterns/exhaustiveness/constructors-of.ts after A5: tests may cross layers; no action.)
