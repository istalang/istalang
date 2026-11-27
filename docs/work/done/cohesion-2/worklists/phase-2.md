---
description: "cohesion 2 work list for phase 2 — checker types/, resolution/, rules/ (from research-raw/checker-b.md); read when executing that phase"
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [cohesion, worklist]
---

# Phase 2 work list: checker types/, resolution/, rules/

## Scope

- Rows of `scan-p0` (tsm.json of phase 0) whose home is under `src/compiler/checker/{types,resolution,rules}/`: 56 declaring-file rows. Crowded folders and wide files under those folders: 12 + 23.
- Runs after phase 1, before phase 3. `$C` = `src/compiler/checker`. Paths are pre-phase-2 unless marked "after Sn".
- Every hit: FIX 22 rows / 9 crowded / 11 wide; ENCODE unit 29 rows, contract 5 rows (phase-1 owned), max-entries-for 3, max-exports-for 12.
- Proof: `tsm cohesion src` with the units and size flags below at their current paths leaves, under these homes, exactly the FIX rows, plus `known-requirements.ts` as a misplaced unit (fixed by S5). Scan output: scratchpad `checker-b/scan-final-now.txt`.
- In-file references count as users (tsm): a split leaves an export unflagged when a sibling in its new file calls it.
- Conventions: [README.md](README.md) §Conventions. After each batch: `tsm cycles` (no new runtime cycle), `tsm mentions --moved docs AGENTS.md src tsm.json`, then hand-fix each row left.
- depcruise: no rule names a file moved here. `checkerSurface` derives from tsm.json `contract`, so S27's contract edits are the only depcruise change. Every destination keeps its layer or goes up: `rules/reach.ts` stays legal after phase 3 moves expansion/ to constructs/.

## ENCODE

tsm.json keys are the flag names (`unit`, `max-entries-for`, `max-exports-for`, `contract`). The paths are final, after S27.

| # | Kind | Entry | Rows / hit covered | Reason (tsm.json comment) |
|---|---|---|---|---|
| E1 | unit | `$C/types/inference/variables.ts` | isPlaceholder, mentionsOnlyPlaceholders | An inference variable and the placeholders it stands for, in one module (resolution reads it). |
| E2 | unit | `$C/resolution/calls/places.ts` | changeReceiver (also checker-a checkChangedPlace) | The changed-place rule; its entries serve constructs, resolve and statements. |
| E3 | unit | `$C/resolution/conformance/parameter-bounds.ts` | foundMeetBounds (also givenMembers) | Bounds judged in one place: conformance, choosing and declarations ask it. |
| E4 | unit | `$C/resolution/conformance/union-traits.ts` | traitCallsOn | A union's traits: one rule that choosing and conformance read. |
| E5 | unit | `$C/resolution/applying/call-kinds.ts` | leastMarkMaking | The call-kind rule; its entries share the private `markMaking`. |
| E6 | unit | `$C/resolution/choosing/candidates.ts` | witnessCandidates, fieldGetterCandidates (also staticCandidatesThrough) | One candidate search: every entry runs on the shared private search. |
| E7 | unit | `$C/types/fitting/member-arguments.ts` | standsForMember | What a member parameter (§8.1) may stand for: one rule. |
| E8 | unit | `$C/types/traits/constraints/required-members.ts` (after S15) | requirementParts | What a constraint requires of its members: one module. |
| E9 | unit | `$C/types/traits/derived/data-kind.ts` (after S15) | lackedKind, mayBeOfKind (also isSimpleKindBound) | A type's data kind: one derived trait. |
| E10 | unit | `$C/types/traits/derived/sendability.ts` (after S15) | isSendable, relevanceOf (also capturedSend) | Sendability: one fold whose answer every reader takes. |
| E11 | unit | `$C/resolution/conformance/witnesses/declared-witness.ts` (after S22) | declaresWitness | A declared witness: one rule, read by conformance and the boundary. |
| E12 | unit | `$C/resolution/conformance/witnesses/default-witness.ts` (after S22) | defaultWitness | The default witness: one home wherever it is used. |
| E13 | unit | `$C/types/properties/handles.ts` | isHandleType | The handle predicate. |
| E14 | unit | `$C/types/properties/value-kinds.ts` | partsDecidedBy | A value's data kind, in one home. |
| E15 | unit | `$C/types/properties/value-walk.ts` | laidOutView (also heldTypes) | The one walk over what a value holds, with its views. |
| E16 | unit | `$C/resolution/applying/silent-choice.ts` | silentCall | A silent call's choice, for its three callers. |
| E17 | unit | `$C/rules/flow/solve.ts` | reachedBlocks | The flow solver and its readings. |
| E18 | unit | `$C/rules/lifetimes/summaries/composition.ts` (after S23) | instantiated, boundBy | Composes summaries, for calls and declarations. |
| E19 | unit | `$C/types/parts/literal-types.ts` | literalTypeWhileInferring | A literal's type: checking and inferring build it here. |
| E20 | unit | `$C/types/fitting/join.ts` | joiningOf | The one join. |
| E21 | unit | `$C/types/inference/settling/settle.ts` (after S14) | settleAll, expectedChoiceOf | One settling policy. |
| E22 | unit | `$C/types/inference/variable-bounds.ts` | fixedBound, usesIn, freshLiteralsIn | The bounds vocabulary and its readers. |
| E23 | unit | `$C/types/algebra/questions.ts` | holdsOneValue, relatedAt | The algebra's questions, asked by every layer above. |
| E24 | unit | `$C/types/type/variance-lattice.ts` | joined, composed | The variance lattice. `Variance` must stay in type/ for type-rules and form-variance. |
| E25 | unit | `$C/types/traits/fields/struct-keys.ts` (after S15) | declaredMemberUnionOf (also keyOwnerOfValue, recordPatternKeys) | Struct keys (§8.1), in one home. |
| E26 | unit | `$C/resolution/conformance/known-requirements.ts` (after S5) | needed by FIX S5 (requirementsOn) | Known requirements: candidates and conformance read them. |
| E27 | unit | `$C/types/parts/knowing.ts` (after S17) | prevents a new layoutDecided hit | Whether a type is known enough: one rule, read across the checker. |
| E28 | contract | owned by phase 1: its per-file syntax contracts (phase-1.md ENCODE), at post-S1 paths | syntax/expressions/operators.ts CallingBinary/UnaryOperator; syntax/declarations/field-defaults.ts functionsOf; syntax/statements/readings.ts droppedName, tailNodeOf; syntax/tree/positions.ts precedes (→ `tree/span-order.ts` per compiler.md) | The syntax vocabulary. If phase 1 did not encode a row, phase 2 adds that file's per-file contract entry. |
| E29 | contract | owned by phase 1 (`src/compiler/binder/entities/index.ts` after B1) | binder/entities.ts namesTrait | The binder's entity vocabulary. |
| E30 | contract | `$C/types/type/literals.ts`, `tuples.ts`, `function-qualifiers.ts`, `futures.ts` (S16); `$C/types/marks/marks.ts` (S18); `$C/types/written/names/static-owners.ts` (S19) | prevents new hits; lowering and the editor import these symbols today | The type model that lowering and tools read (checkerSurface). |
| E31 | max-entries-for | `src/compiler/checker/types/type=24` | crowded types/type | The representation layer kept flat (decisions.md: the lower-churn option). |
| E32 | max-entries-for | `src/compiler/checker/rules=16` | crowded rules | One sub-folder per rule family. Phase 3 lowers it as agreement, narrowing and expansion leave. |
| E33 | max-entries-for | `src/compiler/checker/types=12` | crowded types | Each sub-folder is one depcruise layer (`typeModelLayers`, inference, traits). |
| E34 | max-exports-for | `$C/types/type/index.ts=45` | wide | The Type union, its variants and their constructors: normalized at construction, in one place. |
| E35 | max-exports-for | `$C/types/type/primitives.ts=11` (after S16) | wide | The named primitives: a constant per name, its constructor and predicate. |
| E36 | max-exports-for | `$C/types/type/answers.ts=20` | wide | One interned Kleene vocabulary: values and combinators change together. |
| E37 | max-exports-for | `$C/types/type/computed-types.ts=19` | wide | The computed-type variants, with their readers. |
| E38 | max-exports-for | `$C/types/inference/variable-bounds.ts=15` | wide | The bounds vocabulary: 6 types and their readers. |
| E39 | max-exports-for | `$C/types/algebra/index.ts=14` | wide | The algebra's surface: constructors and the none-questions that lowering asks. |
| E40 | max-exports-for | `$C/types/written/patterns/pattern-types.ts=14` (after S19) | wide | A pattern's types: one subject. |
| E41 | max-exports-for | `$C/resolution/choosing/binding/binding.ts=13` (after S21) | wide | How arguments bind: the one rule (surface). |
| E42 | max-exports-for | `$C/resolution/choosing/candidates.ts=13` | wide | One search. Its entries and private helpers call each other both ways, so a split would export them or make an index↔part runtime cycle. |
| E43 | max-exports-for | `$C/resolution/conformance/witnesses/witness-outcomes.ts=13` (after S22) | wide | The witness search's state and outcome unions. |
| E44 | max-exports-for | `$C/rules/lifetimes/summaries/summary.ts=13` (after S23) | wide | The summary vocabulary. |
| E45 | max-exports-for | `$C/types/fitting/fit/index.ts=13` | wide | Fitting's API. |

## FIX (run in table order, since step ids are labels; one commit per batch; record every step in the replay script)

| Step | Operation(s) | Clears | Helpers / notes |
|---|---|---|---|
| **A. Single misplacements** | | | |
| S1 | `tsm move $C/resolution/conformance/trait-calls.ts $C/resolution/applying/trait-calls.ts` | row closedThroughMembers | Same layer. metThroughTraits (applied-call, member-meaning) keeps home `resolution/`. Banner: `../applying/applied-call.ts` → `applied-call.ts`, "lookup/members.ts reads through it" → `choosing/member-meaning.ts`. |
| S2 | `tsm move-symbol $C/resolution/choosing/call-arguments.ts takesNarrowed $C/resolution/applying/argument-fit.ts` | row takesNarrowed | It becomes private. argument-fit keeps 6 exports. |
| S3 | `tsm move $C/types/traits/fields/writes.ts $C/resolution/calls/part-writes.ts` | row fieldWriteOf, itemWriteOf | Its imports (contexts, surface/checked-field, type, traits/fields/field-reads) are legal from resolution/calls. The banner already names places.ts. |
| S4 | `tsm merge $C/types/fitting/fit/reshaping.ts $C/resolution/choosing/tie-breaking.ts` | row reshapes | reshapes and reshapingKinds turn private. Merge the printed banner line into tie-breaking's by hand. About 139 biome lines. |
| S5 | `tsm move $C/types/traits/known-requirements.ts $C/resolution/conformance/known-requirements.ts` + E26 | row requirementsOn | Its imports (traits/constraints, known-constraints, parts) are legal. Removes 1 entry from traits/. |
| S6 | `tsm move-symbol $C/types/written/type-match.ts labelOf $C/resolution/type-matches/type-matches.ts` | row labelOf; wide type-match (11→10) | type-matches is 385 biome lines, so check that it stays ≤400. |
| S7 | `tsm move $C/surface/reach.ts $C/rules/reach.ts` | row reachedCalls | Ruling. Its imports (surface/resolved-call, wait-calls, types/*) are legal. No tsm.json entry. |
| S8 | Edit `$C/rules/boundary/json-forms.ts` (patch): `JsonFormSeams.annotations` gets type `FieldAnnotations`, a local `interface FieldAnnotations { jsonNameOf(field: FieldMember): string; fieldHas(field: FieldMember, name: Known): boolean }`; `import type { Known } from '../annotations/placements.ts'`; drop `import type { Annotations }` | row Annotations | ISP: the unit names the two queries it reads. The `Annotations` class's only remaining user is ProgramChecker (root). Known's home stays `rules/`. |
| S9 | `tsm move-symbol $C/rules/lifetimes/input.ts InputPair $C/rules/lifetimes/analysis/body.ts`, then patch it to `type InputPair = Pick<Requirement, 'holder' \| 'value'>` | row InputPair | DRY with summary.ts `Requirement`, which body.ts already imports. |
| S10 | `tsm move $C/types/algebra/recursion.ts $C/types/algebra/recursion/index.ts`; `tsm move --batch` with three lines: `recursive-types.ts → recursion/closing.ts`, `.test.ts → closing.test.ts`, `.test-kit.ts → closing.test-kit.ts` (from `$C/types/identity/` to `$C/types/algebra/recursion/`) | row closeRecursive | The gateway becomes structural: recursion.ts's banner already says that. It imports only type/ and identity/, and no identity file imports it. |
| S11 | `tsm move $C/types/fitting/numeric $C/types/fitting/fit/numeric` | rows numericMisfit, numericFit | Removes 1 entry from fitting/. Its other users (rules/agreement, surface, constructs) have home `checker/`. |
| S12 | `tsm move $C/types/type/paired-parts.ts $C/types/fitting/fit/paired-parts.ts` | row pairedFitParts | Every user is ≥ fitting (fit/*, as-is, conversion-parts, inference equal/relate/aggregate-agreement, type-match-patterns). |
| S13 | `tsm move $C/types/type/union-members.ts $C/types/identity/union-members.ts` | row normalizedMembers | It imports only type/. Banner: the algebra reaches it only through identity.ts. |
| **B. Inference** | | | |
| S14a | `tsm move $C/types/inference/{binding,bounds,notes}.ts bounds.test.ts bounds.test-kit.ts notes.test.ts $C/types/inference/system/bounding/` | row VariableBinding | Fixpoint: bounds and notes then serve only system/. fillings stays outside, since settled-bounds uses it. |
| S14b | `tsm move $C/types/inference/{relate,equal,through-parts}.ts relate.test.ts $C/types/inference/system/relating/` | row convertsIntoAny | Fixpoint: equal serves relate and rules; through-parts serves equal and relate. |
| S14c | `tsm move-symbol $C/types/parts/type-parts.ts waitsOnFinding $C/types/inference/system/relating/through-parts.ts` | (wide type-parts, with S17) | Its users are equal, relate and through-parts. |
| S14d | `tsm merge $C/types/inference/fixing-toward.ts $C/types/inference/system/fixing.ts` | row fixingToward | Merge the banner by hand ("fixing proposes and the system fixes"). About 186 biome lines. |
| S14e | `tsm move-symbol $C/types/inference/matching.ts relatingMatch $C/types/inference/system/rules.ts` | row relatingMatch | It becomes private. |
| S14f | `tsm move-symbol $C/types/inference/system-reading.ts takesShape,shapeTaking $C/types/inference/shape-expectations.ts` | (wide system-reading) | The §5.2 shape rule joins the §4.5 shape expectations (5 exports). shapeTaking keeps a user in its own file. |
| S14g | `tsm move-symbol $C/types/inference/system-reading.ts abandonedFrom,fixedByBounds,solvedIn,defaultsIn,settledBefore,atTopOf,settledAmong,fixedSubstitution,settlingViewOf,tentativeSubstitution $C/types/inference/system/reading.ts --banner '/** What the system itself reads of its variables while solving and fixing: settled, solved and abandoned sets, the substitutions fixing proposes. Readers outside the system go through system-reading.ts. */'` | row abandonedFrom…settledAmong; wide system-reading (20→9) | reachedFrom gets exported (waitsOn keeps it in the root): root 9, reading 10. |
| S14h | `tsm move $C/types/inference/{settle,settled-bounds,aggregate-agreement,fillings}.ts settle.test.ts $C/types/inference/settling/` | crowded types/inference (20→10) | root: complete, infer, matching, numeric-preferences, shape-expectations, system-reading, variable-bounds, variables, settling/, system/. system/: index, variable-table, solution, uses, rules, fixing, reading, bounding/, relating/ (9). Folder cycles root↔settling↔system exist already (variables↔settle); no new file cycle. |
| **C. types/type splits (flat: no sub-folders)** | | | |
| S16a | `tsm move-symbol $C/types/type/primitives.ts holdsOneValueByForm,holdsOneValueAs $C/types/algebra/questions.ts` | (wide primitives) | The "holds one value" question gets one home. holdsOneValueAs turns private; questions has 10 exports. inclusion already imports questions. |
| S16b | `tsm move-symbol $C/types/type/primitives.ts markType,sendType $C/types/type/mark-orders.ts` | | The qualifier types go beside their orders (10 exports). mark-orders already imports both. |
| S16c | `tsm move-symbol $C/types/type/primitives.ts literalType,literalText,isLiteralOrNone,isLiteralLike,literalBase,baseOf $C/types/type/literals.ts --banner '/** Literal types (§4.2): building one, its text, its base type, and whether a type is a literal. */'` | | E30 contract: lowering and the editor read literalText and isLiteralOrNone. |
| S16d | `tsm move-symbol $C/types/type/primitives.ts tupleType,tupleElements,singleElement $C/types/type/tuples.ts --banner '/** Tuple types: building one and reading its elements, a one-element tuple included. */'` | wide primitives (24→11, E35) | E30 contract: lowering reads tupleElements and singleElement. |
| S16e | `tsm move-symbol $C/types/type/function-types.ts madeAsync $C/types/fitting/fit/made-async.ts` | | Its only user. It becomes private. |
| S16f | `tsm move-symbol $C/types/type/function-types.ts isFunctionTyped $C/resolution/choosing/binding.ts` | | Binding's rule (§6.5). It becomes private; binding stays at 13. |
| S16g | `tsm move-symbol $C/types/type/function-types.ts plainSend,inertSend,sendableSend,sendOf,isSendableFunction,modifiersOf $C/types/type/function-qualifiers.ts --banner '/** A function type's qualifiers: its sendability and mark as types, and its modifiers as written. */'` | | The private `sendabilityOf` travels. E30: lowering reads isSendableFunction, the editor sendableSend. |
| S16h | `tsm move-symbol $C/types/type/function-types.ts AwaitedType,Futures,ResultFit,resultFitOf,resolvedInto $C/types/type/futures.ts --banner '/** Futures (§6.4): what awaiting gives, the future of an async call, and how a result fits where a future is expected. */'`; `tsm move-symbol $C/types/type/well-known.ts futureOf,awaitedOf,resolvedThrough,outcomeOf,futuresOf $C/types/type/futures.ts` | wide function-types (20→7); wide well-known (12→7) | The private `sameMode` travels. futures.ts has 10 exports and imports well-known; well-known does not import it back. E30: lowering reads futureOf, awaitedOf, outcomeOf and AwaitedType. |
| S16i | `tsm move-symbol $C/types/type/type-children.ts FunctionRole,FunctionSlots,functionSlots,orderedSlots $C/types/type/function-slots.ts --banner '/** A function type's children by role (parameter, rest, result, mark, send), in one order every reader shares. */'` | wide type-children (14→10) | type-children imports it (typeChildren reads it). function-slots imports only index.ts, so there is no cycle. Not into form-variance (report): that would give 14 exports and a runtime cycle. type/ ends with 24 entries (E31). |
| **D. parts, marks, traits** | | | |
| S17 | `tsm move-symbol $C/types/parts/type-parts.ts sameNormalFormSpelled,sameConstraintSpelled,unaliased $C/types/parts/spellings.ts --banner '/** Whether two types are one as written (aliases kept) or once their spelling is normalized. */'`; `tsm move-symbol $C/types/parts/type-parts.ts isKnown,reducesOnceKnown,awaitsInstantiation,layoutDecided $C/types/parts/knowing.ts --banner '/** Whether a type is known enough to decide: reduced, instantiated, laid out. */'` + E27 | wide type-parts (17→9) | Private memos travel (unaliasedTypes, decidedLayouts). type-parts imports spellings.unaliased (rebuiltBy); spellings imports nothing from type-parts. |
| S18 | `tsm move-symbol $C/types/marks/function-kinds.ts kindHolderName $C/types/fitting/member-arguments.ts`; `tsm move-symbol $C/types/marks/function-kinds.ts isSimpleMark,kindAdmits,isOneKind,isMarkVariable,isMarkParameter,standsForOneKind,QualifierLookup $C/types/marks/marks.ts --banner '/** What a mark is and admits: simple marks, kinds, mark variables and parameters. */'` | wide function-kinds (13→5) | The private `declaringOf` travels (its only caller). E30: lowering reads isMarkParameter and QualifierLookup. |
| S15a | `tsm move $C/types/traits/common-entry-rules.ts $C/types/traits/struct-keys.ts $C/types/traits/fields/` | rows commonRules, rowKeys | rulesImply (known-constraints, shortfalls) keeps home `checker/`. E25 covers declaredMemberUnionOf. |
| S15b | `tsm move-symbol $C/types/traits/fields/struct-keys.ts namesMemberParameter $C/types/fitting/member-arguments.ts` | wide struct-keys (11→10) | The §8.1 member-parameter rules get one home (3 exports). namesOneType lives in type/index. Its only user, declarations.ts, is a root. |
| S15c | `tsm move $C/types/traits/constraints.ts $C/types/traits/constraints/index.ts`; `tsm move-symbol $C/types/traits/constraints/index.ts requiredFields,requiredFieldType,declaredFieldType,requiredTypes,requiredAssociatedTypes,requirementParts,RequirementParts $C/types/traits/constraints/required-members.ts --banner '/** What a constraint requires of a type: fields and their types, associated types, the parts a bound is judged by. */'` + E8; `tsm move $C/types/traits/any-types.ts $C/types/traits/constraints/` | wide constraints (16→9) | conformance.ts imports only index symbols, so no new import line (it is at 400 biome lines). |
| S15d | `tsm move $C/types/traits/{data-kind,sendability,disposable}.ts sendability.test.ts $C/types/traits/derived/` | crowded types/traits (15→9) | root: associated-types, constraint-implication, known-constraints, member-bounds, object-safety, struct-constraints, constraints/, derived/, fields/. struct-constraints stays at the root: it imports derived/data-kind, and derived/disposable imports constraints/. |
| **E. written** | | | |
| S19a | `tsm move-symbol $C/types/written/named-types.ts staticOwnerOf,declaredOwnerOf,StaticOwner $C/types/written/static-owners.ts --banner '/** Which type a static function is declared on, and the owner a type names for static calls. */'` | wide named-types (12→9) | It imports entityType from named-types; there is no reverse import. E30: the editor reads staticOwnerOf. |
| S19b | `tsm move` into `$C/types/written/`: `names/` ← entity-types, named-types (+named-types.test.ts), named-paths, static-owners; `patterns/` ← pattern-types, pattern-forms, named-selection; `keys/` ← key-types, literal-key, declared-fields, field-visibility; `matches/` ← type-match, written-matches | crowded types/written (17→9) | Sibling direction: patterns→names→matches, keys→matches; none mutual. Phase 3 adds resolved-types.ts at the root (→10). |
| **F. algebra** | | | |
| S20 | `tsm move` into `$C/types/algebra/`: `emptiness/` ← emptiness, components, basic-sets (+basic-sets.test.ts), descriptors, measures; `patterns/` ← coverage, samples | crowded types/algebra (15→10) | root: index, questions, inclusion, layout, keys, algebra-rules, constructors-of, emptiness/, patterns/, recursion/ (S10). constructors-of stays at the root: phase 3's A5 moves it into constructs. patterns→emptiness one way. Feature tests (algebra, laws, spec-rules, kits) stay at the root. |
| **G. resolution** | | | |
| S21 | `tsm move` into `$C/resolution/choosing/`: `binding/` ← binding (+binding.test.ts), call-arguments, packs, applicability; `members/` ← member-meaning (+test), keyed-indexes, receivers; `ranking/` ← specificity, tie-breaking | crowded choosing (15→9) | root: argument-homes, calls-made, candidates, choice, named-candidates, named-functions + 3 folders. named-* stay, since phase 3 moves them (→7). binding/ imports no sibling; ranking→binding; members→binding and the root. |
| S22 | Create `witnesses/` (phase 1 executed step 7.1 differently: no `required-witnesses.ts`, and `ChosenInstantiation` lives in `resolution/chosen-instantiation.ts`). conformance.ts is under biome's line cap after phase 1; keep it so. `tsm move` into `$C/resolution/conformance/`: `witnesses/` ← declared-witness, default-witness (+test), meetings, witness-outcomes (+test), root-goals (+test); `derived/` ← derived-traits, never-traits (+test); `settling/` ← admits, kind-settling | crowded conformance (16→10) | root: conformance, known-requirements, parameter-bounds, trait-objects, union-traits, met-instantiations/, shortfalls/ + 3. derived→witnesses one way. |
| **H. rules** | | | |
| S23 | `tsm move` into `$C/rules/lifetimes/`: `reach/` ← reach-state, node-numbering, node-relation (+their tests); `summaries/` ← summary, composition, declaration-summaries, producer, dispatch, escaping; `type-facts/` ← type-reach, externs (+externs.test.ts), transients; `findings/` ← finding, reports | crowded lifetimes (20→10) | root: lifetimes, input, groups, declared, facts + analysis/ + 4. facts.ts stays at the root (it imports analysis/reach-pairs). Siblings import one way only: analysis→reach, summaries, type-facts, findings; summaries→type-facts. |
| S24 | `tsm move` into `$C/rules/lifetimes/analysis/`: `calls/` ← calls, direct-call, dispatched, given, invocation; `state/` ← flow-state, nodes, paths, places, value-change, bindings; `cycles/` ← cycles, reach-pairs | crowded analysis (20→10) | root: index, body, operations, summarize, inputs, unseen, captures + 3. calls→state, calls→cycles, cycles→state; state imports no sibling (bindings and value-change sit in state/ for that). |
| S25 | `tsm move` into `$C/rules/flow/build/`: `builder/` ← flow-builder, flow-inputs, scopes; `expressions/` ← expressions.ts→`index.ts`, literals (+literals.test.ts), chains, member-values, calls, propagation, control | crowded flow/build (17→9) | root: index, parts, places, implicit-calls, loops, statements, variants + 2. builder imports nothing else local; root index and statements import expressions/. |
| S26 | `tsm move-symbol $C/types/properties/value-walk.ts heldType $C/rules/disposal/must-use.ts` | row heldType; wide value-walk (11→10) | It becomes private. Must-use's fold lives with must-use, as value-walk's banner says. heldTypes stays (E15). |
| **I. Encoding** | | | |
| S27 | Edit tsm.json: add E1–E27 `unit`, E31–E33 `max-entries-for`, E34–E45 `max-exports-for`, E30 `contract` entries, each with its reason. Check that `tsm move` rewrote these contract paths: `resolution/choosing/binding.ts` → `binding/binding.ts`, `types/written/{named-types,pattern-types}.ts` → `names/`, `patterns/`. | all ENCODE rows | `checkerSurface` follows automatically. Run `depcruise src`, then the scan: under these homes only E28/E29 may remain, and only until phase 1's entries exist. |
| **J. Cleanup** | see Cleanup | | |

### Docs (hand edits beyond tsm's rewriting)

- `docs/arch/architecture.md`, the Layers tree. Rewrite the prose for:
  - types/type (union-members and paired-parts leave; literals, tuples, function-qualifiers, futures, function-slots arrive)
  - identity (gains union-members; recursive-types leaves)
  - marks (marks.ts), algebra (emptiness/, patterns/, recursion/), parts (spellings, knowing), written (names/, patterns/, keys/, matches/), fitting (fit/numeric, fit/paired-parts)
  - inference (settling/, system/bounding, system/relating, system/reading), traits (constraints/, derived/, fields/ gains struct-keys and common-entry-rules)
  - resolution/choosing (binding/, members/, ranking/), conformance (witnesses/, derived/, settling/, known-requirements), applying (trait-calls), calls (part-writes)
  - rules (reach.ts), lifetimes (reach/, summaries/, type-facts/, findings/)
- `docs/reuse/types-and-fitting.md`: the line naming singleElement and reshapes (S4, S16d), and the line naming wellKnownConstraint … requiredAssociatedTypes (S15c, mixed targets).
- Any line `tsm mentions --moved` still lists after S14–S19 (calls-and-resolution, modules-and-names, syntax-and-trees).
- Banners: union-members, trait-calls, tie-breaking (merged), system/fixing (merged), must-use (gains heldType), value-walk (still lists must-use: true), json-forms (S8).

## Superseded (rows of checker-b.md)

| Report row | Now | By |
|---|---|---|
| D1 `--module` / contract fallback | `unit` entries E1–E27 | decisions D2 (`--unit` shipped) |
| D2 `--max-exports-for` request | E34–E45 | decisions D2 |
| contract `types/type/**` (answers, field-projections, computed-types, function-types sendOf/fnType, alias-uses) | per-file contracts already in tsm.json; variance-lattice → unit E24 | ruling: contracts per file |
| contract `types/algebra/questions.ts` | unit E23 | a checker contract widens depcruise `checkerSurface` |
| contract `surface/**` | per-file contracts in tsm.json | ruling |
| reach.ts → `rules/expansion/reach.ts` | `rules/reach.ts` (S7) | ruling |
| heldTypes → into reach.ts | stays, E15 | reconciliation (agrees with checker-a) |
| resultFitOf/ResultFit/resolvedInto → fitting/conversion-parts.ts | type/futures.ts (S16h) | conversion-parts would reach 13 exports; §6.4 gets one home |
| type-children slots → form-variance.ts | type/function-slots.ts (S16i) | form-variance would reach 14 exports, plus a runtime cycle with typeChildren |
| types/type regroup functions/ fields/ forms/ computed/ primitives/ nominals/ | flat, E31=24; splits kept as flat files; markType/sendType → root mark-orders | ruling: lower churn |
| primitives.ts EXEMPT =11 as `primitives/index.ts` | E35 at `types/type/primitives.ts` | ruling |
| candidates.ts SPLIT (candidates/, witnesses.ts, members/receiver-candidates.ts) | E6 + E42 | entries and private helpers call each other both ways; witnesses.ts as a unit would still be misplaced |
| candidates/witnesses.ts D1 entry | none | no split |
| traits constraints/ holding struct-constraints | struct-constraints at the traits root | constraints/↔derived/ mutual import |
| lifetimes type-facts/ holding facts.ts | facts at the root; new findings/ | type-facts↔analysis mutual import |
| analysis calls/ with bindings, state/ with value-change | both in state/ | calls/↔state/ mutual import |
| inference "system/ → settling/ → root, never back" | claim dropped, grouping kept | variables↔settle; the root imports settling |
| system-reading root keeps shapeTaking, exports reachedFrom (=11) | takesShape and shapeTaking → shape-expectations (S14f); root 9 | width |
| known-requirements move alone passes ("file home resolution/") | S5 + E26 | per-export judgment still flags requirementsOn |
| choosing candidates/ holding named-candidates | named-candidates and named-functions at the root | phase 3 moves them |
| `rules=14` | E32 `rules=16` (reach.ts in) | ruling S7; phase 3 lowers it |
| function-types split into `type/functions/` | flat function-qualifiers.ts, futures.ts | ruling |
| namesMemberParameter un-placed width note | S15b | — |

## Conflicts

| # | Subject | checker-b (this list) | Other report | Recommendation |
|---|---|---|---|---|
| C1 | value-walk `heldTypes` | report: MOVE into reach.ts | checker-a: 1F, keep | Keep; E15 covers it. |
| C2 | struct-keys `namesMemberParameter` | MOVE → fitting/member-arguments.ts (width) | checker-a: R (root covers, no action) | Move (S15b). Its only user is a root, so no cohesion loss, and struct-keys gets to 10. |
| C3 | `surface/reach.ts` destination | `rules/reach.ts` (S7) | checker-a: `surface/calls/reach` in its surface regroup | Ruling: rules/reach.ts. Phase 3's surface regroup must leave reach out. |
| C4 | `program-sendability.ts` destination | traits has derived/ after S15d | checker-a D4: `types/traits/sendability-entries.ts` | `types/traits/derived/sendability-entries.ts`, beside sendability. |
| C5 | rules/ entries | E32 = 16 | checker-a moves agreement, open-agreement, narrowing/, getter reads, expansion/ out (phase 3) | Phase 3 lowers E32 to its count (or regroups). |
| C6 | 1F rows that units here also clear (checkChangedPlace, givenMembers, capturedSend, isSimpleKindBound, staticCandidatesThrough, keyOwnerOfValue, recordPatternKeys, heldTypes) | per-file units E2, E3, E9, E10, E6, E25, E15 | checker-a D1(c): `--keep` per export | Units (the shipped flag). Phase 3 must not re-encode these rows. |
| C7 | `rules/lifetimes/lifetimes.ts` Lifetimes (whole file, home constructs/declarations) | stays at the lifetimes root (S23) | checker-a: no verdict | Open for phase 3. If it moves, the lifetimes root drops to 9. |
| C8 | rules/disposal | S26 puts heldType into must-use.ts | checker-a: `--unit rules/disposal` + program-disposals → disposal-entries.ts | Compatible. |
| C9 | E28/E29 syntax and binder rows | contract, at phase-1 paths | compiler.md: `syntax/**`, `binder/entities/**` globs | Phase 1 lists them per file (phase-1.md ENCODE). |

## Cleanup

| Step | Operation | Kind |
|---|---|---|
| S9 (part) | InputPair → `Pick<Requirement, 'holder' \| 'value'>` | DRY |
| S28 | `$C/types/inference/variables.ts`: add `isPlaceholderKey(key: OpenKey)` (`key.kind === 'Variable' && key.origin.of !== 'parameter'`). `isPlaceholder` and `mentionsOnlyPlaceholders` both read through it. | DRY (one placeholder test) |
| S1/S13/S26 | Banners that would lie after the moves (above) | banner |
| — | Dead `checkerSurface` entry `types/identity/recursive-types.ts` | already gone (phase 0) |
| — | Line cap: no file in scope is over 400 biome lines. conformance.ts is at 400, so no step may add an import line to it (S15c checked). Re-check type-matches.ts after S6. | check |

## Executed differently (phase 2)

- **Contracts per batch:** each batch added the E30 contract entries for the files it created (literals, tuples, function-qualifiers, futures; marks.ts; static-owners.ts), so depcruise's `checkerSurface` held after every commit. S27 added the rest.
- **S14d:** `fixing-toward.ts` had a private `Fixing` that clashes with `system/fixing.ts`'s export. It was renamed `StuckFixing` before the merge.
- **S14g:** `settlingViewOf` stays in `system-reading.ts`, because `waitsOn` there reads it and moving it made a runtime cycle with `system/reading.ts`. `reading.ts` has 9 exports.
- **S22:** the `witnesses/` move pushed `conformance.ts` to 406 lines (lint). Its banner keeps the bare names it had (`declared-witness.ts`, `root-goals.ts`), and the `meetings.ts` import is split into a type import and a value import, so it ends at 399 or fewer.
- **S27b (new):** `computedRequirement` moved from `types/traits/constraints/index.ts` to `resolution/conformance/known-requirements.ts`, whose only users are conformance.ts and known-requirements.ts after S5.
- **S27c (new): 15 more `unit` entries.** The regroups left these modules serving sibling sub-folders: `traits/fields/field-reads.ts`, `type/value-guarantees.ts`, `conformance/witnesses/root-goals.ts`, `flow/build/{parts,places,variants}.ts`, `lifetimes/analysis/state/{bindings,value-change}.ts`, `lifetimes/analysis/captures.ts`, `algebra/{algebra-rules,keys}.ts`, `algebra/emptiness/basic-sets.ts`, `inference/matching.ts`, `inference/settling/fillings.ts` and `traits/constraints/index.ts`. Phase 3's N20 and N21 are among them.
- **Docs:** `heldType` left the reuse line of value-walk.ts, since it is now must-use's private fold. must-use's banner names it.
- **Review (mezu):** decisions moved with the code into the split files' banners; `unaliasedTypes` became private to `spellings.ts`; `types/type/` gained `functions/` (function-types, function-qualifiers, function-slots, futures, with their tests) and `fields/` (field-order, field-defaults, field-projections, struct-constraint-model), so E31 is `types/type=18`; unit reasons say what makes each file one unit. S8 keeps its own `FieldAnnotations` interface: a `Pick<Annotations, …>` would import the class a root wires, which counts json-forms as its user again.
- **Scan** (tsm 5387423, the new `--root`): main 280 misplaced / 34 crowded / 50 wide; this branch 205 / 22 / 27. No (symbol, home) pair is new against main. Under `types/`, `resolution/` and `rules/`, no hit, no crowded folder and no wide file remains.

## To file

- None behaviour-level from this scope.
