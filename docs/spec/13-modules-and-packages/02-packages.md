---
description: packages — the manifest `package.ista` and its `/std/package` schema, mounts, module identity across packages, literal resolution with overrides and symlinks, the lockfile, vendoring and its trust boundary, and the `ista` package commands; read before changing manifests, the lock, vendoring or package resolution
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-12-21
tags: [language, spec, packages]
---

# 13.2 Packages

A package is a folder holding a manifest, `package.ista`, and usually a Git repository. The package system is tooling, not language: to the language, an import is a path (§13.1). It aims at three things. Builds are exactly reproducible, no package server is needed, and a module's name never holds a version or a source, so upgrading a package renames nothing in running work.

## The manifest

`package.ista` is an ordinary module of its package, `/pkg/package`, that exports `const package` and imports only from `/std`. The toolchain reads it by compiling it and taking the constant's compile-time value (§5.1), which it reads as data, so its constants call no function.

```ista
from '/std/package' import Package, Program, Source

const package = Package:
    name: "github.com/acme/billing"
    version: "0.3.0"
    ista: "^0.1"
    license: "MIT"
    programs:
        "main": Program{main: "/pkg/main", hosts: ["/mono/shared/host/database.ts"]}
        "reindex": Program{main: "/pkg/tools/reindex"}
    links:
        "/lib/http-router": Source.Git(url: "github.com/owner/router", ref: "v1.4.2")
        "/lib/forms": Source.Git(url: "github.com/owner/forms", ref: "main")
        "/mono/shared": Source.Path(dir: "../shared")
        "/lib/http-router:/lib/forms": Source.Symlink(path: "/lib/forms")
```

`/std/package` types it:

```ista
struct Package:
    name: String                         # the canonical Git address: "host/owner/repo[/subdir]"
    version: String                      # semver; the one source of the package's version
    ista: String                         # semver range of toolchains this package builds with
    license: String                      # SPDX expression; a license file is still required
    description: String = ""
    authors: Array<String> = []
    keywords: Array<String> = []
    homepage: String? = none
    programs: Map<String, Program> = [:] # program name → what runs under it
    links: Map<String, Source> = [:]     # mount, or a chained path at the root → its source

struct Program:
    main: String                         # its entry module, whether or not it declares a main (§17.1)
    hosts: Array<String> = []            # the JavaScript modules implementing its externs (§17.3)

enum Source:
    Git(url: String, ref: String, dir: String = "")  # ref: a tag, branch or commit; dir: the
                                                     # package's folder in the repository
    Path(dir: String)                    # a folder in this manifest's repository
    Symlink(path: String)                # the same copy as the package at `path`
```

- **`name`** is the package's canonical Git address, with its subfolder when the package isn't at its repository's root. It identifies the package to tooling, never to compiled code, and a link may fetch it from elsewhere, a mirror or a path.
- **`version`** comes only from the package's own manifest. A ref's spelling, tag, branch or commit, means nothing to versioning.
- **`ista`** is the only version range anywhere: dependencies are never chosen by range.
- **`programs`** names the package's programs (§17.1). A program's `hosts` are the JavaScript modules that implement its externs when `ista run` runs it (§17.3), each named by its path as an import names one, with its extension: a file of this package, `/pkg/host/files.ts`, or of one linked by `Source.Path`, `/mono/shared/host/database.ts`. A package linked by `Source.Git` can't give one, since vendoring takes, hashes and trusts only Istalang source (*Vendoring*, below); its externs are implemented by a host of the root's, or it is linked by path. Linking a package therefore runs none of its JavaScript: only a program listing a module loads it.
- **Checks.** A type error in a manifest is a compile error at its span, and so is each of these: a `version` that isn't semver, an `ista` that isn't a semver range or that excludes the running toolchain, a `name` that isn't a Git address, a link key that isn't a mount or a chained path or that lies under a reserved root (§13.1), a program name or entry that §17.1 doesn't allow, a host that is no file, belongs to a package nested in this one, lies in a package the manifest doesn't link, or in one linked from Git, and an import from anywhere but `/std`. They are diagnostics of `/pkg/package`, so `ista check`, builds and the editor report them alike.
- **Finding the root.** The toolchain's package is the nearest ancestor of its working directory that holds a manifest; the editor takes each file's nearest package root, where a vendored or linked copy's folder belongs to the package that links it. Without a manifest, the working directory is the root and there are no links. A folder under the root that holds its own manifest is a separate package.

## Identity

A module's one name is its canonical path as the root package sees it: `/pkg/billing/invoice`, `/lib/http-router/client`, `/std/time`. A dependency's `/pkg/x` is `<its mount>/x`, and its own mounts nest under its mount after a `:`, which no segment holds: `/lib/http-router:/lib/forms/form`. A folder is never taken for a nested mount: `/lib/http-router/lib/forms/form` is http-router's own module `lib/forms/form`. Compiled names, extern keys (§17.3), traces, saved state and the names in diagnostics all use the canonical path; a diagnostic's location stays a file path. A path with `:` is never an import.

- **One copy per canonical path.** Two paths with no symlink between them are two copies, with distinct types, even at one commit. A mismatch between them is an ordinary type error, which names each type by its path, plus the package's name and version when both are copies of one package: `/lib/forms/form.Form` (github.com/owner/forms 1.7.0) against `/lib/http-router:/lib/forms/form.Form` (github.com/owner/forms 1.4.2).
- **Upgrades rename nothing.** A version, ref or source change keeps every name. Moving a package to another mount renames its functions, as does a library renaming a mount of an unlinked deep dependency; a root that cares symlinks that copy to a mount of its own. How running work moves across code changes is §14's.
- **Externs** of a dependency are keyed under the root's mounts, so a host binds each copy's separately. A package's own host module keys them as that package sees itself, and is read under the root's mounts, symlinks followed (§17.3).

## Resolution

- **Literal.** Each package's links apply as written, through the manifest of the package they are written in. There is no version selection and no conflict between packages: two that want different versions of one package get two copies.
- **Cycles.** A chain of links that reaches a pinned source (URL, folder and commit) already on it is an error naming the chain. One package at two versions on a chain is no cycle: `forms@2 → compat → forms@1` resolves.
- **A dependency's `Path` link** names a folder in that dependency's own repository, and is pinned as that repository at its parent's commit, with the folder joined. It may not climb out of the repository.
- **The root overrides by chained path.** The root's key `/lib/http-router:/lib/forms` replaces http-router's own `/lib/forms` link with the root's source. The chain must name a link that exists, so a stale override is an error; a chained key only overrides, and the root can't import through it. In a dependency's manifest, a chained key is an error.
- **Symlinks share.** `Source.Symlink` makes a path the same copy as another, so their types pass between the packages that import them, and it takes its target's identity. Chains resolve; a cycle, or a target that names no package, is an error. A dependency's symlinks resolve inside its own namespace, so a library can make its own dependencies share.
- **The package manager writes the sharing.** `ista add` and `ista update` symlink the copies of one `name` that are compatible by caret rules (the same major; for 0.x the same minor, for 0.0.x the same patch) to one copy: the highest version, and among equals the shallowest. A root mount at a lower version than a deep copy is never shared away. The symlinks go into the root's manifest, where they can be reviewed and edited; the compiler applies no such policy.
- **Sharing renames, so it is printed.** A new symlink makes a deep copy take its target's identity, which renames its functions: `add` and `update` print each shared copy's old and new path, with no prompt.
- **An incompatible symlink**, to another package or another major, is an error, and nothing rewrites it. `ista add`, `ista update` and `ista vendor` judge every symlink, fetching what it replaces to read its version. A symlink written by hand leaves the lock stale, so every build stops at "run `ista vendor`" until `vendor` has judged it: builds stay offline.

## The lockfile

One lockfile, `package-lock.ista` at the root, exports `const lock = Lock: …`. The tooling writes it in the formatter's canonical form; it is no module (§13.1), and dependencies' own lockfiles are ignored.

```ista
struct Lock:
    packages: Map<String, Locked>        # by canonical path

struct Locked:
    name: String                         # from its manifest
    version: String                      # from its manifest
    source: Pinned                       # as resolved, after the root's overrides

enum Pinned:
    Git(url: String, ref: String, dir: String, commit: String, hash: String)
    Path(dir: String)                    # a root `Path` package, already in the repository
```

- **Every canonical path** has one entry. Every Git ref is pinned to a full commit and the content hash below; symlinks are read from the vendored manifests, never repeated in the lock.
- **A stale lock** is an error at every build, check and test, at the root manifest's `links`: a lock or `vendor/` that doesn't match the manifests says to run `ista vendor`.

## Vendoring

- **Builds download nothing.** Each fetched package is committed in `vendor/<name>@<version>-<hash8>/`, where `hash8` starts its content hash, so paths at one content share a folder and a fork at an unchanged `version` gets its own. The root's `Path` packages are already in the repository and aren't copied. Marking the folder vendored (`linguist-vendored` in `.gitattributes`) keeps it out of review noise.
- **What is copied** is the package's sources as `ista check` finds them (§13.1), without tests, plus its manifest and license files. A package with no manifest or no license file is refused. The loader reads exactly that set.
- **The content hash** is sha256 over the copied files, in byte order of their paths. Each file contributes its `/`-separated UTF-8 path, a NUL byte, its length in decimal, a NUL byte and its bytes, and the hash is lowercase hex. A vendored folder is trusted by its full hash, never its name, and a pinned commit fetched again must give the locked hash.
- **Packages are pure source.** They have no install scripts or build steps and no I/O but their `extern` declarations, which `add` and `update` list for every package they newly vendor.
- **Fetching** runs the system `git`, so the user's credentials and SSH setup apply; a URL with no scheme means `https://`. Git runs only HTTPS and SSH, plus local repositories that the root's own manifest names; a dependency's `Path` link inherits its parent's URL and that trust. Git never prompts for credentials to a host only a dependency names. A URL or ref starting with `-` is refused.
- **Fetched trees are refused** when they hold a symbolic link or a path that climbs out, that some file system can't hold (a Windows device name, say), or that collides with another under Unicode normalization and case folding. `vendor/` and its parents may not be links.
- **In the editor**, a vendored file that backs several canonical paths resolves as the first of them in the lock's order.
- **Running workflows never depend on packages:** a deploy freezes all code into the program definition (§14).

## Commands

| Command | Does |
| --- | --- |
| `ista init` | writes a starter manifest: name from the Git remote, `0.1.0`, the running toolchain's caret range, and `license` to fill in |
| `ista add <mount> <url>[#ref]` | adds the link, then vendors and writes the sharing symlinks; without `#ref`, it writes the latest stable semver tag, or the default branch when there is none |
| `ista remove <mount>` | removes the link and the symlinks to it, then vendors |
| `ista update [mount]` | re-resolves the refs, all or the mount's, so a branch moves only then; then vendors and writes the sharing symlinks |
| `ista vendor` | makes the lock and `vendor/` match the manifests: fetches what is new or changed, writes the lock, and deletes folders no entry names |
| `ista verify` | checks every vendored folder against its hash, and each entry's `name` and `version` against its manifest |

`add`, `remove` and `update` edit the root manifest's `links` through its syntax tree, writing a new link as `Git(…)`; a link written in another form is left for a hand edit. Each command writes the manifest, `vendor/` and the lock only once every step has succeeded, and exits with 0, with 1 when it refuses or finds a problem, or with 2 when it can't run as asked, such as with no manifest, or a link it must leave to a hand edit. `ista check` and `ista test` take the root's sources and tests only, and only the root's programs can be run (§17.3).
