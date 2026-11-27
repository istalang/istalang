---
description: proposal 18 of docs/proposals, packages — imports under fixed roots (`/std`, `/pkg`, mounts a manifest names such as `/lib/x`), the formatter simplifying each import without converting it; the manifest importable as `/pkg/package`; `package.ista` and `package-lock.ista` as Istalang modules typed by `/std/package` (`Package`, `Source`, `Lock`, `Pinned`); a module's one name is the canonical path the root sees, never a name or version, so saved state survives any upgrade; links resolved literally, the root overriding any link by its chained path and sharing copies with `Source.Symlink`; vendoring by content, verify; `_` modules internal to their package by import path; `programs` for `ista run`; the `ista` commands; replaces spec §13.2 and the toolchain paths of §13.1; read before designing or implementing the package manager, the module loader's paths, module names, manifests, lockfiles or vendoring
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-11-28
tags: [proposal, toolchain, packages, modules, imports, lockfile, vendoring, identity]
---

# Proposal: packages

**Motivation.** Spec §13.2 sketches packages (`ista.json`, minimal version selection, one version per
package, vendoring). §13.1 resolves bare paths against both the std and the project, so a project
file can collide with a std module. Neither says how a package's code is named in compiled code
and saved state, which proposal 10 matches by name across releases.

This proposal decides all three:
- **Paths** say where code comes from, by their first segment, and no package can shadow the std.
- **Manifests are Istalang,** typed by one std module, so every package exports the same schema
  and the compiler checks it.
- **Identity is the path the root app sees.** It never holds a version or a source, so upgrading,
  re-sourcing or re-versioning a package renames nothing in running work.

## Import paths

| Root | Holds | Example |
| --- | --- | --- |
| `/std` | the standard library, shared by every package | `/std/json` |
| `/pkg` | this package's own code | `/pkg/billing/invoice` |
| a mount | a dependency, at the path its manifest's link names | `/lib/http-router/client` |

- **Segments** hold letters, digits, `_`, `-` and `.`, but don't start with `.`: `order.gen` and
  `re-runs.test` are segments, while `.`, `..` and `.hidden` aren't.
  The `.ista` extension is implied, and a trailing `/` is ignored, so `/lib/forms/` is `/lib/forms`.
  This holds wherever a path is written: imports, link keys, symlink targets and program entries.
- **Relative paths** (`./x`, `./a/b`, `../x`) resolve from the importing file and may not climb out
  of the package root. An absolute path may hold `.` and `..` segments too, resolved by position:
  `/pkg/../std/json` names `/std/json`.
- **The formatter simplifies, never converts.** It resolves `.` and `..` but keeps the path relative
  or absolute, as written. In `/pkg/billing/invoice`, `../billing/tax` becomes `./tax` and
  `/pkg/../std/json` becomes `/std/json`, while `/pkg/billing/tax` stays as written. The compiler
  accepts every form, simplified or not.
- **Mounts** have exactly two segments, `/<root>/<name>`, so a longer path splits into a mount and
  a module unambiguously. The author picks both; `/lib` and `/mono` are conventions, not rules.
- **Only a package's own mounts** are importable: a dependency's dependencies are not, as with npm
  and Go.
- **Reserved roots:** `/std`, `/pkg` and `/ista`, the last held for the toolchain's future use. A link
  mounted under one is an error, and so is an import under `/ista`.
- **Inside a dependency,** `/pkg` is that dependency's own root and `/lib/…` its own mounts: each
  import resolves through the manifest of the package it is written in.
- **The prelude** stays implicit, as `/std/prelude`. A host's own loaders may still use paths of
  their own (§13.1); these are the `ista` toolchain's.

## Manifest: `package.ista`

A package's root is the directory holding `package.ista`, and it is `/pkg`.
- **Finding the root:** the toolchain takes the nearest ancestor of its working directory that
  holds one. The language server takes each file's nearest one, or its workspace folder when there
  is none.
- **No manifest:** without one, the root is the working directory and there are no links. This
  resolves tracker F1.
- **Nested packages:** a folder under the root that holds its own `package.ista` is a separate
  package, never part of the root's sources.
- **The manifest is a module of its package**, `/pkg/package`. Any module may import it, for example
  to read its own version: `import package from '/pkg/package'`, then `package.version`. In a
  dependency it is that dependency's own manifest.
- **The lockfile is not a program module.** An import of `/pkg/package-lock` names no module, and the
  lockfile is never checked as a source or tested.

The manifest is an ordinary module that exports `const package` and may import only from `/std`:

```ista
import Package, Source from '/std/package'

const package = Package:
    name: "github.com/acme/billing"
    version: "0.3.0"
    ista: "^0.1"
    license: "MIT"
    programs:
        "main": "/pkg/main"
        "reindex": "/pkg/tools/reindex"
    links:
        "/lib/http-router": Source.Git(url: "github.com/owner/router", ref: "v1.4.2")
        "/lib/forms": Source.Git(url: "github.com/owner/forms", ref: "main")
        "/mono/shared": Source.Path(dir: "../shared")
        "/lib/http-router:/lib/forms": Source.Symlink(path: "/lib/forms")
```

The toolchain reads it by compiling it as a module and taking the constant's compile-time value
(§5.1). A type error in a manifest is a compile error at its span, and so is a value the schema's
types can't state:
- `version` that isn't semver;
- `ista` that isn't a semver range, or that excludes the running toolchain;
- `name` that isn't a Git address;
- a link key that isn't a mount or a chained path, or that is under a reserved root;
- an import in the manifest from anywhere but `/std`.

These checks have one home and are diagnostics of the `/pkg/package` module, so `ista check`, every
build and the language server report them alike.
- a program entry that isn't an `/pkg/…` module.

## The schema: `/std/package`

```ista
struct Package:
    name: String                         # the canonical Git address: "host/owner/repo[/subdir]"
    version: String                      # semver; the one source of the package's version
    ista: String                         # semver range of toolchains this package builds with
    license: String                      # SPDX expression; the license file is still required
    description: String = ""
    authors: Array<String> = []
    keywords: Array<String> = []
    homepage: String? = none
    programs: Map<String, String> = [:]  # program name → entry module
    links: Map<String, Source> = [:]     # mount, or chained path at the root → where it comes from

enum Source:
    Git(url: String, ref: String, dir: String = "")  # ref: a tag, branch or commit; dir: the
                                                     # package's folder inside the repository
    Path(dir: String)                    # a folder inside this manifest's repository
    Symlink(path: String)                # the same copy as the package at `path`

struct Lock:
    packages: Map<String, Locked>        # by canonical path

struct Locked:
    name: String                         # from its package.ista
    version: String                      # from its package.ista
    source: Pinned                       # as resolved, after the root's overrides

enum Pinned:
    Git(url: String, ref: String, dir: String, commit: String, hash: String)
    Path(dir: String)                    # a root `Path` package, already in the repository
```

- **`name`** is the package's canonical Git address, Go-style, with the subfolder when the package
  isn't at its repository's root. A link may fetch it from elsewhere (a mirror, a path); the name
  stays the canonical address. It identifies the package to tooling, never to compiled code.
- **`version`** comes only from the fetched `package.ista`. A ref's spelling (tag, branch, commit)
  means nothing to versioning.
- **`ista`** is the only range anywhere: dependencies are never chosen by range.
- **A `Path` link inside a fetched dependency** names a folder in *that* dependency's repository. It
  is pinned as that repository at the same commit, with its `dir` joined, and vendored like any
  fetched package. Only the root's own `Path` links are pinned as `Path`.
- **No field holds what can be derived:**
  - no `repository`: the name is it;
  - no excludes: vendoring keeps a fixed file set;
  - no lock format version: the toolchain's own std types the lock, so a schema change is a type
    error, fixed by regenerating;
  - no vendor folder in `Locked`: it follows from the entry.
- **`Locked.name` and `version`** repeat the vendored manifest's fields, as in every lockfile, so the
  lock reads on its own. `ista verify` checks that they agree.

## Identity

**A module's one name is its canonical path as the root app sees it:** `/pkg/billing/invoice`,
`/lib/http-router/client`, `/std/time`. A dependency's `/pkg/x` is `<its mount>/x`. Its own mounts
nest under its mount after a `:`, a character no segment holds: `/lib/http-router:/lib/forms/form`.
A folder can therefore never be taken for a nested mount: `/lib/http-router/lib/forms/form` is
http-router's own `lib/forms/form` module. Compiled names, extern keys, traces, saved state, hovers
and the names in diagnostics all use the canonical path. A diagnostic's location stays a file path.
Only the root's own paths and mounts can be imported; a path with `:` is never an import.

- **Canonical path:** a path that reaches a `Symlink` takes its target's identity. Symlink chains
  resolve; a cycle, or a target that names no package, is an error.
- **One copy per canonical path.** Two paths with no symlink between them are two copies, with
  distinct types, even at the same commit. A mismatch is an ordinary compile error naming both.
- **Running work survives upgrades** once proposal 10 lands. A version, ref or source change keeps
  every name, so proposal 10 moves frames at their checkpoints across any upgrade, majors included,
  with its compile-time state check. The root's migration files cover what doesn't fit; a library
  shipping its own migration files is left for later (proposal 10).
- **Re-mounting renames.** Moving a package to another path renames its functions: frames in them
  are redirected by a migration file, kept on their release, or restarted (proposal 10). An
  unlinked deep dependency is named by its library's own mount names, so a library renaming a mount
  renames that copy; a root that cares symlinks the copy to a mount of its own.
- **Externs** are keyed by these paths (`/pkg/purchase.chargeCard(String, Int)`,
  `/std/prelude.push(…)`). A host therefore binds a package's externs under the app's mounts, and
  binds each copy separately.
- **Diagnostics** show the path, plus the name and version when two copies of one package meet.
  Without the sample's symlink, the message reads `/lib/forms.Form` (github.com/owner/forms 1.7.0)
  vs `/lib/http-router:/lib/forms.Form` (github.com/owner/forms 1.4.2).

## Resolution

- **Literal.** Each package's links apply as written. There is no version selection and no conflict
  between packages: two that want different versions of one package get two copies.
- **Cycles:** a chain of links that reaches a pinned source (`url`, `dir` and commit) already on it is
  an error naming the chain. One package at two versions on a chain is no cycle:
  `forms@2 → compat → forms@1` resolves.
- **Chained paths override, at the root only.** The root's key `/lib/http-router:/lib/forms`
  replaces http-router's own `/lib/forms` link with the root's source.
  - The chain must name a link that exists, or it is an error, so a stale override is caught.
  - A chained key only overrides: the root can't import through it.
  - In a dependency's manifest, a chained key is an error.
- **Symlinks share.** `Source.Symlink` makes a path the same copy as another, so their types pass
  between the packages that import them. A dependency's symlinks resolve inside its own namespace,
  so a library can make its own dependencies share.
- **The package manager writes the sharing.** `ista add` and `ista update` symlink paths whose
  packages are compatible to one copy at the higher version. Compatible means the same `name` and,
  by caret rules, the same major (for 0.x the same minor, for 0.0.x the same patch). The shared copy
  is the highest version; among equals, the shallowest, so the root's own mount first. A root mount
  at a lower version than a deep copy is never shared away: the deep copies share among themselves.
  A version's build metadata (`1.0.0+build.5`) is kept, and shows in its vendor folder. The links go into the root's `package.ista`, where they can be reviewed and edited; the
  toolchain itself applies no such policy.
- **Sharing renames, so the tool says so.** A new symlink makes a deep copy take its target's
  identity, which renames that copy's functions. `add` and `update` print each shared copy's rename;
  the copies below it follow it.
- **An incompatible symlink is an error.** If a symlink's target is incompatible (1.x against 2.x),
  the error names it, and nothing rewrites it silently. Compatibility is symmetric, so a hand-written
  symlink to a lower version of the same major is accepted.

## Lockfile: `package-lock.ista`

One lockfile, at the root, exporting `const lock = Lock: …`, written by the tooling in the
formatter's canonical form. Dependencies' own lockfiles are ignored.

- **Every canonical path** gets one entry: name, version, and the source pinned after the
  overrides. Every Git ref is pinned to a commit and a content hash.
- **`ista update [mount]` re-resolves refs,** so a branch moves only then.
- **Derived from manifests:** symlinks and the paths that reach them are read from the vendored
  manifests, never mirrored in the lock.
- **A stale lock** is an error at every build, check and test: one that doesn't match the manifests'
  links names the mismatched paths and says to run `ista vendor`.

## Vendoring

Kept from §13.2.
- **`ista vendor`** makes the lock and `vendor/` match the manifests. It fetches what is new or
  changed, writes the lock, and deletes folders no entry names.
- **Where packages go:** each fetched package is copied to `vendor/<name>@<version>-<hash8>/`, which
  is committed with the project. `hash8` is the start of its content hash, so paths at the same
  content share a folder and a fork with an unchanged `version` gets its own.
- **What is copied:** the package's sources as `ista check` finds them, plus `package.ista` and the
  license files. Those sources exclude tests, nested packages and the dependency's own `vendor/`.
- **The content hash** is sha256 over the copied files in byte order of their paths. Each file
  contributes its `/`-separated UTF-8 path, a NUL byte, its length in decimal, a NUL byte and its
  bytes as committed. The hash is written as lowercase hex.
- **The root's `Path` packages** are already in the repository and aren't copied.
- **`ista verify`** checks every vendored folder against its hash. Builds download nothing.
- **Fetching** runs the system `git`, so the user's credentials and SSH setup apply. A URL with no
  scheme means `https://`.
- **Rejected dependencies:** a fetched package with no `package.ista` or no license file is an
  error.
- **One folder, several copies:** in the editor, a vendored file that backs several canonical paths
  resolves as the first of them in the lock's order.

## Internal modules

A module is internal when its file name, or any folder on its path under its package root, starts
with `_`.
- **Visibility:** only modules of the same package may name it in an import or re-export path.
  This resolves tracker F38.
- **Re-exports:** a public module may re-export an internal module's names, and they are then
  public. This resolves tracker F41.
- **Types still cross:** argument-dependent lookup and conformance reach an internal module as they
  reach any module.
- **The std** is one package, so `endings` becomes `/std/_endings`.
- **Test privacy:** a test module sees `_` declarations, and imports `_` modules, only inside its own
  package. A dependent's tests see a library's public surface only.

## Programs

`programs` maps names to entry modules, each declaring `live async fn main()` (§17.1). A program
name contains no `/` and doesn't end in `.ista`.
- `ista run` and `ista build` with no argument take `main`, which defaults to `/pkg/main`.
- `ista run <program>` and `ista build <program>` take the named one; only the root's programs can
  be named.
- An argument containing `/` or ending in `.ista` is a file path, with `.ista` implied as in
  imports. Its package is the nearest manifest above that file, or the working directory without
  one.

## Commands

| Command | Does |
| --- | --- |
| `ista init` | writes a starter `package.ista`: name from the Git remote, `0.1.0`, the running toolchain's caret range, `license` to fill in |
| `ista add <mount> <url>[#ref]` | adds the link, then vendors and writes the sharing symlinks; without `#ref`, writes the latest semver tag, or the default branch when there is none |
| `ista remove <mount>` | removes the link and the symlinks to it, then vendors |
| `ista update [mount]` | re-resolves refs (all, or the one mount's), then vendors and writes the sharing symlinks |
| `ista vendor` | syncs the lock and `vendor/` to the manifests |
| `ista verify` | checks `vendor/` against the lock |

`add`, `remove` and `update` edit the root manifest through its syntax tree and the formatter.
`add` and `update` list the `extern` declarations of every package they newly vendor.
`ista check` and `ista test` take the root's sources and tests only.

## Kept from §13.2

- **Packages are pure source:** no install scripts or build steps, and no I/O but their `extern`
  declarations, which tooling lists before a dependency is added.
- **Running workflows never depend on packages:** a deploy freezes all code into the definition.

## What it takes

- **One module name:** today a module has four names: a file-URL id, a root-relative name, a file
  label, and the std's role keys. These become one canonical path. Compiled names, extern keys, the
  Definition's source modules and traces use it, with no absolute file URL left. The file label
  stays for diagnostic locations.
- **std:**
  - a new `/std/package` module;
  - every std module named `/std/<name>`, and `endings` as `/std/_endings`;
  - the primitives' homes named by path.
- **packages/** (pure, no I/O; planned in `architecture.md`, rewritten):
  - the manifest and lock codec;
  - manifest validation;
  - the package graph: links, overrides, symlinks and cycles;
  - lock staleness, the content hash, the sharing policy;
  - manifest edits.
  It reads manifests through a compile seam that the CLI's composition root passes in.
- **project/:**
  - find the root and nested packages;
  - the file loader owns the path syntax and mounts, and stamps each module's package;
  - read and write `vendor/`, and fetch with `git`.
- **Checker and binder:**
  - internal-module visibility and test privacy, by the module's package;
  - diagnostics naming both copies.
- **Formatter:** simplifying import paths, which needs each module's location.
- **Editor:** completion of import paths, hovers and `std:` documents use canonical paths.
- **CLI:** `ista init`, `add`, `remove`, `update`, `vendor`, `verify`; `ista run` and `ista build`
  take program names.
- **Migration** (greenfield, no compatibility kept): every import in the std, tests, corpus,
  examples, docs and spec moves to the new paths with a `scripts/rewrite` pass. Compiled names,
  extern-key goldens and snapshots change with them.

**Spec edits:**
- §13.1: the toolchain's paths, path simplification, the root and nested packages, project sources, test
  privacy within a package, and internal modules beside exports. Its own samples change too.
- §13.2: rewritten as this proposal.
- §17.1, §17.3:
  - §17.3 gains `ista run` and `ista build` with programs (`ista build` is new to the spec);
  - extern keys are spelled by canonical path;
  - both sections' samples change.
- §12, §18: traces and waypoints show `/path:line:column`. §18 test privacy, as in §13.1.
- §4.1: name each primitive's home module.
- §19.2: `/std/…` paths; `endings` as internal.
- Every bare std import in §5.5, §6.1, §7.1, §11.3, §20, the cheat sheet and `docs/guide.md`.
- `docs/arch/architecture.md`: the `packages/` line and the loader contract's path syntax.

## Decisions (the human's, approved 2026-11-18; audit decisions 2026-11-27)

- **Fixed roots,** `/std`, `/pkg` and mounts. Relative and absolute paths both resolve, and the
  formatter simplifies each but never converts one into the other.
- **The manifest is importable** as `/pkg/package`; the lockfile isn't.
- **Manifest and lock as `.ista` modules** typed by `/std/package`, fields as above.
- **Identity is the root's canonical path,** never name, version or source. It is the module's one
  name everywhere, externs included.
- **Refs are any tag, branch or commit;** the version comes from the fetched manifest.
- **Literal resolution;** the root overrides by chained path and shares by `Source.Symlink`; the
  package manager writes caret-compatible sharing.
- **`name` is the canonical Git address,** with a subfolder for packages inside a repository.
- **Nested mounts are spelled with `:`** in identities and chained keys; only the root's own mounts
  are importable. A trailing `/` is ignored.
- **Sharing renames are printed;** an incompatible symlink is an error.
- **`_` modules are internal** to their package by import path. Re-exports publish, and test privacy
  stops at the package.
- **`programs`,** `main` defaulting to `/pkg/main`.
- **Reserved roots:** `/std`, `/pkg`, `/ista`.
- **Vendoring by content** (`name@version-hash8`), with `git` for fetching. Cycles are keyed by
  pinned source.

**Rejected:**
- **`ista.json`:** a second schema language beside the one the compiler already checks.
- **Version ranges with minimal version selection, one version per package:** two packages may
  genuinely need different versions (a library of form definitions used at two versions).
- **Identity by name, or name and major:** a major upgrade would rename every saved function.
- **Extern keys by package name:** one module name everywhere outweighs one host binding per
  package.
- **`overrides` and `separate` fields:** chained paths and symlinks say the same through `links`.
- **Branch links forbidden, or only at the root:** the lock pins every ref anyway.
- **Test-only links:** std `testing` covers most needs; the field can come later without breaking.
- **An npm source:** a `Source` variant can come later without breaking.
- **One spelling per import** (rejecting or rewriting the other form): it surprises developers coming
  from other languages, where relative and absolute imports coexist.
- **A longer list of reserved roots** (`/bin`, `/host`, `/npm`, …): only `/ista` is held back.
