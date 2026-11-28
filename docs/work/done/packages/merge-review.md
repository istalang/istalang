---
description: merge review of the whole P18 packages branch against main, with its four re-checks — read before changing the package system's seams (schema codec, reading contract, editor package roots)
owner: tech-lead
status: done
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal-18, packages, review]
---

REVIEW: merge — P18 packages, main..2324f0995
VERDICT: changes required (three small must-fixes; the rest is debt)

Read this as a second opinion, not a ruling: check each point yourself and decide on your own.
Overall the structure holds up. There is one resolver (packages/graph) that the loader and the package manager both drive. Module ids have one syntax home (import-paths / package-paths / module-ids). Writes happen only after everything succeeds. The trust boundary sits in one place (git.ts).

QUALITY — must fix
1. Cohesion / Minimal blast radius / DRY. The TypeScript side of the `/std/package` schema is split by
   operation, not by type, so a schema change has to be made in four places:
   - decoders: src/packages/schema/codec.ts:203 `sourceOf`, :283 `pinnedOf`
   - Source encoder: src/packages/schema/manifest-edits.ts:160 `sourceFields`
   - Locked and Pinned encoders: src/packages/schema/lock-text.ts:26 `lockedValue`, :38 `pinnedValue`
   - Package fields: src/cli/commands/init.ts:63
   - and `WrittenValue` (schema-text.ts) is a third shape beside `ConstantData`.
   The spec names the likely next change: "a `Source` variant can come later" (npm). That change touches
   package.ista, manifest.ts, codec.ts, manifest-edits.ts and lock-text.ts, and nothing ties the encode and decode sides together.
   Fix: put each type's encoder next to its decoder in codec.ts (`sourceValue` beside `sourceOf`,
   `pinnedValue` beside `pinnedOf`). manifest-edits, lock-text and init then call those encoders. It is mostly moving functions.
   cost if unfixed: every new field or variant is a hunt across files, and an encoder and decoder can drift apart while the tests stay green.

2. One representation per meaning (AGENTS.md "no punning"). `declaredManifest` returns `undefined` in
   two cases: there is no manifest, and the manifest doesn't decode. A dependency manifest whose `ista` range excludes the running
   toolchain is one case of the second.
   - src/project/vendor/vendored.ts:52 then leaves the copy out, and the resolver asks to fetch it (`needs`).
   - layout-reading reports the result as a stale lock, "run `ista vendor`", on every build, check and editor pass.
   - This will happen: the first toolchain upgrade past a dependency's range shows every
     user a wrong cause. `ista vendor` then refetches and only after that reports the real reason.
   Fix: let the vendored reading carry why it failed (`SchemaRead` already exists). Report an invalid vendored manifest
   at the root link that leads to it; `packageDiagnostics.dependencyLinkProblem` exists for this.

3. Docs stay true (D). docs/arch/architecture.md is wrong where this branch touches it:
   - layer table line 426, "packages imports only foundation/language · structures". It imports compiler/program,
     compiler/syntax, formatter, foundation/diagnostics and foundation/text (dependency-layers.mjs:67 allows them).
   - cli line: `manifests.ts` is listed under cli/, but no src/cli/manifests.ts exists; the file is project/packages/manifests.ts.
   - cli line: "vendoring/package-files.ts the one walk". The walk moved to project/vendor/package-files.ts in
     1e81ddbb4, and the src/cli/commands/packages/verify.ts banner repeats the stale claim.
   - program row: the `buildProgram` options lack `mounts` and `packages`, and `Program` lacks `mounts`, `packages`.
   - lsp row: "the project is the client's first workspace folder". The code now uses that folder's package root.

QUALITY — filed as debt (rows ready in pkg18-merge-tracker-rows.md; see note at end)
1. DRY: two homes for resolving `.` and `..` by position with a count of climbs. One is import-paths.ts:77 `normalized`,
   the other packages/folders.ts:34 `folderOf`. They differ only in the segment check. Trailing-`/` handling is also written three times
   (import-paths, package-paths `mountOf`, folders `partsOf`). -> Q160
2. DRY: completion takes mounts apart by hand. module-paths.ts:90 `mount.split('/', 2)` and :99, and
   :73 `isFixedRoot` repeats import-paths' private `fixedRootOf`. Export the mount and root readers from
   package-paths and import-paths. Also sync.ts:258-260 repeats `projectPathOf`. -> Q161
3. DRY: how a Git remote URL reads is written twice. src/packages/manifest.ts:79 and
   src/cli/commands/packages/vendoring/git.ts:51 each have a `scpRemote` regex, and the scheme defaulting is also split between them. -> Q162
4. Whether a vendored folder still matches its entry is decided twice. verify.ts:81 hashes
   `plainPackageFilesIn` itself, beside vendored.ts `vendoredHash` and `isIntact`. A single function returning
   missing | linked | differs | intact would serve both. Related: resolve.ts:174 `graphErrorText` builds a diagnostic at a
   fake span `{0,0}` only to read its message. Give link-errors a message that doesn't need a span. -> Q163
5. Derive, memoize by input (P). project-loader.ts `editorView` is memoized on OpenTexts, so
   `packageLayoutOf` runs on every keystroke. Each run re-reads every vendored manifest from disk and does a readdir for each copy.
   Its own comment says only the root's manifest and lock can change the layout, so key it by those texts.
   -> P65
6. Local reasoning. type-text.ts:60 adds a second module-level mutable (`qualified`) beside the existing `together`.
   This extends hidden global state; pass a spelling context instead. -> Q164
7. Nits (no row):
   - stale comments: package.ista:5 (`src/packages/manifest-check.ts`); extern-key.ts:15
     (`...prelude.Array<String>`); type-text.ts:12 (`/lib/forms.Form`: a copy root is no module, so use `/lib/forms/form.Form`).
   - two files named package-files.ts. The cli one stages a fetch (it exports `stagedPackage`), so rename it to staged-package.ts.
   - docs/work/packages/k*-<agent>.md and review-*-<agent>.md are named for the agent, not the phase or content
     (E: name for semantics). Earlier features use phase-N-review.md.

CORRECTNESS
1. Spec §13.2 says the editor takes each file's nearest manifest, but server.ts:74-77 serves a single root. A file in a nested,
   unlinked package gets id `/pkg/<nested>/x` from `moduleIdOfFile`. `loadProject` then drops it as 'nested' without saying so,
   so the file shows no diagnostics at all. Either the spec or the server should change. This is a question,
   not a defect claim: one root per server may be intended.
2. Spec §13.2 Commands says the package commands exit "with 0, or 1 when it refuses". The code exits 2 (`couldNotRun`)
   for manifest misuse: sync.ts:124 and :151, plus add/remove/update banners. Align one of them.

INTEGRATION
1. Phase residue: verify.ts's banner and the architecture cli line still describe the walk as it was before K5 moved it
   into project/vendor (must-fix 3).
2. The seams are sound. The loader and the package manager share `resolveGraph`, `vendoredKnown` and `staleEntriesOf`. Ids, mounts and
   copy paths each have one constructor. Formatter, completion and loaders read paths through import-paths.ts.
   Spec 13.1 and the segment rule match the code.

ARCHITECTURE DOC
Needs the updates in must-fix 3.

ROOT CAUSES / DESIGN
1. The schema code is organized by operation (decode file, encode file, edit file), not by schema type. Every
   field or variant therefore spreads across files (must-fix 1). The schema is the stable thing; group the code by it.
2. "Value or undefined" is the reading contract across layers: `declaredManifest`, `manifestOfReading`,
   `lockOfReading`. Because the reason for a failure is dropped at the source, downstream code infers a
   cause, and gets it wrong (must-fix 2). `SchemaRead` already models the right contract; use it everywhere.
3. Path grammar is split up by consumer (imports, folders, mounts, completion) and not owned by one unit with
   segment rules per consumer. Each new consumer re-derives a piece of it (debt 1, 2).
4. architecture.md rows have become inventories of files and private functions. They rot with each move
   (cli/manifests.ts, the walk). Anchor rows to module boundaries and contracts, not file lists (D: stable surfaces).

Note: debt rows are not written into docs/work/tracker.md. The shared checkout is dirty with another agent's
work, and an uncommitted tracker edit would block your ff-merge. The rows are ready to paste in
pkg18-merge-tracker-rows.md (same scratchpad folder).

---
TRACKER ROWS (paste into docs/work/tracker.md):
Code quality (Q):
| Q160 | Resolving `.`/`..` by position with a climb count has two homes: `foundation/language/names/import-paths.ts` `normalized` and `packages/folders.ts` `folderOf` (they differ only in the segment check); trailing-`/` handling is written three times (import-paths, package-paths `mountOf`, folders `partsOf`). One normalizer in `foundation/language/names/` with the segment rule passed in. | small | none | P18 merge review 2026-11-28 |
| Q161 | Import-path completion takes mounts and roots apart by hand (`completion/places/imports/module-paths.ts` `mount.split('/')`, `isFixedRoot` beside import-paths' private `fixedRootOf`); `cli/commands/packages/vendoring/sync.ts` `listExterns` re-derives `projectPathOf`. Export the readers from package-paths/import-paths and module-ids. | easy | none | P18 merge review 2026-11-28 |
| Q162 | How a Git remote URL reads (scp-like `user@host:path`, scheme defaulting to https) is written in `packages/manifest.ts` `packageNameOfRemote` and `cli/commands/packages/vendoring/git.ts` `remoteUrlOf`, each with its own `scpRemote` regex. One home. | easy | none | P18 merge review 2026-11-28 |
| Q163 | Whether a vendored folder still matches its lock entry is judged twice: `cli/commands/packages/verify.ts` hashes `plainPackageFilesIn` itself beside `project/vendor/vendored.ts` `vendoredHash`/`isIntact`; one function returning missing, linked, differs or intact for both. Also `vendoring/resolve.ts` `graphErrorText` builds a diagnostic at a fake `{0,0}` span to read its message; `link-errors.ts` should give the message apart from the span. | small | none | P18 merge review 2026-11-28 |
| Q164 | `checker/types/text/type-text.ts` keeps a second module-level mutable (`qualified`, beside `together`) set around `typeTextsTogether`: hidden state every printer reads. Pass one spelling context through instead. | small | none | P18 merge review 2026-11-28 |

Performance (P):
| P65 | The editor lays out packages at every keystroke: `editor/lsp/project-loader.ts` `editorView` is memoized per OpenTexts, so `packageLayoutOf` re-reads each vendored manifest from disk and lists each copy's folder per edit. Only the root's manifest and lock (and the disk) change the layout; key it by those texts. | small | none | P18 merge review 2026-11-28 |


---

REVIEW: merge re-check — P18 packages, main..b14af0da2 (fixes 3dbe477e7..b14af0da2)
VERDICT: changes required (one regression introduced by the editor-root fix; everything else is resolved)

Read this as a second opinion, not a ruling: check each point yourself and decide on your own.

Earlier findings, all resolved:
- must-fix 1, the schema split by operation: fixed. codec/source.ts, codec/lock.ts and codec/manifest.ts each put a type's decoder and encoder side by side;
  init and manifest-edits go through `manifestText` and `sourceValue`.
- must-fix 2, `undefined` punning: fixed. `SchemaRead` is used throughout, and `vendoredKnown` returns `unreadable` copies, each reported at the
  root link that leads to it with the real reason (`whyUnread`).
- must-fix 3, architecture.md: fixed (layer line, cli line, program row, lsp row).
- debt Q160–Q164 and P65: fixed in code rather than filed (`normalPathOf`/`pathParts`, `fixedRootOf` exported,
  remote-urls.ts, `vendoredStateOf` shared by verify, the span-free link diagnostic, a single `spelling` state, the layout
  keyed by the manifest and lock texts). Nothing is left to file.
- spec mismatches: the exit codes are now in the spec; the editor root is addressed by served-projects.ts, but see below.

QUALITY — must fix
1. Contain complexity / the spec as reference. served-projects.ts `packageRootOfDocument` picks a document's project by the nearest
   `package.ista` on disk. A vendored copy's folder holds its own `package.ista`, because the vendored set includes it, so
   every file under `vendor/<name>@<v>-<h>/` is now served in a project of its own, rooted in that folder:
   - The file is identified as `/pkg/<path>`, not as the root's copy `/lib/forms/form`. This breaks §13.2 "In the editor, a
     vendored file that backs several canonical paths resolves as the first of them in the lock's order".
     vendored-documents.test.ts still passes only because it calls `projectDocuments` directly and never goes through
     `servedProjects`.
   - That project has no lock and no vendor/, so the vendored `package.ista` shows a "run `ista vendor`" error, and
     every `/lib/...` import in the dependency's files fails to resolve.
   - Concrete path: go to definition into a dependency → the client opens the vendored file → `projects.of(uri)` →
     a vendored-folder project → wrong id and wrong diagnostics.
   - The same happens to a root `Path` package that lies under the root (`Source.Path(dir: "libs/shared")`): its open buffer
     goes to its own project, and the root's program keeps reading the disk text for that copy.
   Fix direction (no new mechanism): a file belongs to the nearest package root unless that root is a copy folder in
   an enclosing project's layout. Ask the enclosing package first, using `copyHolding` over its `editorView(...).packages`,
   which already answers which copy holds a file. Add a servedProjects-level test for a vendored file and for a linked in-root `Path` package.
   cost if unfixed: dependency files read as broken in the editor, and the spec contradicts itself.

QUALITY — nits (no tracker row)
1. The src/project/vendor/vendored.ts:10-12 banner still says a copy "whose folder holds no readable manifest" is left out and
   reported as a stale lock. Now only a missing manifest gives `needs`; one that doesn't read is `unreadable`.
2. `rootManifestProblemOf` (GraphError → Problem, pure) now lives in project/packages/layout-reading.ts and the CLI's
   resolve.ts imports it from there. It is package logic with no I/O; its home is packages/graph/link-errors.ts, beside
   `linkProblemOf` (cohesion by feature).

CORRECTNESS
1. The regression above is the only one.

INTEGRATION
1. Spec §13.2 has two sentences that now pull against each other: "the editor takes each file's nearest one" (manifest)
   and the vendored-file sentence. State in one sentence what the code should do: "nearest package root, where a vendored or
   linked copy's folder belongs to the package that links it".

ARCHITECTURE DOC
Accurate. Once the fix lands, the lsp row's "a document belongs to the nearest manifest above its file" needs the same
qualification as the spec.

ROOT CAUSE
A file's identity in this design comes from the root's layout (its copies), not from the filesystem. served-projects
decides by the filesystem (the nearest manifest), which is a second answer to "which package holds this file", beside
`copyHolding`. Let the layout answer first.


---

REVIEW: merge re-check 2 — P18 packages, regression fix c3ee5bd45..98ef38aeb
VERDICT: approve with debt

Read this as a second opinion, not a ruling: check each point yourself and decide on your own.

The regression is resolved. served-projects.ts now asks each enclosing package root, nearest first, whether its
loader serves the file as one of its copies (`fileModuleOf` over that root's `editorView`). That is the same answer the
program gives, not a second rule. Two new tests cover a vendored file (`/lib/forms/form`, clean diagnostics) and an
in-tree `Path` link (`/mono/shared/util`). The spec and the architecture lsp and served-projects rows now say the same thing. The nits are fixed:
the vendored.ts banner, and `rootManifestProblemOf` and `linksPath` moved to packages/graph/link-errors.ts.

QUALITY — must fix
None.

QUALITY — filed as debt (rows below; not written into tracker.md because the shared checkout is dirty)
1. Probes do not mutate (AGENTS.md). src/editor/lsp/served-projects.ts `servesAsCopy` calls `projectAt(enclosing)` just to
   read its open texts, so every root it probes gets a Workspace that lives as long as the server, and `all()` lists it.
   This happens even when the root serves nothing (an unlinked nested package probes every ancestor up to `/`).
   Fix: read the view with the existing project's open texts, or an empty map when `byRoot` has no project for that root,
   and create nothing. -> Q165
2. The spec sentence promises more than the code does. Only roots *above* the nearest one are asked, so a root `Path` link
   outside the tree (`Source.Path(dir: "../shared")`, the spec's own sample) still opens in a project of its own. That
   project has no lock and so shows "run `ista vendor`". Add the workspace folder's package to the roots asked;
   it is the one that links it. -> Q165 (same row)
3. Derive, keyed by input (P). `projects.of(uri)` runs on every request and every didChange. Each call re-walks the
   ancestors, doing one `isFile` stat per directory, plus one `fileModuleOf` per enclosing root. It is bounded, but it is repeated per
   keystroke. After item 1, memoize the answer per uri, keyed by the enclosing roots' manifest and lock texts, which
   `layoutOf` already reads. -> P66

QUALITY — nits
1. served-projects.test.ts builds its lock with `as never` to get past the branded types. packages.test-kit.ts
   `lockedOf` already builds a typed `Locked`, so use it.

CORRECTNESS
None beyond debt 2.

INTEGRATION
Sound: the file's project comes from the root's layout, the same source the loader and `projectDocuments` use.

ARCHITECTURE DOC
Accurate.

ROOT CAUSE
Item 1 comes from `projectAt` serving two purposes: "the project serving a document" and "a root's view, to ask". Split the
read (a root's view) from the creation (a served project) and both item 1 and item 3 shrink.

TRACKER ROWS (paste into docs/work/tracker.md):
Code quality (Q):
| Q165 | `editor/lsp/served-projects.ts` `servesAsCopy` makes a served project (a Workspace kept for the server's life, listed by `all()`) for every enclosing root it probes, up to `/` for an unlinked nested package: a probe that mutates. Read the root's view with the open texts of a project already made, else none. Also only roots above the nearest are asked, so a root `Path` link outside its tree (`../shared`, §13.2's sample) still opens in a project of its own showing "run `ista vendor`"; ask the workspace folder's package too. | small | none | P18 merge re-check 2026-11-28 |
Performance (P):
| P66 | `ServedProjects.of(uri)` runs per LSP request and didChange, re-walking ancestors (a stat per directory) and asking each enclosing root's loader; memoize per uri keyed by the enclosing roots' manifest and lock texts, which `layoutOf` already reads. | small | Q165 | P18 merge re-check 2026-11-28 |


---

REVIEW: merge re-check 3 — P18 packages, debt fix 98ef38aeb..db1930bcb
VERDICT: changes required (one small fix, a defect in the new cache)

Read this as a second opinion, not a ruling: check each point yourself and decide on your own.

Resolved:
- Q165, probe mutation: fixed. `viewOf` reads a root through its existing project's texts, or an empty map, and makes nothing.
  The test "without making a project for any of them" holds it.
- Q165, the `../shared` Path link beside the tree: fixed. The workspace folder's package is asked after the enclosing ones, and a test covers it.
- Test nit: fixed with `lockTextOf` and `pathLockedOf`.

QUALITY — must fix
1. Derive, keyed by *everything* it derives from (Clean Dev: "key it by everything it derives from"). The
   per-file `belongings` cache in src/editor/lsp/served-projects.ts is keyed by the manifest and lock texts of the
   roots it *asked*. The answer also depends on *which* roots exist on the file's path, and that is not in the key:
   - Run `ista init` in a folder between the file and its nearest root, or delete a nested `package.ista`, while
     the editor is open. `manifestRootOf` would now give another nearest root, but the kept answer still matches its
     texts. The document stays in the wrong project until the server restarts, with wrong ids and wrong diagnostics.
   - Fix, simplest first: drop the cache. P66 was debt-level only, and each hit already reads two files per asked root, which is about what the
     walk costs. Alternatively, recompute `manifestRootOf(dirname(file))` on every call and treat a changed nearest root as a miss. Either way
     add a test: create a manifest between the file and its root, and the file moves.

QUALITY — nits
1. Local reasoning. project-loader.ts `views` is now keyed by (open texts, layout), with no root. It is correct only
   because each OpenTexts is used with one root, and `noPackages` is a shared layout object two roots can both return.
   Key it by root as it was before (`open → root → layout`) so it doesn't depend on that invariant held elsewhere.

CORRECTNESS
1. The stale belonging above is the only one.

INTEGRATION
Sound. The project choice still comes from each root's layout, the source the loader uses.

ARCHITECTURE DOC
Accurate.

ROOT CAUSE
The cache was added before the full set of inputs was named. "Which package holds this file" depends on the manifests
on the file's path *and* on the enclosing roots' layouts. Only the second is keyed. When the inputs can't all be named
cheaply, recomputing is the safer default, and here it costs about the same.

No tracker rows: nothing new is deferred.


---

REVIEW: merge re-check 4 — P18 packages, cache fix db1930bcb..253b602b0
VERDICT: approve

Read this as a second opinion, not a ruling: check it yourself and decide on your own.

Resolved:
- The stale-belonging defect is fixed the simplest way: the per-file cache is gone, and the document's package is found again on every
  request. Each root's layout is still kept by its manifest and lock texts (`layoutOf`), so recomputing costs only the
  ancestor stats. The new test ("moves to a package whose manifest is created between it and its root") holds it.
- Nit fixed: the `views` cache is keyed open → root → layout again; `layoutTextsOf` is private again.

QUALITY — must fix
None.

QUALITY — filed as debt
None. P66 is withdrawn: with the cache dropped, the remaining cost is a stat per ancestor directory per request.
Reopen it only if a profile shows it.

CORRECTNESS
None.

INTEGRATION
Sound. The project chosen for a document comes from each root's layout, the source the loader uses.

ARCHITECTURE DOC
Accurate.

ROOT CAUSE
None new. The change removed code, not added it, which is the right direction.
