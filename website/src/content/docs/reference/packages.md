---
title: Packages
description: A package is a folder with a package.ista, the file that names it and lists the packages it uses. Those come straight from Git and are kept in your own repository.
references:
  - docs/spec/13-modules-and-packages/02-packages.md
  - src/stdlib/package/package.ista
---

Code from others changes and sometimes disappears, and a program that waits for weeks can't depend on that. So a package names the exact version of everything it uses and keeps a copy of it. There is no package server: a package is a Git repository.

## The manifest

The file `package.ista` in the root folder of a package is its **manifest**. `ista init` writes a first one. This one belongs to a shop with two programs, which uses one other package:

```ista title="package.ista"
from '/std/package' import Package, Program, Source

const package = Package:
  name: "github.com/acme/shop"
  version: "0.3.0"
  ista: "^0.1"
  license: "MIT"
  programs:
    "main": Program{main: "/pkg/main", hosts: ["/pkg/host.js"]}
    "reindex": Program{main: "/pkg/tools/reindex"}
  links:
    "/lib/router": Source.Git(url: "github.com/owner/router", ref: "v1.4.2")
```

The compiler and your editor report a mistake in it as in any other file. It imports from `/std` only and calls no functions.

| Field | Holds |
| --- | --- |
| `name` | the package's Git address, with its folder if it isn't at the root of the repository |
| `version` | its version, in three numbers |
| `ista` | the versions of the language it works with. `^0.1` is any 0.1 |
| `license` | the license's short name, such as `MIT` |
| `programs` | names for [`ista run` and `ista build`](/tools/cli/), each with its entry file in `main` and the JavaScript files that provide its `extern` functions in [`hosts`](/reference/programs/#several-programs-in-one-package) |
| `links` | the packages it uses: the path you import each under, and where it comes from |
| `description`, `authors`, `keywords`, `homepage` | what readers may want to know. All four are optional |

The `ista` command works on the package around you: the nearest folder with a `package.ista`, looking in the folder you are in and then upwards. A folder inside a package with a manifest of its own is another package.

## Adding another package

This adds a package under the path `/lib/router`:

```sh
ista add /lib/router github.com/owner/router
```

The path has two parts, and `/std` and `/pkg` are taken. The command writes the link, downloads the package, and lists every `extern` in it, which are the functions your host will have to provide. Then you import from the path:

```text
from '/lib/router/client' import open
```

A link's `ref` is a tag, a branch or a commit. `ista add` takes one after `#`, as in `github.com/owner/router#v1.4.2`. Without it, it picks the newest release, or the default branch if there is no release. A package in a folder of its repository needs `dir: "packages/router"` in its link as well.

There are no version ranges such as "1.4 or newer". You get what is written until you run `ista update`, so no build changes by itself.

A package in another folder of your own repository is linked by that folder, not copied. You write its line yourself, `"/lib/shared": Source.Path(dir: "../shared")`, and then run `ista vendor`.

Your code can import only packages that your own manifest links. If you need one that `router` uses, add it yourself.

## It is kept in your repository

`ista add` puts the downloaded files in the folder `vendor/`. It notes the exact commit and a fingerprint of the content in `package-lock.ista`. Commit both to your repository.

A build then downloads nothing, so it works without a network and gives the same program every time. If the two don't match your links, for example after you edited `package.ista` by hand, every build, check and test refuses and says to run `ista vendor`.

:::caution[Watch out]
A build doesn't notice a file that somebody edited inside `vendor/`. `ista verify` does, because it compares every file with its fingerprint. Run it in CI.
:::

## Updating and checking

| Command | Does |
| --- | --- |
| `ista add <path> <url>` | adds a package |
| `ista remove <path>` | removes one |
| `ista update` | looks again at what each `ref` means. A branch moves to its newest commit then. With a path, only that package |
| `ista vendor` | makes `vendor/` and `package-lock.ista` match your links |
| `ista verify` | checks that nothing in `vendor/` was changed |

For a newer release, change the tag in `ref` and run `ista vendor`. Downloads use the `git` on your machine and its sign-in, so private repositories work too.

## What a package can't do

A package is source code and nothing else. No script of it runs when you add it. It reaches the outside only through its `extern` lines, and only if your host provides them. The list that `ista add` prints is therefore all that a new package can ask for.

A package in a folder of your own repository may bring the JavaScript for its `extern` lines too. It still runs only for the programs whose `hosts` name that file, as in `"/lib/shared/host/files.js"`. A package from Git can't, because only its Ista files are downloaded.

`ista add` refuses a package without a manifest or without a license file, because without one you don't know what you may do with it.
