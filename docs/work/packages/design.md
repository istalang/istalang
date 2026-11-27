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

- **`ModuleId` is a module's one name.** K1 makes it the one string, branded, keeping today's
  spellings. K2 respells it as the canonical path (`/pkg/billing/invoice`, `/std/time`,
  `/lib/x/y`, `/lib/x:/lib/y/z`). Every consumer keys by it: compiled names (`qualifiedName`),
  extern and native keys, function keys, `sourceModule.id`, traces, hovers and completion details.
- **`LocatedModule` = `{ id, package, source, label, read, isStd?, isTest? }`.**
  - `source` is the file or `std:` URL, read only by the file seam and the editor.
  - `label` is the diagnostic location.
  - `package: CopyPath` is the module's package copy (`/std`, `/pkg`, `/lib/x`, `/lib/x:/lib/y`),
    which the loader stamps once. Internal visibility, test privacy, path simplification and mount
    lookup read this field and nothing else. K2 stamps `/std` and `/pkg`, and K5 adds the mounts.
  - One `source` may back several modules, since copies share vendor folders.
- **Roles:** `languageModules`, `wellKnown` and the `primitives.ts` homes name their modules by
  `ModuleId`, each defined once.

## C2. Paths (K2)

- **`importPathOf`** stays the one path syntax:
  - absolute (`/root/…`) or relative (`./`, `../`);
  - `.` and `..` anywhere, resolved by position;
  - segments validated, with an optional `.test` on the last;
  - a trailing `/` dropped;
  - `:` never accepted.
- **Resolution:** `fileLoader` resolves `/pkg` and relative paths, and `stdlibLoader` resolves
  `/std`. A bare path, or anything under `/ista`, is an error.
- **`simplifiedImportOf(importer: LocatedModule, path): string`** has one home. It resolves `.` and
  `..` and keeps the path's kind. The formatter calls it, given the module through
  `FormattingFacts.module`. No other formatter facts change, so K6 can call the formatter
  unaffected.

## C3. Package graph (K3; `src/packages/`, pure)

```ts
type Mount = Brand<string, 'Mount'>          // '/lib/forms', two segments
type CopyPath = Brand<string, 'CopyPath'>    // '/pkg' | '/std' | '/lib/a' | '/lib/a:/lib/b'
type Source = { kind: 'git'; url; ref; dir } | { kind: 'path'; dir } | { kind: 'symlink'; path: string }
type Pinned = { kind: 'git'; url; ref; dir; commit; hash } | { kind: 'path'; dir }
type Locked = { name: string; version: string; source: Pinned }
type Lock = ReadonlyMap<CopyPath, Locked>
type Manifest = { name; version; ista; license; description; authors; keywords; homepage?;
                  programs: ReadonlyMap<string, string>; links: ReadonlyMap<string, Source> }
type Known = ReadonlyMap<CopyPath, { manifest: Manifest; pinned: Pinned }>

resolveGraph(root: Manifest, known: Known):
  | { kind: 'resolved'; graph: PackageGraph }
  | { kind: 'needs'; fetch: readonly { copy: CopyPath; source: Source }[] }   // caller fetches, adds to known, calls again
  | { kind: 'invalid'; errors: readonly GraphError[] }
type PackageGraph = { copies: ReadonlyMap<CopyPath, { manifest: Manifest; pinned: Pinned }>;
                      copyOf(importer: CopyPath, mount: Mount): CopyPath | undefined }
type GraphError = { kind: 'staleOverride' | 'chainedKeyInDependency' | 'reservedRoot' | 'symlinkCycle'
                  | 'danglingSymlink' | 'sourceCycle' | 'incompatibleSymlink'; at: CopyPath; chain?: readonly CopyPath[] }

lockOf(graph): Lock
staleEntriesOf(graph: PackageGraph, lock: Lock): { missing; extra; changed: readonly CopyPath[] }
contentHash(files: Iterable<{ path: string; bytes: Uint8Array }>): string   // the proposal's framing, @noble/hashes
vendorFolderOf(locked: Locked): string                                      // vendor/<name>@<version>-<hash8>
sharingOf(graph): { links: ReadonlyMap<string, Source>; renamed: readonly [from: CopyPath, to: CopyPath][] }
```

- **The worklist** lets both drivers use one resolver. K5 feeds `known` from the lock and
  `vendor/` and expects `resolved`. K6 feeds it from fetches until `resolved`.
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
| `program/` module ids, `LocatedModule`, `lowering/tables/keys`, `definition/keys`, traces, `stdlib/` roles; architecture's `ModuleLoader` row | K1 |
| respelling ids, `import-paths.ts`, `file-loader.ts`, `stdlib-loader.ts`, `package` stamping for `/std` and `/pkg`, formatter imports, completion paths, the rewrite pass; spec §13.1 paths, §12, §18 traces, §19.2, §4.1 and samples | K2 |
| `src/packages/{paths,graph,lock-state,hash,sharing}.ts` | K3 |
| `stdlib/package/`, `src/packages/codec.ts`, the seam, root finding, nested packages, the importable manifest, refusing the lockfile, programs, `ista init`, depcruise; spec §17 | K4 |
| mounts and `:` identities in the loader, lock and `vendor/` reading, the stale-lock error, internal modules and test privacy, `endings` internal, the two-copies diagnostic, the language server's roots and shared folders; spec §13.1 internal and test privacy | K5 |
| span edits into `src`, `project/vendor/` (fetch, write, prune), `ista add/remove/update/vendor/verify`, sharing writes and rename warnings, the extern listing | K6 |
| spec §13.2, `architecture.md`'s `packages/` line, the tracker, archiving the proposal | tech-lead, at the end |

Every phase updates the `docs/reuse` and `architecture.md` lines of the units it adds or changes, in
the same commit.
