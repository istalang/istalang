---
description: cold phase review of packages K5 (the loader over packages, internal modules, test privacy, two-copies message) — read when changing module places, mounts, the package layout or privacy
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, review]
---

REVIEW: phase K5 (packages, diff 4c7349ef3..808fa4de2)
VERDICT: changes required (two small must-fixes; the rest is debt)

This is a second opinion, not a ruling. Check each point yourself and decide.

Overall the structure is sound. One path home (`import-paths.ts`: `modulePlaceOf`, `ResolvedImport`),
one mount reader (`path-segments.ts` `mountOf`, which `packages/paths.ts` now reuses instead of keeping its
own copy), internal and test privacy derived from the id alone (`modules.ts` `isInternalModule`,
`inOnePackage`), the layout as data read once (`package-layout.ts`/`layout-reading.ts`), and `readManifest`/
`readLock` moved into `project/` as C4 asked. The two problems below are both about one fact getting more
than one home.

## QUALITY — must fix

1. **DRY: resolving an import through the mounts has two homes.**
   `module-ids.ts` `importedModuleId` does `mounts.get(target.from)?.get(target.mount)`, and so does
   `completion/places/imports/module-paths.ts` `placeOf`, line by line. Completion is meant to resolve
   "as the import's path will be", and right now that holds only because two copies happen to agree.
   Fix: export one `placeOfImport(target: ResolvedImport, mounts): ModulePlace | undefined` from
   `module-ids.ts`. `importedModuleId` and `placeOf` both call it, and `placeOf` shrinks to one line.
   Cost if unfixed: the next change to mount rules (a chained mount, an alias) gets made in one place and
   not the other, and completion offers paths that don't resolve.

2. **Single source of truth: the editor computes the package layout three times, from two different
   file views.**
   - `lsp/project-loader.ts` builds `packageLayoutOf(root)` from **disk** to map open texts to files.
   - `loadProject` then builds it again from the **overlaid** files.
   - `lsp/locations.ts` `place()` builds it again from disk on **every** `moduleOf`/`uriOf` call. That
     means reading the manifest, the lock and every vendored manifest plus a `resolveGraph`, for each
     location a references or definition response converts.

   Failure scenario: the root `package.ista` or `package-lock.ista` is open with unsaved edits. The
   program is built over one layout while open texts and URIs are mapped over another, so a vendored
   document can be given an id the program doesn't hold, or none. Separately, each URI conversion costs
   disk I/O plus a graph resolution.

   Fix (and it removes code): `loadProject` owns the layout. It either returns it in `Project` or takes it
   once through `ProjectOptions.packages`. The LSP derives it once per load from the same overlaid files
   and gives that one value to `fileOfModule`, `loadProject` and `Documents`. `Documents` reads the
   workspace's current layout and stops resolving per call.
   Cost if unfixed: editor ids for vendored files drift away from the program's ids whenever the manifest
   is being edited, and URI conversion keeps doing the I/O and graph work for every location.

## QUALITY — filed as debt

1. One concept, two shapes: branded `Mount`/`CopyPath`/`LinkKey` in `packages/` against plain strings in
   foundation, program and project, with casts at the seam (`through as string as LinkKey`). The `:` chain
   is also parsed twice (`modulePlaceOf`, `linkKeyOf`). → **Q160**
2. `type-text.ts` tells shared names apart with a hidden two-pass print over module-level mutable state
   (`printedByName`, `qualified`), and the second pass relies on `together` being reset between passes
   (local reasoning). → **Q161**

## CORRECTNESS / questions (a strange choice may be load-bearing)

1. `ProjectPlace.packages` is optional and defaults to `noPackages`, so any caller that forgets it gets
   `undefined` back for every `/lib` id without being told. `compile-entry.ts` `fileOfModule(id, {root, cwd})`
   is safe today only because the entry is always `/pkg`. Consider making it required. Root-only callers
   such as `readManifest` would pass `noPackages` explicitly.
2. A stale lock or an invalid graph falls back to `noPackages`. Every `/lib/...` import then also reports
   as a missing module beside the one "run `ista vendor`" error. Is that cascade intended, or should
   imports under a mount be quiet when the layout is stale?
3. `ProgramOptions.mounts` and the loader's `place.packages.mounts` are given separately, and nothing makes
   them agree. A host loader could resolve through different mounts than the ones completion reads from
   `program.mounts`. Worth a sentence in the `ModuleLoader` seam row, or let the core own the mounts it
   passes down.
4. `Program.packageLabels` holds pre-formatted display text (`"name version"`). AGENTS.md says contracts
   carry semantics, never layout. Storing `{name, version}` and formatting in `shared-names.ts` would match
   that.
5. Nit: `copyHolding(file, root, rootCopy, layout)`. Both callers pass `packageRoot`, so the parameter does
   nothing, and its name shadows `packages/paths.ts` `rootCopy`.

## ARCHITECTURE DOC

Mostly accurate. The `project/` line and the `ModuleLoader` row now describe mounts, `manifests.ts`,
`package-layout.ts`/`layout-reading.ts` and `vendor/`.

Needs these updates:
- After must-fix 2, state that the layout has one owner (`loadProject`), which the editor reads.
- `docs/reuse/modules-and-names.md` needs the shared mount-resolution helper once it exists.

## ROOT CAUSE

Both must-fixes come from the same gap: **the package layout is a derived fact with no owner.** It is
re-derived wherever someone needs it (loader, program options, LSP loader, LSP documents, completion), from
whatever file view is at hand. Each new consumer then repeats the derivation, either the whole layout
(must-fix 2) or its last step (must-fix 1).

The direction that removes code: one unit (`loadProject`/`Project`) derives the layout once per file view.
Everything else reads that one value, and mounts are resolved by one function in `module-ids.ts`. The
optional `ProjectPlace.packages` is the same gap again: a default that hides a forgotten input. Debt Q160
(two shapes for mount and copy paths) has a related cause: the package model's types were never moved
below the layer that now needs them, so the seam converts instead of sharing.

---

# Re-check of the fix round (808fa4de2..844dedfb4)

VERDICT: approve

This is a second opinion, not a ruling. Check it yourself.

- **Must-fix 1 (mount resolution in two places): fixed.** `placeOfImport` in `import-paths.ts` is now the
  only place mounts are resolved. Both `importedModuleId` and completion's `placeOf` call it.
- **Must-fix 2 (layout derived three times): fixed.** `editorView` (`lsp/project-loader.ts`) derives the
  layout once per set of open texts, from the root's own documents laid over disk, and memoizes it by the
  open-texts map. The program (`ProjectOptions.packages`) and `Documents` (`projectDocuments(root, open)`)
  both read that one value. `vendored-documents.test.ts` covers it.
- **Q160 (two shapes for mount and copy paths): paid.** The brands and the one chain reader (`chainOf`)
  moved to `foundation/language/names/package-paths.ts`. `modulePlaceOf` and `linkKeyOf` share them, and
  the cross-layer casts are gone. The only casts left are inside the brand module itself.
- **Q161 (hidden two-pass print): paid.** `sharedNameReadings` collects the types through `nominalsIn`
  before printing starts, so printing only reads the result. Nothing records during the print any more.
- **Questions answered:** `ProjectPlace.packages` is now required. `PackageIdentity {name, version}`
  replaces the pre-formatted label. The `copyHolding` parameter that did nothing is gone.

Nits, none blocking:
- `import-paths.ts` `modulePlaceOf`: `chain.outer === undefined ? copyIn(rootCopy, mount) : copyIn(chain.outer, mount)`
  can be written as `copyIn(chain.outer ?? rootCopy, mount)`.
- `projectDocuments(root, open = () => nothingOpen)`: this default exists only for tests. Because the
  memo is keyed by a module-level constant map, a caller using it never sees a disk change. Making `open`
  required would remove the trap.

Q160 and Q161 are paid, so they no longer belong in the tracker. I checked: they aren't in
`docs/work/tracker.md`.

---

# Integration re-check: K5 rebased over K6 (a391e673e..549916158)

REVIEW: merge seam K5 × K6
VERDICT: changes required (one must-fix)

This is a second opinion, not a ruling. Check it yourself and make your own call.

**What works:**
- There is now one walk of a package's vendored files, `project/vendor/package-files.ts`. Fetching,
  `ista verify`, the hash and the loader all use it.
- `vendoredKnown` is shared by both drivers. Each passes its own `admits` predicate, so there is still
  only one resolver over the lock.
- The CLI wraps the walk's `Walked` result in a `PackageError`, so the `ProjectFiles` seam stays clean.
- `sources.ts` was split out of `project.ts`.
- The `paths.ts` imports moved to `foundation/.../package-paths.ts`, and nothing is left behind.

## QUALITY — must fix

1. **The loader's symlink check walks too much, too often, and `ista vendor` can't clear what it reports.**
   This breaks two rules: one rule per home, and a fix at the level that owns the cause.

   `layoutOf` (`project/packages/layout-reading.ts`) calls `vendoredPathsIn` for every copy in the lock.
   That calls `linkIn`, which does an uncached recursive `readdirSync` plus `lstatSync` over the copy's
   **whole** folder, then reports any link it finds as a stale lock ("run `ista vendor`").

   - **Failure scenario, `Path` package:** the root links a sibling folder (`dir: "../shared"`) that has
     `node_modules/.bin/*` or `.git` hook symlinks, which is ordinary in a monorepo. `findSources`
     excludes those folders, but `linkIn` does not. So every build reports the stale-lock error.
     `ista vendor` then succeeds without changing anything, because `isIntact` for a `Path` copy only
     checks the folder exists and `copyOf` reads only its manifest. The user is told to run a command
     that cannot fix the problem, and every `/lib/...` import fails alongside it.
   - **Cost in the editor:** `editorView` is rebuilt for every new open-texts map, so this full walk runs
     on every keystroke for every copy. It isn't cached, unlike `findSources`, which is kept by mtime.
   - **Simplest fix:** the symlink refusal already lives where files are vendored and verified (K6:
     staging, `plainPackageFilesIn`, `ista verify`). The loader needs only the vendored set. Either drop
     link detection from the loader's path, or record the links found among the entries the mtime-cached
     `findSources` scan already lists (`globSync` with `withFileTypes`). Either way the check covers only
     what is vendored and costs nothing when the scan is kept.
   - If refusing a `Path` package that holds a link is intended, the refusal belongs to `ista vendor`,
     with its own message, so the loader's "run `ista vendor`" stays true.

## QUALITY — filed as debt

1. Where a vendored copy lies and whether it is intact has two homes. `project/vendor/vendored.ts` says
   it is the one home, but `isVendored` and `vendoredHash` are still in `cli/.../vendor-folders.ts`, and
   `isIntact` is in `resolve.ts`. → **Q160** (the number is free again since the last Q160 was paid),
   added to `docs/work/tracker.md` but not committed.

## CORRECTNESS

1. A git copy whose vendored folder holds a link is reported as a stale lock, and `ista vendor` does
   clear that one: the hash mismatches, so the copy is fetched again. Only the `Path` case above loops.

## ARCHITECTURE DOC

Still accurate for the new `project/packages/` and `project/vendor/` homes.

If must-fix 1 removes link detection from the loader, update the `project/vendor/package-files.ts` banner.
It currently says "what the loader serves" is the walk's result, which would still be true, but it should
no longer say the walk refuses on the loader's behalf.

## ROOT CAUSE

The two drivers share the walk but not the meaning of "intact". The package manager treats a `Path` copy
as intact whenever its folder exists. The loader treats it as intact only when its whole folder has no
link. When two drivers apply one rule, that rule needs one home. Here that is one `isIntact` beside
`vendoredKnown`, with the loader and `ista vendor` agreeing on it, which is also what Q160 asks for.

---

# Re-check: d4da1494e

VERDICT: approve

This is a second opinion, not a ruling. Check it yourself.

- **Must-fix: fixed.** The loader no longer walks a copy's folder for links. `layoutOf` now reads only the
  vendored set (`vendoredPathsIn`), and that set comes from the mtime-kept `findSources` scan.
  - The link refusal now lives only in `packageFilesIn`, which is used for hashing, staging and verify.
    In practice those run on git copies alone, so a `Path` package's `node_modules` and `.git` are never
    walked.
  - A regression test covers the monorepo case: a `Path` package with a `node_modules` symlink.
  - The loader and `ista vendor` now agree on what "intact" means, so the "run `ista vendor`" loop is gone.
- **Debt Q160: paid.** `isIntact`, `vendoredHash` and `isVendored` now sit beside `vendoredFolderOf` in
  `project/vendor/vendored.ts`, so that file really is the one home of the vendored layout. Both
  `resolve.ts` and `verify.ts` import them from there.

Nit, not blocking: `vendoredPathsIn` still calls `readdirSync` on the folder's top level for license files
on every layout. That is one directory per copy, so it is cheap. It could be served by the same kept scan
if it ever shows up in a profile.
