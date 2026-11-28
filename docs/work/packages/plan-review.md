---
description: cold plan review of P18 packages (proposal 18, plan.md, phases.md, design.md) against spec and code at 3aaaefff8 — read before revising the packages plan or contracts
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [proposal-18, packages, review]
---

# Plan review: packages (reviewer pkg18-vute)

```
REVIEW: plan
VERDICT: changes required
```

This is a second opinion, not an instruction. Check each finding yourself before acting on it. The
human's approved decisions are taken as given. Where a finding touches one, it is marked as a
question.

## QUALITY — must fix

1. **Hidden dependency: K3 and K5 can't run before K2.** Where: plan.md *Waves* (`K1 ∥ K3 → K2 ∥ K5`),
   phases.md K3/K5 acceptance.
   - What: the manifest and the lock are `.ista` modules importing `/std/package`, and that path
     doesn't resolve before K2. The plan's workaround fails. "Its tests import `'package'` today",
     but by §13.1 a bare path that matches both a std module and a project file is ambiguous. A
     root `package.ista` importing `'package'` matches itself and the std module. The same goes for
     every module importing the manifest ("reads `package.version`", K3) and every fetched manifest
     in K5's Git fixtures. K5's `readLock` round trip also needs `/std/...` to compile.
   - Why: K3's acceptance can't pass in K3, and K5 ∥ K2 isn't truly parallel. This is the missed
     consequence of "manifests are Istalang": manifest reading bootstraps on the path syntax.
   - Fix: split K3.
     - K3a: the C3 types, `resolveGraph` and `vendorFolderOf`. These are pure, need no compiling,
       and can run ∥ K1 and ∥ K2.
     - K3b, after K2: `/std/package`, `readManifest`/`readLock`, the importable manifest, programs
       and `init`. The `init`-then-`check` test then lands where it belongs.
     - Order: `K1 ∥ K3a → K2 → K3b → K4 ∥ K5`.

2. **C3 isn't specified tightly enough for two consumers** (Clean Dev: unspecified shared
   contract; DIP seam). Where: design.md C3.
   - `manifestOf: (mount, source) => Manifest` is synchronous and can't fail. K5 learns which deep
     packages to fetch only *while* resolving, because their manifests name them, so it can't
     prefetch before calling a sync callback. Fetching is also I/O and async. A dependency with no
     `package.ista`, a broken one, or one with no license has no return path.
   - `ResolvedPackage`, `CanonicalMount` (a brand? its relation to `ModuleId`?), the signature and
     result of `mountOf(importer, mount)`, and `Manifest`'s `…` fields are all undefined. The
     `mount` argument is ambiguous too: the chained key, the canonical path, or the local mount?
     K4 keys by the lock's canonical paths.
   - Fix: write C3 out in full. Either `manifestOf` returns `Promise<Manifest | Diagnostic[]>`, or
     resolution becomes a worklist (`resolveGraph(root, known) → PackageGraph | { needs: Source[] }`)
     that both K4 (from the lock) and K5 (from fetches) drive. Type every member.

3. **Knowledge K4 and K5 both need has no home** (DRY across partitions). Where: design.md C3 and
   *Ownership*.
   - "Does the lock match the manifests" is decided by K4 (the stale-lock error) and by K5 (what
     `ista vendor` fetches or prunes). With no shared function, each writes its own.
   - The schema of `/std/package` is mirrored three times: in the `.ista` module, in the decoder
     (K3, `manifest.ts`), and in the encoder (K5, `lock-writer`). A field change touches all three
     across two owners.
   - Fix: C3 gains `lockEntriesOf(graph)` / `staleEntriesOf(graph, lock)`, owned by K3. The lock's
     codec (read *and* write) and the manifest's decoder go in one module owned by K3, and K5 calls
     its encoder.

4. **Identity puns folder names with mount roots** (AGENTS "one representation per meaning; no
   punning"; Step back). Where: proposal *Identity*, "No folder may shadow a mount".
   - What: a dependency's two namespaces, its own `/pkg` and its mounts, are flattened under one
     prefix. `<mount>/lib/forms` can then be a folder or a nested mount. The fix chosen is a
     prohibition: a package with `/lib/*` mounts may not have a `lib/` folder.
   - Why: `lib/` is one of the most common layouts for developers from other languages, so library
     authors will hit this error. The rule also needs its own diagnostic, check and tests.
   - Fix (question for the human): the root can never import a deep module, so its canonical path
     doesn't have to be import-writable. Spell a nested mount with a character segments can't hold,
     for example `/lib/http-router:lib/forms/form`. The collision then can't happen, and the rule
     and its check go away. This is cheapest now, before K1 respells every golden.

5. **Automatic sharing breaks the headline guarantee.** Where: proposal *Resolution* ("The package
   manager writes the sharing"), K5.
   - What: a sharing symlink makes a deep copy take its target's identity. When `ista add` or
     `ista update` writes one, `/lib/http-router/lib/forms/form` silently becomes
     `/lib/forms/form`. That renames saved functions ("Re-mounting renames"), which contradicts
     "running work survives upgrades".
   - Also: symlinks the tool wrote can't be told apart from hand-written ones. `update` can't remove
     a sharing link that has become incompatible (1.x → 2.x) without risking a deliberate one.
   - Fix: every command that changes a canonical path lists the renamed paths and requires
     confirmation or a flag. An existing symlink whose target has become incompatible is an error
     naming it, never a silent rewrite. Add both to K5's acceptance.

6. **Layer violation, and two homes for one folder.** Where: design.md C3 (`project/packages/`),
   proposal *What it takes* ("packages/ (planned in architecture.md)").
   - What: `.dependency-cruiser.mjs` lets `project` import only `foundation/text`,
     `foundation/diagnostics`, `compiler/program` and `stdlib`. `readManifest` compiles and checks
     the manifest (`Checker.constantOf`), so it needs the checker. The proposal also puts the folder
     at top-level `packages/`, while the design puts it at `project/packages/`.
   - Fix: pin the folder in one place. Pass "compile this module and give me constant X" into
     `readManifest` as a seam from the CLI's composition root (AGENTS: dependencies passed in at
     composition roots). This beats widening `project`'s allow-list. Put the depcruise change in the
     plan.

7. **Package membership is re-derived from strings in several places** (Normalize at construction;
   DRY). Where: design.md C2 (`isInternal(id)`, `packageOf(id)`), C3 (`mountOf`), the
   simplification's "may not climb out of the package root" check.
   - What: which package a canonical path belongs to can't be computed from the string, because
     whether a segment is a folder or a mount is in the manifest. K2 defines `packageOf(id)` for the
     std and `/pkg`, and K4 changes what it means. That's a contract change mid-flight with no stated
     path.
   - Fix: the loader already knows the package of every module it locates, so it stamps it on
     `LocatedModule` (`package: PackageId`). Internal visibility, test privacy, simplification and
     `mountOf` all read that one field. K2 has it from day one, and K4 only adds values.

8. **K1 is labelled structural but changes observable output** (B.5: behaviour and structure
   apart). Where: phases.md K1.
   - What: extern keys are the host's binding contract. Traces and the Definition's contents change
     too, and the goldens are regenerated. That is a behavioural change.
   - Fix: split it.
     - K1a collapses the four strings into one `ModuleId` that keeps *today's* spellings. Every
       golden stays unchanged, which is a strong falsifier and the real justification for skipping
       QA.
     - K1b respells the ids to canonical paths, so the goldens differ only in spelling.

9. **K2 is oversized, and one rule is split across two phases.** Where: phases.md K2 and K4.
   - What: K2 holds the path syntax, a migration of about 1,000 sites, internal modules, the
     formatter, completion and hover, and five spec sections. Internal-module and test privacy is
     half in K2 (within a package) and half in K4 (across packages), so the same predicate is built
     twice under different contracts (see 7).
   - Fix: move all internal-module and test-privacy work into one phase after package membership
     exists (K4, or its own phase). Keep K2 to paths, migration and formatter simplification.

## QUALITY — file as debt

The brief allows editing no file but this one, so nothing was filed in `tracker.md`. The
tech-lead should file these:

1. The stale-lock check compiles every vendored manifest on each check, test and build. Memoize
   by vendored folder hash (AGENTS "memoize derived data").
2. `docs/reuse` and the `ModuleLoader` row of `architecture.md:471` are deferred to *End*. AGENTS
   says to update a reuse line in the same commit as the unit. K1 removes `name` from the loader
   contract, so K1 must update that row.

## CORRECTNESS

1. **Segments exclude `.`, but test modules are imported.** Three sites do it:
   `src/stdlib/{rpc,fanout,futures}/*.test.ista` import `'../testing/re-runs.test'`. The segment
   rule makes these imports invalid. Allow a `.test` suffix on the last segment, and state it.
2. **Question: `.`/`..` in absolute paths.** `/lib/a/../b` crosses into another mount, and inside a
   dependency `/pkg/..` resolves against that dependency's namespace. No mainstream language
   accepts `..` in an absolute import. Forbidding it would leave `simplifiedImportOf` handling only
   relative paths: less code and fewer properties to test.
3. **Can the root import a deep module?** Only chained *keys* are barred from imports. The proposal
   never says whether `import x from '/lib/http-router/lib/forms/form'` is legal, yet every identity
   example prints such paths as if it were. State it either way. With finding 4 the answer becomes
   "no" by construction.
4. **One vendored folder can back several copies** ("paths at the same content share a folder").
   Each copy has its own override context, so "a vendored file opened in the editor resolves its
   imports through its own manifest" (K4) is ambiguous: which copy? Decide (the first canonical
   path in lock order, or all of them), and make K4's acceptance name it.
5. **The lockfile is importable by the path rules.** `/pkg/package-lock` names a file. Acceptance
   only covers "not checked as a source". Add the loader's refusal and a test for it.
6. **The content hash has no framing.** "sha256 over those files, sorted by path" doesn't say how
   path and content are joined, which encoding, how line endings are handled, or how the hex is
   written. Without framing, two different file sets can hash alike, and `vendor`, `verify` and
   K4's hand-made fixtures each guess. Specify it in the proposal, give it one home, and put it in
   C3.
7. **The vendored file set doesn't exclude nested packages or a dependency's own `vendor/`.** A
   dependency commits its `vendor/`, so it would be vendored again. Define the copy set as the
   package's sources as `ista check` finds them (reuse `findProjectSources`, DRY), plus the
   manifest and the license files.
8. **Question: cycles detected by `name` reject a legitimate chain.** `forms@2 → compat → forms@1`
   is rejected, yet the proposal's own motivation (two versions genuinely needed) allows it. Keying
   on the pinned source (`url`, `dir` and commit) still terminates.
9. **`ista add <mount> <url>` without `#ref`:** the proposal doesn't say which ref is written, the
   default branch or the latest tag.
10. **A requirement was dropped.** "Tooling lists extern declarations before a dependency is added"
    (*Kept from §13.2*) has no command, no K5 scope and no acceptance.
11. **Files outside the root:**
    - `ista run ../other/x.ista` has no `/pkg` identity.
    - The language server, with no manifest in any ancestor, has no defined "working directory".
    - `ista run tools/reindex` (it has a `/` but no `.ista`) is a file path, but is `.ista`
      implied?
12. **The schedule contradicts itself.** The waves put K4 after K5's wave, yet both phases say "E2E
    is skipped until the other merges", and the plan says K4 and K5 "split at the C3 contract".
    Pick one.
13. **Validation has two homes.** The proposal lists "manifest validation" under *Checker and
    binder*, while design.md puts it in `readManifest`. Nothing owns showing these diagnostics on
    the open `package.ista` in the editor, and "may import only from `/std`" has no acceptance.
    Give validation one home, surfaced by `check` and the language server alike.
14. **A second span-edit facility.** K5's "edit the root manifest through its syntax tree and the
    formatter" needs span edits, which exist only in `scripts/rewrite/edits.ts` (`inTextOrder`),
    outside `src`. Move that into `src` and have `scripts/rewrite` use it, rather than writing a
    second one (no double standards). K2 changes `FormattingFacts` while K5 calls the formatter, so
    state that surface in the design.
15. **Minor naming and mirroring:**
    - `Locked.name` and `version` mirror the vendored `package.ista` (derive, never mirror). Either
      derive the folder from the hash, or make `verify` check that they agree.
    - `Source.Path` and `Pinned.Local` are two names for one concept.
16. **K1's acceptance can't be checked mechanically.** "No module string but … remains" isn't a
    check. Name concrete ones: `LocatedModule` has no `name`, and `stdModuleIdOf` and `stdScheme`
    are gone from production code.

## ARCHITECTURE DOC

Needs these updates:
- the `packages/` line (`architecture.md:396`, which still says `ista.json` and MVS), at the folder
  chosen in finding 6;
- the `ModuleLoader` contract row (`:471`), in K1 and not at *End*;
- the depcruise layer for the manifest reader;
- line 17's list of subcommands.

## Root causes

- **The plan was cut by topic, not by dependency.** Making manifests Istalang makes the package
  manager depend on the path syntax, and the waves don't reflect that (finding 1).
- **"Package" isn't a first-class property of a module.** It is reconstructed from path strings in
  four places (findings 4, 7, 9). If the loader stamped it once, the folder-shadows-mount rule,
  `packageOf`, `mountOf` and the split privacy phases would collapse into one field and one
  predicate.
- **The contract between partitions is sketched, not specified** (findings 2, 3). The ellipses in
  C3 are exactly where K4 and K5 would each invent their own answer.
- **Tooling policy versus the identity guarantee.** The proposal guarantees stable names, then lets
  `add` and `update` change names automatically (finding 5). Every command that can rename needs to
  be written against that guarantee.
