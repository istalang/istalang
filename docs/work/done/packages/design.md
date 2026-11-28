---
description: P18 packages design — the shared contracts phases code against (module identity, package membership, the package graph, the manifest codec and seam, vendor layout) and who owns each file; read before implementing or examining a packages phase
owner: tech-lead
status: done
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, design, contract]
---

# Packages design

Behaviour: [proposal 18](../../../proposals/done/18-packages.md). Evidence: [audit](audit.md), `research-raw/`,
[plan review](plan-review.md).

## C1. Module identity (K1, K2)

- **`ModuleId` is a module's one name.** K1 makes it the one string, branded, and respells it as the
  canonical path. Today's names can't serve: the std's `math` and a project's `math.ista` coexist.
  Import syntax stays K2's. The canonical path (`/pkg/billing/invoice`, `/std/time`,
  `/lib/x/y`, `/lib/x:/lib/y/z`). Every consumer keys by it: compiled names (`qualifiedName`),
  extern and native keys, function keys, `sourceModule.id`, traces, hovers and completion details.
- **`LocatedModule` = `{ id, label, read, isTest? }`** (K1, `d2dad9164`).
  - `isStd` and the module's package derive from the id's root (`stdRoot`, `packageRoot`,
    `foundation/language/names/path-segments.ts`); K5 adds mount roots.
  - Internal visibility, test privacy, path simplification and mount lookup all read that one
    derivation.
  - A file derives from the id plus the root (`fileOfModule`, the language server's
    `projectDocuments`), and is never stored.
  - One file may back several modules, since copies share vendor folders.
  - An unsaved buffer keeps its editor URI as its id (`unnamedModuleId`).
  - `/pkg/../x` (B213 in K1's review) is refused at construction by K2's path rules.
- **Roles:** `languageModules`, `wellKnown` and the `primitives.ts` homes name their modules by
  `ModuleId`, each defined once.

## C2. Paths (K2)

- **`importPathOf`** stays the one path syntax:
  - absolute (`/root/…`) or relative (`./`, `../`);
  - `.` and `..` anywhere, resolved by position;
  - segments validated: letters, digits, `_`, `-` and `.`, with no leading `.`;
  - a trailing `/` dropped;
  - `:` never accepted.
- **Resolution:** `fileLoader` resolves `/pkg` and relative paths, and `stdlibLoader` resolves
  `/std`. A bare path, or anything under `/ista`, is an error.
- **`simplifiedImportOf(importer: LocatedModule, path): string`** has one home. It resolves `.` and
  `..` and keeps the path's kind. The formatter calls it, given the module through
  `FormattingFacts.module`. No other formatter facts change, so K6 can call the formatter
  unaffected.

- **Shipped by K2 (`5d59330b1`).** `foundation/language/names/import-paths.ts` is the one path home:
  - `importPathOf`, `resolvedImportPath(importer, path)`, `spelledImportPath`, `simplifiedImportOf`;
  - `isModulePath` and `packageOf`, the one home of "where a package ends". K5 extends it for mounts
    and `:` copies.
  - `/pkg` means the importer's own package, and `.`/`..` normalize before it is substituted. So
    inside a mounted package `/pkg/../lib/y` is that package's own mount `/lib/y`, as §13.1 reads.
  - `module-ids.ts` `importedModuleId(path, importer)` is shared by every loader.
- **Shipped by K5 (`b7bc6cc47`…`82fa1f68c`):** a canonical id is copy plus path. `import-paths.ts`
  holds `modulePlaceOf`, `ResolvedImport` (place or mount), `placeOfImport` and `PackageMounts`, and
  `importedModuleId(path, importer, mounts)` serves every loader and completion. The `Mount`,
  `LinkKey` and `CopyPath` brands, `mountOf`, `linkKeyOf` and `chainOf` live in
  `foundation/language/names/package-paths.ts`, so module ids and the graph share them.
- **Unloadable files:** `fileModuleOf(file, root)` gives a `LocatedModule`, or a `NoModule` of
  `missing`, `outside` or `unnamed`. A project file that no segment can name fails the command with
  "… is no module".

## C3. Package graph (K3; `src/packages/`, pure)

Shipped by K3 (`6941a7784`; K4 grouped the files into `src/packages/graph/` and `schema/`); the code is the authority, summarized here:

```ts
// foundation/language/names/package-paths.ts (moved by K5): Mount, LinkKey, CopyPath (brands); linkKeyOf(text) → {kind:'key', key} | {kind:'malformed' | 'reservedRoot'}
// manifest.ts: Manifest { name: PackageName, version: Version, …, links: Map<LinkKey, Source> }; packageNameOf, versionOf
// lock.ts: Pinned, Locked, Lock; pins(pinned, source), sameLocked, fetchedIdentityOf
type Known = ReadonlyMap<CopyPath, { manifest: Manifest; pinned: Pinned }>
resolveGraph(root, known):
  | { kind: 'resolved'; graph: PackageGraph }
  | { kind: 'needs'; fetch: readonly { copy; source; site: { writtenIn; key } }[] }
  | { kind: 'invalid'; errors: readonly GraphError[] }
type PackageGraph = { root; copies: Map<CopyPath, Copy { manifest; pinned; source; site }>; aliases: Map<CopyPath, CopyPath> }
copyOf(graph, importer: CopyPath, mount: Mount): CopyPath | undefined
type GraphError = { kind: 'chainedKeyInDependency' | 'staleOverride' | 'danglingSymlink' | 'incompatibleSymlink'; site }
                | { kind: 'symlinkCycle' | 'sourceCycle'; site; chain }
lockOf(graph); staleEntriesOf(graph, lock) → { missing; extra; changed }
contentHash(files); packageFolderOf(locked)
withoutSharing(root); sharingOf(unsharedGraph, root) → { kind: 'shared'; links; renamed: {from, to}[] } | { kind: 'invalid'; errors }
```

- **The worklist** lets both drivers use one resolver. K5 feeds `known` from the lock and
  `vendor/`: any `needs` at build time (a copy missing, or one whose pin no longer answers its link)
  is a stale lock, reported with "run `ista vendor`". K6 feeds it from fetches until `resolved`, and
  pins a dependency's `Path` link as Git; only the root's own folders pin as `path`.
- **Sharing:** K6 resolves `withoutSharing(root)`, calls `sharingOf`, writes the links it returns (the
  full set of root sharing symlinks) and prints `renamed`.
- **K4's decoder** maps `linkKeyOf`'s `malformed` and `reservedRoot` to diagnostics, and builds names
  and versions through `packageNameOf` and `versionOf`. Path segments are judged by
  `foundation/language/names/path-segments.ts` alone, which K2 uses too.
- **Each `GraphError`** becomes a diagnostic at its link's span. That mapping is K4's.
- **Amendments** to C3 go to the tech-lead, who broadcasts them to K5 and K6.
- **K6 shipped (`78e73e09f`, `4f2cb26be`):** a dependency's `Path` link is read against its parent's
  pin (`packages/folders.ts`), as Git at the parent's commit with `dir` joined; climbing out is
  `pathOutsideRepository`. `vendorFolderOf` became `packageFolderOf(locked)` for both pins, with
  `vendorFolderName` the one home of `vendor`. `encodeLock` is `lockText`; `manifestEdits` is
  `linkEdits(tree, change)` in `packages/schema/manifest-edits.ts`, which writes a new link as a bare
  `Git(...)` and reports any other form for a hand edit.

## C4. Manifest and lock (K4, shipped `29baf2d25`)

- **Schema:** `src/stdlib/package/package.ista` holds it. `packages/schema/schema-text.ts`
  `schemaModuleText` is the one writer of `/std/package` source.
- **Codec (merge fixes):** `packages/schema/codec/` has one module per schema type, each reader beside
  its writer: `manifest.ts` (`decodeManifest`, `manifestText`), `lock.ts` (`decodeLock`, `lockText`)
  and `source.ts` (`sourceOf`, `sourceValue`). Reading is over `ConstantData`; writing is over
  `WrittenValue`, which also names each struct's and variant's type for the written imports.
- **Decoding:**
  - `manifest-check.ts` holds `manifestCheck` and `lockCheck`.
  - `graph/link-errors.ts` `linkProblemOf` turns a `GraphError` into a problem at its link's key.
- **Validation has one home:** `ProgramOptions.constantChecks` runs it, and `diagnoseModule`
  reports it in `ista check`, builds and the language server alike. `constantReadingOf(program,
  module, name)` (`compile.ts`) reads a constant's data and spans. `packages/` imports no checker.
  Its codes are 6000–6019 (`packages/schema/diagnostics.ts`).
- **Layout:** `project/package-root.ts` is its one home: `packageRootOf`, `packageFileOf` (own,
  lockfile or nested) and `holdsManifestIn`, used by the scan and the loader. It also holds
  `rootManifest`, `rootLock` and `toolchainVersion`.
- **Readers:** `project/packages/manifests.ts` (moved by K5) holds `readManifest(root)` and
  `readLock(root)`, which return `none`, `read` (with its `program`) or `invalid`, and the
  decode-only `declaredManifest`/`declaredLock`.
- **Programs:** `cli/compile-entry.ts` takes a program name, `main`, or a file rooted at its nearest
  manifest.
- **Loader (K5):** `project/packages/package-layout.ts` `packageLayoutOf(root, files)` resolves the
  root's links over the lock and `vendor/` into each copy's folder and vendored files, the mounts,
  identities (`PackageIdentity {name, version}`) and problems. A copy serves exactly its vendored set
  (`project/vendor/package-files.ts`, the one walk K6's commands share); `project/vendor/vendored.ts`
  holds `vendoredKnown`, `vendoredFolderOf`, `isIntact`, `vendoredHash`. The manifest and lockfile are
  always roots, so `lockCheck`, 6025 (stale lock, "run `ista vendor`") and 6026 (a dependency's link
  problem, at the root's link to it) reach check, builds and the language server.
- **Privacy (K5):** `isInternalModule` and `inOnePackage` (`compiler/program/modules.ts`); binder
  4027 refuses an internal import path; private names reach only test modules of the same package.
- **Two copies (K5):** `typeTextsTogether` qualifies nominal types sharing a name by module path, plus
  `(name version)` when two are copies of one package.

## Ownership

| Area | Owner |
| --- | --- |
| `program/` module ids and their canonical spelling, `LocatedModule`, `lowering/tables/keys`, `definition/keys`, traces, `stdlib/` roles; architecture's `ModuleLoader` row | K1 |
| `import-paths.ts`, `file-loader.ts`, `stdlib-loader.ts`, `package` stamping for `/std` and `/pkg`, formatter imports, completion paths, the rewrite pass; spec §13.1 paths, §12, §18 traces, §19.2, §4.1 and samples | K2 |
| `src/packages/{paths,manifest,lock,hash}.ts`, `src/packages/graph/` | K3 |
| `stdlib/package/`, `src/packages/schema/`, `constantChecks`, `project/package-root.ts`, root finding, nested packages, the importable manifest, refusing the lockfile, programs, `ista init`, depcruise; spec §17 | K4 |
| `package-paths.ts`, mounts and `:` identities in `import-paths.ts` and the loader, `project/packages/`, lock and `vendor/` reading, the stale-lock error and lockfile validation in check and the language server, internal modules and test privacy, `endings` internal, the two-copies diagnostic, the language server's roots and shared folders, `project/vendor/` (`vendoredKnown`, `vendoredFolderOf`, and the file set and hash check the loader shares with K6's commands); spec §13.1 internal and test privacy | K5 |
| span edits into `foundation/text/edits.ts`, `cli/commands/packages/` with `vendoring/` (fetch, write, prune, the git allow-list), `ista add/remove/update/vendor/verify`, sharing writes and rename warnings, the extern listing | K6 |
| spec §13.2, `architecture.md`'s `packages/` line, the tracker, archiving the proposal | tech-lead, at the end |

Every phase updates the `docs/reuse` and `architecture.md` lines of the units it adds or changes, in
the same commit.
