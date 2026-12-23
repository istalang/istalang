---
title: Packages
description: A package is a folder with a package.ista. Dependencies come straight from Git, are pinned, and are kept in your repository.
references:
  - docs/spec/13-modules-and-packages/02-packages.md
  - docs/spec/13-modules-and-packages/01-modules.md
  - src/stdlib/package/package.ista
next:
  - how-to/share-code
  - reference/modules
  - tools/cli
---

```ista title="package.ista"
from '/std/package' import Package, Source

const package = Package:
  name: "github.com/acme/billing"
  version: "0.3.0"
  ista: "^0.1"
  license: "MIT"
  programs:
    "main": "/pkg/main"
    "reindex": "/pkg/tools/reindex"
  links:
    "/lib/router": Source.Git(url: "github.com/owner/router", ref: "v1.4.2")
    "/shared": Source.Path(dir: "../shared")
```

`ista init` writes one. It is an ordinary file, so a mistake in it is reported like any other. It may import only from `/std`.

| Field | |
| --- | --- |
| `name` | the package's Git address, with its folder if it isn't at the top |
| `version` | its version, as `major.minor.patch` |
| `ista` | which versions of the language it works with. This is the only version range there is |
| `license` | a license name such as `MIT`. The license file is needed too |
| `programs` | names for `ista run` and `ista build`. Without it, `main` is `/pkg/main` |
| `links` | where each dependency comes from, by the path you import it under |
| `description`, `authors`, `keywords`, `homepage` | optional |

Your code can read it: `from '/pkg/package' import package`, then `package.version`.

## Adding a dependency

`ista add /lib/router github.com/owner/router` adds a link, downloads the package, and lists the host functions it asks for. Then import from it:

`from '/lib/router/client' import open`

Downloading uses the `git` on your machine, with its own sign-in, over HTTPS or SSH.

| Command | Does |
| --- | --- |
| `ista add <path> <url>[#ref]` | adds one, at a tag, branch or commit; by default the newest release |
| `ista remove <path>` | removes one |
| `ista update [path]` | moves to what each `ref` means today |
| `ista vendor` | makes the downloads match `package.ista`, after you edited it |
| `ista verify` | checks that nothing downloaded was changed |

## Everything is in your repository

Downloads go to `vendor/`, and the exact commit and content of each to `package-lock.ista`. Commit both. A build never downloads anything, and refuses to run when they don't match your links.

A package is only source code. It has no install scripts, and reaches the outside only through `extern` functions that your host must provide.

## Two versions of one package

Each package gets the version it asked for. If two ask for different ones, you have two copies, and their types are different types.

`ista add` and `ista update` share one copy where the versions are compatible, and tell you what they shared. It is written as `Source.Symlink(path: "/lib/forms")`.

To replace what a dependency uses, name the path through it:

`"/lib/router:/lib/forms": Source.Git(url: "github.com/me/forms", ref: "fix")`

Only your own package can do this, and only for links that exist.

## Paths inside a package

Each package sees its own `/pkg` and its own links. You can't import a dependency's dependency: add it yourself.

A folder with a `package.ista` of its own is another package, even inside yours. Link it with `Source.Path`.

A new version renames nothing in running programs. Moving a package to another path does.
