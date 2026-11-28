---
description: cold phase review of packages K4 (manifest and lockfile schema, validation, package layout, programs, ista init) with its re-checks — read when changing src/packages/schema/, project/package-root.ts or the CLI's manifest reading
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, review]
---

REVIEW: phase K4 (packages: manifest and lock), diff 1f66330dd..HEAD
VERDICT: changes required (small; all four must-fixes are easy and local)

> Second witness, not an authority. Check each point against the code yourself and decide.

Checks run: vitest on src/packages, src/project, cli init/programs, lsp diagnostics: 14 files, 132 tests pass. knip: clean.

Good: the validation has one real home. `ConstantCheck` sits in `Program`, so `ista check`, builds and the LSP all report manifest problems through `diagnoseModule` with no reporting code per app. `writtenPart` and `DataPath` place each problem at the code that wrote it. The decoders build values through their constructors (`packageNameOf`, `versionOf`, `linkKeyOf`). The lock round-trip is a fast-check property.

## QUALITY: must fix

1. **Docs stay true (D) / a stale contract** at `docs/work/packages/design.md` §C4.
   The built seam is not the designed one:
   - The design has `ReadConstant` built at the composition roots. The code has `constantChecks` in `buildProgram`, `constantReadingOf` in `compile.ts`, and `ConstantReader` in the CLI.
   - The design has `src/packages/codec.ts`. The code has `packages/schema/codec.ts`.
   - The design's `encodeLock` is `lockText`.
   - The design says `packages/` imports only foundation and `compiler/program`. The depcruise layer now also allows `formatter`.

   K5 and K6 build against this section; K6's `manifestEdits` is specified there. Architecture.md and docs/reuse were updated, but this contract was not.
   Cost if unfixed: K5/K6 code against a seam that doesn't exist, or bring back the `ReadConstant` that this phase dropped.

2. **Step back: an abstraction with one implementation** at `src/cli/manifests.ts` `ConstantReader`, and the `read` parameter of `readManifest`/`readLock`.
   The only value ever passed is `constantReadingOf` (compile-entry.ts:90). `manifests.ts` is in `cli/`, which may import `compiler/compile.ts` directly. The banner's reason ("only the apps build a checked program, so they pass the reader in") would hold for `project/`, not for `cli/`. This parameter is left over from the design's seam.
   Fix: import `constantReadingOf` in manifests.ts and drop the type and the parameter.
   Cost if unfixed: every new reader (K5 lock reading, K6 add/update) threads a parameter that never varies.

3. **DRY: "which files belong to this package" has two homes** at `project/project.ts` `scanned` and `project/file-loader.ts` `fileModuleOf`.
   - The lockfile rule is spelled twice, two different ways. The scan drops `package-lock.ista` at any depth, by name. The loader refuses it only at `join(root, lockFileName)`. So `sub/package-lock.ista` is importable but never found by `ista check`.
   - The nested-package rule exists only in the scan. `ista check` skips `shared/` (it holds its own `package.ista`), but the loader still loads `/pkg/shared/b` as a module of the outer package, where its own `/pkg/...` imports resolve against the outer root.

   Fix: one predicate in `package-root.ts` (e.g. `packageFileOf(file, root) → module | 'lockfile' | 'nested'`) that the scan and the loader both call. It deletes the name check in `scanned` and the path check in `fileModuleOf`. If importing into a nested package is meant to stay legal until K5's mounts, say so in package-root.ts's banner. That part is a question; the duplication is not.
   Cost if unfixed: two definitions of the package boundary drift further when K5 adds mounts and `vendor/`.

4. **DRY / No double standards: two hand-templated writers of `/std/package` source** at `packages/schema/lock-text.ts` `lockText` and `cli/commands/init.ts` `starterManifest`.
   Both build `import … from '/std/package'\n\nconst X = T:\n` with hard-coded indentation and `stringLiteralOf`, then call `formatText`. On a parse failure they disagree: `?? unreachable(...)` in one, `?? text` in the other. K6's `ista add/update` will be a third writer.
   Fix: one writer in `packages/schema/`, for example `schemaModuleText(imports, constant, type, fields)` plus a field/variant spelling helper. `lockText` and `init` call it, and K6 then inherits one shape. `init` should then move its text building into `packages/schema`; the command keeps only the I/O.
   Cost if unfixed: each schema change edits N string templates.

## QUALITY: filed as debt

1. `DataStep.field.position` means two things: a variant's declared position, and an unused struct layout index (punning) → tracker **Q160**
2. `toolchainVersion()` re-reads `package.json` on every `loadProject`, which runs per edit in the LSP → tracker **P65**

## CORRECTNESS / questions

1. Nested package files are importable through the outer `/pkg` (see must-fix 3). Intended until K5, or a defect?
2. The lockfile is never a module of a `loadProject`/LSP program, and `readLock` has no production caller yet. So `lockCheck`, though registered on every program, fires only in tests: `ista check` and the editor never validate `package-lock.ista`. Acceptance only lists manifest validations, so this may be fine. Confirm it is intended, and that K5 owns reporting it.
3. `ista init` checks only `cwd/package.ista`. Run inside an existing package's subfolder, it silently creates a nested package, which takes that folder out of the parent's `ista check`. Should it warn?
4. Nit: in `init.ts`, `existsSync` is redundant with `writeFileSync(..., { flag: 'wx' })`; branch on `EEXIST` instead (one path).
5. Nit: in `codec.ts` `programs()`, `return decoding.report(...) ?? []` relies on `report` returning undefined. Call `report`, then `return []`.
6. Note: `linkProblemOf` (graph/link-errors.ts) has no production caller until K5. Fine if K5 is committed to using it.

## ARCHITECTURE DOC

`architecture.md` and `docs/reuse/*` are accurate for what was built. `docs/work/packages/design.md` §C4 and the ownership row's `src/packages/codec.ts` need updating (must-fix 1).

## ROOT CAUSES / DESIGN

- **The design changed mid-phase, and the contract didn't follow.** Moving from the `ReadConstant` seam to `constantChecks` inside `Program` was a good call: one place reports the diagnostics, in every app. But the change didn't go back into design.md, and the old seam survives as the `ConstantReader` parameter. A contract the next phases read has to be edited in the same commit as the deviation.
- **"What a package is on disk" has no single owner.** `package-root.ts` owns finding the root. Membership (its lockfile, its nested packages) is re-derived wherever it's needed, by the scan and by the loader, each by a different rule. Give `package-root.ts` the whole package layout (root, manifest, lockfile, nested boundaries) and both callers shrink.
- **Writing Istalang source from TypeScript values has no home.** Reading has `ConstantData` and `Decoding`; writing is a set of string templates. That is the wrong side to leave unowned, because K6's manifest edits are exactly that. One writer beside the codec makes the schema's two directions symmetric.

---

# RE-CHECK at 9be8fd53c

VERDICT: approve

> Still a second witness: check it yourself.

Checks run: tsc clean; biome clean on src/project, src/packages and src/cli; vitest on packages, project, cli packages/init/programs and lsp diagnostics: 143 tests pass. The new `src/cli/commands/packages.test.ts` drives the CLI end to end over real folders, covering nested packages, the lockfile, run and build.

## Must-fixes
1. design.md C4 is stale. Not a K4 change: toze passes it to the tech-lead. Still needed: the seam is `constantChecks`, the files are `schema/codec.ts` and `schema-text.ts`, `encodeLock` is `lockText`, and `packages` may now also import `formatter`.
2. `ConstantReader` is fixed. `readManifest` and `readLock` call `constantReadingOf` directly.
3. Package membership is fixed. `packageFileOf` in package-root.ts is now the one home; the scan and the loader both call it. The `'nested'` case is a `NoModule` with its own message, so a nested package's files can no longer be imported through the outer `/pkg`. This also answers question 1.
4. The two writers are fixed. `schema-text.ts` `schemaModuleText` is now the one writer, and `lockText` and `init` both build `WrittenValue`s for it. One fallback remains: `unreachable`.

## Debt
- Q160 is fixed: a struct step is `field`, and a variant step is `variantField` with a required `position`. P65 is fixed too: the version is read once. Neither row is in the tracker any more, which is right since both are resolved.

## Remaining notes (none blocking)
1. Unanswered question: `lockCheck` still fires only for `readLock`'s program, so neither `ista check` nor the editor validates `package-lock.ista`. Confirm K5 owns that.
2. Unanswered question: `ista init` inside an existing package's subfolder still silently makes a nested package.
3. Nit (performance): `fileModuleOf` now calls `packageFileOf` on every file it locates, and that stats each ancestor folder up to the root. The language server re-locates every root on every edit, and only the id and label (`namesOf`) are memoized. That is probably fine at today's depths. If edit latency regresses, cache the answer per directory in the files seam.
4. Nit: `toolchainVersion` caches in a module-level `let` instead of `memo`. It's acceptable, because a top-level `const` would read the file at import time and the project forbids import side effects.
5. Nit: `schemaModuleText` only accepts the fixed set of type names in `SchemaType`. That works, but K6's manifest edits need to write `Source` variants, which that set already includes. Good.

ARCHITECTURE DOC: architecture.md and docs/reuse are still accurate; design.md is up to the tech-lead (note 1 under Must-fixes).

---

# FOLLOW-UP RE-CHECK at 092061f62 (diff 4821391f4..HEAD)

VERDICT: approve

> Still a second witness: check it yourself.

Scope 1, `ista init` inside a package: done.
- The enclosing root is found with `packageRootOf` before the write. That order is required, because after the write the root would be cwd itself.
- The manifest is still written, the warning goes to stderr, and the exit code stays 0. A test covers it.

Scope 2, a program entry naming no module: done.
- `ManifestContext.isModule` probes the package's own file loader (`manifestContextOf`). One rule decides "is a module" for imports and for program entries, so nested-package files and the lockfile count as missing too.
- The result is a 6020 diagnostic at the entry's span, raised through the constant check. It therefore shows in `ista check`, the language server and builds, and `ista run` reports it before running anything. Tests cover both the unit and the CLI.
- `readManifest` now stops on any error in the manifest module, not only on decode problems. A manifest whose data is valid but which imports a non-`/std` module (6010) no longer runs. That is a correct tightening.

## Notes (none blocking)
1. Question (language server): 6020 depends on the disk, which is not an input of the `Program`, while `diagnoseModule` is memoized per program. In the editor, creating or deleting the entry's file without editing the manifest clears or raises 6020 only if the server builds a new program and republishes `package.ista`'s diagnostics. Worth a manual check; the CLI is unaffected.
2. Nit: `readManifest` builds a second `ManifestContext` (`manifestContextOf({ root, cwd: root })`) beside the one `loadProject` gave the program's check. Both are equal today; if they ever diverged, the reader and the check would decode by different rules. Reading the context the check used, or passing one context to both, keeps it to one.
3. Nit: in diagnostics.ts the catalog lists 6020 before 6019; keep it in code order.

---

# FINAL RE-CHECK at 0686df126

VERDICT: approve

> Still a second witness: check it yourself.

Checks run: tsc is clean. vitest passes on src/packages/schema, cli programs and lsp diagnostics.

- The duplicate context is gone, and the design is better than having one shared context. `decodeManifest` reads data again and touches no disk.
- The disk-dependent check is now a separate step inside `manifestCheck` (`Beyond`). It runs only on a decoded value, and only the program's check holds it. The reader gets the 6020 through `readManifest`'s gate on the module's errors.
- `programEntryPath` is the one place that spells the path to a program's entry. Decoding and the check both use it.
- The open language-server question is answered by a test: opening the entry's module clears 6020 on `package.ista`.
- The diagnostics catalog is back in code order.

Nothing left to flag.
