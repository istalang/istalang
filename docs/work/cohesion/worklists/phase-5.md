---
description: "cohesion 2 work list for phase 5 — runtime, definition, stdlib, codegen, live, editor, formatter, cli, project; read when executing that phase"
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [cohesion, worklist]
---

# Phase 5 work list: runtime, definition, stdlib, editor, formatter, cli, project

## Scope

- Source: [research-raw/rest.md](../research-raw/rest.md), reconciled with [decisions.md](../decisions.md) and the residual scan (`tsm cohesion src` with phase 0's tsm.json: 78 misplaced rows, 10 crowded folders and 7 wide files under the homes `src/{runtime,stdlib,definition,codegen,live,editor,formatter,cli,project}/`, plus `src` itself).
- Proof: every step below was replayed in memory (`tsm run -n`), followed by a whole-project scan with the ENCODE flags. That scan has **0 rows** under these homes and no new row elsewhere; the only change outside them is two renamed paths in rows that phase 4 owns (see Conflicts). Cycles: no new strongly connected component. The three that exist today (the `run/` one, `completion/expected↔place↔grammar/expression↔literal-field`, `run/instances↔objects`) keep their members.
- Paths into `src/compiler/` are today's. Phase 1 (and 4) may move them (see "Phase 1 paths"). Write each contract at the path the file has when this phase runs.
- Record every operation in the partition's replay script (decisions.md, Replay). After each step, run `tsm mentions --moved` and fix what it lists.

Row ids: `M#` is a misplaced row (home: declaring file → symbols), `C#` a crowded folder, `W#` a wide file.

## ENCODE

### contract (per file)

| Path | Reason (tsm.json comment) | Rows covered |
|---|---|---|
| src/compiler/compile.ts | The compiler's entry, which the apps and the language service compile through. It is also a root already. | M1 cli/: diagnose, compileProgram; M8 language-service/: diagnoseModule, formattingOf, ModuleDiagnostics |
| src/definition/definition.ts | The Definition envelope: compile encodes it, build embeds it, the host and live read it. | M2 cli/: encodeDefinition; M34 live/: embeddedDefinition; M44 host/: readDefinition, requireDefinitionEnvelope |
| src/definition/operands.ts (after F7) | Frame-local operands and spans: the IR's index vocabulary. | M3 instructions/: fieldIndex; M63 snapshot/: count |
| src/definition/table-ids.ts (after F7) | The one index rule, and references into the Definition's and the snapshot's tables. | M3 instructions/: ConstantId; M63 snapshot/: bindingId |
| src/definition/instructions/instruction.ts | The instruction set and its readings (operands, successors), the IR that every backend and check reads. | M4 validation/: successorsOf |
| src/definition/tables/index.ts | The Definition's tables and the purposes their entries serve. | M5 validation/: Purpose |
| src/definition/tables/types.ts (after F9) | The persisted type table's shapes. | M6 validation/: Field |
| src/definition/tables/type-facts.ts (after F9) | What a type entry tells lowering, codegen and the runtime. | M54 run/: outcomeEncoderOf |
| src/definition/tables/functions.ts | The persisted function table's shapes and their readings. | M7 values/: bodyOf; M42 runtime/: parkAt; M53 run/: ExternFunction |
| src/definition/formats/format.ts | Every persisted format goes through it (AGENTS.md). | M41 runtime/: defineFormat |
| src/definition/formats/binary-format.ts | The versioned binary envelope and content hashes, which every persisted binary shares. | M62 snapshot/: contentHashText |
| src/definition/values/replacing.ts | The value model's one walk that replaces a composite's parts. | M43 runtime/: copied |
| src/definition/values/instance-handles.ts | The one shape of an instance handle, shared by the natives that spawn and the natives that read. | M56 run/: instanceHandle; M68 stdlib/: instanceNameOf |
| src/definition/values/json-values.ts | Values as JSON and back, with its cache, shared by the std, the host boundary and the run. | M57 run/: forgetPlainOf; M69 json/: jsonOfText |
| src/definition/values/declared-values.ts | Reading a value of a declared type by name, for natives and the test runner. | M67 stdlib/: structOf; M78 stdlib/values/: typeArgumentOf, optionalValueOf |
| src/definition/values/kinds.ts (after F8) | Building and narrowing one kind of value. | M64 snapshot/: handleTo; M70 json/: handleTarget; M75 testing/: closureOf |
| src/definition/values/depth.ts (after F8) | A value's persistable depth (§14) and its cache. | M58 run/: forgetDepth; M64 snapshot/: depthOf |
| src/definition/keys/native-keys.ts (after F10) | How a natives table spells its keys, read by the std and the primitive ops. | M66 stdlib/: functionKey, parameterKey; M72 prelude/: referenceKey |
| src/codegen/emit.ts | Codegen's entry and the only backend: the runtime and build emit through it. | M40 runtime/: emitProgram |
| src/runtime/instance-state.ts | The host API's vocabulary (§17.1): where an instance stands. | M48 host/: Finished, Advanced |
| src/runtime/program.ts | The runtime's live start, through which live/ and the goldens start a program. | M36 live/: startLive |
| src/stdlib/natives.ts | The std's natives table, the package export `istalang/stdlib`. | M37 live/: stdNatives |
| src/stdlib/stdlib-loader.ts | The std's ModuleLoader, through which project/ and the server load the std. | M39 project/: stdEnvironment |
| src/project/project.ts | The project entry, through which both apps load a project. | M27 lsp/: findProjectSources |
| src/editor/language-service/workspace.ts | The language service's entry (architecture, workspace contract). | M25 lsp/: Workspace |
| src/editor/lsp/client-protocol.ts | What the server and the VS Code client speak beyond LSP. | M28 vscode-client/: stdSourceRequest |
| src/formatter/format.ts | The formatter's entry, the package export `istalang/formatter`. | M10 language-service/: formatTextWithin |
| src/compiler/parser/parse.ts | The parser's entry. The formatter's lists follow its leading-comma rule. | M33 formatter/layout/: needsLeadingComma |
| src/compiler/program/program.ts | The Program phase's entry. | M38 project/: buildProgram |
| src/compiler/program/program.ts → phase 1's `module-ids.ts` | Module ids and std names, the Program's naming vocabulary. | M65 stdlib/: stdNameOf |
| src/compiler/syntax/expressions/parameters.ts | Syntax readings: the names a parameter binds. | M9 language-service/: parameterNames |
| src/compiler/syntax/expressions/literals/built-types.ts | Syntax readings: what a literal builds. | M11 completion/: buildsShared |
| src/compiler/syntax/statements/targets.ts (phase 1/4: `declared-targets.ts`) | Syntax readings: the nodes that declare targets. | M12 completion/: ownsTargets |
| src/compiler/syntax/items.ts | Syntax vocabulary: where items may stand (§5.1). | M16 grammar/: moduleItemWords |
| src/compiler/syntax/tokens/grammar-words.ts (phase 1: `tokens/words/followers.ts`) | Syntax vocabulary: what follows a modifier. | M17 grammar/: topLevelFollowers |
| src/compiler/syntax/patterns.ts (phase 1: `patterns/readings.ts`) | Syntax readings of patterns. | M20 patterns/: HeadedPattern |
| src/compiler/syntax/tree/positions.ts (phase 1: `tree/span-order.ts`) | The order of spans in a tree. | M22 navigation/: startTogether |
| src/compiler/syntax/declarations/module-directives.ts | Syntax readings of imports and exports (§13.1). | M29 formatter/: isBoundByAll |
| src/compiler/scanner/characters.ts (phase 1: `syntax/tokens/lexical/characters.ts`) | The lexical vocabulary: which text spells a name. | M21 navigation/: spellsName |
| src/compiler/binder/entities.ts (phase 1: `entities/index.ts`, `entities/implicit-parameters.ts`) | The binder's entity vocabulary. | M13 places/: namesType; M24 reading/: isImplicitParameter |

The syntax, binder, program and parser entries are cross-scope. If phase 1's or phase 4's list already carries the same file, keep a single entry.

### unit

Each was checked with `--unit`: none is reported misplaced.

| Path | Reason (tsm.json comment) | Rows covered |
|---|---|---|
| src/runtime/natives/ (after F3) | The Natives seam: a native's context, its capabilities and how it panics, shared by the std and the runtime. | M60 run/: panicOf, exhaustsStack (the row's `requireNatives` is F3) |
| src/runtime/random-draws.ts | The `seed` seam: seed derivation and draws, for the host and the run. | M49 host/: instanceSeed; M61 run/: drawOf |
| src/runtime/clock.ts | The Clock seam, with real and manual time. | M35 live/: realTime |
| src/stdlib/values/ | What every native receives and returns. | M71 math/: float; M76 time/: textPayloadOf; M77 time/: resultStruct, itemStruct, itemExtern |
| src/editor/language-service/reading/ | What features read of a module at a spot (AGENTS.md). | M19 grammar/: tokenBefore; M23 navigation/: stringLiteralAt |
| src/formatter/layout/ | The line-breaking layer under every printer. | M30 expressions/: asCompact; M31 lastCodeText; M32 oneLine |
| src/editor/language-service/completion/expected.ts | The type expected at a place and what only it admits: bare variants and the expected literals (its banner). | M14 places/: expectedLiterals; M18 grammar/: expectedVariants, isBareVariant |
| src/editor/language-service/signatures/call-at.ts | The call around a cursor and the parameter an argument gives, read alike by signature help and completion (its banner). | M15 places/: argumentParameterAt |
| src/project/project-files.ts | The ProjectFiles seam: the disk, or the open documents laid over it (its banner). | M26 lsp/: overlaidFiles |
| src/stdlib/positions.ts | Sequence positions: the index, slice and selection rules for arrays and strings. | M73 prelude/: sliced, selected, splicesOf |
| src/stdlib/ranges.ts | A range's values: what it counts and what it reaches. Its test holds the two in agreement. | M74 prelude/: reaches |
| src/definition/formats/avro/avsc-types.ts (after F11) | avsc's types as the avro folder names them. | the new row F11 creates (kinds/: WrappedUnionType) |

### max-entries-for

| Glob=n | Reason | Rows |
|---|---|---|
| `src=11` | The top-level folders are toolchain features (AGENTS.md). live/ can't fold into codegen/ (the two import each other) or into runtime/ (the runtime may not import the std). | C `src` (11). No other work list owns it. |
| `src/stdlib=22` | One folder per std module that has natives (13), beside the registry and loader files. Adding a module's natives raises the count on purpose. | C `src/stdlib` (22) |

## FIX (in order)

Every destination stays inside its layer's depcruise prefix (`runtime`, `definition`, `editor/language-service`, `editor/lsp`, `formatter`), so no layer key changes. The two definition→runtime moves (F4, F5) import only `definition/`, `foundation/text` and `foundation/structures`, which the runtime may import. Their importers are runtime files only (`tsm imports`/`importers`).

| Step | Operations | Clears | Travels / notes | Docs by hand (beyond tsm's rewrites) |
|---|---|---|---|---|
| F1 | `tsm move src/runtime/boundary src/runtime/host/boundary` | M45 host/: recordExternSignatures; M46 withHost; M47 startOf, jsonIn, checkJsonOut | Its tests move with it. boundary/ imports no host/ file, so the move makes no cycle. `HostExterns` stays reachable for cli/ and live/. | AGENTS.md `runtime/` line (`boundary/`); architecture.md tree (`boundary/` row goes under `host/`) |
| F2 | `tsm move src/runtime/host/{resident,commits,waiting}.ts src/runtime/host/instances/`; `tsm move src/runtime/snapshot src/runtime/host/instances/`; `tsm move src/runtime/host/live-runs.ts src/runtime/host/live-runs/index.ts`; `tsm move src/runtime/host/open-runtimes.ts src/runtime/host/live-runs/`; `tsm move-symbol src/runtime/run/invocations.ts hearsNothing src/runtime/host/instances/snapshot/restore.ts` | M50 host/: Replay, snapshotFormat; M51 restore; M52 snapshotOf; C runtime/host (12→10) | hearsNothing follows the ruling: without the move, the snapshot move would flag it. resident.ts already imports restore.ts, so there is no cycle. restore.ts is 382 lines by wc and under Biome's limit (checked). | AGENTS.md (`snapshot/`); architecture.md tree (open-runtimes, `snapshot/` rows); runtime.md: §Snapshots heading `snapshot/`, `host/live-runs.ts`, `open-runtimes.ts` |
| F3 | `tsm move-symbol src/runtime/natives.ts requireNatives src/runtime/run/natives.ts` (it becomes private); `tsm move src/runtime/natives.ts src/runtime/natives/index.ts`; `tsm move-symbol src/runtime/natives/index.ts Panic,wholeStack,stackSite,panicOf,exhaustsStack src/runtime/natives/panic.ts --banner …`; `tsm move-symbol src/runtime/natives/index.ts WithInstances,WithContexts,NativeContexts,ContextCall,CallMaker,WithTesting,TestWatch src/runtime/natives/instance-capabilities.ts --banner …`; `tsm move-symbol src/runtime/natives/index.ts WithFutures,HostFilling,WithWeakSide,WithResources,WithRandom,WithLogs,WithRun,WithEncodings,NativeEncodings src/runtime/natives/run-capabilities.ts --banner …` | M60 run/: requireNatives (panicOf and exhaustsStack go to the natives/ unit); W runtime/natives.ts (28) | Private helpers that travel: `limits`, `stackExhausted` → panic.ts; `NativeInstances`, `NativeTesting` → instance-capabilities.ts; `NativeFutures`, `ResolverState`, `NativeWeakSide`, `NativeResources`, `NativeRandom`, `NativeLogs` → run-capabilities.ts. index.ts keeps NativeContext, ValueChanges, Native, Natives, NativeCapabilities, FullNativeContext (6). Panic sits in its own file so index ↔ capabilities stays acyclic. depcruise `std-loader-reaches-natives` still matches through `^src/runtime/`. | index.ts banner (its panic paragraph moves to panic.ts); stdlib-and-natives.md lines for `Native…Panic`, `WithFutures…`, `WithRandom…WithTesting`, recipe step 1 (`natives.ts` → `natives/run-capabilities.ts` or `instance-capabilities.ts`, and `NativeCapabilities` in `natives/index.ts`); codegen.md (`runtime/natives.ts` → `runtime/natives/panic.ts`); architecture.md tree `natives.ts` row; AGENTS.md (`natives.ts` → `natives/`) |
| F4 | `tsm merge src/definition/traces.ts src/runtime/run/traces.ts` | M55 run/: callerTraceText | Merge the banner by hand ("traces are printed here alone…"). The result is about 185 lines. host/waiting.ts#locationOf then imports from run/ (same layer). | architecture.md definition tree: drop "trace text (traces.ts)" |
| F5 | `tsm move src/runtime/run/{lifetimes,disposal,weak-references,resources}.ts src/runtime/run/holders/`; `tsm move src/definition/values/written-json.ts src/runtime/run/holders/`; `tsm move src/runtime/run/{places,value-builders,primitives,closure-calls,instantiation,traces}.ts src/runtime/run/compiled/`; `tsm move src/runtime/run/{executions,ready-queue,settling,timers,panic-guard,transients,transient-scope}.ts src/runtime/run/executions/`; `tsm move src/runtime/run/{instances,invocations,context-constants,end-watches,world,arrivals,remote-calls,slots}.ts src/runtime/run/instances/` | M59 run/: WrittenJson; C runtime/run (30→9) | The root keeps run.ts, capabilities.ts (the only user of weak-references#referentOf), natives.ts, run-primitives.ts and objects/. Tests move with their files. lifetimes.ts is 417 lines by wc and under Biome's limit (checked). | architecture.md run/ tree rows; architecture.md definition tree (written-json.ts leaves values/) |
| F6 | `tsm move src/runtime/run/natives.ts src/runtime/run/externs.ts` | cleanup (rest.md §4.4) | The name is about the externs a program binds, so it no longer collides with runtime/natives/ and the std's natives.ts files. | architecture.md run/ tree row |
| F7 | `tsm move-symbol src/definition/operands.ts indexSchema,index,moduleId,functionId,typeId,constantId,objectId,bindingId,FunctionId,TypeId,ConstantId src/definition/table-ids.ts --banner …` | W definition/operands.ts (18); M3 and M63 are then encoded | table-ids.ts exports `index` plus 9, and `indexSchema` stays private there. operands.ts keeps 9 and imports `index`. Moving the index rule with the table ids keeps the shared helper from being re-exported from operands.ts, which would make 11. | operands.ts banner (keep the frame-local list); lowering-and-ir.md renumbering line (`operands.ts` → `table-ids.ts`) |
| F8 | `tsm move-symbol src/definition/values/values.ts elementsOf,mapValueOf,closureOf,handleTarget,handleTo,externValue src/definition/values/kinds.ts --banner …`; `… value,integer,externPayload src/definition/values/on-disk.ts --banner …`; `… maximumDepth,depthOf,forgetDepth src/definition/values/depth.ts --banner …`; `… samePayload src/definition/values/equality.ts` | W definition/values/values.ts (20) | The private zod schemas (float, tuple, struct, …) go to on-disk.ts. `depths` and `compositeDepthOf` go to depth.ts. samePayload becomes private in equality.ts, whose banner owns "an extern value by its payload's JSON". values.ts keeps 10: Value, ValueOnDisk, CompositeValue, ExternValue, ClosureOf, isComposite, childValues, withChildValues, specialFloats, SpecialFloat. | values.ts banner (the float-tags paragraph → on-disk.ts, the depth paragraph → depth.ts); values-and-equality.md: the `isComposite, elementsOf…` line and the `childValues…samePayload` line |
| F9 | `tsm move-symbol src/definition/tables/types.ts typesIn,lifetimeOf,Lifetime,sameRepresentation,representationOf,Representation,hasRole,outcomeEncoderOf,isResourceType,disposeOf src/definition/tables/type-facts.ts --banner …` | W definition/tables/types.ts (18); M54 is then encoded | `reachesDisposable` travels. types.ts keeps 8 (the persisted table, which changes with the format version). | codegen.md (`definition/tables/types.ts`, `lifetimeOf`); boundary.md (`isResourceType`); lowering-and-ir.md (`hasRole`, `isResourceType` "in" line) |
| F10 | `tsm move src/definition/extern-key.ts src/definition/function-keys.ts src/definition/keys/`; `tsm move-symbol src/definition/keys/extern-key.ts WrittenType,NativeParameter,NativeKeys,namedKey,functionKey,parameterKey,referenceKey,nativeKeysOf src/definition/keys/native-keys.ts --banner …` | W definition/extern-key.ts (12); C definition (11→10, with F4 and F7) | `nativeKey`, `keyParameterOf`, `typeOf` and `ReferenceKey` travel. `KeyParameter` becomes exported from extern-key.ts (5 exports), so types are still spelled in one place. | modules-and-names.md (`externKey`, `nativeKey…` line) |
| F11 | `tsm move src/definition/formats/avro/{bigint,constant,json,record,tuple,union}-type.ts src/definition/formats/avro/kinds/` | C definition/formats/avro (12→7) | This creates the row kinds/: avsc-types#WrappedUnionType, which the avsc-types.ts unit covers. `avscBuffers` (depcruise) keeps its path. Biome's `avro/**` override covers kinds/. | none |
| F12 | `tsm move src/editor/language-service/hover.ts src/editor/language-service/hover/index.ts`; `tsm move src/editor/language-service/{hover-code,type-links}.ts src/editor/language-service/hover/` | C editor/language-service (12→10) | type-links' users are hover/index.ts and the lsp provider (a root). M10 stays (format.ts contract). | architecture.md language-service row (`hover.ts` → `hover/`) |
| F13 | `tsm move src/editor/language-service/completion/placeholder.ts src/editor/language-service/completion/placeholder/index.ts`; `tsm move src/editor/language-service/completion/placeholder-check.ts src/editor/language-service/completion/placeholder/check.ts` | C editor/language-service/completion (11→10) | placeholder.ts is 418 lines by wc and under Biome's limit (checked). | none |
| F14 | `tsm move src/editor/lsp/providers/{alias-fixes,formatting}.ts src/editor/lsp/providers/edits/` | C editor/lsp/providers (11→10) (ruling) | The root glob `providers/**/*.ts` already covers it. | AGENTS.md `lsp/` line (add `edits/`); architecture.md lsp row |
| F15 | `tsm move-symbol src/formatter/layout/lists.ts itemLines,spacedDeclaration,blankBetween,hasComments,keepsItsLines src/formatter/layout/item-lines.ts --banner …` | W formatter/layout/lists.ts (13) | The private spacing helpers and `holdsComments` travel. lists.ts keeps 8 (lists in brackets). | lists.ts banner (its first bullet moves) |
| F16 | `tsm move-symbol src/editor/language-service/completion/presentation/presenting.ts called,calledOrNamed,constructed,annotationValue,functionGivenAsValue,variantGivenAsValue src/editor/language-service/completion/presentation/accepted-text.ts --banner …` | W presenting.ts (11) | presenting.ts keeps 5 (what every presenter works from). | presenting.ts banner (its second paragraph moves) |
| F17 | Delete the depcruise rules `runtime-held-walk` and `runtime-raw-register-write` from `.dependency-cruiser.mjs` | cleanup (rest.md §4.1) | Both name files that no longer exist (`runtime/lifetimes/holders.ts`, `runtime/interpreter/*registers.ts`), so they never match. | none |
| F18 | Add this list's ENCODE entries, each with its reason, to `tsm.json` | — | Phase 6 dedupes them against other phases' entries. | none |

Verify after F18: a whole-project `tsm cohesion src` has no row under these homes, and every row elsewhere is in main (renamed paths aside); also run `tsm cycles`. Then run the partition checks in decisions.md.

## Crowded/Wide

Each is covered in FIX or ENCODE:

| Row | Disposition |
|---|---|
| C runtime/run 30 | F5 |
| C stdlib 22 | max-entries-for |
| C definition/formats/avro 12 | F11 |
| C editor/language-service 12 | F12 |
| C runtime 12 | F1, F2, F3 → 10: clock instance-state natives/ program random-draws refusal store host/ run/ testing/ |
| C runtime/host 12 | F2 → 10 |
| C src 11 | max-entries-for |
| C definition 11 | F4, F7, F10 → 10 |
| C completion 11 | F13 |
| C lsp/providers 11 | F14 |
| W runtime/natives.ts 28 | F3 (6/5/7/9) |
| W values/values.ts 20 | F8 (10/6/3/3 + 1 to equality) |
| W operands.ts 18 | F7 (9/10) |
| W tables/types.ts 18 | F9 (8/10) |
| W layout/lists.ts 13 | F15 (8/5) |
| W extern-key.ts 12 | F10 (5/8) |
| W presenting.ts 11 | F16 (5/6) |

## Superseded (rest.md rows)

| rest.md row | Now | Why |
|---|---|---|
| §1.0 test/, scripts/ (16 hits) | done in phase 0 (excludes) | Ruling: scan scope |
| cli renderDiagnostics C (+ alt: merge into report.ts) | covered by the `src/foundation/**` contract | Ruling: render.ts stays in foundation |
| cli/commands R, lsp/providers R | already in tsm.json | phase 0 |
| definition contract globs (`definition/*.ts`, `instructions/*`, `tables/*`, `values/*`, `formats/*`, `keys/*`) | per-file contracts above | Ruling: contracts are per file |
| C `src/compiler/syntax/**`, `foundation/**` globs, scanner, type-text | per-file cross-scope entries; foundation and type-text are already in tsm.json | Ruling: per file; phase 0 |
| run/: MOVE panicOf, exhaustsStack → run/traces.ts | they stay beside Panic in natives/panic.ts (unit natives/) | Reconciliation: how a native panics keeps one home; rest.md predates `--unit` (D2) |
| completion: SPLIT expected.ts (expectedLiterals → string-text.ts; expectedVariants, isBareVariant → grammar/expression.ts) | unit expected.ts | Reconciliation: its banner makes it the one home of what a place expects and admits. The split also stranded visible.ts (a new row), crowded places/ (11) and enlarged a cycle (simulated). |
| places: MOVE argumentParameterAt → call-argument.ts | unit call-at.ts | Reconciliation: call-at.ts's banner exists so signature help and completion "never disagree on which parameter an argument gives" |
| lsp: MOVE overlaidFiles → lsp/project-loader.ts | unit project-files.ts | Reconciliation: the seam's banner states the overlay as part of its contract. The move would also make project.test.ts import the lsp. |
| prelude: MOVE sliced, selected, splicesOf → arrays.ts; MOVE reaches → range-natives.ts | units positions.ts, ranges.ts | Reconciliation: the position and range rules keep one home each (docs/reuse indexes them there, and the tests pin them together) |
| C clock.ts, random-draws.ts; C `stdlib/values/*`, `formatter/layout/*`, `reading/*` globs | units | `--unit` is stricter than a contract and fits modules that aren't vocabularies |
| C `runtime/natives/*.ts` | unit natives/ | same |
| §3 natives split into index/instances/objects (Panic in index) | index/panic/instance-capabilities/run-capabilities | Panic in index would make index ↔ capabilities a cycle; CallMaker joins ContextCall |
| §3 values.ts split (ValueOnDisk to on-disk.ts) | ValueOnDisk stays; samePayload → equality.ts | Otherwise values.ts keeps 11–13 exports (the variant shapes get exported); simulated |
| §3 operands NEEDS-DECISION | split (F7), with the index rule in table-ids.ts | Ruling: split; the helper placement keeps both files ≤10 |
| §1 hearsNothing alt (optional `hears`) | F2 move | Ruling |
| §2 providers alt max-entries 11 | F14 edits/ | Ruling |
| §2 stdlib optional `sequences/` | not done | 22 is encoded; positions and ranges stay as units |
| §5 contracts no hit needs (`runtime/host/index.ts`, `live/program.ts`) | dropped | A contract only where a row needs one |

## Conflicts

| # | Subject | compiler.md | This list | Recommendation |
|---|---|---|---|---|
| X1 | definition/ contracts for rows under lowering homes (phase 4: function-keys#functionKeyOf, types#sameRepresentation, representationOf, StructuralReference, references#renumbered, primitive-ops#primitiveOfExtern, instructions/calls#Argument, Callee, functions#CodeMode, RegisterEntry) | C-def, glob `src/definition/**` at today's paths | F10 moves function-keys.ts → `definition/keys/function-keys.ts`; F9 moves sameRepresentation and representationOf → `tables/type-facts.ts` (StructuralReference stays in types.ts). The ruling makes contracts per file. Phases 4 and 5 run in parallel. | Ruled: phase 4 adds them (E7–E12) at the paths current when it lands. If phase 5 lands later, its moves rewrite those paths. Phase 5 adds the contract for each definition file it creates (`tables/type-facts.ts`, `keys/`). |

There are no other disagreements. checker-a and checker-b have no rows on these files.

Dependencies (no conflict):
- Phase 1 (S1/S2, the entities and program.ts splits) moves the compiler files that the cross-scope contracts name. compiler.md's paths: parameters.ts → `syntax/expressions/closures/`; built-types.ts → `syntax/expressions/structs/`; targets#ownsTargets → `statements/declared-targets.ts`; grammar-words#topLevelFollowers → `tokens/words/followers.ts`; patterns#HeadedPattern → `patterns/readings.ts`; positions#startTogether → `tree/span-order.ts`; scanner/characters.ts → `syntax/tokens/lexical/characters.ts`; entities → `entities/index.ts` (namesType) and `entities/implicit-parameters.ts` (isImplicitParameter); program#stdNameOf → `program/module-ids.ts`.
- compile.ts is a root (phase 0) and becomes a contract too.

## Cleanup

| Item | Step |
|---|---|
| Dead depcruise rules (§4.1) | F17 |
| `run/natives.ts` shares its name with the seam and the std tables (§4.4) | F6 |
| Exports made private by moves: requireNatives (F3), samePayload (F8), `indexSchema` (F7) | come with those steps |
| Banners that name moved paths (§4.6): store.ts → boundary/extern-signatures.ts, written-json.ts → json-values.ts | tsm rewrites the mentions; check with `tsm mentions --moved` |
| Files ≥400 lines by wc that this phase touches (placeholder.ts 418, lifetimes.ts 417, restore.ts 382) | all are under Biome's limit; no merge goes into them except hearsNothing (2 lines) into restore.ts |

## To file (behaviour/design, not done here)

- `run/holders/lifetimes.ts#owned` invalidates four value-keyed caches by hand (`#values.forget`, `forgetDepth`, `forgetPlainOf`, `written.forget`). A new value-keyed cache must remember to join that list (rest.md §4.3).
- The invariants behind the deleted depcruise rules ("only a commit and a live run walk held state"; "one module writes a register raw"): decide whether today's code needs rules for them.

## Execution (2026-11-27)

Executed on `worktree-coh-p5` as F1–F18, one commit per step, from a replay script (decisions.md, Replay), replayed onto main after phase 4 (`e7ca8333d`). Whole-project scan, with the tsm whose `--root` counts a root as one user among others (ts-refactor 5387423), main → branch: 204 → 136 misplaced, 30 → 20 crowded, 44 → 37 wide. These homes have no row left, no (home, symbol) pair or size row is new against main, and no file joined an import cycle: the `run/` one split into smaller ones. No home this list names shifted under the new `--root`.

Deviations:
- **F3** also moves `unreachableHere` from `run/run.ts` into `run/primitives.ts` (then `compiled/primitives.ts`), beside the other guards generated code uses, and names it in that banner. The natives split puts one more import line into `run.ts`, which pushed it to 401 lines, past Biome's limit.
- **F7:** `table-ids.ts` exports the index rule `indexSchema`, not `index`, and `operands.ts` builds its own `index` from it. Exporting `index` beside `objectId = index` and `bindingId = index` is a duplicate export to knip. table-ids.ts still exports 10.
- **F5:** `transient-scope.ts` goes to `run/objects/`, not `executions/`: `objects/execution.ts` keeps an execution's `TransientScope`, so in `executions/` it made `objects/` and `executions/` import each other. The new folders now import one way (production code), apart from the type-only `objects/execution.ts` → `instances/` `Instance`, which main already had as a root ↔ `objects/` type cycle.
- **F12:** `hover.test.ts` becomes `hover/index.test.ts`. **F14:** `alias-fixes.test.ts` and `formatting.sweep.test.ts` move into `edits/` with their modules.
- **F18:** the cross-scope contracts that phase 1 already lists (followers, patterns/readings, span-order, characters, entities, module-ids, program.ts; parameters.ts and built-types.ts as units) aren't added again. compile.ts, parse.ts and module-directives.ts are added as contracts.
- **F15:** tsm's move-symbol dropped the `builders` destructuring that the moved functions read. solu fixed it (ts-refactor 73fc130), and the replay runs on the fixed tsm.

Filed: Q155 (the hand-invalidated caches in `run/holders/lifetimes.ts#owned`) and Q156 (the invariants of the two deleted depcruise rules), the rows under "To file" above.
