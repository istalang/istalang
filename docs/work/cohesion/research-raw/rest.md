---
description: cohesion scan triage (second pass) for runtime/, stdlib/, definition/, codegen/, live/, editor/, formatter/, cli/, project/, test/, scripts/ — a verdict per misplaced export, crowded folder and wide file, plus the tsm.json entries for that scope; read before planning or executing the cohesion-2 phases for these folders
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [cohesion, refactor, research, tsm, runtime, definition, editor, stdlib]
probed_commit: 2be83dce4
---

# Cohesion pass 2: runtime, stdlib, definition, editor, formatter, cli, project, test, scripts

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
Misplaced-export homes under src/runtime/, src/stdlib/, src/definition/, src/codegen/, src/live/, src/editor/, src/formatter/, src/cli/, src/project/, test/, scripts/. Crowded folders and wide files located there (src/runtime/run with 30 entries, src/stdlib with 22, runtime/natives.ts, etc.). Also decide whether test/ and scripts/ belong in the scan at all (the verify check could be scoped to src/), with evidence.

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
- Output file: /Users/arash/Projects/istalang/docs/work/cohesion/research-raw/rest.md . Start it with YAML front-matter (description: what it covers and when to read it; owner: tech-lead; status: active; applies_to: istalang; last_verified/last_updated: 2026-11-27; tags; probed_commit: 2be83dce4), then a "## Brief" section containing this brief verbatim, then your report. Group by home folder, tables preferred, terse.
- Reply to me with a ≤15-line summary: counts by verdict, the NEEDS-DECISION items, and the biggest structural proposals.

## 0. Method and validation

- Users per export: a `tsm run` codemod over `tsm refs` for every hit and for every export of the files touched (test users counted apart).
- **Validated config.** A path-scoped run (users still counted project-wide, 20 s) over this scope with the §5 flags (excludes, roots, contracts) left exactly the hits this report fixes by MOVE/SPLIT, plus 5 entry points that rooting surfaces (listed in §5). Command and output: `cohesion-proposed.txt` in the session scratchpad; rerun with `tsm cohesion src/runtime src/stdlib src/definition src/codegen src/live src/editor src/formatter src/cli src/project <flags>`.
- **The regroups below were simulated** against the user lists (old path → new path for declaring and using files): they introduce no new hit except the one named in §1 `runtime/host/` (`hearsNothing`).
- A tsm detail that matters: an export used inside its own file counts that file as a user. Such exports are rarely flagged.
- **The scan left out `*.bench.ts`**, which the first pass excluded (README, The scan). That miss accounts for `src/formatter` (11 → 10, so not crowded) and one of `src/editor/language-service`'s 13 entries. Exclude it again.

## 1. Misplaced exports, by home

Verdict keys:
- **X**: excluded from the scan (§1.0).
- **R**: `--root`.
- **C**: `--contract`.
- **MOVE/MERGE/SPLIT**: a fix.

Every C names its glob from §5.

### 1.0 test/ and scripts/: leave both out of the scan (16 hits)

Decision: add `--exclude 'test/**' --exclude 'scripts/**'`. That scopes the check to `src/`, which is also what `depcruise src` lints.

**Evidence for test/.** All 13 hits are artifacts of excluding tests. The real users of test/ are `*.test.ts` and `*.sweep.ts` files, which the scan drops, so it judges test/ from the leftovers:
- `specCode` is used by 3 `*.test.ts` files and `subjects.ts`.
- `sliceOf` is used by 4 `src/**/*.sweep.ts` files and `test/sweep/sweep.ts`.
- `slowTestTimeout` is used by dozens of tests and `sweep.ts`.
- `formatTree` is the package API; among non-tests, only `test/sweep/checks/formatting.ts` uses it.

test/ holds shared test inputs (test/AGENTS.md), not product folders laid out by feature.

**Evidence for scripts/.** It holds dev tools run by npm scripts (profile, rewrite). They sit outside the layer allow-list, and AGENTS.md states folders-by-feature for `src/`.

Excluding both removes their users of src exports, too. Those exports then count as unused, never as misplaced (e.g. `runTests`, `ManualClock`, `formatSource`). The path-scoped validation ran with these excludes.

If scripts/ stays in, the fixes are:
- `scripts/rewrite/pass.ts#insertion` → new `scripts/rewrite/passes/insertion.ts`.
- `scripts/rewrite/embedding.ts#embeddingOf,verbatim` → `scripts/rewrite/sources/embedding.ts`. `embedding.ts` keeps `fileEditOf`, `Embedding`, `Skipped`, `Embed` and `Piece`, which `engine.ts` uses.
- `scripts/profile` (11): group `reports/` (analyze, allocations, report, cpu-profile) and `suite/` (suite-profile.config, suite-profile.setup).
- `scripts/profile/inputs.ts` (11): split `programs.ts` (the `*Program` builders, programOf, repeated, decimalTests) from `paths.ts` (repoRoot, formBuilderDir, formBuilderEntry, corpusPaths).
- `scripts/rewrite` (11): `passes.ts` → `passes/index.ts`.

| Home | Hits | Verdict |
| --- | --- | --- |
| scripts/rewrite/passes/ | insertion | X |
| scripts/rewrite/sources/ | embeddingOf, verbatim | X |
| test/golden/ | specCode | X |
| test/golden/pipeline/ | hostCallLine, panicEnding | X |
| test/sweep/ | observeCompiled, subjectGroups, sliceOf, slowTestTimeout | X |
| test/sweep/checks/ | formatTree, runSuite, observeScenario, statedEnding, encodedOf, observedOf | X |

### src/cli/

| Declaring file | Symbols | Users | Verdict |
| --- | --- | --- | --- |
| foundation/diagnostics/render.ts | renderDiagnostics | cli/report.ts (+ render.test, runtime/testing/testing.test-kit, test/examples.test) | **C** `src/foundation/diagnostics/*.ts`: one home of how a Diagnostic reads as text, shared by the CLI and test harnesses. NEEDS-DECISION alt: MERGE render.ts into `cli/report.ts` (36+73 lines), and the 2 test files then import from cli |

### src/cli/commands/: **R** `src/cli/commands/*.ts` (7)

Architecture (Layers): "cli … the apps (composition roots)". Each subcommand wires the compiler, runtime, store, clock and host module for its command. LSP providers are rooted for the same reason (Registries lists "LSP providers, CLI commands" together), so roots stay one standard.

| Declaring file | Symbols | Users |
| --- | --- | --- |
| cli/command.ts | CommandDefinition | commands/* (+ cli.ts root) |
| cli/compile-entry.ts | compiledEntry | build.ts, run.ts |
| cli/directory-store.ts | directoryStore | run.ts |
| cli/log-lines.ts | logLine | run.ts, test.ts |
| codegen/emit.ts | builtModule | build.ts |
| definition/definition.ts | embeddedText | build.ts (also C) |
| editor/lsp/server.ts | serveLanguage | lsp.ts |

The prior "app-level helpers" decision (plan.md §1: helpers stay out of `commands/`) holds unchanged; the root makes it pass.

### src/definition/{instructions,validation,values}/: definition contracts (5)

| Declaring file | Symbols | Users | Verdict |
| --- | --- | --- | --- |
| definition/operands.ts | fieldIndex, ConstantId | instructions/data, places, instruction | C `src/definition/*.ts` |
| definition/instructions/instruction.ts | successorsOf | validation/ownership | C `src/definition/instructions/*.ts` |
| definition/tables/types.ts | Field | validation/parts, references | C `src/definition/tables/*.ts` |
| definition/tables/functions.ts | bodyOf | values/equality | C (same) |

That is 4 rows and 5 hits. Reason: architecture (Layers) says "syntax/ and definition/ are contracts with high fan-in". The contract globs leave out `validation/` and `formats/avro/`, which are internals and stay checked.

### src/editor/language-service/ (3)

| Declaring file | Symbols | Users | Verdict |
| --- | --- | --- | --- |
| compiler/checker/types/text/type-text.ts | writtenAndNamedText | hover.ts | C `src/compiler/checker/types/text/type-text.ts`: listed in `checkerSurface` (.dependency-cruiser.mjs), the checker's model for tools (cross-scope) |
| compiler/syntax/expressions/parameters.ts | parameterNames | inlay-hints.ts | C `src/compiler/syntax/**` (cross-scope) |
| formatter/format.ts | formatTextWithin | hover-code.ts | C `src/formatter/format.ts`: package export `istalang/formatter`, whose consumers tsm can't see |

### src/editor/language-service/completion/ (2)

| Declaring file | Symbols | Users | Verdict |
| --- | --- | --- | --- |
| syntax/expressions/literals/built-types.ts | buildsShared | placeholder.ts | C syntax |
| syntax/statements/targets.ts | ownsTargets | placeholder.ts | C syntax |

### src/editor/language-service/completion/places/ (2)

| Declaring file | Symbols | Users | Verdict |
| --- | --- | --- | --- |
| completion/expected.ts | expectedLiterals | grammar/expression.ts, string-text.ts | **SPLIT expected.ts** (with grammar/ below). MOVE `expectedLiterals` → `places/string-text.ts`, which `grammar/expression.ts` then imports. It needs only `expectedTypeAt` (exported), `membersOf`, `unfolded` and `literalText` |
| signatures/call-at.ts | argumentParameterAt | places/call-argument.ts | **MOVE** symbol → `places/call-argument.ts` (107 → ~128 lines). It uses only exported `callAt`, `calleesOf`, `writtenParameter` and `writtenFunctionOf` (checker surface `resolved-call.ts`). call-at.ts keeps the call-at-offset reading shared with signature-help |

`expected.ts` after the split keeps `expectedTypeAt` and its handler table: "the type expected at a place". What the expected type offers (bare variants, literals) leaves for the places that offer them. The banner's "it alone admits bare variants" sentence moves too.

### src/editor/language-service/completion/places/grammar/ (5)

| Declaring file | Symbols | Users | Verdict |
| --- | --- | --- | --- |
| syntax/items.ts | moduleItemWords | position.ts | C syntax |
| syntax/tokens/grammar-words.ts | topLevelFollowers | position.ts | C syntax |
| completion/expected.ts | expectedVariants, isBareVariant | expression.ts | **MOVE** both, with private `variantsOf` and `isVariantEntity` (whole `variantsOf` path), → `places/grammar/expression.ts` (63 → ~110 lines). No cycle: expression.ts already imports expected.ts, which imports `grammar/chain.ts`, not expression.ts |
| reading/tokens.ts | tokenBefore | item-starts.ts, position.ts | C `src/editor/language-service/reading/*.ts`: AGENTS.md defines `reading/` as "what features read of a module at a spot", the features' shared reading layer |

### Other language-service homes (6)

| Home | Declaring file | Symbols | Verdict |
| --- | --- | --- | --- |
| places/patterns/ | syntax/patterns.ts | HeadedPattern | C syntax |
| navigation/ | compiler/scanner/characters.ts | spellsName | C `src/compiler/scanner/characters.ts`: the lexical vocabulary of which text spells a name (cross-scope; or whatever the compiler researcher encodes) |
| navigation/ | syntax/tree/positions.ts | startTogether | C syntax |
| navigation/ | reading/identifier-at.ts | stringLiteralAt | C reading/*.ts; architecture's navigation contract row names it |
| navigation/ | foundation/language/well-known/codecs.ts | codecFunctions | C `src/foundation/language/**` (cross-scope; prior triage: language/* contracts) |
| reading/ | compiler/binder/entities.ts | isImplicitParameter | C `src/compiler/binder/entities.ts` (prior triage contract) |

### src/editor/lsp/ (1)

| Declaring file | Symbols | Users | Verdict |
| --- | --- | --- | --- |
| project/project-files.ts | overlaidFiles | lsp/project-loader.ts (+ project/project.test.ts) | **MOVE** symbol → `editor/lsp/project-loader.ts` (49 → ~60). A seam's implementation belongs to the app composing it (architecture, Seams), and only the editor overlays open texts. Update the project-files.ts banner ("or an editor's open documents laid over it"). project.test.ts would import from lsp, so better to give that test its own two-line overlay |

### src/editor/lsp/providers/**: **R** `src/editor/lsp/providers/**/*.ts` (13)

Each provider wires one language-service feature to one LSP request; `server.ts` (already a root) composes them (architecture, Registries). This covers the prior "every language-service feature used by its LSP provider" layer-entry keep, which can't move down without inverting layers.

| Home | Declaring file | Symbols |
| --- | --- | --- |
| providers/ | language-service/alias-spellings.ts | aliasFixesIn |
| providers/ | language-service/completion/triggers.ts | completionTriggers |
| providers/ | language-service/hover.ts | hoverAt |
| providers/ | language-service/signatures/signature-help.ts | signatureHelpAt |
| providers/ | lsp/client-protocol.ts | openLocationTarget |
| providers/ | lsp/locations.ts | spanOf, documentOffset |
| providers/ | stdlib/stdlib-loader.ts | stdSourceOf, importableStdModules |
| providers/navigation/ | language-service/navigation/rename.ts | renameEdits |
| providers/navigation/ | lsp/locations.ts | locationOf |
| providers/outline/ | language-service/outline/folding.ts | foldingRangesOf |
| providers/outline/ | language-service/outline/symbols.ts | symbolsOf |

### src/formatter/ (5)

| Home | Declaring file | Symbols | Verdict |
| --- | --- | --- | --- |
| formatter/ | syntax/declarations/module-directives.ts | isBoundByAll | C syntax |
| formatter/expressions/ | formatter/layout/compact.ts | asCompact | C `src/formatter/layout/*.ts` |
| formatter/expressions/ | formatter/layout/printed-text.ts | lastCodeText | C layout |
| formatter/expressions/ | formatter/layout/widths.ts | oneLine | C layout |
| formatter/layout/ | compiler/parser/parse.ts | needsLeadingComma | C `src/compiler/parser/parse.ts`: the parser's entry, used by the layer above (cross-scope) |

Why layout is a contract:
- `layout/` is the formatter's shared line-breaking layer under every construct printer (folders-plan.md: `formatter/layout/`: bodies, brackets, lists).
- A rule one printer uses today is still a layout rule.
- Moving these exports isn't possible anyway: `expressions/index.ts` is at 394 lines.

### src/live/ (1)

| Declaring file | Symbols | Users | Verdict |
| --- | --- | --- | --- |
| definition/definition.ts | embeddedDefinition | live/program.ts | C `src/definition/*.ts` |

### src/runtime/ (3)

| Declaring file | Symbols | Users | Verdict |
| --- | --- | --- | --- |
| definition/formats/format.ts | defineFormat | boundary/extern-signatures, snapshot/format | C `src/definition/formats/*.ts` (AGENTS.md: every persisted format goes through format.ts and codec.ts) |
| definition/tables/functions.ts | parkAt | host/waiting, snapshot/restore | C tables |
| definition/values/replacing.ts | copied | host/durable-world, host/resident, run/arrivals | C `src/definition/values/*.ts`: the value model's one walk over parts. Its partner `withChildValues` (values.ts) is used only by it, so moving it to the runtime would strand that half |

### src/runtime/host/ (12)

| Declaring file | Symbols | Users | Verdict |
| --- | --- | --- | --- |
| definition/definition.ts | requireDefinitionEnvelope | host/index.ts | C definition |
| runtime/boundary/extern-signatures.ts | recordExternSignatures | host/index.ts | **MOVE folder** `runtime/boundary/` → `runtime/host/boundary/` |
| runtime/boundary/host-natives.ts | withHost | host/durable-world.ts | (same) `HostExterns` stays reachable for live/, cli/ and goldens at the new path |
| runtime/boundary/starts.ts | startOf, jsonIn, checkJsonOut | host/programs.ts | (same) |
| runtime/instance-state.ts | Finished | host/programs.ts | C `src/runtime/instance-state.ts`: the host API's vocabulary (§17.1). `Finished` is `Extract<InstanceState, …>` |
| runtime/random-draws.ts | instanceSeed | host/durable-world, host/live-runs | C `src/runtime/random-draws.ts`: the `seed` seam (architecture, Seams), one home of seed derivation and draws |
| runtime/snapshot/format.ts | Replay, snapshotFormat | commits, durable-world, resident | **MOVE folder** `runtime/snapshot/` → `runtime/host/instances/snapshot/` (with host regroup §2) |
| runtime/snapshot/restore.ts | restore | commits, durable-world | (same) |
| runtime/snapshot/write.ts | snapshotOf | commits | (same) |

The snapshot move has one side effect. Today `run/invocations.ts#hearsNothing`'s users (`host/resident.ts`, `snapshot/restore.ts`) meet at `runtime/`. After the move both sit in `host/instances/`, which flags it.

Fix: MOVE `hearsNothing` → `host/instances/snapshot/restore.ts`, beside `rootInvocation`, and import it in `resident.ts`. No cycle: resident already imports restore. A NEEDS-DECISION alternative is to make `Invocation.hears` optional, absent meaning "never hears".

The prior decision (README "Crowded, by decision": the runtime root keeps its contracts, or `host/` and `scheduler/` import each other) no longer applies: `scheduler/` is gone.

`snapshot/` imports only `definition/`, `run/` and `refusal.ts`, and `boundary/` only `definition/`, `natives.ts`, `refusal.ts` and `store.ts`. Nothing in either imports `host/`, so neither move creates a cycle.

### src/runtime/run/ (11)

| Declaring file | Symbols | Users | Verdict |
| --- | --- | --- | --- |
| definition/tables/functions.ts | ExternFunction | run/natives.ts | C tables |
| definition/tables/types.ts | outcomeEncoderOf | run/capabilities.ts | C tables |
| definition/traces.ts | callerTraceText | run/traces.ts | **MERGE** `definition/traces.ts` into `runtime/run/traces.ts` |
| definition/values/instance-handles.ts | instanceHandle | run/capabilities.ts | C values ("the one home of that shape": spawning and reading natives share it) |
| definition/values/json-values.ts | forgetPlainOf | run/lifetimes.ts | C values: a cache's forget stays beside its cache (`plains`) |
| definition/values/values.ts | forgetDepth | run/lifetimes.ts | C values (same, `depths`) |
| definition/values/written-json.ts | WrittenJson | run/lifetimes.ts | **MOVE file** → `runtime/run/holders/written-json.ts` |
| runtime/natives.ts | requireNatives | run/natives.ts | **MOVE** symbol → `run/natives.ts` |
| runtime/natives.ts | panicOf, exhaustsStack | run/disposal, lifetimes, traces | **MOVE** both, with private `limits` and `stackExhausted`, → `run/traces.ts` |
| runtime/random-draws.ts | drawOf | run/run.ts | C random-draws |

Details for the fixes:
- **MERGE traces** (all its users are runtime: `run/traces.ts` and `host/waiting.ts#locationOf`):
  - Its banner, "traces are printed here alone, whatever keeps the frames", stays true there.
  - Its imports (`foundation/text/line-map.ts`, `tables/index.ts`) are allowed for runtime.
  - The merged file is ~185 lines.
- **MOVE WrittenJson:**
  - Its banner says it is the JSON "an instance, or a run of compiled code, wrote each value as"; the run state is owned by `Lifetimes`.
  - Its imports (memo, codec, tables/types, values) are allowed.
- **MOVE requireNatives:** `run/natives.ts`'s banner already describes it ("a program naming an extern no native implements is refused"). It needs `Refusal`.
- **MOVE panicOf, exhaustsStack:** `run/traces.ts`'s banner already says "a host limit panicOf names". `Panic`, `wholeStack` and `stackSite` stay with the seam (§3 natives split). Merging them into `traces.ts` would cycle: traces would import natives (Panic), and natives would import traces (wholeStack).

### src/runtime/snapshot/ (5): all C, and the home moves with the folder

| Declaring file | Symbols | Users | Verdict |
| --- | --- | --- | --- |
| definition/formats/binary-format.ts | contentHashText | snapshot/format.ts | C formats |
| definition/operands.ts | bindingId, count | snapshot/format.ts | C definition |
| definition/values/values.ts | handleTo, depthOf | snapshot/write.ts | C values |

### src/runtime/testing/ (1)

| Declaring file | Symbols | Users | Verdict |
| --- | --- | --- | --- |
| foundation/language/well-known/jobs.ts | jobWaypoint | testing/test-world.ts | C `src/foundation/language/**` (cross-scope) |

### src/stdlib/ and sub-homes (23)

| Home | Declaring file | Symbols | Verdict |
| --- | --- | --- | --- |
| stdlib/ | compiler/program/program.ts | stdNameOf | C `src/compiler/program/program.ts`: the program phase's contract and the `ModuleLoader` seam's owner (cross-scope) |
| stdlib/ | definition/extern-key.ts | functionKey, parameterKey | C `src/definition/keys/*.ts`, after the §3 split |
| stdlib/ | definition/values/declared-values.ts | structOf | C values |
| stdlib/ | definition/values/instance-handles.ts | instanceNameOf | C values |
| stdlib/json/ | definition/values/json-values.ts | jsonOfText | C values |
| stdlib/json/ | definition/values/values.ts | handleTarget | C values |
| stdlib/math/ | stdlib/values/arguments.ts | float | C `src/stdlib/values/*.ts`: what every native receives and returns (int, float and text are parallel readers) |
| stdlib/prelude/ | definition/extern-key.ts | referenceKey | C keys |
| stdlib/prelude/ | stdlib/positions.ts | sliced, selected, splicesOf | **MOVE** the 3 → `prelude/arrays.ts` (97 → ~145) |
| stdlib/prelude/ | stdlib/ranges.ts | reaches | **MOVE** → `prelude/range-natives.ts` (23 → ~37) |
| stdlib/strings/ | foundation/text/code-points.ts | codePointCount, codePointAtPosition, codePointSlice | C `src/foundation/text/*.ts` (cross-scope; docs/reuse/text-and-positions.md indexes them as reusable) |
| stdlib/testing/ | definition/values/values.ts | closureOf | C values |
| stdlib/time/ | stdlib/values/arguments.ts | textPayloadOf | C stdlib values |
| stdlib/time/ | stdlib/values/results.ts | resultStruct, itemStruct, itemExtern | C stdlib values |
| stdlib/values/ | definition/values/declared-values.ts | typeArgumentOf, optionalValueOf | C values |

Details for the stdlib moves:
- **`sliced`, `selected`, `splicesOf` → arrays.ts:**
  - They apply a resolved selection to a JS array. The position rules (`sliceBounds`, `selectionOf`, `checkedIndex`, `atPosition`, the `Selection` type) stay shared with strings.
  - `Splice` and `Selection` become imports. Their tests in positions.test.ts move to an arrays test.
- **`reaches` → range-natives.ts:**
  - It is the `in` native's membership rule, and range-natives' banner says it reads through ranges.ts.
  - It needs `exclusiveStop` and `textOf` (exported) and `Panic`. Its ranges.test.ts case moves.

## 2. Crowded folders

| Folder (n) | Verdict |
| --- | --- |
| src/runtime/run (30) | **Regroup** to 9 entries (tree below) |
| src/stdlib (22) | **ENCODE** `--max-entries-for 'src/stdlib=22'`: one folder per std module with natives (prior decision, folders-plan.md) plus 9 registry/loader files. Adding natives to a std module raises it on purpose. Optional: `positions.ts` + `ranges.ts` → `stdlib/sequences/` (−1) |
| src/runtime (12) | **Fixed by moves**: boundary/ and snapshot/ go under host/, giving `clock instance-state natives(/) program random-draws refusal store host/ run/ testing/` = 10 |
| src/runtime/host (12) | **Regroup** to 10 (tree below) |
| src/editor/language-service (13; 12 without the bench) | **Regroup**: `hover/` ← hover.ts (as `index.ts`), hover-code.ts, type-links.ts (type-links' users: language-service/hover.ts, lsp/providers/hover.ts). Root: `alias-spellings completion/ hover/ inlay-hints navigation/ outline/ reading/ semantic-tokens/ signatures/ workspace` = 10 |
| src/editor/language-service/completion (11) | **Regroup**: `placeholder/` ← placeholder.ts (as `index.ts`, 418 lines), placeholder-check.ts (as `check.ts`); their users (expected.ts, places/*) meet at completion/. Root = 10 |
| src/editor/lsp/providers (11) | **Regroup**: `edits/` ← alias-fixes.ts, formatting.ts (both answer with text edits) → 10. NEEDS-DECISION alt: `--max-entries-for 'src/editor/lsp/providers=11'` (one provider per request, a registry) |
| src/definition (11) | **Regroup**: traces.ts leaves (§1). `keys/` ← extern-key.ts, function-keys.ts and the new native-keys.ts (§3). Root: `definition operands references formats/ instructions/ keys/ tables/ validation/ values/` = 9 |
| src/definition/formats/avro (12) | **Regroup**: `kinds/` ← bigint-type, constant-type, json-type, record-type, tuple-type, union-type (how one zod construct is held in Avro; only `index.ts` imports them). Root: `avsc-buffers avsc-entry.d.ts avsc-types branches forms index kinds/` = 7. `avsc-buffers.ts` stays (depcruise `avscBuffers` pins its path); `forms.ts` stays (values.ts imports it) |
| src (11) | **ENCODE** `--max-entries-for 'src=11'`: top-level folders are toolchain features (AGENTS.md). `live` can't fold into `codegen` or `runtime`: codegen↔live already import each other, and runtime may not import stdlib |
| src/formatter (11) | **Fixed by excluding `*.bench.ts`** (format.bench.ts) → 10 |
| scripts/profile, scripts/rewrite (11 each) | Excluded with scripts/** (§1.0) |

`runtime/run/` target (each folder's members by feature; simulated, no new hit):

```
run/
  run.ts               the Run (entry, composes the parts)
  capabilities.ts      what a run gives natives; composes holders/instances/executions (kept at root:
                       weak-references#referentOf is used only here, so a sub-folder would flag it)
  natives.ts           binding externs (+ requireNatives); rename to externs.ts (§4)
  run-primitives.ts    the run's primitives the prelude stands on (seam type in runtime/natives)
  objects/             unchanged (7)
  holders/             lifetimes, disposal, weak-references, resources, written-json (moved in)     §16 holders
  compiled/            places, value-builders, primitives, closure-calls, instantiation, traces      what compiled code calls
  executions/          executions, ready-queue, settling, timers, panic-guard, transients, transient-scope   §15 running
  instances/           instances, invocations, context-constants, end-watches, world, arrivals,     §17.1 instances
                       remote-calls, slots
```

`runtime/host/` target:

```
host/
  index.ts binding.ts durable-world.ts world-driving.ts programs.ts instance-calls.ts host-turns.ts
  boundary/            extern-signatures, host-natives, starts           (was runtime/boundary)
  instances/           resident, commits, waiting, snapshot/ (format, restore, write; was runtime/snapshot)
  live-runs/           index.ts (was live-runs.ts), open-runtimes.ts
```

`durable-world.ts` must stay at the host root: `host-natives#withHost` is used only by it, so putting it in a sub-folder flags withHost.

## 3. Wide files

| File (n) | Verdict |
| --- | --- |
| runtime/natives.ts (28, 398 lines, at the 400 cap) | **SPLIT** into `runtime/natives/` (tree below). Moves first: `requireNatives`, `panicOf` and `exhaustsStack` (§1) |
| definition/values/values.ts (20, 389 lines) | **SPLIT** (4 files below) |
| definition/operands.ts (18, 48 lines) | **NEEDS-DECISION** (options below) |
| definition/tables/types.ts (18, 320 lines) | **SPLIT** (2 files below) |
| definition/extern-key.ts (12, 243 lines) | **SPLIT** into `keys/` (2 files below) |
| formatter/layout/lists.ts (13) | **SPLIT** along its banner's two bullets (2 files below) |
| completion/presentation/presenting.ts (11) | **SPLIT** along its banner's two paragraphs (2 files below) |
| scripts/profile/inputs.ts, test/golden/pipeline/index.ts (11) | Excluded (§1.0) |

**runtime/natives.ts split** (`runtime/natives/`):
- `index.ts`: NativeContext, ValueChanges, Native, Natives, FullNativeContext, NativeCapabilities, CallMaker, Panic, wholeStack, stackSite (10). A native's contract and how it panics (§12).
- `instances.ts`: WithInstances, WithContexts, NativeContexts, ContextCall, WithTesting, TestWatch, with their private `Native*` interfaces (6). Capabilities over instances and tests (§17.1, §18).
- `objects.ts`: WithFutures, HostFilling, WithWeakSide, WithResources, WithRandom, WithLogs, WithRun, WithEncodings, NativeEncodings (9). Capabilities over a run's objects and outputs.
- Each capability changes on its own ("every capability has one shape"), so grouping by what it reaches keeps the seam's parts apart.
- depcruise's `std-loader-reaches-natives` still matches (`^src/runtime/`).
- NEEDS-DECISION alt: keep one file and ask the tsm maintainer for `--max-exports-for`. That still leaves it 2 lines under the cap.

**definition/values/values.ts split:**
- `values.ts`: Value, CompositeValue, ExternValue, isComposite, childValues, withChildValues, samePayload (7). The in-memory model.
- `kinds.ts`: elementsOf, mapValueOf, closureOf, handleTarget, handleTo, externValue (6). Building and reading one kind of value.
- `on-disk.ts`: value (the zod schema), ValueOnDisk, integer, externPayload, with private float tags and `floatOnDisk` (4). The persisted form, the banner's second paragraph. It carries the imports of avro forms and the codec.
- `depth.ts`: maximumDepth, depthOf, forgetDepth, with private `depths` and `compositeDepthOf` (3). §14's persistable depth and its cache.
- All four stay C values. `tables/types.ts` imports `value` from on-disk.ts.

**definition/operands.ts** (NEEDS-DECISION):
- (a) Split by what an index points into: `operands.ts` (register, label, fieldIndex, variantIndex, offset, count, span, Register, Label: inside a frame, a function or a value, 9) and `table-ids.ts` (moduleId, functionId, typeId, constantId, objectId, bindingId, FunctionId, TypeId, ConstantId: into the Definition's or the snapshot's tables, 9). The banner's own list already draws that line. The cost is many importers in lowering and codegen.
- (b) Ask the tsm maintainer for `--max-exports-for`, since it is a 48-line vocabulary of schema-and-type pairs.
- Recommendation: (a). It is semantic, not cosmetic.

**definition/tables/types.ts split:**
- `types.ts`: typeReference, TypeReference, StructuralReference, Field, EnumRole, ExternRole, typeDefinition, TypeDefinition (8). The persisted table, which changes with the format version.
- `type-facts.ts`: typesIn, lifetimeOf, Lifetime, sameRepresentation, representationOf, Representation, hasRole, outcomeEncoderOf, isResourceType, disposeOf, with private `reachesDisposable` (10). What an entry tells lowering, codegen and the runtime, which changes with their needs.

**definition/extern-key.ts split** (`keys/`):
- `extern-key.ts`: KeyType, ExternSignature, externKey, keyTypeText (4). How a key is spelled: the identity lowering writes.
- `native-keys.ts`: WrittenType, NativeParameter, NativeKeys, namedKey, functionKey, parameterKey, referenceKey, nativeKeysOf, with private nativeKey, keyParameterOf, typeOf, ReferenceKey (8). How a natives table names its keys.
- native-keys imports `keyTypeText` and shared privates (KeyParameter, markerOf, primitiveKey), which `tsm move-symbol` exports, so types are still spelled in one place.

**formatter/layout/lists.ts split:**
- `item-lines.ts`: itemLines, spacedDeclaration, blankBetween, hasComments, keepsItsLines, with private spacing helpers and `holdsComments` (5). Which lines a construct's items stand on.
- `lists.ts`: bracketed, tupleList, enclosed, enclosedDoc, parenthesized, fieldList, angled, hugging, with private commaItems, commaList, bracketLayout and ListEnds (8). Lists in brackets.

**presenting.ts split:**
- `presenting.ts`: Presenting, Shown, presentingAt, fitsExpected, documented (5). What every presenter works from.
- `accepted-text.ts`: called, calledOrNamed, constructed, annotationValue, functionGivenAsValue, variantGivenAsValue (6). What accepting an item writes, by place.

## 4. Cleanup found in passing (evidence only)

1. **Dead depcruise rules.** `.dependency-cruiser.mjs` `runtime-held-walk` (→ `src/runtime/lifetimes/holders.ts`, `runtime/scheduler/instance/index.ts`) and `runtime-raw-register-write` (→ `src/runtime/interpreter/(raw-)registers.ts`) name files that no longer exist, so the rules never match. Their comments cite `runtime/lifetimes/counts.ts` and `holder-writes.ts`, which are also gone. Re-point them at today's equivalents (`run/lifetimes.ts`?) or delete them.
2. **The scan dropped the `*.bench.ts` exclusion** of the first pass (§0). That inflates formatter and language-service, and `live/` carries 2 benches.
3. **`runtime/run/lifetimes.ts#owned` invalidates four caches by hand** that are keyed by a composite it is about to mutate in place: `#values.forget`, `forgetDepth`, `forgetPlainOf` and `written.forget`. Today one call site holds them all (contained). A new value-keyed cache must remember to join this list; nothing enforces it.
4. **Same-name modules.** `runtime/natives.ts` (the seam), `runtime/run/natives.ts` (binding a program's externs), `stdlib/natives.ts` (the table) and 13 `stdlib/*/natives.ts`. The run's file is about externs being bound: rename it `run/externs.ts`.
5. **Near the 400-line cap:**
   - runtime/natives.ts 398;
   - definition/values/values.ts 389;
   - formatter/expressions/index.ts 394;
   - completion/placeholder.ts 418 and runtime/run/lifetimes.ts 417 by `wc` (Biome counts fewer).
   Nothing may merge into these.
6. **Banners naming moved paths.** `runtime/store.ts` names `boundary/extern-signatures.ts`; `instance-state.ts` names `host/instance-calls.ts`; `definition/values/written-json.ts` names `json-values.ts` relatively; `project-files.ts` says it covers the editor's overlay. `tsm move` rewrites path mentions. The project-files and expected.ts banners need hand edits after their symbol moves.

## 5. Proposed tsm.json (this scope)

```jsonc
{
  "cohesion": {
    "exclude": [
      "**/*.test.ts", "**/*.test-kit.ts", "**/*.sweep.ts", "**/*.bench.ts",
      "test/**",      // shared test inputs: their users are the excluded tests (§1.0)
      "scripts/**"    // dev tools outside the layered src/ (depcruise lints src only)
    ],
    "root": [
      "src/cli/cli.ts",
      "src/cli/commands/*.ts",          // each subcommand composes its command (architecture: cli = app/composition root)
      "src/editor/lsp/server.ts",
      "src/editor/lsp/providers/**/*.ts" // one provider per request, a registry server.ts composes
    ],
    "contract": [
      // definition/: the compiled program's contract (architecture, Layers); validation/ and formats/avro/ stay checked
      "src/definition/*.ts", "src/definition/instructions/*.ts", "src/definition/tables/*.ts",
      "src/definition/values/*.ts", "src/definition/formats/*.ts", "src/definition/keys/*.ts",
      // runtime seams (architecture, Seams) and the host API vocabulary
      "src/runtime/natives/*.ts",       // or src/runtime/natives.ts if not split
      "src/runtime/clock.ts", "src/runtime/random-draws.ts", "src/runtime/instance-state.ts",
      // layer entry points used by the layer above
      "src/runtime/program.ts",         // live start: live/program.ts and the goldens
      "src/codegen/emit.ts",            // emitProgram: used by runtime host, program, testing
      "src/project/project.ts",         // findProjectSources: both apps
      "src/stdlib/stdlib-loader.ts",    // the std's ModuleLoader: project/, lsp
      "src/editor/language-service/workspace.ts", // Workspace: phase contract (architecture, workspace row)
      "src/editor/lsp/client-protocol.ts",        // what server and vscode-client speak beyond LSP
      // package exports (package.json): consumers outside the project
      "src/runtime/host/index.ts", "src/stdlib/natives.ts", "src/formatter/format.ts", "src/live/program.ts",
      // shared layers inside a feature
      "src/formatter/layout/*.ts", "src/editor/language-service/reading/*.ts", "src/stdlib/values/*.ts",
      // cross-scope, needed by homes in this scope; confirm with the compiler/foundation triage
      "src/compiler/syntax/**", "src/compiler/binder/entities.ts", "src/compiler/scanner/characters.ts",
      "src/compiler/parser/parse.ts", "src/compiler/program/program.ts",
      "src/compiler/checker/types/text/type-text.ts",
      "src/foundation/language/**", "src/foundation/text/**", "src/foundation/diagnostics/**"
    ],
    "max-entries-for": ["src=11", "src/stdlib=22"],
    "check": true
  }
}
```

Rooting the commands and providers surfaced 5 entry-point hits, each covered above:
- `Workspace` (users lsp/diagnostics, locations);
- `findProjectSources` (lsp/project-loader);
- `stdSourceRequest` (vscode-client/extension);
- `stdEnvironment` (project/project.ts, once scripts are excluded);
- `emitProgram` (runtime/*).

`realTime`, `Advanced` and `startLive` are covered by the clock, instance-state and program.ts contracts. Four contracts are not needed by any hit today but follow the stated rules: `runtime/host/index.ts`, `stdlib/natives.ts`, `live/program.ts` and the scanner. Drop them if the team wants contracts only where a hit forces one.

## 6. Risks

- **Cycles.** None found for the moves. Checked edges:
  - snapshot/ and boundary/ import no host/ file;
  - traces.ts merged into run/traces.ts imports natives (Panic) only one way;
  - `hearsNothing` into restore.ts: resident → restore already exists;
  - `expectedVariants` into grammar/expression.ts: expression → expected.ts exists, and expected.ts doesn't import expression;
  - `tokenBefore` would go to item-starts (position → item-starts exists), but it stays as C.
  
  The natives split keeps the existing type-only edge natives → run/run-primitives → run → natives, which exists today. Run `tsm cycles` after each batch.
- **depcruise.**
  - No layer keys change: runtime, definition, editor/language-service and formatter are prefixes.
  - `avscBuffers` keeps its path.
  - `checkerSurface` is unaffected.
  - The 2 dead rules are in §4.
- **Package and build.** `package.json` exports and `tsdown.config.ts` entries (`runtime/host/index.ts`, `stdlib/natives.ts`, `formatter/format.ts`, `live/program.ts`) are unchanged.
- **400 lines.** Every merge target stays under the cap:
  - run/traces ~185 (+ panicOf ~25 → ~210);
  - prelude/arrays ~145;
  - call-argument ~128;
  - grammar/expression ~110;
  - lsp/project-loader ~60;
  - run/natives ~220.
- **docs/reuse lines made stale** (tsm move rewrites paths; symbol moves need hand edits):
  - `runtime-and-persistence.md` 30–52: boundary, natives, run/traces, definition/traces, run/natives, run-primitives, host/live-runs, random-draws, tables/types;
  - `stdlib-and-natives.md` 17–67: extern-key, natives.ts ×6, positions, ranges, run/lifetimes, run/natives;
  - `values-and-equality.md` 15–45: values.ts ×5, written-json, run/lifetimes, run/natives;
  - `syntax-and-trees.md` 23–26: formatter/layout/lists, reading/tokens;
  - `testing.md` 50, 58: clock, values.
  
  Also architecture.md (Seams rows name `runtime/natives.ts`, `random-draws.ts`, `snapshot/format.ts`, `boundary/host-natives.ts`) and AGENTS.md (`runtime/` line: `boundary/`, `snapshot/`).
- **Tests moving with units:**
  - `runtime/snapshot/*.test.ts` and `runtime/boundary/*.test.ts` move with their folders.
  - positions.test.ts and ranges.test.ts cases move with the symbols.
  - project.test.ts loses `overlaidFiles` (§1 editor/lsp).
