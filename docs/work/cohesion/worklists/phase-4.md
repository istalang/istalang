---
description: "cohesion 2 work list for phase 4 — compiler outside the checker (binder, parser, lowering, scanner, compile) after phase 1: moves, regroups, splits, units and contracts; read when executing that phase"
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [cohesion, worklist]
---

# Phase 4: compiler (rest)

## Scope

- Homes `src/compiler/` (root), binder/, parser/, lowering/, scanner/, alias-rewrites/, compile.ts, and module-directives' `reexportedAs`. It runs after [phase-1.md](phase-1.md) (paths below are post-phase-1).
- Source: [research-raw/compiler.md](../research-raw/compiler.md) B1, P1, L1, §2–§3. ND-1 (whole-file option B) is now `--unit` (decisions.md D2).
- Phase 1 already took the foundation rows (`src/foundation/**` contract; render.ts stays: decisions.md).
- **Proof.** Replayed on a copy after phase 1 (scratch simulation): typecheck green; `tsm cycles --runtime` empty; `depcruise src` clean; biome's 400-line rule passes in scope. Scan, with phase 1's and this list's ENCODE flags and the root removal R1: **221 misplaced, 0 misplaced units** (304 after phase 1). Rows left in scope: none. `parse.ts` needsLeadingComma is a formatter/ home, so WL5's. Crowded and wide left in scope: none.
- [README.md](README.md) §Conventions applies.

## ENCODE

| # | Kind | Path (after this phase's steps) | Reason (tsm.json comment) | Rows it clears (home ← symbols) |
|---|---|---|---|---|
| E1 | contract | src/compiler/binder/bindings.ts | Bind's phase contract (architecture, Phase contracts: bind); its constructors build BoundName. | binder/link/ ← asBinding, aliasName |
| E2 | contract | src/compiler/binder/module/module-bindings.ts (after B4) | Module binding's output to linking: a module's bindings and the declared stamps link reads. | binder/link/ ← ModuleBindings, declaringModuleOf |
| E3 | contract | src/compiler/binder/function-names.ts | Bindings' NamedFunction vocabulary, read by the checker, editor and link. | checker/ ← uniqueFunctions |
| E4 | contract | src/compiler/scanner/scan.ts | The scanner's entry, which the parser composes (layer entry). | parser/ ← scanWithGoals |
| E5 | contract | src/compiler/compile.ts | The compiler's entry the apps call (cli compile-entry, editor workspace); it is also a root. | cli/ ← diagnose, compileProgram; editor/language-service/ ← diagnoseModule, formattingOf, ModuleDiagnostics |
| E6 | contract | src/compiler/syntax/declarations/module-directives.ts (after B5) | Import and export directive nodes. | formatter/ ← isBoundByAll |
| E7 | contract | src/definition/instructions/calls.ts | Definition IR: call instructions (architecture, Layers: definition is a contract). | lowering/ ← Argument; lowering/calls/ ← Callee |
| E8 | contract | src/definition/tables/functions.ts | Definition IR: the function table. | lowering/ ← CodeMode; lowering/functions/ ← RegisterEntry |
| E9 | contract | src/definition/references.ts | How a Definition's references renumber. | lowering/tables/ ← renumbered |
| E10 | contract | src/definition/instructions/primitive-ops.ts | Definition IR: primitive operations. | lowering/tables/instances/ ← primitiveOfExtern |
| E11 | contract | src/definition/tables/types.ts (+ `type-facts.ts` after WL5's split) | The type table and what an entry tells lowering, codegen and the runtime. | lowering/tables/instances/ ← sameRepresentation; type-table/ ← representationOf, StructuralReference |
| E12 | contract | src/definition/function-keys.ts (`definition/keys/function-keys.ts` after WL5) | The persisted key number (definition.md, Names). | lowering/tables/keys/ ← functionKeyOf |
| E13 | unit | src/compiler/binder/link/module-links.ts | What linking found for one module, shared by the linker's parts. | link/top-level/ ← localBinding (new after B6) |
| E14 | unit | src/compiler/parser/grammar/word-parselets.ts | Parselet tables keyed by the word lists, and a modifier's lookahead over the same contract (banner). | grammar/statements/ ← followsModifier |
| E15 | unit | src/compiler/parser/grammar/layout/bodies.ts | Layout variants over private parseBodyOf. | grammar/ ← parseBody; declarations/ ← parseDocumentedMembers, parseDocstringBelow; parts/bodies/ ← parseDocumentedBody |
| E16 | unit | src/compiler/parser/grammar/layout/docstrings.ts | One docstring rule over private parseDocstring. | declarations/ ← documentedBy |
| E17 | unit | src/compiler/parser/grammar/layout/index.ts | Line layout over private parseLines. | grammar/ ← parseItemEntries; declarations/ ← parseModuleLines; expressions/ ← parseBlockBraces |
| E18 | unit | src/compiler/parser/grammar/layout/continuations.ts | Continuation lines. | grammar/ ← skipDeeperLines; expressions/ ← moveToContinuation |
| E19 | unit | src/compiler/parser/grammar/layout/item-breaks.ts | Where an item breaks. | grammar/ ← atPostfix; expressions/ ← onOperandLine; parts/types/ ← eatContinuing |
| E20 | unit | src/compiler/parser/grammar/parts/bodies/blocks.ts | An item parsed whole wherever it stands (private parseAnyItem). | declarations/ ← parseDocumentedStatementBody, parseModuleItem |
| E21 | unit | src/compiler/parser/grammar/parts/heads.ts | Function heads over private readHead. | declarations/ ← parseFunctionHead |
| E22 | unit | src/compiler/parser/grammar/parts/types/structs.ts | Field rules over private parseDeclaredField and fieldRules. | declarations/ ← declaredFieldRules, variantFieldRules |
| E23 | unit | src/compiler/parser/grammar/parts/spreads.ts | A spread, wherever a list takes one. | expressions/ ← parseSpread |
| E24 | unit | src/compiler/parser/grammar/parts/field-headers.ts | Field headers over private plainName. | expressions/literals/ ← fieldLoopKeyName |
| E25 | unit | src/compiler/lowering/tables/instances/index.ts | What one entry is (BodyOwner and its queries). | lowering/calls/ ← ownerInstance; tables/keys/ ← ownerModule (new after L6) |
| E26 | unit | src/compiler/lowering/tables/keys/instance-keys.ts (after L7) | Instance keys and names, over private ownerKey, bodyKey, ownerName. | functions/fits/ ← conversionName |
| E27 | unit | src/compiler/lowering/tables/keys/entry-keys.ts | How entries are keyed. | tables/std/ ← spellsOnlyStd (new after L6) |
| E28 | unit | src/compiler/lowering/tables/keys/extern-keys.ts | An extern's key and its declared type, both persisted (banner). | synthesized/boundary/ ← declaredTypeOf |
| E29 | unit | src/compiler/lowering/tables/function-table.ts | The interned function table. | tables/std/ ← FunctionTable (new after L6) |
| E30 | unit | src/compiler/lowering/tables/entries.ts | Entry declarations. | synthesized/boundary/ ← HostExternDeclaration |
| E31 | unit | src/compiler/lowering/flow/writer.ts | flow/'s entry. | lowering/functions/ ← writeFlow |
| E32 | unit | src/compiler/lowering/flow/waits/prelude.ts (after L3) | The prelude's waiting, as flow and synthesized code call it. | lowering/flow/ ← decidedAt; synthesized/ ← awaitFuture |
| E33 | unit | src/compiler/lowering/functions/bodies.ts | Function bodies. | lowering/flow/ ← nestedSpanOf |
| E34 | unit | src/compiler/lowering/functions/modes.ts | Code modes. | functions/fits/ ← builtKindOf |
| E35 | unit | src/compiler/lowering/functions/fits/index.ts | Fits over shared fittedArguments. | synthesized/ ← fittedResult |
| E36 | unit | src/compiler/lowering/calls/closed-calls.ts | Closing a call. | synthesized/ ← closeWitness |
| E37 | unit | src/compiler/lowering/values/members/index.ts | The one module that reads, builds and tests union members (banner). | functions/fits/ ← asBase |
| E38 | unit | src/compiler/lowering/values/members/held-steps.ts (after L9) | Reading a held member out of its holder. | flow/places/ ← heldSteps |
| E39 | unit | src/compiler/lowering/values/operators.ts | Built-in operators on values. | lowering/flow/ ← ordered |
| E40 | unit | src/compiler/lowering/values/optionals.ts | The one place that tests for none (banner). | lowering/flow/ ← branchOnPresent; flow/places/ ← insideOptional |
| E41 | unit | src/compiler/lowering/values/variant-values.ts | Variant values (payloadOf, payloadOr). | synthesized/ ← payloadOr |
| E42 | unit | src/compiler/lowering/synthesized/boundary/host-externs.ts | The host-extern feature (entries, calls, JSON). | lowering/functions/ ← hostCallOf, writeHostCall |
| R1 | root (remove) | `src/compiler/lowering/functions/index.ts` | Drop the root. The units above carry its rows, and the root hid code-entry's second user, so code-entry read as misplaced. Simulated: dropping it adds no row. | lowering/synthesized/ ← codeEntry |

Kept as they are: roots `binder/module/bind-module.ts`, `binder/link/index.ts` and `lowering/tables/tables.ts`. Dropping any one of them adds rows (simulated): transientsOf and unresolvedName; bindDeclaration and bindPattern; declaredTypesOf. Root `parser/grammar/index.ts` clears no row today; it stays as phase 0 set it.

E7–E12 sit in WL5's partition (definition/). Ruled: this phase adds them, at the paths current when it lands. If phase 5 lands first, map each path through its report. Phase 5 contracts the files it creates.

## FIX (ordered)

`B=src/compiler/binder`, `G=src/compiler/parser/grammar`, `L=src/compiler/lowering`.

### Binder

| Step | Operation | Clears / notes |
|---|---|---|
| B1 | `tsm move $B/module/flow.ts $B/constructs/flow.ts` | binder/constructs/ ← bindConditionValue, underCondition, underLoop, underFields. It adds no edge: constructs already import module/. Edit `src/compiler/AGENTS.md` ("`module/flow.ts` holds where bindings are visible"). |
| B2 | `tsm move-symbol $B/module/local-binder.ts holdsNoNames,bindRejected $B/constructs/shared-handlers.ts --banner '…'` | binder/constructs/ ← holdsNoNames, bindRejected. Banner: the handlers several construct tables share. Constructs don't import each other. |
| B3 | `tsm move $B/naming.ts $B/module/naming.ts` | binder/module/ ← namingViolation. unresolvedName (link/index.ts) stays clear through that root. |
| B4 | `tsm move $B/module/declared.ts $B/module/module-bindings.ts`; `tsm move-symbol $B/module/bind-module.ts ModuleBindings $B/module/module-bindings.ts` | Then E2. `Declared` turns private. Rewrite the banner: a module's bindings as module binding hands them to linking. No cycle: it imports the LocalResult and ModuleScope types only. |
| B5 | `tsm move-symbol src/compiler/syntax/declarations/module-directives.ts reexportedAs $B/link/re-exports.ts` | binder/link/ ← reexportedAs (its only user). module-directives: 11 → 10. Then E6. |
| B6 | `tsm move $B/link/top-level.ts $B/link/top-level/index.ts`; `tsm move $B/link/top-level-rules.ts $B/link/top-level/rules.ts`; `tsm move $B/link/exported.ts $B/link/export-directives.ts $B/link/star-imports.ts $B/link/top-level/` | Crowded link (13 → 9): index, declaring, module-links, qualifiers, re-exports, primitive-homes, testing-patterns, unseen-functions, top-level/. top-level/ = linking one module's top level: its imports, star imports, export directives named for tools, and the rules it keeps. New row localBinding → E13. |

### Parser

| Step | Operation | Clears / notes |
|---|---|---|
| P1 | `tsm move src/compiler/parser/layout $G/layout`; `tsm move src/compiler/parser/cursor/recovery.ts src/compiler/parser/cursor/recovery.test.ts $G/layout/` | grammar/ ← parseEnclosed, parseGroup, attachAnnotations, … (layout and recovery: only the grammar uses them). The remaining per-export rows are E15–E19. `cursor/` keeps index, regions, tokens. `grammar/` = 10 entries. |
| P2 | `tsm move-symbol $G/layout/recovery.ts Enclosed,CommaSeparated,DelimitedList,parseEnclosed,parseList,parseEnclosedIn,parseDelimited,GroupShapes,parseGroup,parseCommaSeparated,atListSeparator,takeListSeparator $G/layout/lists.ts` | Wide recovery (11): lists 7, recovery 6. tsm exports describeCloser and skipUnexpected (shared). The banner's "bracketed lists and recovery" splits in two. |
| P3 | `.dependency-cruiser.mjs`: add rule `parser-layout-imports-grammar` (from `${parserGrammar}layout/` to `parserCategory` or `${parserGrammar}parts/`) | Layout sits beneath parts (simulated: layout imports neither). Update the header comment and `src/compiler/AGENTS.md` ("machinery shared by all categories"). |
| P4 | `tsm move-symbol src/compiler/parser/cursor/regions.ts blockBracesRegion,blockRegion,oneLineRegion src/compiler/parser/cursor/line-regions.ts` | Wide regions (11 → 9; tsm exports `plain`). |
| P5 | `tsm move $G/expressions/operators.ts $G/expressions/operators/prefix.ts`; `tsm move-symbol $G/expressions/operators/prefix.ts parseOpenRange,parseRangeRest,parseRangeEnd,parseRangeStep,rangeParselet $G/expressions/operators/ranges.ts`; `tsm move-symbol $G/expressions/operators/prefix.ts isParselet,upcastParselet,removedFloorDivision,binaryParselet,notInParselet,parseBinaryRest,comparisonsOf,reportMixed $G/expressions/operators/infix.ts` | Wide operators (13): prefix 7 (advancePrefix exported), ranges 2, infix 5. tsm operations only. `grammar/expressions/` stays at 9 entries. |
| P6 | `tsm move $G/parts/blocks.ts $G/parts/cases.ts $G/parts/conditions.ts $G/parts/bodies/`; `tsm move $G/parts/constraints.ts $G/parts/levels.ts $G/parts/operands.ts $G/parts/structs.ts $G/parts/types/` | Crowded parts (13 → 8): bodies/ (what follows a header), types/ (written types, constraints, struct fields). depcruise `${parserGrammar}parts/` already covers sub-folders. |

### Lowering

| Step | Operation | Clears / notes |
|---|---|---|
| L1 | `tsm move $L/flow/parts.ts $L/flow/places.ts $L/flow/places/`; `tsm move $L/values/keyed-fields.ts $L/flow/places/` | lowering/flow/ ← readKeyed, writeKeyed. It also drops values/ → functions/fits (keyed-fields imports fittedIn). |
| L2 | `tsm move $L/flow/uses.ts $L/flow/held-reads.ts $L/flow/reads/` | How a flow reads its values; only writer.ts uses them. |
| L3 | `tsm move $L/flow/flow-waits.ts $L/flow/waits/index.ts`; `tsm move $L/flow/waypoints.ts $L/flow/waits/`; `tsm move $L/calls/waits.ts $L/flow/waits/prelude.ts` | lowering/flow/ ← decidedAt. awaitFuture → E32. Crowded flow (12 → 9): writer, layout, exits, operations, flow-end, variables, places/, reads/, waits/. |
| L4 | `tsm move $L/tables/any-entries.ts $L/tables/entry-roles.ts $L/tables/type-table/` | type-table/ ← anyEnum; roleOf, externRoles, enumRoles (whole file). |
| L5 | `tsm move $L/tables/std-lowering.ts $L/tables/std-lowering.test.ts $L/tables/std-reuse.ts $L/tables/kept-entries.ts $L/tables/std/` | The std's entries lowered once and taken over. |
| L6 | `tsm move $L/tables/instances.ts $L/tables/instances/index.ts`; `tsm move $L/tables/own-entries.ts $L/tables/stencils.ts $L/tables/stencils.test.ts $L/tables/instances/`; `tsm move $L/tables/entry-keys.ts $L/tables/extern-keys.ts $L/tables/key-order.ts $L/tables/names.ts $L/tables/keys/` | Crowded tables (19 → 10): constants, entries, function-table, parameter-types, requests, tables, std/, keys/, instances/, type-table/. New rows (spellsOnlyStd, FunctionTable, ownerModule) → E25, E27, E29. |
| L7 | `tsm move-symbol $L/tables/instances/index.ts nestedKey,ownerKey,bodyKey,nestedName,ownerName,instanceKey,instanceName,conversionName $L/tables/keys/instance-keys.ts` | Wide instances (12 → 8; tsm exports hasInstance). Instance spellings join keys/. |
| L8 | `tsm move …/table-keys.test.ts`, `recursive-names.test.ts` → `keys/`; `closure-equality.test.ts`, `type-table.test.ts` wherever their subject now is (`tsm imports`) | Tests sit beside their code. |
| L9 | `tsm move-symbol $L/values/members/holdings.ts readHeld,heldSteps $L/values/members/held-steps.ts --banner '…'` | Wide holdings (12 → 10). Banner: reading a held member out of its holder. Then E38. |

Docs: hand-edit the `mention` rows (simulated):
- `docs/arch/architecture.md` (13: Folders, the bind and check rows);
- `docs/reuse/syntax-and-trees.md` (5);
- `docs/reuse/lowering-and-ir.md` (4);
- `docs/reuse/modules-and-names.md`, `docs/arch/definition.md`, `src/compiler/AGENTS.md`;
- the banners of `lowering/tables/type-table/index.ts`, `parser/grammar/parts/bodies/blocks.ts`, `grammar/expressions/branches.ts`, `grammar/expressions/literals/indented-values.ts`, `lowering/synthesized/index.ts`, `lowering/functions/index.ts` and `functions/fits/index.ts`.

Also `docs/proposals/done/19-narrowing.md` and `5-indented-values.md`, which tsm rewrites.

Cycle and layer checks: `tsm cycles --runtime` empty after all steps. depcruise clean with P3. The moves stay inside their layers: binder, parser and lowering are prefixes. `waits` → `flow/waits/prelude.ts` imports calls/emit-call, which imports nothing in flow/.

## Superseded

| Report row (compiler.md) | Ruling |
|---|---|
| ND-1 options A/B (contract or `--whole-file`) | `--unit` shipped (D2): E13–E42, each proven by the scan. |
| followsModifier → MOVE to grammar/statements/variables.ts | unit word-parselets.ts (E14). Its banner owns "a modifier's lookahead reads … the same contract"; the helper is generic over modifiers. |
| link regroup: `publications/` + `top-level/` | Simulated: it adds 6 rows (top-level/index.ts is the hub of exported, export-directives and star-imports). B6 groups those under top-level/ instead. |
| holdings: anyConverted, heldInAny, IntoAny → values/into-any.ts | Simulated: a runtime cycle (holdings uses both; into-any → members/index → holdings). L9 splits readHeld and heldSteps instead. memberValue was tried too, and also cycles. |
| parser operators.ts: export prefix/infix parselet tables | P5 splits the file with tsm operations only, no hand patch. |
| binder/module/declared.ts: contract as it stands; ModuleBindings uncovered (row new since 2be83dce4) | B4 + E2: one file holds module binding's output to link. |
| code-entry.ts (row new since 2be83dce4) | R1. |
| §5 `"src/compiler/program/**"`, `parse.ts` contracts | program: phase 1 per-file. parse.ts row is formatter/ home: WL5 (rest.md: same verdict). |
| `"src/definition/**"`, `checker/surface/**` placeholders | per-file E7–E12; checker surface: phase 0 already lists it. |
| render.ts → cli/report.ts | decisions.md: stays (phase 1 notes it). |

## Conflicts

| Item | Other report | This list | Recommendation |
|---|---|---|---|
| definition contracts | rest.md: globs `src/definition/*.ts`, `instructions/*.ts`, `tables/*.ts`, … | per file E7–E12 | decisions.md: per file. WL5 lists every definition file it contracts; reuse E7–E12. |
| `definition/function-keys.ts` | rest.md: `definition/keys/` + contract | contract (E12), path after WL5 | Agree. Only lowering computes it today, but the number is persisted format (definition.md), so it stays in definition. |
| `definition/tables/types.ts` | rest.md: split into types.ts + type-facts.ts | E11 names both | Agree; E11 follows WL5's paths. |
| compile.ts rows under cli/ and editor/ homes | rest.md: none (new since 2be83dce4) | contract E5 | WL5 must not list them again. |
| `checker/resolution/conformance/conformance.ts` reaches 401 (biome) after phase 1's declarations split (two type imports) | checker-b.md: no split planned | phase 1 must keep it ≤ 400 | Phase 1 keeps it ≤ 400 by a WL2-approved helper move (`tsm outline` it). Raise with the WL2 owner; phase 1 needs it green. |

## Cleanup

| Item | When |
|---|---|
| Un-export unused (`tsm unused` + knip; keep any an exported signature names): binder link/top-level/star-imports `StarImportSources`; flow/reads/held-reads `ReadFacts`; functions/code-entry `CodeEntryShape`; lower.ts `LoweringOptions`; tables: std/kept-entries `ProgramKeys`, keys/key-order `SpelledKeys`, requests `RequestKind`, std/std-lowering `Build`, std/std-reuse `StdReuseSeams`, `NumberedTables`; values/members/holdings `Holding`; alias-rewrites `AliasOccurrence` | after L9 |
| `binder/function-names.ts`: its banner lacks the first-line style; it is NamedFunction's operations | with E3 (banner only) |
| Files over the cap (biome passes today): `parser/cursor/index.ts`, `lowering/functions/fits/index.ts`, `functions/code-writer.ts`, `parser/parser.ts`, `grammar/patterns.ts`. No step merges into them. | – |

## Executed (2026-11-27)

No (home, symbol) pair, crowded folder or wide file is new against main, scanned with the same tsm. Where execution differs from the steps above:

- **P4 dropped:** `cursor/regions.ts` keeps its eleven exports under `max-exports-for`. Its regions are one vocabulary, one shape per kind side by side, and a split would export the private `plain`.
- **L6/L7:** `entry-keys.ts` and the new `instance-keys.ts` go into `tables/instances/`, not `keys/`. Entry and instance keys are spelled from a `BodyOwner`. This leaves `keys/` (names, extern keys, key order) as a leaf that `instances/`, `type-table/` and `std/` import, with nothing importing back. E26 and E27 follow these paths.
- **L1:** `flow/places/places.ts` becomes `flow/places/index.ts`, the folder's entry, since only `flow/operations.ts` imports it.
- **L8:** `type-table.test.ts` goes to `tables/type-table/`. `closure-equality.test.ts` stays in `tables/`, because it tests `tables.ts`'s `body`.
- **R1:** the root comment it shared now names `tables/tables.ts`'s own reason.
- **E5** (the `compile.ts` contract) lands with the parser commit, beside E4.
- **Banners rewritten for a split:**
  - P2: `lists.ts` and `recovery.ts`;
  - P5: `prefix.ts`, `infix.ts` and `ranges.ts`;
  - B4: `module-bindings.ts`;
  - L9: `holdings.ts` with `held-steps.ts`.
- **Stale names fixed:** the banners of `type-table/index.ts`, `functions/index.ts`, `functions/fits/index.ts` and `declarations/imports.ts`, and `prelude.ista`'s stencils path.
- **Cleanup:** the twelve listed exports are no longer exported. `function-names.ts` has a first-line banner.

## To file

- tsm: report the helper-ordering issue (phase-1.md) to the tsm maintainer. Also report that roots hide a shared file's second user (R1): a `--root`'s imports could count as users of a unit.
