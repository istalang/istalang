---
description: cohesion triage of the compiler outside the checker (syntax, scanner, parser, program, binder, lowering, compile) and of foundation/ — a verdict per misplaced-export hit (move, root, contract or needs-decision), regroupings for the crowded folders, splits for the wide files, and the tsm.json entries; read before planning or implementing the second cohesion reorganization in these areas
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [cohesion, refactor, research, tsm, compiler, foundation]
probed_commit: 2be83dce4
---

# Cohesion research: compiler (outside the checker) and foundation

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
Misplaced-export homes under src/compiler/ (the compiler root home itself), src/compiler/parser/, lowering/, binder/, syntax/, scanner/, program/, alias-rewrites/, compile, and hits whose declaring file is in src/foundation/. Crowded folders and wide files located under src/compiler/ outside checker/, and under src/foundation/. Key question: which syntax/, foundation/, binder/entities.ts and diagnostics files are contracts to encode, and which coordinators (binder bind-module, lowering functions/index.ts, etc.) to --root.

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
- Output file: /Users/arash/Projects/istalang/docs/work/cohesion/research-raw/compiler.md . Start it with YAML front-matter (description: what it covers and when to read it; owner: tech-lead; status: active; applies_to: istalang; last_verified/last_updated: 2026-11-27; tags; probed_commit: 2be83dce4), then a "## Brief" section containing this brief verbatim, then your report. Group by home folder, tables preferred, terse.
- Reply to me with a ≤15-line summary: counts by verdict, the NEEDS-DECISION items, and the biggest structural proposals.

## Summary

Scope: 95 hit lines under in-scope homes, plus 18 foundation-declared lines under other homes. Total 113 declaring-file lines.

| Verdict | Lines | Where |
| --- | --- | --- |
| MOVE / MERGE / SPLIT | 15 | parser P1 (6), binder flow.ts, binder local-binder handlers, binder naming.ts, lowering waits.ts, keyed-fields.ts, any-entries.ts, entry-roles.ts, followsModifier, foundation render.ts |
| ENCODE root | 7 | bind-module.ts (2), link/index.ts (2), lowering functions/index.ts (1), lowering tables/tables.ts (2) |
| ENCODE contract | 65 | foundation (33), syntax (15), definition (9), binder entities/bindings/declared (5), checker surface (2), scanner/scan.ts (1) |
| NEEDS-DECISION | 26 | ND-1: "one function of a cohesive module" in lowering (13) and parser grammar parts/layout (13) |

Plus 7 crowded folders (all regrouped below) and 24 wide files (23 split, 1 by re-exporting a table; ND-2 offers the fallback for the syntax vocabularies).

Biggest structural proposals:
1. **P1, parser:** `parser/layout/` and `parser/cursor/recovery.ts` move to `parser/grammar/layout/`. Only the grammar uses them (cursor/recovery's other users are layout/). `cursor/` keeps the token cursor alone.
2. **S1, syntax by construct:** split `syntax/expressions/index.ts` (42), `declarations/index.ts` (38), `types/index.ts` (30), `patterns.ts` (22) and `expressions/operators.ts` (24) by construct. The folders mirror `checker/constructs/expressions/`. Today some construct nodes already live in their own file (`calls.ts`: Call, Reference; `lambdas.ts`: Lambda; `literals/`) and most sit in `index.ts`. That is a double standard.
3. **S2, token vocabulary into syntax:** `scanner/characters.ts` and `parser/cursor/brackets.ts` move to `syntax/tokens/`. The editor then stops reaching into the scanner and into the parser's internals. `compiler/scanner` leaves `editor/language-service`'s depcruise allow-list.
4. **L1, lowering regroup:** `flow/` gets `places/`, `reads/` and `waits/`, taking in `values/keyed-fields.ts` and `calls/waits.ts`. `tables/` gets `std/`, `keys/` and `instances/`, and `type-table/` takes in `any-entries.ts` and `entry-roles.ts`.
5. **B1, binder:** move `module/flow.ts` into `constructs/` (the README's leftover). Root `bind-module.ts` and `link/index.ts`. Split `entities.ts` (33) into `entities/` by entity family. Group `link/` (13).

## 1. Misplaced exports

Legend: **C-fnd** contract `src/foundation/**`; **C-syn** contract `src/compiler/syntax/**`; **C-def** contract `src/definition/**` (coordinate with the definition researcher); **C-chk** contract on checker surface files (coordinate with the checker researcher).

### `src/compiler/` (10 lines): all foundation

| Declaring file | Symbols | Verdict |
| --- | --- | --- |
| foundation/diagnostics/catalog.ts | defineDiagnostics | C-fnd. AGENTS.md: foundation/diagnostics holds "the Diagnostic value and `defineDiagnostics`; each phase declares one catalog". Moving it under compiler/ would need a new depcruise layer every phase imports. |
| foundation/diagnostics/diagnostic.ts | compareDiagnostics | C-fnd. The Diagnostic value's order. |
| foundation/language/primitives.ts | isPrimitiveName, primitiveOnceSpelled | C-fnd (language vocabulary) |
| foundation/language/well-known/implicit-calls.ts | awaitFunction, waitFunctions | C-fnd |
| foundation/language/well-known/testing.ts | testingFunctions | C-fnd |
| foundation/language/well-known/variants.ts | resultVariants | C-fnd |
| foundation/structures/equality.ts | mappedItems, sameEntries | C-fnd (generic structures) |
| foundation/structures/memo.ts | SequenceMemo | C-fnd |
| foundation/structures/reachable.ts | nodesReachedFrom | C-fnd |
| foundation/structures/stack.ts | withPushed | C-fnd |

### Foundation-declared hits under other homes (18 lines)

| Home | Declaring file → symbols | Verdict |
| --- | --- | --- |
| src/cli/ | diagnostics/render.ts → renderDiagnostics | **MOVE, merge into `src/cli/report.ts`** (36 + 73 lines). Terminal rendering is an app concern, and AGENTS.md says "`report.ts` renders diagnostics", a second home today. Take `render.test.ts` along as `report.test.ts`. Test-only importers to repoint: `test/examples.test.ts`, `src/runtime/testing/testing.test-kit.ts` (tests may cross layers). Update `docs/reuse/diagnostics.md`. |
| checker/ | language/decimal.ts decimalKey; well-known/implicit-calls.ts iterateFunction, disposeFunction; structures/reachable.ts edgesReachedFrom; structures/strongly-connected.ts cyclicEdges | C-fnd |
| checker/constructs/patterns/walk/kinds/ | implicit-calls.ts arrayPatternFunctions | C-fnd |
| checker/desugaring/ | implicit-calls.ts templateFunctions, panicFunction | C-fnd |
| checker/rules/, rules/expansion/ | structures/equality.ts sameMembers, sameProperties | C-fnd |
| checker/rules/boundary/ | well-known/codecs.ts CodecName | C-fnd |
| checker/rules/flow/build/ | well-known/variants.ts stepVariants | C-fnd |
| checker/surface/ | language/decimal.ts sameDecimal | C-fnd |
| checker/types/inference/system/ | structures/revision-memo.ts RevisionMemo (whole file) | C-fnd. architecture.md "State" names memo, SequenceMemo and RevisionMemo as the one memo family. Its banner already names the inference system as its owner-that-changes-in-place example. |
| checker/types/type/ | well-known/index.ts Sendability | C-fnd |
| checker/wiring/program/ | structures/stack.ts withEmptied | C-fnd |
| editor/language-service/navigation/ | well-known/codecs.ts codecFunctions | C-fnd |
| runtime/testing/ | well-known/jobs.ts jobWaypoint | C-fnd |
| stdlib/strings/ | text/code-points.ts codePointCount, codePointAtPosition, codePointSlice | C-fnd |

### `binder/constructs/` (3 lines)

| Declaring file | Symbols, users | Verdict |
| --- | --- | --- |
| binder/entities.ts | selfEntity ← declarations.ts | C-binder (entities contract, below). Entity constructors stay with their types: one identity per node (banner). |
| binder/module/flow.ts | bindConditionValue, underCondition, underLoop, underFields ← constructs/expressions.ts, statements.ts; underBindings ← expressions + self | **MOVE whole file → `binder/constructs/flow.ts`**. It imports module/local-binder and scope as every construct does, so the move adds no edge and no cycle. Update `src/compiler/AGENTS.md` ("`module/flow.ts` holds where bindings are visible") and `docs/proposals/done/19-narrowing.md` (mention only). |
| binder/module/local-binder.ts | holdsNoNames ← all 5 constructs; bindRejected ← expressions, types | **MOVE both → new `binder/constructs/fallback-handlers.ts`** (name open). They are default rows of the construct tables, not the context. local-binder.ts sits at the 400-line cap (399), so this also frees room. Constructs must not import each other (AGENTS.md: wired through local-binder "as the parser's are"), so they get their own file, not a sibling construct. |

### `binder/link/` (6 lines)

| Declaring file | Symbols, users | Verdict |
| --- | --- | --- |
| binder/bindings.ts | asBinding ← exported.ts; aliasName ← export-directives, module-links | **C-binder** `bindings.ts`. It is bind's phase contract (architecture "Phase contracts: bind"). asBinding and aliasName build BoundName values, so they are constructors of the contract's types. |
| binder/entities.ts | moduleStampOf ← declaring.ts | C-binder |
| binder/module/bind-module.ts | transientsOf ← link/index.ts | **ENCODE root `src/compiler/binder/link/index.ts`**. It is linking's coordinator: its banner orders the steps (publications, then top level, then free names) and it assembles Bindings from every link part. |
| binder/module/declared.ts | declaringModuleOf ← declaring.ts | **C-binder `module/declared.ts`**. declaredBy (written in bindModule) and declaringModuleOf (read by link) share the private WeakMap `modulesOfNodes`, so they can't be split. Moving the file to link/ would make module/ import link/. It is module binding's output to linking, as ModuleBindings is. Alternative: NEEDS-DECISION if contracts must stay consumer-agnostic vocabularies only. |
| binder/naming.ts | unresolvedName ← link/index.ts | Root link/index.ts (above) clears it. The file still moves (next table). |
| syntax/declarations/module-directives.ts | reexportedAs ← re-exports.ts | C-syn. The wide-file split below moves it to `binder/link/re-exports.ts` (its only user) anyway. |

### `binder/module/` (5 lines)

| Declaring file | Symbols, users | Verdict |
| --- | --- | --- |
| binder/constructs/declarations.ts | bindDeclaration ← bind-module.ts | **ENCODE root `src/compiler/binder/module/bind-module.ts`**. It wires the constructs (prior README: "wired by a coordinator"). |
| binder/constructs/patterns.ts | bindPattern ← bind-module.ts (whole file) | Same root. |
| binder/entities.ts | isAlias, ownCallEntity, variantEntity, namespaceEntity ← local-binder, module-scope, qualified-paths | C-binder |
| binder/naming.ts | namingViolation ← local-binder.ts | **MOVE whole file → `binder/module/naming.ts`**. unresolvedName reads `Miss` from module/scope.ts, so both functions rest on module/'s scopes. Link reads it through its root. binder/ root goes to 8 entries. |
| syntax/declarations/index.ts | isGenericDeclaration ← local-binder | C-syn |

### `lowering/` (4 lines)

| Declaring file | Symbols | Verdict |
| --- | --- | --- |
| definition/instructions/calls.ts | Argument | C-def |
| definition/tables/functions.ts | CodeMode | C-def |
| well-known/index.ts | runtimeModule | C-fnd |
| well-known/jobs.ts | jobFunctions | C-fnd |

### `lowering/calls/` (2 lines)

| Declaring file | Symbols, users | Verdict |
| --- | --- | --- |
| tables/instances.ts | ownerInstance ← closed-calls.ts | ND-1 (BodyOwner's own query, beside ownerModule) |
| definition/instructions/calls.ts | Callee | C-def |

### `lowering/flow/` (5 lines)

| Declaring file | Symbols, users | Verdict |
| --- | --- | --- |
| calls/waits.ts | decidedAt ← flow-waits.ts. Also openWait, caseResolver, parked, caseValue, waitRegisters, OpenWait ← flow-waits + self; awaitFuture ← functions/index, synthesized/index, synthesized/boundary/host-externs | **MOVE whole file → `flow/waits/prelude.ts`** (L1). Every export but awaitFuture serves flow-waits. awaitFuture's home is lowering/, and flow/waits/ sits under it. No cycle: waits imports calls/emit-call, and emit-call imports nothing in flow/. Update architecture.md, definition.md and docs/reuse/lowering-and-ir.md (`calls/waits.ts` mentions). |
| values/keyed-fields.ts | readKeyed ← parts.ts; writeKeyed, eachKeyedField, KeyedField ← places.ts | **MOVE whole file → `flow/places/keyed-fields.ts`** (L1). It also drops the odd values/ → functions/fits import (keyed-fields imports fittedIn). |
| values/members/holdings.ts | heldSteps ← places.ts | ND-1 (holdings is the one home of "where a value sits", per its banner) |
| values/operators.ts | ordered ← operations.ts | ND-1 (equal and negated serve flow, synthesized and members/tests) |
| values/optionals.ts | branchOnPresent ← exits.ts, insideOptional ← parts.ts | ND-1 (banner: "the one place that tests one for none"; noneOf also serves synthesized/boundary/decoder) |

### `lowering/functions/` (4 lines)

| Declaring file | Symbols, users | Verdict |
| --- | --- | --- |
| calls/closed-calls.ts | closeCallWithin ← functions/index.ts | **ENCODE root `src/compiler/lowering/functions/index.ts`**. It composes the FunctionContext from per-concern units (banner; prior README "wired by a coordinator"). |
| flow/writer.ts | writeFlow ← functions/index.ts, frame-variables.ts | ND-1, kind "layer entry". writeFlow is flow/'s entry. frame-variables.ts writes a default value's flow (line 177), so the root alone doesn't clear it. Option A-list adds `flow/writer.ts`. |
| synthesized/boundary/host-externs.ts | hostCallOf, writeHostCall ← functions/built-entries.ts | ND-1, kind "feature over use site": the host-extern feature (entries ← entry-kinds, call ← built-entries, JSON ← starts). |
| definition/tables/functions.ts | RegisterEntry | C-def |

### `lowering/functions/fits/` (4 lines)

| Declaring file | Symbols, users | Verdict |
| --- | --- | --- |
| functions/modes.ts | builtKindOf ← fits/index.ts | ND-1. 32-line module. codeModeOf serves fits, frames and trait-objects. |
| tables/instances.ts | conversionName ← fits/index.ts | ND-1. After the instances.ts split (§3) it lives in `tables/keys/instance-keys.ts` with the other instance spellings. |
| values/members/index.ts | asBase ← fits/index.ts | ND-1 (banner: "the one module that reads, builds and tests" union members) |
| well-known/implicit-calls.ts | partConversionFunctions | C-fnd |

### `lowering/synthesized/` (3 lines)

| Declaring file | Symbols, users | Verdict |
| --- | --- | --- |
| calls/closed-calls.ts | closeWitness ← trait-objects.ts | ND-1 |
| functions/fits/index.ts | fittedResult ← trait-objects.ts | ND-1. Can't move: fits/index.ts is at the cap (407 wc lines) and fittedResult shares fittedArguments. |
| values/variant-values.ts | payloadOr ← synthesized/index.ts | ND-1 (beside payloadOf) |

### `lowering/synthesized/boundary/` (3 lines)

| Declaring file | Symbols, users | Verdict |
| --- | --- | --- |
| checker/types/type/function-types.ts | isSendableFunction ← starts.ts | C-chk. The file is in depcruise `checkerSurface`. |
| tables/extern-keys.ts | declaredTypeOf ← host-externs.ts | ND-1. The banner names both of its subjects: the key and "the type a host extern provides as declared, both persisted". |
| well-known/implicit-calls.ts | hostFutureFunction | C-fnd |

### `lowering/tables/` (6 lines)

| Declaring file | Symbols, users | Verdict |
| --- | --- | --- |
| calls/closed-calls.ts | leavesOut ← tables.ts | **ENCODE root `src/compiler/lowering/tables/tables.ts`**. Its banner: "The tables a Definition is assembled from". It composes function-table, type-table, stencils, std-reuse and declared types. |
| declared-types.ts | declaredTypesOf ← tables.ts | Same root. The file stays at lowering/'s root: LoweringChecker and DeclaredTypes are lowering-wide. |
| definition/function-keys.ts | functionKeyOf (whole file) | C-def. It defines the persisted key number (definition.md "Names"). |
| definition/instructions/primitive-ops.ts | primitiveOfExtern | C-def |
| definition/references.ts | renumbered | C-def |
| definition/tables/types.ts | sameRepresentation | C-def |

### `lowering/tables/type-table/` (3 lines)

| Declaring file | Symbols, users | Verdict |
| --- | --- | --- |
| tables/any-entries.ts | anyEnum, AnyEntry ← type-table/index.ts | **MOVE whole file → `tables/type-table/any-entries.ts`** |
| tables/entry-roles.ts | roleOf, externRoles, enumRoles ← layouts.ts (whole file) | **MOVE whole file → `tables/type-table/entry-roles.ts`** |
| definition/tables/types.ts | representationOf, StructuralReference | C-def |

### `lowering/values/` (1 line)

| Declaring file | Symbols, users | Verdict |
| --- | --- | --- |
| checker/surface/checked-field.ts | fieldGetterAmong ← required-fields.ts | C-chk (`surface/checked-[a-z]+.ts` in checkerSurface) |

### `parser/` (3 lines)

| Declaring file | Symbols, users | Verdict |
| --- | --- | --- |
| scanner/scan.ts | scanWithGoals ← parse.ts, slash-goals.ts (whole file) | **C `src/compiler/scanner/scan.ts`**, kind "layer entry used by the layer above" (§1). The scanner is its own depcruise layer, and parse.ts composes it. |
| syntax/tokens/walk.ts | regexTokensIn | C-syn |
| syntax/types/index.ts | TypeLevel | C-syn |

### `parser/grammar/` (9 lines)

| Declaring file | Symbols, users | Verdict |
| --- | --- | --- |
| parser/cursor/recovery.ts | parseEnclosed, parseGroup | **MOVE (P1)** → `parser/grammar/layout/recovery.ts` (split into `lists.ts` + `recovery.ts` there, §3). Its users are grammar/* and layout/* only. |
| parser/layout/annotations.ts | attachAnnotations | **MOVE (P1)**: `parser/layout/` → `parser/grammar/layout/`. Its only importers are grammar/* and cursor/recovery.ts (which moves too). |
| parser/layout/bodies.ts | parseBody | MOVE (P1) |
| parser/layout/continuations.ts | skipDeeperLines | MOVE (P1) |
| parser/layout/index.ts | parseItemEntries | MOVE (P1) |
| parser/layout/item-breaks.ts | atPostfix | MOVE (P1) |
| syntax/expressions/operators.ts | operatorLevels | C-syn. Derived from the one operator table (architecture "Registries"). |
| syntax/tokens/grammar-words.ts | KeywordModifier | C-syn. The word lists are listed once and read by word-parselets and completion. |
| syntax/tokens/modifiers.ts | qualifiersOf | C-syn |

P1 details:
- After the move, `grammar/` holds 10 entries: index, nesting, word-parselets, patterns.ts, types.ts, expressions/, statements/, declarations/, parts/, layout/.
- `cursor/` keeps index, regions, tokens and brackets. Brackets moves to syntax under S2, and regions splits under §3.
- No cycle: cursor/index imports neither recovery nor layout. Layout imports no category and no part.
- depcruise: add rule `parser-layout-imports-grammar`: `from ${parserGrammar}layout/` to parserCategory or `${parserGrammar}parts/`. Layout sits beneath parts.
- Docs: update `src/compiler/AGENTS.md` (its "machinery shared by all categories" list), `docs/reuse/syntax-and-trees.md`, and the `docs/proposals/done/5-indented-values.md` mentions.

### `parser/grammar/declarations/` (6), `expressions/` (7), `expressions/literals/` (2), `parts/` (4), `statements/` (2), `parser/layout/` (1)

| Home | Declaring file → symbols (users) | Verdict |
| --- | --- | --- |
| declarations/ | parts/blocks.ts → parseDocumentedStatementBody (functions.ts), parseModuleItem (declaration.ts) | ND-1. The banner's rule is "an item is parsed whole wherever it stands, then kept only where it may stand". parseModuleItem is the module twin of parseBlockItem and shares private parseAnyItem and misplaced. |
| declarations/ | parts/heads.ts → parseFunctionHead (functions.ts) | ND-1. It shares private readHead with parseHead (5 users). |
| declarations/ | parts/structs.ts → declaredFieldRules, variantFieldRules (type-declarations.ts) | ND-1. They share parseDeclaredField and fieldRules with parseField (types.ts). |
| declarations/ | layout/bodies.ts → parseDocumentedMembers, parseDocstringBelow; layout/docstrings.ts → documentedBy; layout/index.ts → parseModuleLines | ND-1. These are layout variants over private parseBodyOf, parseDocstring and parseLines. |
| expressions/ | parts/spreads.ts → parseSpread; layout/continuations.ts → moveToContinuation; layout/index.ts → parseBlockBraces; layout/item-breaks.ts → onOperandLine | ND-1 |
| expressions/ | syntax/expressions/lambdas.ts blockLambda; operators.ts rightOperandLevel; grammar-words.ts OperandWord, InfixWord, clauseWordsAfterOperand | C-syn |
| expressions/literals/ | parts/field-headers.ts → fieldLoopKeyName (struct-literals.ts) | ND-1 (shares private plainName) |
| expressions/literals/ | syntax/tokens/index.ts isStringKind | C-syn |
| parts/ | layout/bodies.ts → parseDocumentedBody (blocks.ts); layout/item-breaks.ts → eatContinuing (constraints.ts) | ND-1 |
| parts/ | syntax/items.ts allowedInModule, allowedInBlock; modifiers.ts strongerOf | C-syn |
| statements/ | grammar/word-parselets.ts → followsModifier (variables.ts) | **MOVE `followsModifier` → `grammar/statements/variables.ts`**. A 5-line query over syntax `followers`. word-parselets keeps the parselet tables (AGENTS.md). |
| statements/ | syntax operators.ts isAssignmentOperator | C-syn |
| parser/layout/ | syntax/tree/positions.ts spanCovering | C-syn |

### `scanner/` (1) and `syntax/declarations/` (1)

| Home | Declaring file → symbol | Verdict |
| --- | --- | --- |
| scanner/ | foundation/language/time-units.ts millisecondsPerDay | C-fnd |
| syntax/declarations/ | foundation/language/starts.ts isMainShaped | C-fnd. One rule read by binder, checker, lowering and validation (banner). |

### In-scope declaring files under other researchers' homes: covered by the contracts above

- **Syntax** (C-syn), for the checker, editor and formatter homes: AliasDeclaration, isComparison, signedNumberOf…, defaultValuesOf, callTypeArguments…, wholeBindingName, encloses, isImplicitOperator, parameterSite, takesArgumentsInOrder, writesType, isDeclaredStruct, freshStructItems, compoundOperator, isUnnamedTarget, passedParts, constantTextOf, exactDecimalText, CallingBinary/UnaryOperator, functionsOf, droppedName/tailNodeOf, precedes, parameterNames, buildsShared, ownsTargets, moduleItemWords, topLevelFollowers, HeadedPattern, startTogether, isBoundByAll.
- **Binder** (C-binder): VariantNaming, synthesizedVariable, boundVariantEntity, namesTrait, isImplicitParameter (entities); uniqueFunctions (`function-names.ts`, the NamedFunction operations; 5 of its 6 exports are read by the checker).
- **Program:** mayNamePrivate, stdNameOf. Contract `src/compiler/program/**`: the Program phase contract and its queries.
- **Parser:** needsLeadingComma, used by the formatter. Contract `src/compiler/parser/parse.ts`, the parser entry. The formatter's lists agree with the parser here.
- **Scanner:** characters.ts spellsName (editor rename). **MOVE** under S2 (below), which makes it syntax.

## ND-1: "one function of a cohesive module" (26 lines)

These match the prior triage kinds: one function of a cohesive module, an engine used by one construct, feature over use site, and lowest layer serving all users. Each symbol either shares a private helper or state with its file's other exports (checked: heads, structs, field-headers, bodies, docstrings, blocks, waits, closed-calls), or is one entry of a rule file whose banner claims the one home (optionals, members, holdings, extern-keys). Moving any of them splits a rule.

| Option | What | Cost |
| --- | --- | --- |
| A (interim) | Contract the declaring files. Parser: `src/compiler/parser/grammar/parts/**` and `src/compiler/parser/grammar/layout/**`. Their sanction: AGENTS.md "pieces several categories share live in grammar/parts/" and depcruise `parser-part-imports-category`. Lowering, one entry per file: `tables/instances.ts` (→ `tables/instances/index.ts` + `tables/keys/instance-keys.ts` after the splits), `values/members/holdings.ts`, `values/members/index.ts`, `values/operators.ts`, `values/optionals.ts`, `values/variant-values.ts`, `calls/closed-calls.ts`, `functions/modes.ts`, `functions/fits/index.ts`, `flow/writer.ts`, `synthesized/boundary/host-externs.ts`, `tables/extern-keys.ts` | 12 lowering files called "contracts" that aren't. A real future misplacement in them goes unseen. |
| **B (recommended)** | Ask the tsm maintainer for `--whole-file <glob>`: for files matching it, report only whole-file hits (every export's users under one folder). This encodes the prior triage kind generically. Globs: `src/compiler/lowering/**`, `src/compiler/parser/grammar/**`. Whole-file misplacements (any-entries, entry-roles, keyed-fields) are still caught. | One tsm feature. Nothing is mislabeled. |
| C | Move each function to its user. | Splits rules: readHead, parseBodyOf, fieldRules and plainName would become exported cross-folder helpers. Rejected. |

## 2. Crowded folders

| Folder (entries) | Proposal |
| --- | --- |
| `lowering/tables` (19) | Result: `constants, entries, function-table, parameter-types, requests, tables` + `std/`, `keys/`, `instances/`, `type-table/` = **10**.<br>- `std/` = std-lowering, std-reuse, kept-entries: the std's entries lowered once and taken over.<br>- `keys/` = entry-keys, extern-keys, key-order, names, instance-keys (split from instances.ts): how entries are keyed, spelled and numbered.<br>- `instances/` = instances.ts → `index.ts`, own-entries.ts, stencils.ts: what one entry is, what its own entry is made of, which instances share one.<br>- `type-table/` += any-entries, entry-roles.<br>New hit to handle: `entry-keys.ts#spellsOnlyStd` (only user std-reuse.ts) gets home `tables/std/`. Move it with std-reuse (`tsm move-symbol` reports whether it shares helpers with entryKeysOf, which it calls), or let ND-1 B cover it. |
| `lowering/flow` (12) | Result: `writer, layout, exits, operations, flow-end, variables` + `places/`, `reads/`, `waits/` = **9**.<br>- `places/` = parts.ts, places.ts, keyed-fields.ts (from values/): reaching a value's parts to read and write.<br>- `reads/` = uses.ts, held-reads.ts: how a flow reads its values (moves, copies, held reads); only writer.ts uses them.<br>- `waits/` = flow-waits.ts → `index.ts`, waypoints.ts, calls/waits.ts → `prelude.ts`.<br>Homes after the move: insideOptional → `flow/places/`, heldSteps → `flow/places/`. Both are ND-1 already. calls/ keeps closed-calls, emit-call and packs. |
| `binder/link` (13) | Result: `index, declaring, module-links, qualifiers, star-imports, testing-patterns` + `publications/` + `top-level/` = **8**.<br>- `publications/` = export-directives, exported, re-exports, primitive-homes: what a module publishes and re-exports. Verify primitive-homes' banner; its first line is about re-exports.<br>- `top-level/` = top-level.ts → `index.ts`, top-level-rules.ts → `rules.ts`, unseen-functions.ts.<br>With root link/index.ts, moving deeper adds no hit unless a link-root file serves only one of the sub-folders. Recheck with the scan. |
| `parser/grammar/parts` (13; prior stated exception at 11) | Result: `field-headers, functions, heads, literals, names, spreads` + `bodies/` + `types/` = **8**.<br>- `bodies/` = blocks, cases, conditions: what follows a header (a block, a condition's body, a case).<br>- `types/` = constraints, levels, operands, structs: pieces of written types, constraints and struct fields.<br>depcruise `${parserGrammar}parts/` already covers sub-folders. |
| `syntax/expressions` (11) | S1. Result: `index.ts` + `access/ calls/ closures/ collections/ control/ literals/ operators/ structs/` = **9**. Mirrors `checker/constructs/expressions/`.<br>- `access/` = MemberAccess, Index, Propagate, Unwrap, Dereference + places.ts + chains.ts + qualifiedPath, annotationPath.<br>- `calls/` = calls.ts → index, arguments.ts, call readings: calledName, callTypeArguments, writtenArgumentsOf, callOfCallee, endsInShortForm, endsInTrailingLambda, isCamelHead, canTakeTrailing.<br>- `closures/` = lambdas.ts, parameters.ts.<br>- `collections/` = ArrayLiteral, MapLiteral, MapEntry, Spread, Comprehension, FieldHeader, FieldLoopHeader, FieldComprehension, StructComprehension.<br>- `control/` = If, ConditionalBranch, Match, MatchCase, ElseClause, Select, SelectCase, casesOf, selectCasesOf.<br>- `structs/` = StructLiteral, NewStructLiteral, FieldsLiteral, FieldItem, QuotedEntry, IndentedItem, IndentedEntry, IndentedValue + literals/indented-values.ts (itemValue, itemName, isItemsLiteral) + literals/built-types.ts.<br>- `operators/` = see §3 + comparisons.ts + operator nodes.<br>- `literals/` = literals.ts, numbers.ts, templates.ts (+ TemplateLiteral).<br>- `index.ts` = Expression, ExpressionPart, Tuple, TupleElement, unparenthesized. |
| `foundation/language` (11) | Result: `call-rule, primitives, starts` + `well-known/`, `names/`, `values/` = **6**.<br>- `names/` = naming.ts, static-names.ts, import-paths.ts: how the language spells names.<br>- `values/` = values.ts → `index.ts`, order.ts, decimal.ts, time-units.ts: value semantics, `==`, order, keys, fixed ratios. |
| `foundation/structures` (11) | Result: `equality, groups, kind-table, sorted, stack, unreachable` + `graphs/` + `memo/` = **8**.<br>- `graphs/` = reachable.ts, strongly-connected.ts.<br>- `memo/` = memo.ts → `index.ts`, revision-memo.ts, entries/: the memo family architecture.md "State" names together.<br>memo.ts has a very high fan-in: `tsm move` handles imports; update the mentions in AGENTS.md, architecture.md and docs/reuse/structures-and-invariants.md. |

Side effect of S2 and the splits: `syntax/tokens` would reach 12. Group it: `index, walk, operand-ends, slash-goals` + `lexical/` + `words/` = 6.
- `lexical/` = characters.ts (from scanner/), punctuators.ts (+ the punctuator list and type from index), brackets.ts (from parser/cursor/).
- `words/` = keywords.ts, grammar-words (split), modifiers.ts, qualifiers.ts, head-forms.ts.

## 3. Wide files (24)

| File (exports) | Verdict: split into |
| --- | --- |
| syntax/expressions/index.ts (42) | S1 (above). index keeps ≤10. Fallback: ND-2. |
| syntax/declarations/index.ts (38) | **Split.** Result: index, functions, structs, fields, types, field-defaults, module-directives, starts = 8 entries.<br>- `index.ts`: Declaration, DeclarationPart, Module, Docstring, Documented, ConstantDeclaration, ExternConstantDeclaration, ContextConstantDeclaration (8).<br>- `functions.ts`: FunctionDeclaration, TypeParameter(s), GenericDeclaration, typeParametersOf, isGenericDeclaration, functionWords, nestedFunctionSpan, declaredFunctions, + methods.ts isMethod (10).<br>- `structs.ts`: StructDeclaration, SharedStructDeclaration, DeclaredStruct, isDeclaredStruct, ExternStructDeclaration (5).<br>- `fields.ts`: DeclaredField, Field, hasDefault, isDefaultOf, isRestField, + validFields, writtenFieldGroups, FieldedDeclaration from field-defaults (8).<br>- `types.ts`: EnumDeclaration, Variant, TraitDeclaration, TraitMember, AssociatedType, RequiredAssociatedType, AssociatingDeclaration, TypeAliasDeclaration, AliasBody, AliasDeclaration (10), with membersAsWritten placed by its subject (verify). |
| binder/entities.ts (33) | **Split → `binder/entities/`**. Each family's interned WeakMap travels with its constructor.<br>- `index.ts`: Entity, Qualifier, conventionOf, qualifies, isAlias, namesType, namesTrait, moduleStampOf, NamespaceEntity, namespaceEntity (10); PrimitiveEntity un-exported (unused).<br>- `variables.ts`: VariableOwner, VariableEntity, localFunctionOf, variableEntity, synthesizedVariable, ownCallEntity (6).<br>- `implicit-parameters.ts`: BlockParameter, blockParameter, implicitParameterEntity, namesImplicitParameter, isImplicitParameter (5).<br>- `types.ts`: TypeEntity, typeEntity, boundTypeEntity, selfEntity, VariantEntity, VariantsEntity, VariantNaming, variantEntity, boundVariantEntity (9).<br>- `functions.ts`: FunctionsEntity, functionsEntity (2).<br>Contract glob becomes `src/compiler/binder/entities/**`. |
| syntax/types/index.ts (30) | **Split.**<br>- `index.ts`: TypeNode, TypePart, NamedType, FunctionType, RestType, LiteralType, ReferenceType, IndexedType, InferType, namedTypeText (10).<br>- `algebra.ts`: UnionType, MeetType, DifferenceType (OperatorForm un-exported: unused).<br>- `structs.ts`: StructType, MappedField, FieldDeclaration, EntryField, FieldEntry.<br>- `constraints.ts`: ConstraintNode, StructConstraint, AnyType, AnyGroupings.<br>- `readings.ts`: unparenthesizedType, isWrittenType, typeLevels, TypeLevel.<br>- TypeMatch, TypeCase, CasePattern → existing `type-matches.ts`, which today holds only their readings (a double standard). |
| syntax/expressions/operators.ts (24) | **Split → `expressions/operators/`**.<br>- `index.ts` (table): binaryOperators, BinaryOperator, BinaryOperatorEntry, BinaryMeaning, Relation, unaryOperators, UnaryOperator (7).<br>- `precedence.ts`: PrecedenceLevel, operatorLevels, tighterLevel, rightOperandLevel, bindingPower.<br>- `comparisons.ts` (← comparisons.ts): ComparisonOperator, isComparisonOperator, ChainingOperator, isChainingOperator, Comparison, isComparison.<br>- `assignments.ts`: AssignmentOperator, isAssignmentOperator, CompoundAssignment, compoundOperator.<br>- `calls.ts`: CallingBinaryOperator, CallingUnaryOperator, ImplicitOperator, isImplicitOperator.<br>- `nodes.ts`: Unary, Await, Binary, ChainedComparison, Is, IsNot, Upcast, Range.<br>Each derived file reads the one table, so the table keeps one home. |
| syntax/patterns.ts (22) | **Split → `syntax/patterns/`**.<br>- `index.ts`: Pattern, PatternPart, WildcardPattern, NamePattern, LiteralPattern, OrPattern, ArrayPattern, RestPattern, RangePattern, AsPattern (10).<br>- `structs.ts`: StructPattern, VariantCallPattern, PatternArgument, NamedPatternArgument, OtherFieldsPattern, BindFieldPattern, CompareFieldPattern (7).<br>- `readings.ts`: isTakingApart, patternHead, HeadedPattern, unparenthesizedPattern, targetNames (5). |
| syntax/tokens/grammar-words.ts (19) | **Split under `tokens/words/`**.<br>- `grammar-words.ts`: Word, declarationWords, DeclarationWord, statementWords, StatementWord, operandWords, OperandWord, infixWords, InfixWord, clauseWordsAfterOperand (10).<br>- `type-words.ts`: typeWords, TypeWord, PatternWord, varianceMarkers, VarianceMarker.<br>- `followers.ts`: followers, Modifier, KeywordModifier, topLevelFollowers.<br>word-parselets' `satisfies` both ways is unchanged. Verify that the `Word` union doesn't create a value cycle. |
| syntax/tokens/modifiers.ts (17) | **Split.**<br>- `modifiers.ts`: modifierGroups, ModifierGroup, ModifierWord, Modifiers, strongerOf, isModifierWord, modifiersText, modifiersAroundMark (8).<br>- `qualifiers.ts`: FunctionQualifiers, unqualified, awaits, qualifiersOf.<br>- `head-forms.ts`: HeadForm, headForms, groupIn, followersIn, startsOf.<br>Private groupOrder and implied stay in modifiers.ts. Verify that groupIn and followersIn don't need `implied`. |
| program/program.ts (16) | **Split.** program/ then has 5 files.<br>- `program.ts`: Program, ProgramModule, ProgramOptions, LocatedModule, ModuleLoader, buildProgram (6).<br>- `module-ids.ts`: ModuleId, moduleIdOf, stdModuleIdOf, stdNameOf.<br>- `modules.ts`: programModule, isTestModule, isStdModule, importedModules, mayNamePrivate, mayImportPrivate (§13.1 privacy and roles). |
| syntax/expressions/readings.ts (16) | **Distributed** by S1:<br>- calls/: calledName, callTypeArguments, writtenArgumentsOf, callOfCallee, endsInShortForm, endsInTrailingLambda, isCamelHead, canTakeTrailing.<br>- control/: casesOf, selectCasesOf.<br>- structs/: itemValue, itemName, isItemsLiteral.<br>- access/: qualifiedPath, annotationPath.<br>- index: unparenthesized.<br>The file disappears. |
| foundation/language/well-known/index.ts (16) | **Split** `well-known/marks.ts`: persistences, Persistence, marks, Mark, sendabilities, Sendability. index keeps 10. |
| syntax/tokens/index.ts (15) | **Split.**<br>- `words/keywords.ts`: keywords (private), Keyword, isKeyword, ContextualWord, isContextualWord.<br>- `lexical/punctuators.ts` takes the punctuator list and its Punctuator type (it derives its lookup from them today).<br>- index keeps TokenKind, Token, RegexToken, TemplateValue, Comment, ScanResult, isStringKind, rawStringDelimiter (8). |
| syntax/tree/index.ts (15) | **Split** `tree/traversal.ts`: childrenOf, fieldChildrenOf, bodyChildrenOf, parentOf, ancestorsOf, nodesUnder, nodesAt, extentIn, nestsFunction (9), with the private memos fieldChildren, parents, extents and lastChildOf. index keeps SyntaxNode, SyntaxTree, TreeBodies, TreePlaces, bodyOf, isNode. |
| parser/grammar/expressions/operators.ts (13) | **Re-export as tables.** Every export but parseReference is consumed only by expression.ts's prefix and infix tables. Export `operatorPrefixParselets` and `operatorInfixParselets` (typed `Partial<Record<CursorKind, …>>`) and spread them in: 3 exports, a deeper module, and the Registries pattern. |
| lowering/tables/instances.ts (12) | **Split** `tables/keys/instance-keys.ts`: nestedKey, instanceKey, nestedName, instanceName, conversionName (5), with private ownerKey, bodyKey and ownerName. `instances/index.ts` keeps NestedInstance, BodyOwner, FieldPassStep, ConversionEntry, ownerInstance, ownerModule, rootInstance (7). |
| lowering/values/members/holdings.ts (12) | **Split.** Move anyConverted, heldInAny and IntoAny → `values/into-any.ts` (their only other user; 29 lines). Un-export Holding (unused): 8 left. Verify that anyConverted and heldInAny don't share holdings' private helpers (`tsm move-symbol` reports it). If they do, merge into-any.ts into holdings and keep 10 exports instead. |
| syntax/statements/index.ts (12) | **Split** `statements/loops.ts`: For, FieldLoop, While, Loop. index keeps 8. Same construct pattern as `expressions/calls.ts`. |
| syntax/tree/positions.ts (12) | **Split** `tree/span-order.ts`: startOf, endOf, startTogether, precedes, encloses. positions keeps 7. |
| parser/cursor/recovery.ts (11) | **Split** (in grammar/layout/ after P1).<br>- `lists.ts`: Enclosed, parseEnclosed, parseList, parseEnclosedIn, parseDelimited, parseGroup, parseCommaSeparated, with private atListSeparator and takeListSeparator.<br>- `recovery.ts`: ItemSeparator, skipToSeparator, atRegionEnd, skipUntil, with private describeCloser, skipUnexpected and skipTo.<br>The banner already names two subjects: "bracketed lists and recovery". |
| parser/cursor/regions.ts (11) | **Split** `cursor/line-regions.ts`: blockBracesRegion, blockRegion, oneLineRegion, the three returning LineRegionShape. regions.ts keeps Region, LineRegionShape, entered and the bracket and top-level regions (8). |
| syntax/declarations/field-defaults.ts (11) | Covered by the declarations split: validFields, writtenFieldGroups and FieldedDeclaration move to `fields.ts`, leaving 8. |
| syntax/declarations/module-directives.ts (11) | **MOVE reexportedAs → `binder/link/re-exports.ts`**, its only user (it needs isPrivate and boundName, both importable). 10 left. |
| syntax/statements/targets.ts (11) | **Split** `statements/declared-targets.ts`: TargetOwner, ownsTargets, declaredTargets, with private targetOwnerKinds. 8 left. |
| foundation/language/well-known/implicit-calls.ts (11) | **Split** `well-known/waits.ts`: awaitFunction, waitFunctions, hostFutureFunction (the prelude's waiting). 8 left. |

### ND-2: if S1 and the syntax splits are rejected

Ask the tsm maintainer for `--max-exports-for '<glob>=<n>'`, the mirror of `--max-entries-for`. Use it for pure node vocabularies only: `syntax/expressions/index.ts`, `declarations/index.ts`, `types/index.ts`, `patterns.ts`, `statements/index.ts`.

Still split the mixed files: readings, operators, modifiers, grammar-words, tree, positions, program, entities.

Raising the global `--max-exports` is not recommended: 46 files outside syntax would hide behind it.

## 4. Cleanup found in passing

- **Entry rule broken:**
  - `editor/language-service/reading/tokens.ts` imports `parser/cursor/brackets.ts` (isBracketOpener, pairBrackets).
  - `editor/language-service/completion/cursor.ts` and `navigation/rename.ts` import `scanner/characters.ts`.
  - Both files depend only on foundation and syntax tokens. S2 moves them to `syntax/tokens/lexical/`, which fixes this, and lets `compiler/scanner` leave the `editor/language-service` list in `.dependency-cruiser.mjs`.
- **Double standard in syntax:** construct nodes sit in their construct file (`expressions/calls.ts`, `lambdas.ts`, `literals/*`) or in the folder's `index.ts` (41 expression nodes). TypeMatch nodes are in `types/index.ts`, while their readings are in `types/type-matches.ts`. S1 resolves both.
- **Upward oddity:** `lowering/values/keyed-fields.ts` imports `functions/fits/index.ts`. The values layer reaches the fits above it; L1 moves the file into flow/.
- **`encloses` twice:** `foundation/text/span.ts` (Span) and `syntax/tree/positions.ts` (AnchoredSpan = segment check + the same comparison). The prior plan already noted it. It could compare offsets through the Span rule after the segment check. Minor.
- **Unused exports** (`tsm unused`, tests excluded), to un-export:
  - binder/entities PrimitiveEntity; link/star-imports StarImportSources.
  - flow/held-reads ReadFacts; functions/code-entry CodeEntryShape; lower.ts LoweringOptions.
  - tables: kept-entries ProgramKeys, key-order SpelledKeys, requests RequestKind, std-lowering Build, std-reuse StdReuseSeams and NumberedTables.
  - values/members/holdings Holding.
  - parser/cursor/brackets BracketPairs.
  - syntax: lambdas BlockForm, tokens/index keywords, tree/index TreeBodies and TreePlaces (used in signatures of exported functions; they stay exported if traversal.ts takes them), types OperatorForm.
  - alias-rewrites AliasOccurrence.
  - foundation: import-paths ImportPath, time-units secondsPerMinute/minutesPerHour/hoursPerDay, values Primitive and ValueView, entries RevisionOptions, memo MemoCache, code-points codePoints, line-map Position.
  - Some are parameter types: check knip before dropping them.
- **At the line cap** (wc):
  - Over 400: `parser/cursor/index.ts` 445, `lowering/functions/fits/index.ts` 407, `lowering/functions/code-writer.ts` 407. Biome passes them today, so its count differs from wc. No merge may target them.
  - Near 400: `binder/module/local-binder.ts` 399, `binder/link/index.ts` 396.
- **Naming:** `binder/function-names.ts` is mostly NamedFunction operations the checker reads (directFunction, uniqueFunctions, sameOrigin, declarationOrigins). Its banner lacks the project's first-line style. Rename to reflect "named functions", or merge into `bindings.ts` (which would then be 16 exports, so not recommended).

## 5. Proposed `tsm.json` (my scope; merge with the other researchers')

```json
{
  "cohesion": {
    "exclude": ["**/*.test.ts", "**/*.test-kit.ts", "**/*.sweep.ts", "**/*.sweep.test.ts", "**/*.bench.ts"],
    "root": [
      "src/cli/cli.ts",
      "src/editor/lsp/server.ts",
      "src/compiler/compile.ts",
      "src/compiler/binder/module/bind-module.ts",
      "src/compiler/binder/link/index.ts",
      "src/compiler/parser/grammar/index.ts",
      "src/compiler/lowering/functions/index.ts",
      "src/compiler/lowering/tables/tables.ts"
    ],
    "contract": [
      "src/foundation/**",
      "src/compiler/syntax/**",
      "src/compiler/program/**",
      "src/compiler/scanner/scan.ts",
      "src/compiler/parser/parse.ts",
      "src/compiler/binder/entities/**",
      "src/compiler/binder/bindings.ts",
      "src/compiler/binder/function-names.ts",
      "src/compiler/binder/module/declared.ts",
      "src/definition/**",
      "src/compiler/checker/surface/**",
      "src/compiler/checker/types/type/function-types.ts"
    ],
    "check": true
  }
}
```

Reasons, to keep in the cohesion README because JSON has no comments:
- **compile.ts:** "only it knows the order of the phases" (compiler AGENTS.md).
- **grammar/index.ts:** wires the categories' context. It fixes no current hit; it keeps future ones honest.
- **The last two contract lines:** placeholders for the definition and checker researchers. Use the exact `checkerSurface` list from `.dependency-cruiser.mjs`, not `surface/**`, if they prefer.
- **ND-1, under option A:** append `src/compiler/parser/grammar/parts/**`, `src/compiler/parser/grammar/layout/**` and the 12 lowering files listed in ND-1.
- **ND-1, under option B:** add `"whole-file": ["src/compiler/lowering/**", "src/compiler/parser/grammar/**"]` once tsm supports it.
- **No `max-entries-for`** is needed in scope if §2 is done. Fallbacks if a regroup is rejected: `'src/compiler/parser/grammar/parts=13'`, `'src/foundation/structures=11'`, `'src/foundation/language=11'`.

## 6. Risks

- **Roots hide misplacements:** a helper used only by a root is never flagged. compile.ts as root re-homes anything used by compile.ts plus one folder. Today that is compareDiagnostics (checker/ + compile.ts), which is foundation and contracted. Re-run the scan to confirm no new hit.
- **Moving deeper re-homes dependencies:**
  - spellsOnlyStd → `tables/std/` (above).
  - With link/top-level/ and publications/, any link-root export serving one sub-folder becomes a hit.
  - flow/places/ makes insideOptional and heldSteps home there (already ND-1).
  - Re-run `tsm cohesion` per batch.
- **Type-only cycles:** S1 and the entities, declarations and types splits create index ↔ part type cycles. They already exist (`expressions/index.ts` ↔ `calls.ts`) and Biome accepts them. The splits must create no value cycle. Leaf placement: Docstring/Documented and TypeParameter must sit where functions.ts and structs.ts import them without importing index.ts values.
- **depcruise:**
  - P1 needs the new `parser-layout-imports-grammar` rule.
  - S2 lets `editor/language-service` drop `compiler/scanner`.
  - No layer-list change otherwise: every move stays inside its layer, and syntax/tokens may import foundation/text and structures.
  - `checkerSurface` needs no change.
- **High fan-in churn:** S1, S2, memo/ and entities/ rewrite hundreds of imports. Use `tsm move-symbol` (all symbols of one target in one call, so shared private helpers travel), and land one commit per file family. architecture.md calls syntax/ a high-fan-in contract: "update every caller in the same change".
- **400 lines:** no merge proposed targets a file above 260 lines, except render → report.ts (~109) and followsModifier → variables.ts (48 → 53).
- **Stale docs per move:**
  - P1: `docs/reuse/syntax-and-trees.md`, `src/compiler/AGENTS.md`.
  - waits and keyed-fields: `docs/arch/architecture.md`, `docs/arch/definition.md`, `docs/reuse/lowering-and-ir.md`.
  - memo, reachable, revision-memo, strongly-connected: `docs/reuse/structures-and-invariants.md`, `docs/arch/architecture.md`, `docs/arch/diagrams/toolchain/toolchain.archify.md`.
  - render: `docs/reuse/diagnostics.md`.
  - entities: `docs/reuse/modules-and-names.md`, `docs/arch/diagrams/internals/internals.archify.md`.
  - program.ts: `docs/reuse/modules-and-names.md`.
  - syntax splits: `docs/reuse/syntax-and-trees.md`, `docs/reuse/types-and-fitting.md`, architecture.md "Registries" (operators.ts path).
  - well-known/index: `docs/reuse/modules-and-names.md`, `docs/reuse/stdlib-and-natives.md`, `docs/arch/boundary.md`.
  - tables/*: `docs/reuse/lowering-and-ir.md`, architecture.md.
  - `tsm move` rewrites path mentions; review its `mention` rows.
