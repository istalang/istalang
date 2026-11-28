---
description: QA report of packages K2 (import paths, migration) — read when changing import paths or the import-paths rewrite pass
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, qa]
---

# K2 verification (zipa)

VERDICT: fail

## VIOLATIONS

1. Acceptance "`rewrite --check` is clean" — the import-paths pass must have nothing left to do, and exit 0. It exits 1.
   repro:    `npm run rewrite -- import-paths --check; echo $?`
   observed: exit 1. `typescript: 1 of 571 files, bare import path ×6; 3 not made`.
     - `src/compiler/program/program.test.ts` (lines 104, 137): the pass would rewrite `'pkg:library@2'` into the invalid `'/pkg/pkg:library@2'`, and `'a'`, `'b'`, `'main'` into `/pkg/…`. These fixtures use a host loader's own paths (§13.1, "a host may use its own paths"), so the pass must not touch them.
     - "not made" (a substitution in the path): `src/cli/commands/home-modules.test.ts:53`, `src/editor/language-service/completion/places/imports/module-paths.test.ts:63`, `src/project/project.test.ts:224`.
   expected: exit 0. Either the pass skips these (fixtures with a custom loader, interpolated paths), or the fixtures are written so the pass has nothing to do.
   Note: the ista and markdown files are clean (0 rewrites).

2. Minor, §13.1 "never turns … a relative one absolute": the formatter rewrites a relative path that names a *folder* (no module) into a different path.
   repro:    `simplifiedImportOf('/pkg/main', './')` gives `../pkg`; `simplifiedImportOf('/pkg/a/b', '../')` gives `../../pkg`. In a project, `import * as m from './'` in `main.ista`, then `ista fmt`.
   observed: `./` becomes `../pkg`, which climbs out of the package. `relativePath` counts the package folder as one of the importer's folders.
   expected: a path naming no module is written back as it was, or its simplification keeps its meaning. Both give "no module" today, so the effect is a corrupted, still-erroring path in the editor while the user types. Found by a 20000-run property that includes paths ending in a folder. It found no other counterexample: idempotent, kind kept, same resolution.

## E2E TESTS ADDED

`src/cli/commands/import-paths.test.ts` (19 tests, 4s, through `ista check` and `ista fmt` on real projects):
- Refused: a bare std or project name, a path with no root, a climb out of the root (`../../main` from `billing/invoice`, `../x` at the root, `/pkg/../../main`), `/ista/…`, an unknown root, a root alone, an empty segment, a nested mount (`:`), and a project file standing in for a std module.
- Accepted unformatted: `../billing/tax`, `./tax`, `./../billing/tax`, `/pkg/billing/tax`, `/pkg/billing/../billing/tax`, trailing `/`, `/pkg/../std/json`, `/std/json/`, `../main`.
- A relative test module through a sibling folder resolves (`../testing/shared.test`), and `/std/strings` is std when the project has its own `strings`.
- Formatter, run in `/pkg/billing/invoice`: `../billing/tax` becomes `./tax`, `/pkg/../std/json` becomes `/std/json`, `/pkg/billing/tax` stays. It never changes a path's kind, is idempotent, the formatted project checks clean, and a path naming no module stays as written.
- The module builds its imports through `importOf` (JSON-quoted) so the import-paths rewrite pass, which moves bare paths, does not flag these tests (see violation 1).

The existing property in `src/foundation/language/names/import-paths.test.ts` covers idempotence, kind and resolution for module paths. `src/project/file-loader.test.ts` covers loader resolution.

Also run: `npm run build` followed by `npm run test:std` (267 passed, 0 failed; every migrated std `.test.ista` resolves, `'../testing/re-runs.test'` included), then the quick tests of `src/cli`, `names`, `project`, `formatter/imports` and `completion` (211 passed). `tsc` at HEAD is clean; biome is clean on my test file.

## UNCOVERED

- Hover on the new paths: the diff changes only a hover test expectation (`src/editor/language-service/hover/index.test.ts`). I found no hover feature on the path itself, so I could not verify it.
- `/std/_endings` stays importable by a user, and completion may offer it. That is K5's (internal modules), a named deferral.
- Spec §13.2 and §17.3 are rewritten by the tech-lead at the end. The spec still says "ista.json" in §13.2 and `02-packages.md:16` shows `import charge from 'billing/charge'`, so a bare path remains in a spec sample, deferred to the End phase.
- The goldens' extern keys read `/std/prelude.push(…)`, but that came from K1's commit, which is outside this diff. I did not check "goldens differ only in spelling" per file.
- Worktree note: the tree was modified underneath me during review (the implementer amended the commit). The results above are against the current HEAD, `bbaf1b23a` plus my local edit to the test file.

---

# Re-check at f09c4a412

VERDICT: pass

- Violation 1 fixed: `npm run rewrite -- import-paths --check` exits 0 (ista, markdown and TypeScript: 0 rewrites, 0 not made).
- Violation 2 fixed: `simplifiedImportOf('/pkg/main', './')` stays `./`, `../` stays `../`, and none leaves the package. One residue, not a violation: in `/pkg/a/b`, a folder path `./` is written `../a`. It is still relative and names the same folder, so kind and resolution hold.
- `tsc` is clean. Quick tests of `src/cli`, `names`, `project`, `formatter`, `completion` and `scripts/rewrite`: 875 passed, including `src/cli/commands/import-paths.test.ts` (19).
- Not re-run: `npm run build` and `npm run test:std` (the run above was at the earlier HEAD).
- Uncovered items from the first report are unchanged.
