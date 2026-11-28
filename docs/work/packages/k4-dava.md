---
description: QA of packages K4 (manifest and lockfile schema, validation, package layout, programs, ista init) with its re-checks and the spec ambiguities it found — read when changing src/packages/schema/, project/package-root.ts or the CLI's program selection
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, qa]
---

# K4 QA — pkg18k4-dava

VERDICT: pass

## VIOLATIONS
None found against the K4 acceptance criteria (spec §13.1 roots/sources, §17.1, §17.3, proposal 18 Manifest/Programs/Commands).

Checked by running the CLI (`src/cli/main.ts` via the ista-text hook) and the tests:
- Every listed validation errors at its span in `ista check`/`run`/`build`; one LSP test covers the language server.
- Manifest import/re-export from non-/std refused (6010); an unresolved import gives 3000.
- Run in a subfolder finds the ancestor manifest; labels stay relative to cwd.
- Nested `package.ista` keeps its folder out of `check` and `test`; `run sub/main` uses the nested manifest.
- `/pkg/package` importable (reads `package.version`); `/pkg/package-lock` and `check package-lock.ista` name no module.
- `run reindex`, `run`, `run tools/reindex`, `build reindex`, `build` (default `main`) work; unknown program lists known ones.
- `init` then `check` passes; remote-derived name; refuses to overwrite.
- tsc, biome, depcruise clean; 127 existing tests + 9 new pass.

## E2E TESTS ADDED
`src/cli/commands/packages.test.ts` (in-process CLI over real folders, 9 tests):
- `check` from a folder below the root; file labels from cwd.
- `check` leaves out nested package folders and the lockfile.
- `check` inside a nested package treats it as its own root.
- manifest problem reported on `package.ista` (6003).
- manifest import / re-export from non-/std refused (6010).
- lockfile: `check package-lock.ista` refused (exit 2); `/pkg/package-lock` import is 3000.
- `test` ignores a nested package's tests.
- `run` in a nested package: own manifest as `/pkg/package`, from either side and from a deep folder.
- `build` defaults to `main`; a bad manifest stops it and writes no output.

## UNCOVERED / AMBIGUITIES (spec fix needed, not resolved here)
1. Nested package reachable by import: from the root, `import … from '/pkg/sub/lib'` (sub/ holds package.ista) resolves to the nested file, and `/pkg/sub/package` / `/pkg/sub/package-lock` resolve as ordinary root modules. Spec says a nested folder is "another package", "never part of the root's sources" — it doesn't say whether importing across is refused. K5 (mounts/membership) may be the home.
2. Duplicate link keys after normalization (`"/lib/a"` and `"/lib/a/"`) silently collapse to one in the decoded `links`; the spec says a trailing `/` is ignored but not whether duplicates are an error.
3. Program entry `/pkg/package-lock` (names no module) and an entry whose file doesn't exist pass validation ("isn't an `/pkg/…` module" read as form, not existence). `ista run name` for a missing file then says "no program is named" which is misleading.
4. Empty program name `""` accepted (spec: no `/`, not ending `.ista`).
5. LSP "each file's nearest manifest" root: server uses the workspace folder's package root only (K5's per the ownership table), so not verified here.
6. Lockfile values are validated only when read (`readLock`), not by `ista check` (spec: lockfile never checked as a source) — consistent.

## ROOT CAUSES / DESIGN
- 1: `fileLoader` resolves any path under the package root to a file with no check for an intervening `package.ista`; nested exclusion lives only in `findSources`. If the spec wants a hard boundary, the one home is `filePathOf`/`fileModuleOf` (project/file-loader.ts).
- 2: `links()` in packages/schema/codec.ts builds a `Map` from normalized keys; a repeated key overwrites. A decode-time duplicate check would be the one home.
- 3/4: validation is syntactic by design (`programEntryOf`, `isProgramName` in packages/manifest.ts, schema/codec.ts); existence is a later-phase concern.
- Design is otherwise coherent: one validation home (`decodeManifest`) shared by check, build and the readers through `manifestCheck`; the seam keeps `packages/` free of the checker.

## Re-check at 9be8fd53c

VERDICT: pass

- tsc, biome ci, depcruise clean. 247 tests pass (src/cli, src/packages, src/project, lsp diagnostics, test/golden), including my 9 in `src/cli/commands/packages.test.ts`.
- Ambiguity 1 is now closed: from the root, `/pkg/sub/lib`, `/pkg/sub/package` and `/pkg/sub/package-lock` (`sub/` holds `package.ista`) name no module (3000). The nested package still runs on its own (`run sub/main` reads its own manifest; `run` in the root reads the root's).
- Ambiguity 2 is closed: `"/lib/a"` plus `"/lib/a/"` gives error 6019 at the repeated key.
- `ista init` (now `schemaModuleText`) writes a manifest that checks clean. A second `init` exits 2 with "is here already", and EEXIST is handled atomically.
- Not re-probed, still open: ambiguities 3 (entry naming no module, misleading "no program is named"), 4 (empty program name) and 5 (language-server nearest-manifest root, K5).
- No new violations. The new refusals (6019 duplicate link, `nested` unloadable) have unit and CLI coverage via the existing tests; I added nothing new.

## Re-check at 092061f62 (diff 4821391f4..HEAD)

VERDICT: pass

- tsc, biome ci, depcruise clean; 248 quick tests pass (src/cli, src/packages, src/project).
- (1) `ista init` inside a package: probed in `k/inner` and `k/inner/deeper`. It writes `package.ista`, prints a warning to stderr naming the enclosing package's root, and exits 0. `ista check` is clean in both the inner and outer packages. A second `init` still exits 2, and `init` outside any package prints no warning.
- (2) A program entry naming no module is now error 6020 on the entry's value, in `ista check`, `run` and `build`. `build` writes no output. It covers a missing file, `/pkg/package-lock` (the lockfile) and an entry in a nested package, while `/pkg/package` and real modules pass. The language server publishes it too.
- Tests added: `src/editor/lsp/diagnostics.test.ts` gains one test. It opens a manifest naming a missing entry and gets `[6020]`, then opens that module in the editor and the manifest's diagnostics clear. It passes. Editor tests are outside the `quick` project, so run it with `vitest run src/editor/lsp/diagnostics.test.ts`. My earlier "247 pass" runs under `quick` did not include the language-server manifest test. I have now run that file in full (6 tests pass).
- Ambiguity 3 (entry naming no module) is closed. Still open: 4 (empty program name accepted) and 5 (language-server nearest-manifest root, K5).
- Observation, not a violation: one invalid program entry makes the whole manifest invalid, so `ista run ok` fails because of another program's bad entry. This is consistent with "runs nothing if any module has errors".

## Re-check at 0686df126

VERDICT: pass

- tsc, biome ci, depcruise clean. 249 quick tests pass, and the language-server diagnostics file passes in full (6 tests).
- Re-probed by CLI: a program entry naming no module still gives 6020 (three cases: missing file, lockfile, nested-package entry), and `ista init` inside a package still warns and writes. No regressions, no new violations. Open items are unchanged: ambiguity 4 (empty program name) and 5 (language-server nearest-manifest root, K5).
