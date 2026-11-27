---
description: raw scout report — the code proposal 18 (packages) changes: module loading, the four module strings and their consumers, migration counts, CLI, compile-time consts, privacy, formatter, deps, tracker rows, quality state; read when implementing a packages phase in project/, the loader, lowering keys, CLI or the editor
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [packages, research, modules, loader]
---

# Proposal 18 vs the code (scout, opus, commit 3aaaefff8)

**Brief:** facts of the current code proposal 18 would change — resolution and module identity and
every consumer of it, import sites to migrate, CLI entry selection, compile-time const evaluation,
privacy enforcement, formatter/import editing, git/hash deps, tracker rows, and the area's quality
state (duplication, smeared path knowledge, high-fan-in units, covering tests). Evidence only.

**Report (unedited):**

Three things in proposal 18 are not true of today's code: compiled names, extern keys, diagnostics and traces each use a different module string; the Definition stores each module's absolute file URL; and proposal 10's name matching is not implemented.

## 1. Module loading and module identity

**Resolution**
- Seam: `src/compiler/program/program.ts`: `ModuleLoader = (path, importer) => LocatedModule | undefined`, `LocatedModule { id, name, label, read, isStd?, isTest? }`. Every loader is asked; none → `unresolvedImport`; more than one distinct id → `ambiguousImport(span, value, labels)` (`locateImport`).
- `src/foundation/language/names/import-paths.ts`, `importPathOf(path) → { climbs: ('.'|'..')[], names }`: the one path syntax.
- `src/project/file-loader.ts`, `fileLoader(root, files)`: "one starting with `./` or `../` goes from the importing file, any other from the project root". `filePathOf` resolves `base + climbs + names + '.ista'`.
- `src/stdlib/stdlib-loader.ts`, `stdlibLoader(sources)`: bare simple name, e.g. `'time'`.
- `stdEnvironment()` builds `[...projectLoaders.map(projectImports), stdlibLoader]`; `projectImports` skips the project loader when the importer is std.
- Project file vs std module on one bare path → ambiguity error (`src/cli/commands/home-modules.test.ts`).
- `src/project/project.ts`, `loadProject(cwd, paths, {files, std, previous, buffers})`: root always `cwd`; roots located by file path (`locateFile(resolve(cwd, path))`).

**Four module strings**

| String | Value | Made in |
| --- | --- | --- |
| `id` (`ModuleId`) | URL `file:///abs.ista` or `std:<name>` | `module-ids.ts` (`moduleIdOf`, `stdModuleIdOf`, `stdNameOf`); `stdScheme = 'std'` in `foundation/language/well-known/index.ts:44` |
| `name` | root-relative path without `.ista` (`purchase/approve`) or std name (`time`); `''` for unsaved buffers | file-loader `namesOf`; `lsp/project-loader.ts:49` |
| `label` | cwd-relative file path, or `std:time` | same |
| std list key | `stdModuleSources` keys, roles from `languageModules` | `std-sources.ts` |

Consumers of `name`: `lowering/tables/keys/names.ts` `qualifiedNameOf`/`declaredNameOf` → `"${module}.${name}"` (Definition function/type names, table keys); `lowering/tables/instances/entry-keys.ts:56` `${name}@offset`, hashed into persisted `functionKeys` (`definition/keys/function-keys.ts`, sha256); `instance-keys.ts:63` `${name}.annotation`.
Extern keys: `definition/keys/extern-key.ts` `externKey` → `prelude.push(&prelude.Array<T>, T)`; `native-keys.ts` `nativeKeysOf(module)` from `stdlib/std-module.ts` `stdModule(name, …)`; `definition/instructions/primitive-ops.ts:53` `nativeKeysOf(languageModules.math)`; `test/golden/extern-keys.txt` 153 keys; host externs keyed alike (`'main.charge(String, Int)'`, `cli/commands/run-host.test.ts`).
Role names as module names: `wellKnown` `{module: 'prelude', …}`; `foundation/language/primitives.ts` homes `Int: 'math'`, `String: 'strings'`, ….
`id`: persisted in Definition `definition/tables/index.ts` `sourceModule { id, lineStarts }` (pushed at `lowering/tables/tables.ts:162`, absolute file URL); ordered by id in `keys/key-order.ts:39`; traces `runtime/run/compiled/traces.ts:177` `${id}:${line}:${col}`; std reuse keyed `${id}=${digest}` (`lowering/tables/std/std-lowering.ts:46`).
`label`: diagnostics only (`createSourceText(label, read())` `program.ts:122`, rendered `foundation/diagnostics/render.ts:69`).
Snapshots: `runtime/host/instances/snapshot/format.ts` names Definition by hash, functions/types by numeric ids; module strings only via function-key numbers. Proposal 10 name matching: no hit in `src`.
Editor: `language-service/completion/places/imports/module-paths.ts` (folders from `importer.name`, std names from `importableStdModules`, hides `testing` from non-tests, climbs `../` by hand); `hover/index.ts:297` `(module) ${name}`; `completion/presentation/entity-items.ts:138`; `lsp/locations.ts` `std:json.ista` ↔ ids; `lsp/providers/std-source.ts` `ista/source` via `stdSourceOf`; `vscode-client/extension.ts:43,49` `std` scheme.
Codegen: no module name or id in `src/codegen`.

## 2. Import sites

| Where | Sites | Files |
| --- | --- | --- |
| `.ista` whole repo | 536 | 360 |
| `test/**/*.ista` (corpus 375/289) | 445 | 322 |
| `src/stdlib/**/*.ista` | 80 | 29 |
| `examples/` (FormBuilder) | 11 | 9 |
| TS test literals in `src/` | 384 | 122 |
| TS in `test/` | 25 | 14 |
| `docs/spec` fences | 16 | 11 |
| other docs md | 51 | 28 |
| `scripts/profile`, `scripts/rewrite` | 3 | — |

Production TS: 0. Non-std `.ista` imports: 62 `./`, 12 `../`, 1 bare root-relative (`names/lib`); three `../` are `'../testing/re-runs.test'` inside std. Spec bare paths `purchase/requests`, `purchase/approve`, `billing/charge`, 5 × `path`.
**Migration tool exists:** `scripts/rewrite/` (`npm run rewrite -- <pass> [--check]`); `repository.ts` covers `.ista` under src/test/examples, spec fences, TS test literals; `passes/runtime-import.ts` already edits imports.
Std modules: collections, crypto, decimal, endings, fanout, futures, inbox, json, lifetimes, log, math, prelude, random, regex, rpc, runtime, strings, testing, time. `endings` imported only by `prelude/prelude.ista:11`, `runtime/runtime.ista:35`.

## 3. CLI

`src/cli/cli.ts` registers build, check, fmt, lsp, run, test; no vendor/verify/add/update. `compile-entry.ts` `compiledEntry(environment, entry)` → `loadProject(cwd, [entry])`, entry is a file path. `run.ts` `[entry]` optional but missing → "ista: run takes the entry module declaring main."; `build.ts` `<entry>` required. `check`, `fmt`, LSP (`lsp/project-loader.ts:32`) use `findProjectSources(cwd)`; `test` uses `findSources(path, '.test.ista')`. `project.ts` `excludedDirectories = ['**/node_modules', 'vendor']`, hidden dirs skipped by glob; mtime-cached scan (`keptScans`).

## 4. Compile-time constants

`checker/constructs/declarations/constants.ts`, `rules/computation/index.ts` (`computeConstant`) → `ConstantForm` (`checker/surface/declared/constant-form.ts`: primitive, decimal, struct, variant, tuple, array, map, member, function). API: `checkProgram(program)` → `Checker.constantOf(declaration)` / `constantNamed(module, name)` → `CheckedConstant { type, form }` (`checker/check.ts:74,123,132`). Lowering `constantValue(tables, form) → Value` (`lowering/tables/constants.ts:38`) needs `DefinitionTables`. Not found: helper turning `ConstantForm` into plain TS/JSON (struct fields in layout order via `laidOut`).

## 5. Privacy

`isPrivate(name)` `foundation/language/names/naming.ts:64`. `compiler/program/modules.ts`: `mayNamePrivate(program, reader, owner)` (same module, or a test importing it directly); `mayImportPrivate`. Binder: `binder/module/module-scope.ts:207`; `binder/link/top-level/exported.ts:31` (`privateExport`/`missingExport`); `export-directives.ts:41`; `binder/link/top-level/rules.ts:69` (imports of `testing` or test modules only from tests). Checker: `checker/wiring/program/program-checker.ts:143`, `program-inputs.ts:56`, `standard-names.ts:20`. Test module = `isTestModulePath` (`.test.ista`, `well-known/testing.ts:22`), stamped by file loader. No module/package-level visibility exists.

## 6. Formatter and import editing

`formatter/imports.ts` merges/sorts imports: "paths from the project root or the std first, then `../` ones, the farthest first, then `./` ones"; never rewrites a path. `FormattingFacts.replacements?: ReadonlyMap<Identifier, string>` (`formatter/printer.ts:21`) swaps identifiers only (used by `formatCheckedModule`, `compiler/alias-rewrites/index.ts`, `editor/lsp/providers/edits/alias-fixes.ts`). Not found: import-path rewrite, add-import action, mutable tree-edit API. Closest: `scripts/rewrite` (span edits + re-parse, `pass.ts`, `edits.ts`), outside `src`.

## 7. Dependencies

Runtime deps: `@noble/hashes`, avsc, commander, lossless-json, lru-cache, prettier, re2js, temporal-polyfill, typedfastbitset, vscode-languageserver(+protocol), zod. No git/tar/HTTP library. sha256 via `@noble/hashes` ("the project's one hash library", `random-draws.ts`). Node built-ins in prod: `node:fs` 10 files, `node:path` 8, `node:url` 5, `node:process` 2, `node:stream(/promises)` 1 each, `node:crypto` 1 (`cli/commands/run.ts`). `child_process` only in tests/scripts.

## 8. Tracker rows

F1 (root ignores `ista.json`, M8), F38 (`internal` visibility between `_` and public; `endings.resultOfEnding` stands in), F41 ("Whether `export … from` (proposal 6, Rule 4) may re-export from a package's `_` internal modules (proposal 18)"), M8 Packages planned (line 39), B23 tangential. `architecture.md:396` "packages/ planned, not written yet: ista.json, minimal version selection, lockfile, vendor, verify, vendor loader".

## 9. Quality notes

Path knowledge smeared across `import-paths.ts`, `file-loader.ts`, `module-paths.ts` (completion re-implements `../`), `formatter/imports.ts`, `stdlib-loader.ts` + `projectImports`, `module-ids.ts` + `lsp/locations.ts`, `vscode-client/extension.ts`. Double standard on module identity: compiled names, diagnostics and Definition modules/traces each use a different string; `name`/`id` contradict "never depends on where the toolchain runs" (`program.ts:48`) since Definition and traces hold the absolute file URL.
High fan-in (prod/test files): `programModule` 28/24, `languageModules` 10/3, `qualifiedName` 6/0, `stdModuleIdOf` 4/5, `stdScheme` 4/0, `moduleIdOfFile` 3/3, `stdModuleSources` 3/6, `importPathOf` 3/0, `stdNameOf` 2/0. Role-named `wellKnown` and `primitives.ts` hard-code bare module names.
Resolution tests: `compiler/program/program.test.ts` (+ kit), `project/file-loader.test.ts`, `project.test.ts`, `stdlib/stdlib-loader.test.ts`, `std-modules.test.ts`, `cli/commands/home-modules.test.ts`, `editor/lsp/locations.test.ts`, `project-loader.test.ts`, `completion/places/imports/module-paths.test.ts`, `language-service/workspace.test.ts`, `navigation/declarations.test.ts`, `compiler/compile.test.ts`, `formatter/imports.test.ts`, `lowering/tables/std/std-lowering.test.ts`, golden `test/golden/extern-keys.txt`. Reuse index: `docs/reuse/modules-and-names.md`.
