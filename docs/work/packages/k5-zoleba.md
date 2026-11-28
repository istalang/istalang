---
description: QA report of packages K5 (the loader over vendored packages, internal modules, stale lock, editor documents) — read when changing how dependencies load
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, qa]
---

VERDICT: pass

Verified against HEAD 808fa4de2 in a detached worktree. The implementer's uncommitted edits in the
packages-k5 worktree (the `paths.ts` move to `package-paths.ts`) were not tested.

VIOLATIONS
none. Every K5 criterion held, including these edges I probed:
- A nested identity (`/lib/d:/lib/e/deep`) and a dependency's mount reached from the root (`/lib/e/deep`) name no module.
- `/pkg/package` in a dependency is its own manifest. `/pkg/../lib/e/deep` inside a dependency reaches its own mount. `../x` at its root, a nested package, and a lockfile in it are no modules.
- A dependency's `_` file or `_` folder is refused to the root's modules, tests and re-exports (4027). A re-export inside the dependency publishes it. A dependency's own nested dependency's `_` module is refused to the dependency above it.
- `/std/_endings` is refused to a user's import, re-export and test, and to a dependency. The std's own imports are accepted.
- A root test sees its own package's `_` names. It does not see `/std` privates or a dependency's.
- Stale lock (6021, "run `ista vendor`") on:
  - an extra entry with a link-less manifest;
  - no lockfile;
  - a changed ref;
  - a changed version;
  - a missing vendor folder.
  It is reported once, in `ista check`, `run`, `test` and the editor.
- Two copies are told apart inside `Array<…>` too. A symlink at the root, or a symlink inside a dependency's own namespace, makes them one.
- Root `Path` packages work, both inside the repository and beside it (`../shared`).
- `ista build` writes the extern key `/lib/d/api.ping`. No file path leaks.
- The editor maps a vendored file to the copy the lock lists first, *as written* (a hand-reordered lock flips it). Each copy's module reads back as the same file.

AMBIGUITY (not a violation)
- Proposal, Identity/Diagnostics: "plus the name and version when two copies of one package meet." The checker also labels types of two different packages when they sit in different copies (`/lib/forms/form.Form (github.com/o/forms 1.7.0)` against `/lib/e/form.Form (github.com/o/e 1.0.0)`). The spec doesn't say either way. My test only asserts both paths appear.
- A vendored manifest that fails to compile is reported as a stale lock naming the copy ("run `ista vendor`"), not as the manifest's own error. This matches the plan's banner in `vendor/vendored.ts`.

E2E TESTS ADDED
- `src/project/packages.test-kit.ts`: the fixtures from `packages.test.ts` (vendored folders, lock, `d`/`e`/`forms`), extracted and exported. `packages.test.ts` now imports them.
- `src/project/packages-edges.test.ts` (17 tests, loader-level, ~4 s):
  - nested-identity imports;
  - internal modules by path (re-export, `_` folder, nested dependency, the root's own);
  - the std as its own package (`_endings`, std privates in tests);
  - a dependency's own paths;
  - stale-lock shapes;
  - the two-copies message in generics;
  - root `Path` packages;
  - a dependency's symlink.
- `src/editor/lsp/vendored-documents.test.ts` (6 tests):
  - lock-first document for a shared vendor folder, in the lock's written order;
  - document ↔ module round trip;
  - the editor program holds the vendored modules;
  - stale lock shows as a diagnostic of `/pkg/package`.

Checks run on HEAD: `biome check` on `src/project` and `src/editor/lsp` is clean. `vitest --project quick` gives 10881 passed and 1 failed. The failure is the fast-check property in `compiler/checker/types/algebra/recursion/closing.test.ts` (seed 925123378). It passed on 3 reruns, is outside this diff, and matches tracker B164. My three test files pass.

UNCOVERED
- CLI e2e for `ista vendor`, `verify`, `add` and `update` repairing a stale lock: K6, and "E2E skipped until K6 merges" in the plan. I did not run `npm run verify`, `test:full` or `test:std`.
- A vendored file's content hash is not checked at build, since `verify` is K6. Stated in `lock.ts`.
- The hand-edited `Path` lock `dir` escaping the root is not refused by the loader. The spec names no K5 rule for it.

---
RE-RUN at 844dedfb4 (diff 808fa4de2..HEAD)

VERDICT: pass. No violations. All K5 tests pass on the fix round, including my three files (the kit, `packages-edges.test.ts` and `vendored-documents.test.ts`).
- `src/project`, `src/editor/lsp` (vendored-documents, locations, project-loader), `src/cli/commands/packages.test.ts`, `src/foundation/language/names` and `src/packages`: 19 files, 232 tests, all passed.
- Completion places, `compiler/program`, `compiler/binder` and `checker/types/text`: 20 files, 767 tests, all passed.
- `biome check src/project src/editor/lsp` is clean, and `tsc --noEmit` prints nothing.
- Not re-run: the full quick suite, `test:full` and `test:std`. The B164 flake is unrelated.
