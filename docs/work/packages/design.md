---
description: P18 packages design — the shared contracts phases code against (module identity, package membership, the package graph, the manifest codec and seam, vendor layout) and who owns each file; read before implementing or examining a packages phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, design, contract]
---

# Packages design

Behaviour: [proposal 18](../../proposals/18-packages.md). Evidence: [audit](audit.md), `research-raw/`,
[plan review](review-pkg18-vute.md).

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
- **Unloadable files:** `fileModuleOf(file, root)` gives a `LocatedModule`, or a `NoModule` of
  `missing`, `outside` or `unnamed`. A project file that no segment can name fails the command with
  "… is no module".

## C3. Package graph (K3; `src/packages/`, pure)

Shipped by K3 (`6941a7784`); the code in `src/packages/` is the authority, summarized here:

```ts
// paths.ts: Mount, LinkKey, CopyPath (brands); linkKeyOf(text) → {kind:'key', key} | {kind:'malformed' | 'reservedRoot'}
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
contentHash(files); vendorFolderOf(gitPinnedLocked)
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

## C4. Manifest and lock (K4)

- **`src/packages/codec.ts`** is the one home of the schema on the TypeScript side.
  - `decodeManifest(form: ConstantForm)` gives a `Manifest` or `Diagnostic[]`, with every
    validation the proposal lists, each at its span.
  - `decodeLock(form)` gives a `Lock` or `Diagnostic[]`.
  - `encodeLock(lock)` gives the lock's source text in canonical form.
  - `manifestEdits(text, change)` gives the text edits for `add`, `remove` and `update`, built on
    the span edits moved from `scripts/rewrite` into `foundation/text` (K6 moves them).
- **The seam:** `ReadConstant = (file: string, name: string) => { form, diagnostics }` is built at
  the CLI's and the language server's composition roots. `packages/` never imports the checker,
  which keeps `.dependency-cruiser.mjs` intact. K4 adds `packages` to its allow-list, beside
  `foundation` and `compiler/program` types.
- **Validation** has one home, `decodeManifest`. `ista check` and the language server report its
  diagnostics on `/pkg/package`, as does every build.

## Ownership

| Area | Owner |
| --- | --- |
| `program/` module ids and their canonical spelling, `LocatedModule`, `lowering/tables/keys`, `definition/keys`, traces, `stdlib/` roles; architecture's `ModuleLoader` row | K1 |
| `import-paths.ts`, `file-loader.ts`, `stdlib-loader.ts`, `package` stamping for `/std` and `/pkg`, formatter imports, completion paths, the rewrite pass; spec §13.1 paths, §12, §18 traces, §19.2, §4.1 and samples | K2 |
| `src/packages/{paths,graph,lock-state,hash,sharing}.ts` | K3 |
| `stdlib/package/`, `src/packages/codec.ts`, the seam, root finding, nested packages, the importable manifest, refusing the lockfile, programs, `ista init`, depcruise; spec §17 | K4 |
| mounts and `:` identities in the loader, lock and `vendor/` reading, the stale-lock error, internal modules and test privacy, `endings` internal, the two-copies diagnostic, the language server's roots and shared folders; spec §13.1 internal and test privacy | K5 |
| span edits into `src`, `project/vendor/` (fetch, write, prune), `ista add/remove/update/vendor/verify`, sharing writes and rename warnings, the extern listing | K6 |
| spec §13.2, `architecture.md`'s `packages/` line, the tracker, archiving the proposal | tech-lead, at the end |

Every phase updates the `docs/reuse` and `architecture.md` lines of the units it adds or changes, in
the same commit.
