---
description: Checker cohesion triage (wiring/, checker root, contexts/, surface/, lookup/, desugaring/, constructs/**, diagnostics/) of the 2be83dce4 scan — per-hit verdicts, root/contract encoding, folder groupings, wide-file splits; read before planning the checker phases of the second cohesion pass or writing tsm.json
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [cohesion, checker, tsm, triage, refactor]
probed_commit: 2be83dce4
---

# Checker cohesion triage, part A

## Brief

WHY THIS RESEARCH EXISTS
We are planning a second cohesion reorganization of the istalang repo (/Users/arash/Projects/istalang, main at 2be83dce4), plus a `tsm.json` that encodes the triage so `tsm cohesion --check` can run inside `npm run verify` and fail the build on any new violation. That means every hit in the scan must end as either FIXED (moved/merged/split/regrouped) or ENCODED (a `--root`, `--contract` or `--max-entries-for` entry in tsm.json with a stated reason). The tech-lead will turn your findings into phases; implementers will read your report verbatim, so give evidence (paths, symbol names, user lists), not vibes.

INPUTS
- The scan: docs/work/cohesion/report.txt (run with --exclude for *.test.ts, *.test-kit.ts, *.sweep.ts, *.sweep.test.ts; --root src/cli/cli.ts and src/editor/lsp/server.ts; whole project). Sections: misplaced exports (grouped by the "home" folder holding all users), crowded folders (>10 entries), wide files (>10 exports). No long files.
- The previous reorganization and its triage: docs/work/done/cohesion/README.md (triage kinds, what remained) and docs/work/done/cohesion/plan.md §1 (hits that stay, by kind) and folders-plan.md. Reuse that triage vocabulary; don't re-litigate decisions recorded there unless the code changed.
- docs/arch/architecture.md (Layers, Phase contracts, Seams, Registries — it's large; read by section with `rg -n '^#+ '`), AGENTS.md, .dependency-cruiser.mjs (layer allow-list; a move must not break it or create a cycle).
- Read ~/.claude/skills/clean-dev/SKILL.md first: cohesion by feature, DRY, no double standards, SRP drive your verdicts.
- Use the `tsm` CLI (ts-refactor skill: ~/.claude/skills/ts-refactor/SKILL.md) for queries: `tsm refs`, `tsm importers`, `tsm imports`, `tsm block`, `tsm docs`, `tsm callers`. Batch questions; each call loads the project (seconds). Do NOT rerun a whole-project `tsm cohesion` (100 s); the saved report is the input. You may run `tsm cycles` once if needed.

TOOL FLAGS AVAILABLE FOR ENCODING (tsm cohesion)
--root <glob> (composition roots: their imports don't decide a home), --contract <glob> (shared-contract files: their exports are never misplaced), --max-entries-for '<folder glob>=<n>', --max-loose-files(-for), --exclude. There is NO per-file override for --max-exports (wide files must be split, or we must raise the global limit, or ask the tsm maintainer for a `--max-exports-for`; say which per file).

YOUR SCOPE
Misplaced-export homes under src/compiler/checker/wiring/, src/compiler/checker/ (root), checker/contexts/, checker/surface/, checker/lookup/, checker/desugaring/, checker/constructs/ (all its sub-folders). Crowded folders and wide files located under those same folders, and under checker/diagnostics/. Key question: how many wiring/ hits vanish with --root on the wiring coordinators, and which are real misplacements.

WHAT TO PRODUCE, per hit in scope
1. Misplaced exports (each declaring-file line under a home): verdict, one of
   - MOVE <file or symbols> → <path> (say whole file vs symbols; name any private helpers that must travel; check the move keeps .dependency-cruiser layers and creates no cycle);
   - MERGE into <file> / SPLIT <file> into <files> when a move alone leaves a split concern;
   - ENCODE root:<glob> (the users are a coordinator/registry/entry; name it), contract:<glob> (a consumer-agnostic contract/vocabulary), with one-line reason;
   - KEEP-AS-IS is not allowed unless it is covered by an ENCODE entry — the build check fails otherwise. If a hit is a "one function of a cohesive module" / "engine used by one construct" / "lowest layer serving all users" keep, say which ENCODE makes it pass, or propose a restructure that makes it pass, or flag it as NEEDS-DECISION with the options.
2. Crowded folders in scope: a concrete sub-folder grouping (folder names, which entries go where, by feature/construct), or an exception max-entries-for with reason.
3. Wide files in scope: a concrete split (new file names, which exports each gets, why each answers one reason to change), or why it is a vocabulary/contract that should be exempt (and how).
4. Cleanup found in passing (no dedicated hunt): DRY violations, two ways to do one thing, dead exports, misleading names, banners that lie. Evidence only.
5. Proposed tsm.json entries for your scope (exact globs).
6. Risks: cycles, depcruise rules that need edits, files >400 lines after a merge (AGENTS.md cap), docs/reuse/*.md lines that a move would make stale.

CONSTRAINTS
- Read-only on the repo except your one output file. No code edits, no git operations.
- Output file: /Users/arash/Projects/istalang/docs/work/cohesion/research-raw/checker-a.md . Start it with YAML front-matter (description: what it covers and when to read it; owner: tech-lead; status: active; applies_to: istalang; last_verified/last_updated: 2026-11-27; tags; probed_commit: 2be83dce4), then a "## Brief" section containing this brief verbatim, then your report. Group by home folder, tables preferred, terse.
- Reply to me with a ≤15-line summary: counts by verdict, the NEEDS-DECISION items, and the biggest structural proposals.

## Method

- Users: an import graph of `src/**/*.ts` (tests, test-kits, sweeps, benches left out, as the scan does), per export and per file. Root/contract/unit effects simulated the way `tsm cohesion` computes homes (`~/.claude/skills/ts-refactor/src/quality/cohesion.ts`: root files drop out of `consumers`; an export with no consumers left is never misplaced; a `--contract` file's exports are never misplaced). tsm counts a real reference inside the declaring file as a consumer (why `checkNamedMark` is absent from the scan); none of the hits below has one.
- Moves were checked against `.dependency-cruiser.mjs` (`checkerLayers`, `checkerContracts`, `bodyContract`, `checkerSurface`). A move never changes the import graph, so it cannot create a file cycle. Only merges and splits can, and those are flagged. Moving a file up to the layer of its lowest user is always layer-legal when nothing below that layer imports it. Each such move below lists the importers that were checked.
- `ck/` = `src/compiler/checker/`, `cs/` = `ck/constructs/`.

Verdict codes:

| Code | Meaning | What makes the build pass |
| --- | --- | --- |
| **R** | users are coordinators or registries | `--root` (§5) |
| **C** | consumer-agnostic contract or vocabulary | `--contract` (§5) |
| **M** | real misplacement | the move or split given |
| **1F** | one function of a cohesive module (plan.md §1) | **D1** |
| **U** | feature over use site (README triage) | **D1** (`--unit`) |
| **E** | an engine filed lower than every user, so the file as a whole is misplaced | **D2** |

## Answer to the key question: wiring/

89 misplaced exports have homes under `wiring/` (body 15, body-checker 27, facts 3, program 44).

| Roots | Vanish | Remain |
| --- | --- | --- |
| `program-checker.ts` + `body-checker/index.ts` | 40 | 49 |
| + `program-type-rules.ts`, `body-checker/*.ts` (diagnose, narrowing, roots: BodyChecker split for the 400 cap), `facts/recorded-body.ts` (`BodyUnits`: a registry naming every unit's records) | 71 | 18 |
| + `program-parametricity.ts` (composes testing + parametricity) — **recommended set** | **73** | **16** |
| every `wiring/program/*.ts` | 83 | 6 |
| all of `wiring/` | 89 | 0 (it would hide the 6 real 1F hits and the scopes engine: don't) |

The 16 that remain under the recommended set:
- **9 are real (double standard):** `program-disposals.ts`, `program-kinds.ts` and `program-resolved-types.ts` are single-feature entry tables filed in `wiring/`. Their peers sit beside their rules and ProgramChecker composes them: `rules/boundary/json-forms.ts` JsonForms, `constructs/declarations/*` (Aliases, Layouts, …), `rules/lifetimes/externs.ts`, `rules/expansion/functions.ts`. The verdict is **M** (D4).
- 1 contract (`program/program.ts` mayNamePrivate) and 1 surface contract (`surface/denotation.ts` listedFacts).
- 5 are **1F**: formDecidedBy, checkFieldName, resolveInPass, flowsOf, substituteKept. `substituteKept` is literally plan.md §1's example.

Rooting every `wiring/program/*.ts` instead (D4 option A) makes the 9 vanish without moves. That matches the README's recorded "Wired by a coordinator" kind, but it keeps the double standard.

## 1. Misplaced exports, by home

Rows are declaring files with the symbols the scan lists. "users" are non-test importers, roots included, marked ⓡ.

### `ck/` (checker root), 13 lines

| Declaring file | Symbols | V | Note |
| --- | --- | --- | --- |
| binder/entities.ts | VariantNaming | C | binder contract (plan.md §1) |
| binder/function-names.ts | uniqueFunctions | C | Bindings' NamedFunction vocabulary; its other exports serve the checker, editor and binder/link |
| syntax/declarations/index.ts | AliasDeclaration | C | syntax |
| syntax/expressions/comparisons.ts | isComparison | C | |
| syntax/expressions/literals/numbers.ts | signedNumberOf, defaultFloat, sameNumberSource | C | |
| syntax/expressions/parameters.ts | defaultValuesOf | C | |
| syntax/expressions/readings.ts | callTypeArguments, endsInShortForm, endsInTrailingLambda | C | |
| syntax/statements/targets.ts | wholeBindingName | C | |
| syntax/tree/positions.ts | encloses | C | plan.md "Adjacent findings": a second `encloses` in text/span.ts, still unchecked |
| foundation/language/decimal.ts | decimalKey | C | |
| foundation/language/well-known/implicit-calls.ts | iterateFunction, disposeFunction | C | |
| foundation/structures/reachable.ts | edgesReachedFrom | C | |
| foundation/structures/strongly-connected.ts | cyclicEdges | C | |

### `cs/` (constructs root), 14 lines

| Declaring file | Symbols | Users | V | Verdict |
| --- | --- | --- | --- | --- |
| resolution/applying/implicit.ts | implicitOperatorCall | expressions/operators/operators, patterns/walk/kinds/comparisons | 1F | the ImplicitCalls unit; the file also serves resolution/calls/collection-functions |
| resolution/calls/equality.ts | equalityOf | operators/decided-conditions, walk/kinds/comparisons | E | D2: MOVE → `cs/patterns/equality.ts` (the lowest user layer), or keep. The prior keep reason ("rules uses it") no longer holds: rules has no user |
| resolution/calls/inside-optional.ts | insideOptional | closures/value-calls, access/{dereference,indexing,member-access}, calls, literals/tuples | M | whole file → `cs/expressions/access/inside-optional.ts`. Its only lower user, value-calls, moves to expressions too (below). Not merged into optionals.ts, to rule out a cycle with member-access |
| resolution/calls/operators.ts | resolveOperator | operators/operators, statements/assignments | M | whole file → `cs/expressions/operators/operator-calls.ts` (statements may import expressions). Afterward `binaryApplied` stays a 1F hit (assignments only) |
| resolution/calls/places.ts | checkChangedPlace | call-arguments, statements/assignments | 1F | the file serves resolution/calls/{distinct-places,resolve} |
| resolution/calls/resolve/index.ts | WrittenCall | closures/callable-structs, value-calls, expressions/calls | 1F | the overload-resolution entry |
| resolution/calls/stopped-operations.ts | stoppedOperation | value-calls, access/*, calls, control/{await,match,propagate}, tuples, operators, statements/assignments | M | whole file (3 exports, all used only by constructs) → `cs/expressions/stopped-operations.ts` |
| resolution/choosing/named-functions.ts | functionsAccepted | closures/function-values, structs/variants | M | whole file → `cs/expressions/access/function-values/` (group below). It is **476 L**, so split it there |
| rules/disposal/must-use.ts | checkDiscarded, checkExplicitDiscard | select, walk/index, assignments, statements ⓡ | U | D1: `--unit ck/rules/disposal` (the folder's users span rules/lifetimes, so its home is `ck/`) |
| rules/open-agreement.ts | openAgreement | closures/returns, collections/joining-literals, control/branches | E | D2: MOVE with rules/agreement.ts → `cs/closures/agreement/`, or keep |
| types/type/function-types.ts | packRestSlot | nested-functions, value-calls, declarations/functions/signatures | 1F | type model (surface) |
| types/written/named-types.ts | nominalEntityOf, chooseVariant, fieldlessStructOf | variants, walk/kinds/named-variants, function-values, access/names, signatures | 1F | surface model |
| syntax/expressions/operators.ts | isImplicitOperator | | C | |
| syntax/expressions/parameters.ts | parameterSite | | C | |

### `cs/closures/`, 3 lines

| Declaring file | Symbols | V | Verdict |
| --- | --- | --- | --- |
| cs/declarations/functions/signatures.ts | wholeWrittenTypeOf | 1F | the signature rule; also used by declarations/functions |
| resolution/choosing/named-functions.ts | chosenValue | M | resolved by the function-values group move (its only user moves with it) |
| types/traits/sendability.ts | capturedSend | 1F | the sendability fold; 9 exports, users across rules, resolution, wiring |

### `cs/declarations/`, 12 lines

| Declaring file | Symbols | V | Verdict |
| --- | --- | --- | --- |
| resolution/conformance/parameter-bounds.ts | givenMembers | 1F | the file serves conformance, choosing |
| resolution/type-matches/implied-constraints.ts | impliedConstraints | M | whole file → `cs/declarations/type-parameters/` (new folder: type-parameters.ts, implied-constraints.ts, reduction-requirements.ts). Only importer: type-parameters.ts |
| resolution/type-matches/reduction-requirements.ts | failureDiagnostic, ReductionRequirements | M | same; only importer type-parameters.ts |
| rules/boundary/host-boundary.ts | checkHostBoundary | R | declarations.ts ⓡ |
| rules/disposal/disposal.ts | checkDisposeDeclaration | R | |
| rules/getters.ts | checkGetter | R | (but see D2 for the file) |
| rules/kinds/data-kinds.ts | checkDataKinds, checkConstantKinds, checkDeclaredKinds | R | |
| rules/kinds/signature-kinds.ts | checkSignatureKind | R | |
| rules/lifetimes/externs.ts | checkKeeps | R | |
| rules/testing.ts | checkSuite | R | |
| types/parts/struct-constraint.ts | sameStructConstraint | 1F | |
| types/traits/struct-keys.ts | namesMemberParameter | R | |

R reason: `declarations.ts` is the checker-declarations handler table (architecture.md, Registries) and runs each declaration rule.

### `cs/declarations/{aliases,functions,layout}/`, 7 lines

| Home | Declaring file | Symbols | V | Verdict |
| --- | --- | --- | --- | --- |
| aliases | rules/expansion/type-matches.ts | TypeMatchExpansion | M+U | MOVE the whole `rules/expansion/` → `cs/declarations/expansion/`. Its external importers are only aliases/index, layout/index, module-checks and program-checker ⓡ, and nothing in rules/ imports it. Then `--unit cs/declarations/expansion` (each file has a different single user, so neither per-export nor per-file granularity passes) |
| aliases | types/written/resolve-type.ts | resolveClosing | 1F | the type-node registry. The file is **419 L** |
| functions | types/parts/struct-constraint.ts | equalConstraintBounds | 1F | |
| functions | types/written/named-types.ts | declaredOwnerOf | 1F | |
| functions | syntax/declarations/field-defaults.ts | takesArgumentsInOrder | C | |
| functions | syntax/expressions/parameters.ts | writesType | C | |
| layout | rules/expansion/types.ts | TypeExpansion | M+U | as aliases above |

### `cs/expressions/`, 10 lines

| Declaring file | Symbols | V | Verdict |
| --- | --- | --- | --- |
| cs/closures/function-values.ts | checkAppliedFunction, namedFunctionsAccepted | M | whole file → `cs/expressions/access/function-values/function-values.ts`. Importers: access/{names,member-access}, postponed ⓡ, expressions ⓡ, structs/variants; none in closures |
| cs/closures/lambdas.ts | lambdaAccepts, writtenInputs, checkLambda | R | postponed.ts ⓡ, expressions.ts ⓡ. Lambdas stay a closures construct |
| cs/closures/value-calls.ts | valueParameterTypes, checkValueCall | M | whole file → `cs/expressions/calls/value-calls.ts`, with closures/callable-structs.ts (only user: value-calls). Only importer: calls.ts |
| resolution/choosing/keyed-indexes.ts | candidatesOf | 1F | the file serves choosing/member-meaning and lookup |
| resolution/choosing/named-candidates.ts | namedCandidates | M | whole file → `access/function-values/` (users: named-functions, calls) |
| resolution/choosing/named-functions.ts | openedValue | R/M | postponed ⓡ; the file moves anyway |
| rules/getters.ts | readGetter, readKeyed | E | D2: SPLIT. CalledRead, readGetter, readKeyed → `cs/expressions/access/getter-reads.ts`; checkGetter stays (declarations.ts ⓡ is its only user). declarations is below expressions, so the whole file cannot move up |
| rules/narrowing/index.ts | decidedBy | E | D2: the whole `rules/narrowing/` has only constructs users (control, match, decided-conditions, statements/loops) and wiring ⓡ |
| types/fitting/expected.ts | takingUnfolded, expectedNominal | R / 1F | takingUnfolded: postponed ⓡ. expectedNominal: 1F (surface model) |
| types/traits/struct-keys.ts | keyOwnerOfValue | 1F | |

R reason for `postponed.ts`: it dispatches the postponed expression kinds (Lambda, Identifier, MemberAccess, TypeApplication, `[]`/`[:]`, struct comprehension) to their constructs. It is the second table over expression kinds (expressions.ts banner).

### `cs/expressions/*` sub-homes, 18 lines

| Home | Declaring file | Symbols | V | Verdict |
| --- | --- | --- | --- | --- |
| access | cs/expressions/structs/variants.ts | variantNameAccepts, qualifiedVariantAccepts, checkVariantValue | 1F | Per file, its home is `cs/expressions` (calls, postponed, structs too). README's "move to expressions root" would not fix the per-export hit |
| access | resolution/choosing/keyed-indexes.ts | readsByIndex | 1F | |
| access | resolution/choosing/receivers.ts | takesAsSelf | 1F | |
| collections | resolution/conformance/default-witness.ts | resolveDefault | 1F | defaultWitness: rules/boundary/json-forms |
| collections | rules/agreement.ts | producedWidened | 1F/E | 1F as a file (roots.ts ⓡ). Goes with D2 open-agreement |
| control | cs/closures/own-calls.ts | ownCallerOf | 1F | declareOwnCall: nested-functions |
| control | cs/patterns/exhaustiveness/remaining.ts | remainingOf, variantsLeft | U | D1: `--unit cs/patterns` (exhaustiveness is also used by walk/) |
| control | cs/patterns/matching.ts | checkPattern | U | plan.md §1 "engine used by one construct" (checkPattern named); same unit |
| control | types/type/well-known.ts | resolvedThrough | 1F | |
| literals | types/fitting/expected.ts | expectedTuple | 1F | |
| operators | cs/expressions/access/optionals.ts | checkNullish | 1F | |
| operators | resolution/calls/operators.ts | unaryApplied | M | moves (above) |
| structs | cs/loops/field-passes.ts | visitedType | 1F | |
| structs | syntax/declarations/index.ts | isDeclaredStruct | C | |
| structs/literal-fields | cs/expressions/structs/literal-sources.ts | sourcesOf | 1F | |
| structs/literal-fields | cs/expressions/structs/struct-comprehensions.ts | checkComprehended, fitComprehended, comprehendedGiven | 1F | |

### `cs/patterns/*`, 6 lines

| Home | Declaring file | Symbols | V | Verdict |
| --- | --- | --- | --- | --- |
| exhaustiveness | types/algebra/index.ts | sampleOf | 1F | algebra surface |
| walk | surface/checked-pattern.ts | neverTest | C | surface |
| walk/kinds | cs/patterns/exhaustiveness/shapes.ts | literalShape | 1F/U | |
| walk/kinds | cs/patterns/walk/pattern-tests.ts | ruledOutLeaf | 1F/U | |
| walk/kinds | resolution/applying/implicit.ts | preludeCall | 1F | |
| walk/kinds | foundation/language/well-known/implicit-calls.ts | arrayPatternFunctions | C | |

### `cs/statements/`, 8 lines

| Declaring file | Symbols | V | Verdict |
| --- | --- | --- | --- |
| cs/closures/nested-functions.ts | checkLocalFunction | R | statements.ts ⓡ (statement handler table) |
| resolution/calls/distinct-places.ts | checkDistinctPlaces | M | whole file → `cs/statements/distinct-places.ts`. Only importer: assignments.ts |
| resolution/calls/operators.ts | binaryApplied | M→1F | moves to expressions/operators (above); then a 1F hit |
| rules/disposal/must-use.ts | checkDrop | R | statements.ts ⓡ |
| rules/placeholders.ts | shapePlaceholder | 1F | |
| syntax/expressions/literals/indented-values.ts | freshStructItems | C | |
| syntax/expressions/operators.ts | compoundOperator | C | |
| syntax/statements/targets.ts | isUnnamedTarget | C | |

### `ck/contexts/`, `ck/desugaring/`, `ck/lookup/**`, `ck/surface/`, 16 lines

| Home | Declaring file | Symbols | V |
| --- | --- | --- | --- |
| contexts | surface/resolved-call.ts | witnessCallsOf | C |
| contexts | syntax/statements/readings.ts | passedParts | C |
| desugaring | binder/entities.ts | synthesizedVariable | C |
| desugaring | contexts/synthesized.ts | synthesized, bound | C (contexts are checker contracts; Origin/originOf serve resolution and rules) |
| desugaring | syntax/expressions/literals/templates.ts | constantTextOf | C (a whole syntax file only desugaring reads: flag to the syntax researcher) |
| desugaring | foundation/language/well-known/implicit-calls.ts | templateFunctions, panicFunction | C |
| lookup | resolution/choosing/candidates.ts | staticCandidatesThrough | 1F |
| lookup | resolution/choosing/keyed-indexes.ts | keyedReadType | 1F |
| lookup | resolution/choosing/member-meaning.ts | everyMember | 1F |
| lookup | types/traits/data-kind.ts | isSimpleKindBound | 1F |
| lookup | types/traits/fields/field-reads.ts | fieldMembersOf | 1F |
| lookup | types/type/value-guarantees.ts | readsThroughConstraints | 1F |
| lookup/denotations | binder/entities.ts | boundVariantEntity | C |
| lookup/denotations | syntax/expressions/literals/numbers.ts | exactDecimalText | C |
| surface | types/properties/value-walk.ts | heldTypes | 1F |
| surface | foundation/language/decimal.ts | sameDecimal | C |

lookup is the top layer and reads every layer under it. Its 1F hits are the layering working.

### `ck/wiring/body/`, 15 lines

| Declaring file | Symbols | V | Verdict |
| --- | --- | --- | --- |
| 12 record units: closures/functions FunctionScopes, closures/value-calls ValueCalls, access/member-access FieldReads, access/optionals OptionalChains, collections/collections CollectionForms, structs/literal-sources StructLiterals, patterns/matching CheckedPatterns, statements/loops LabelTargets, desugaring/index Desugarings, resolution/applying/implicit ImplicitCalls, resolution/calls/call-records CallRecords, rules/flow/flow-decisions FlowDecisions | | R | body-checker/index ⓡ + facts/recorded-body ⓡ (`BodyUnits` registry) |
| types/type/computed-types.ts | formDecidedBy | 1F | user: constraint-scope.ts |
| types/written/field-visibility.ts | checkFieldName | 1F | the field-visibility rule; checkKeyName also serves types/written/key-types |
| types/written/resolve-type.ts | resolveInPass | 1F | |

### `ck/wiring/body/body-checker/`, 23 lines: all R

The users are body-checker/{index,diagnose,narrowing,roots}.ts ⓡ. That covers the construct units (implicitParameterUse, rootScope, inferLambda, defaultsBody, expressionHandlers, postponed/postponedAdmits/memberBuilt, Iterations, checkBlock/statementHandlers, initializedType/VariableScope, keyBinding, freshPartOf, BodyNarrowing, storedFieldName), the diagnose rules (noteFunctionUses, checkDisposeUses, checkDropped, checkTestingCalls) and the wiring-internal parts (ownScopeOf, BodyScopes, settlingBy, unitsRecorded, reportedFit, writtenFieldNames). The last two files still MOVE into body-checker/ for crowding (§2).

### `ck/wiring/body/facts/`, 3 lines

| Declaring file | Symbols | V |
| --- | --- | --- |
| rules/flow/build/index.ts | flowsOf | 1F (FlowSource/FlowRoot serve declarations, body-checker) |
| surface/denotation.ts | listedFacts | C (`listedFacts`/`joinedFacts` are const vocab tables that define `JoinedBody`'s type) |
| types/parts/substitution.ts | substituteKept | 1F (plan.md §1's own example) |

### `ck/wiring/program/`, 37 lines

| Declaring file(s) | Symbols | V | Verdict |
| --- | --- | --- | --- |
| cs/declarations/{aliases/index, constants, context-constants, functions/functions, functions/parameters, functions/statics, layout/index, module-checks}; lookup/lookup; resolution/conformance/{conformance, root-goals, trait-objects}; rules/{boundary/json-forms, lifetimes/externs, narrowing/loop-turns}; types/traits/{any-types, data-kind}; types/written/literal-key; contexts/synthesized withSynthesizedNames; wiring/body/body-checker/index BodyChecker | units ProgramChecker composes | R | program-checker ⓡ |
| resolution/conformance/met-instantiations/index, trait-objects membership, resolution/type-matches/type-matches, types/algebra/questions, types/traits/{associated-types, constraint-implication, fields/mapped-fields, member-bounds}, types/variance/variance, foundation/structures/stack withEmptied | | R | program-type-rules ⓡ (composes TypeRules; ProgramChecker's part, 398 L) |
| rules/parametricity/opaque-parameters, rules/testing mockedFunctionsQuery | | R | program-parametricity ⓡ (composes two features) |
| rules/disposal/disposal.ts | disposalOf, disposeKindsOf, disposeCandidates | M (D4) | MOVE `wiring/program/program-disposals.ts` → `rules/disposal/disposal-entries.ts` (its imports: check.ts, contexts/context.ts, types/parts, types/type: all legal from rules/) |
| types/properties/value-kinds.ts; types/properties/qualifiers.ts (whole file) | declaredKindsOf, heldKindsOf, walkedKindsOf; qualifierParameterOf | M (D4) | MOVE `program-kinds.ts` → `types/properties/kept-kinds.ts` (imports marks < parts < properties and contexts/context.ts; value-kinds.ts already imports context.ts) |
| types/marks/function-kinds.ts | functionKindOf | 1F | still a hit after the move (marks < properties). function-kinds.ts is surface |
| types/written/resolve-type.ts | resolveTypeNode | M (D4) | MOVE `program-resolved-types.ts` → `types/written/resolved-types.ts` |
| program/program.ts | mayNamePrivate | C | the Program phase contract (§13.1 visibility) |

Also MOVE `program-sendability.ts` → `types/traits/sendability-entries.ts`. It is not a hit, but it is the same shape as the three moves above.

## Verdict counts (183 declaring-file lines)

| V | Lines | Of them |
| --- | --- | --- |
| R | 78 | wiring homes 66, the registry roots (declarations, statements, expressions, postponed) 12 |
| C | 34 | syntax 18, foundation 7, binder 4, checker contexts/surface 4, program 1 |
| M | 19 | 14 files or folders to move or split; 4 of them program-* (D4) |
| 1F | 45 | D1 |
| U | 3 | D1 |
| E | 4 | D2 (equality, open-agreement, getters reads, narrowing) |

Counts are per row; a row with a mixed verdict (R/M, M+U, 1F/U) is counted once, by its first code.

## NEEDS-DECISION

**D1. How "one function of a cohesive module" (1F, 44 lines) and "feature over use site" (U) pass `--check`.** tsm has no encoding for either, and `--contract` would be a lie.
- (a) A tsm feature, `--unit <glob>`: a matching file or folder is judged as one module, so its home is the deepest folder holding every user outside it. `--unit 'src/**/*.ts'` turns on per-file granularity everywhere. Simulated: every 1F row passes per file. Cost: it loses the Q42-type signal (a cohesive-looking file whose one export belongs elsewhere).
- (b) A tsm per-export allow-list (`--keep 'path#name'`), one entry and reason each: about 44 entries here, and brittle under renames.
- (c) **Recommended:** `--unit` only for named feature folders (`ck/rules/disposal`, `cs/patterns`, `cs/declarations/expansion`), plus (b) for the 1F rows. This keeps per-export precision.

**D2. Engines filed below all their users (the file as a whole is misplaced; plan.md §7.1 says "gather each feature at the highest layer all its users allow").**
- `resolution/calls/equality.ts` → `cs/patterns/equality.ts`, or keep it as call resolution.
- `rules/agreement.ts` + `rules/open-agreement.ts` → `cs/closures/agreement/` (users: closures/returns, lambdas, nested-functions, collections/*, control/branches; roots.ts ⓡ). Prior triage kept them ("lowest layer serving all users"), but closures, not rules, is that layer.
- `rules/narrowing/` (whole folder, about 10 files) → `cs/expressions/narrowing/` (users: control, match, decided-conditions, statements/loops). This is a big feature folder moving into a construct folder.
- `rules/getters.ts` SPLIT: reads → `cs/expressions/access/getter-reads.ts`, check stays.

Recommended: move equality and getters; ask about narrowing and agreement (a feature vs layer trade-off).

**D3. Wide vocabularies** that stay >10 after any honest split: `contexts/narrowing.ts` (16, all one contract's interfaces) and `surface/flow-ir.ts` (13 types after the walks split out). Options: ask the tsm maintainer for `--max-exports-for '<glob>=<n>'`, or split narrowing into `contexts/narrowing/{facts,evidence,routes}.ts` (23 importers). Recommended: the tsm flag for these two.

**D4. program-* entry tables.**
- (A) Root every `wiring/program/*.ts`: no moves, matches the recorded "wired by a coordinator" kind.
- (B) **Recommended:** move program-disposals, program-kinds, program-resolved-types and program-sendability beside their rules. This fixes a double standard (JsonForms, Layouts, Aliases, externs and expansion already sit with their features). Root only program-checker, program-type-rules and program-parametricity.

## 2. Crowded folders in scope

| Folder | Now | Proposal | After |
| --- | --- | --- | --- |
| `ck/` | 11 | MOVE `desugaring/` → `cs/desugaring/`. Sugars are constructs, checked as their core tree. depcruise: `'desugaring'` → `'constructs/desugaring'` in `checkerLayers` (same position, last before lookup) | 10 |
| `ck/surface` | 20 (31 after the §3 splits) | `body/` {checked-body, checked-iteration*, sugars*, checked-function, checked-annotation, chosen-names, propagation, checked-fit, equality-fit}; `patterns/` {checked-pattern, checked-steps*, checked-tests*}; `fields/` {checked-field, checked-keys*, struct-items, named-variants}; `calls/` {resolved-call, call-bindings*, call-requirements*, call-walks*, witness-closing, wait-calls, reach}; `flow/` {flow-ir, flow-graph*}; `program/` {constant-form, literal-forms*, json-form, host-externs, checked-layout*}; `denotation.ts` at the root (* = new from §3) | 7 |
| `ck/contexts` | 12 | `body/` {body-context, unit-records*, scopes, locals, function-frames}; `passes/` {passes, pass-views, record-settling, holding-body}; root: context, goals*, narrowing, synthesized, use-site. depcruise `bodyContract` → `^src/compiler/checker/contexts/body/` (function-frames and unit-records import only surface and the type model, so they fit the body contract) | 7 |
| `ck/wiring/body` | 13 | `scopes/` {body-scopes, body-locals, constraint-scope, open-locals, conflicting-uses, scope-protocol}: a closed cluster, entered only through body-scopes from body-checker. Its importers are only each other, body-checker and contexts/{scopes,locals}. MOVE reported-fits.ts and written-field-names.ts → `body-checker/` (only user: body-checker/index) | 6 |
| `cs/closures` | 12 | MOVE out function-values, value-calls, callable-structs (§1) | 9 |
| `cs/expressions` | 12 | `calls/` {calls, call-arguments, callee-reads, method-receivers, + value-calls, callable-structs}: their importers are each other and expressions.ts ⓡ. `access/function-values/` {function-values, named-functions (split), named-candidates}. `stopped-operations.ts` lands at the root | 10 (access, calls, collections, control, literals, operators, structs, expressions.ts, postponed.ts, stopped-operations.ts) |
| `cs/patterns/walk` | 13 | `taking/` {taking, takes, parts, element-parts*, rows*}; `selecting/` {selections, members, named-members}; `outcomes/` {covers, proofs, refusals, pattern-tests}; root: index, pattern-kinds, kinds/ | 6 |
| `ck/diagnostics` | 11 | ENCODE `--max-entries-for 'src/compiler/checker/diagnostics=11'`. Reason: one catalog split by code block, every part's one user is index.ts (plan.md §3 decision). struct-keys (5160–5169) belongs to generics' block, but merging it pushes generics.ts to about 417 L | 11 |

## 3. Wide files in scope

| File | Exports | Split (new file ← exports) | After |
| --- | --- | --- | --- |
| surface/resolved-call.ts | 30 | `resolved-call.ts` ← ResolvedCall, CallCandidate, callCandidate, FunctionCall, writtenFunctionOf, ResolvedSite, isCalling, FunctionNaming, ImplicitRole (9); `call-bindings.ts` ← Binding, PartialBinding, RestItem, PassedItem, argumentsInOrder, passedOf, argumentsOf, parameterOfArgument, parameterOfWrittenArgument, passesAll (10); `call-requirements.ts` ← RequirementCall, RequirementOrigin, ConstraintRequirement, MembersRequirement, Witnesses, witnessCallsOf (6); `call-walks.ts` ← ValueCallMade, MadeCall, callsMadeWith, functionCallsWithin, instantiatingTypesOf (5). Check for type cycles (bindings must be a leaf); add the new files to `checkerSurface` (lowering imports RestItem, passesAll, Witnesses) | ≤10 each |
| surface/checked-body.ts | 19 | `sugars.ts` ← SugarKind, Sugar, CoreExpression, isSugar, checkedChildrenOf, childrenRunning; `checked-iteration.ts` ← Iteration, IterationForm, FieldPass, CollectionForm | 9 |
| surface/checked-pattern.ts | 17 | `checked-steps.ts` ← PartStep, StructStep, FieldStep, TargetStep, ArrayStep, ArraySite; `checked-tests.ts` ← PatternTest, TypeTest, neverTest, cantMatch. The names keep the `surface/checked-[a-z]+` depcruise regex | 7 |
| surface/checked-field.ts | 14 | `checked-keys.ts` ← KeySource, LiteralKey, distinctFields, nameableField | 10 |
| surface/flow-ir.ts | 16 | `flow-graph.ts` ← transientsOf, successorsOf, valuesReadBy | 13 → D3 (one IR's vocabulary) |
| surface/constant-form.ts | 11 | `literal-forms.ts` ← literalForm, literalTypeForm, numericType, numericForm, unitForm (lowering imports 3: add to checkerSurface) | 6 |
| contexts/narrowing.ts | 16 | D3 (all interfaces of narrowing's one contract) | |
| contexts/body-context.ts | 15, **401 L** | `unit-records.ts` ← CallRecord, DecisionRecord, ImplicitRecord, CollectionRecord, ValueCallRecord, IterationRecord, FieldReadRecord, PatternRecord, LabelRecord. Also fixes the 400-line cap | 6 |
| contexts/context.ts | 13 | `goals.ts` ← TraitGoal, StructGoal, RootGoals (conformance's root goals) | 10 |
| check.ts | 13 | `surface/checked-layout.ts` ← LaidOutField, VariantMember, MetField (layout models lowering and the editor read). SignatureParameter stays (plan.md: Checker.parametersOf's own type) | 10 |
| cs/patterns/exhaustiveness/shape-forms.ts | 19 | `shape-keys.ts` ← ConstructorKey, NamedKey, LiteralKey, lengthKey, sameConstructorKey, ConstructorOf, Signature, + structKey, tupleKey from shapes.ts; preparedRows → exhaustiveness.ts (only user; about 390 L after). OrShape has no outside users | 11 → 10 if OrShape is unexported (declaration emit is on, `tsconfig.declarations.json`: verify) |
| cs/patterns/exhaustiveness/shapes.ts | 11 | structKey, tupleKey → shape-keys.ts | 9 |
| cs/patterns/walk/parts.ts | 12 | `element-parts.ts` ← elementParts, structParts, structFieldStep, fieldPart (a value's parts by shape; users taking, kinds/struct-fields) | 8 |
| cs/patterns/walk/takes.ts | 12 | `rows.ts` ← rowsOf, rowOf, surelyOf (exhaustiveness rows); ByHead has no outside users | 9 |

## 4. Cleanup found in passing

- **Over the 400-line cap (AGENTS.md) already:**
  - `wiring/program/program-checker.ts` 431
  - `cs/patterns/walk/index.ts` 429
  - `types/written/resolve-type.ts` 419
  - `wiring/body/facts/index.ts` 409
  - `contexts/body-context.ts` 401
  - `resolution/choosing/named-functions.ts` 476
- **Double standard (D4):** feature entry tables live in `wiring/program/` for disposal, kinds, resolved types and sendability, but beside their feature everywhere else.
- **Same file name for a contract and its implementation:** `contexts/record-settling.ts` (the RecordSettling interface) and `wiring/body/facts/record-settling.ts` (`settlingBy`). Rename the implementation, e.g. `facts/settling.ts`.
- **Exported but never imported** (only their own file uses them, likely kept for declaration emit): OrShape, ByHead, PassedItem, CheckedSubject, ParameterBounds, OperatorCall.
- **`syntax/expressions/literals/templates.ts`** (whole file) is read only by `desugaring/templates.ts`. Ask the syntax researcher whether it is a reading that belongs to the checker.

## 5. Proposed tsm.json entries (this scope)

```jsonc
{
  "cohesion": {
    "root": [
      "src/compiler/checker/wiring/program/program-checker.ts",
      "src/compiler/checker/wiring/program/program-type-rules.ts",
      "src/compiler/checker/wiring/program/program-parametricity.ts",
      "src/compiler/checker/wiring/body/body-checker/index.ts",
      "src/compiler/checker/wiring/body/body-checker/diagnose.ts",
      "src/compiler/checker/wiring/body/body-checker/narrowing.ts",
      "src/compiler/checker/wiring/body/body-checker/roots.ts",
      "src/compiler/checker/wiring/body/facts/recorded-body.ts",
      "src/compiler/checker/constructs/expressions/expressions.ts",
      "src/compiler/checker/constructs/expressions/postponed.ts",
      "src/compiler/checker/constructs/statements/statements.ts",
      "src/compiler/checker/constructs/declarations/declarations.ts"
    ],
    "contract": [
      "src/compiler/checker/*.ts",
      "src/compiler/checker/contexts/**",
      "src/compiler/checker/surface/**",
      "src/compiler/syntax/**",
      "src/foundation/**",
      "src/compiler/binder/entities.ts",
      "src/compiler/binder/function-names.ts",
      "src/compiler/program/program.ts"
    ],
    "max-entries-for": ["src/compiler/checker/diagnostics=11"]
    // D1 (tsm feature): "unit": ["src/compiler/checker/rules/disposal", "src/compiler/checker/constructs/patterns",
    //                    "src/compiler/checker/constructs/declarations/expansion"] + "keep" for the 1F rows
    // D3 (tsm feature): "max-exports-for": ["src/compiler/checker/contexts/narrowing.ts=16", "src/compiler/checker/surface/flow-ir.ts=13"]
  }
}
```

Body-checker roots are named file by file, not `body-checker/*.ts`, because reported-fits and written-field-names move in and are not coordinators. The contract globs mirror depcruise's `checkerContracts`. The syntax/foundation/binder/program globs overlap other scopes, so dedupe them at merge.

## 6. Risks

- **depcruise edits:**
  - `checkerLayers`: `desugaring` → `constructs/desugaring`.
  - `bodyContract` → `contexts/body/`.
  - `checkerSurface` path list, rewritten for the surface sub-folders (its `surface/checked-[a-z]+.ts` regex and every listed `surface/*.ts`) plus the new split files lowering imports.
  - `checkerContracts`: unchanged (`contexts/`, `surface/` prefixes).
  - No rule names a moved resolution, rules or closures file by path.
- **Cycles:** moves cannot create one. Check these splits and merges with `tsm cycles`: resolved-call.ts into 4 files (types reference each other), shape-forms/shapes → shape-keys (shapes imports shape-forms), body-context → unit-records (BodyContext names the records).
- **400 lines:** named-functions.ts (476) must split on its move. preparedRows into exhaustiveness.ts gives about 390 L. No other merge is proposed.
- **docs/reuse mentions that go stale:**
  - `surface/` 46, checked-body 10, resolved-call 8, constant-form 6, checker/desugaring 5, calls/equality 4, body-context 4
  - checked-pattern 3, checked-field 3, walk/parts 3
  - value-calls 2, reduction-requirements 2, rules/expansion 2, rules/narrowing 2, flow-ir 2, shape-forms 2
  - 1 each: function-values, named-functions, callable-structs, inside-optional, stopped-operations, calls/operators, implied-constraints, getters, open-agreement, agreement, program-disposals, program-kinds, program-sendability, passes, pass-views, holding-body, body-scopes, constraint-scope, open-locals, written-field-names, walk/takes
  - `tsm move` rewrites path mentions. Symbol lines need `tsm mentions --stale` afterward.
- **architecture.md** names `checker/desugaring/`, `rules/agreement.ts`, `constructs/patterns/walk/parts.ts`, `resolution/calls/resolve/index.ts` and `constructs/expressions/collections/literals.ts` (Registries, Layers). Update them with the moves.
- **Lowering/editor importers of surface:** 47 import lines of `check.ts` alone from lowering and editor. Surface regrouping touches many files outside the checker, so do it in its own commit.
- **Scratch tooling** used for this report (import-graph user lists, root/unit simulation) lives in the session scratchpad. Re-run `tsm cohesion` after phase 1 to confirm the simulated counts (they ignore type-position-only references that are not imports; tsm counts all references).
