---
description: audit of proposal 18 (packages) against the current spec and code, 2026-11-27 — every gap, contradiction and stale part, with the fix or the decision it needs; read before revising proposal 18 or planning packages
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [packages, audit, proposal-18]
---

# Proposal 18 audit

Evidence: `research-raw/spec-audit.md`, `research-raw/code-audit.md` (commit 3aaaefff8).

**Answered 2026-11-27 (the human):** B1 (b), the formatter canonicalizes; B3 (a); B4 (a), keep;
every other default accepted. All of it is folded into proposal 18.

**Revised 2026-11-27 (the human), overriding B1 and B16:**
- The formatter simplifies paths but keeps each one's kind, relative or absolute; the compiler
  accepts every form.
- Only `/ista` is reserved beyond `/std` and `/pkg`.
- `/app` is renamed `/pkg`.
- The manifest is importable as `/pkg/package`.
- The rule of thumb is least surprise for a developer from other languages, with upgradability the
  one deliberate difference.

## A. Fixes needing no decision

1. **The manifest sample doesn't compile.** A map's keys must be quoted, so the sample needs
   `programs:` → `"main": "/pkg/main"`. A variant also can't take an indented block. It is called
   instead, as in `"/lib/http-router": Source.Git(url: "github.com/owner/router", ref: "v1.4.2")`.
2. **The symlink example contradicts itself.** The sample symlinks `/lib/http-router/lib/forms` to
   `/lib/forms`, yet the Identity and Diagnostics sections show those two as separate copies, at
   1.4.2 and at 1.7.0. Fix: drop the symlink from the sample, or show the diagnostic without it.
3. **"No ranges" vs `ista: "^0.1"`.** The text says resolution has no version ranges, but this
   field is one. Fix: say version ranges exist only for the toolchain (see B10).
4. **Missing spec edits:**
   - §17.3 has no `ista build` at all, so the edit adds it rather than amending it.
   - §17.3's extern keys (`purchase.chargeCard(…)`) and the trace and waypoint spellings in §12 and
     §18 need canonical paths.
   - §19.2 says `endings` is "importable like any std module".
   - §4.1 never names the primitives' home modules.
   - Bare std imports remain in §5.5, §6.1, §7.1, §11.3, §13.1, §17.1, §18, §19.2, §20.1, §20.3,
     the cheat sheet and `docs/guide.md`.
5. **Upgrade claims depend on proposal 10.** "Running work survives upgrades" holds only once
   proposal 10 lands. Proposal 10 isn't implemented, and it defers library migration files. Say so.
6. **Tracker row F1 is stale.** It cites an `ista.json` root that §13.1 no longer states. Close it
   with this proposal, and close F38 and F41 too (see B3).
7. **`const package` vs `import * as package`.** Both bind `package` in the manifest, which is an
   ordinary clash. Leave it as is; the sample imports by name.

## B. Decisions (recommended default first)

**B1. One spelling per import.** The proposal says the formatter rewrites any other local import to
`/pkg/…`. Yet `./tax` and `/pkg/billing/tax`, written in `/pkg/billing/invoice`, both compile, and
the formatter can't rewrite `../x` if `../` is rejected.
- (a) *Recommended:* the compiler accepts `./name` (one segment, same directory) or an absolute
  path, and nothing else. `../x`, `./a/b` and `/pkg/billing/tax` written inside `billing/` are each
  an error naming the one spelling, with a quick fix. The formatter never touches paths.
- (b) The formatter canonicalizes, as in the proposal. It must then know each file's location.
- (c) Absolute paths only, with no `./` at all. This is the simplest rule.

**B2. A nested mount vs a folder.** Take a dependency mounted at `/lib/router` that has both a
folder `lib/forms/` and a mount `/lib/forms`. `/lib/router/lib/forms/x` then names two modules.
- *Default:* a package whose top-level folder or module shares a name with one of its mount roots
  is an error at its manifest.

**B3. What internal (`_`) modules restrict.**
- (a) *Recommended:* internal restricts only the import or re-export **path**. A name that a public
  module re-exports from `./_impl` is public, which closes F41. Argument-dependent lookup and
  conformance reach an internal module as they reach any module, because types cross freely.
  Also, a test module sees `_` declarations only within its own package. Today any importing test
  can, even from another package, which is a double standard with internal modules.
- (b) Internal names stay internal even when re-exported, and argument-dependent lookup stops at
  the package line.

**B4. Extern keys of a package.** The proposal keys externs by the root's canonical path
(`/lib/stripe/charge.create(…)`). So a host binding written once for the `stripe` package must know
which mount each app chose, and two copies need two bindings.
- (a) Keep it (approved). A host binds what the app's Definition lists.
- (b) Key a dependency's externs by `<package name>/<module path inside it>`, so one host binding
  serves every app and every copy.

**B5. Vendor folders.** A fork, or a branch commit that left `version` unchanged, collides on
`vendor/<name>@<version>/`.
- *Default:* `vendor/<name>@<version>-<hash8>/`, derived from the lock and never stored.

**B6. `Path` links inside a fetched dependency, and the lock's shape.** The proposal treats every
`Path` package as local, but a monorepo dependency's `Path` link lives in *its* repository.
- *Default:* such a link is pinned as that dependency's own Git source at the same commit, with
  `dir` joined, and vendored like any other.
- *Default:* the lock's `Locked.source` becomes `Pinned = Git(url, dir, ref, commit, hash) | Local(dir)`
  and `Revision` goes away. Today `Revision.Local` only repeats that the source is a `Path`, and
  `Locked.source` can't hold a `Symlink` once it is `Pinned`.

**B7. Package cycles.** Say A links B and B links A. Literal resolution then produces
`/lib/b/lib/a/lib/b/…` without end.
- *Default:* a chain that reaches a package `name` already on it is an error naming the chain.

**B8. "Same major" for 0.x.**
- *Default:* use caret compatibility. For 0.x, two versions share only at the same minor version.

**B9. Finding the root.**
- *Default:* the root is the nearest ancestor of the working directory holding `package.ista`; the
  language server uses each file's nearest one.
- *Default:* a folder under the root with its own `package.ista` is a separate package, never part
  of the root's sources. Otherwise a `Path` package inside the tree is checked twice.

**B10. Validating the manifest.**
- *Default:* `version` must be semver.
- *Default:* `ista` is a semver range, read by the `semver` library, and a toolchain outside it is
  an error at the manifest.
- *Default:* `name`, mount keys, reserved roots and program entries are checked, each with a
  diagnostic at its span.
- *Default:* a dependency without a `package.ista` or a license file is an error when it is fetched.

**B11. Commands.**
- *Default:* `ista init` writes a starter manifest. The `name`, `version`, `ista` and `license`
  fields are required, so an app needs one.
- *Default:* `ista add <mount> <url>[#ref]` and `ista remove <mount>` edit the manifest, then vendor.
- *Default:* `ista update [mount]` re-resolves refs.
- *Default:* `ista vendor` syncs the vendor folder and the lock to the manifests, and prunes what's
  gone.
- *Default:* `ista verify` checks vendored files against the lock.
- *Default:* a build or check whose lock doesn't match the manifests is an error that says to run
  `ista vendor`.

**B12. Fetching and hashing.**
- *Default:* fetching shells out to the system `git`, so credentials and SSH work; a URL without a
  scheme means `https://`.
- *Default:* the hash is sha256 (`@noble/hashes`) over the vendored files, sorted by path.
- *Default:* the vendored files are `package.ista`, the non-test `.ista` modules and the license
  files.

**B13. Programs.**
- *Default:* a program's name contains no `/` and doesn't end in `.ista`.
- *Default:* with no argument, `ista run` takes `main`, either as declared or as `/pkg/main`.
- *Default:* only the root's programs can be run.
- *Default:* `ista test` runs the root's tests only.

**B14. Path segments.**
- *Default:* a segment holds letters, digits, `_` and `-`.

**B15. One module string.** Today four strings name a module: `id` is a file URL, `name` is
root-relative, `label` is a file path, and the std uses role keys. The Definition and traces hold
absolute file URLs.
- *Default:* the canonical path becomes the module's one name. That covers compiled names, extern
  keys, traces, `sourceModule.id`, `/std/prelude`, and the homes `/std/strings` and `/std/math`.
- *Default:* only diagnostic locations stay file paths.

**B16. Reserved roots.**
- *Default:* an import under a reserved root that has no meaning yet (`/test`, `/bin`, …) is an
  error.

**Plan review (2026-11-28, `review-pkg18-vute.md`), the human's answers:**
- Nested mounts are spelled `/lib/a:/lib/b` in identities and chained keys. Every path starts with
  `/` or `.`, and a trailing `/` is ignored.
- Sharing renames are printed with no prompt; an incompatible symlink is an error.
- Every other finding is applied, except the question of `..` in absolute paths: the human's decision
  keeps it.

**2026-11-28:** a path segment may also hold `.` anywhere but first. This replaces B14 and the `.test`
special case, since generated `x.gen.ista` files exist (K2's finding).
