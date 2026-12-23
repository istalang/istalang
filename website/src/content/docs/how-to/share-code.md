---
title: Share code between packages
description: A folder with a package.ista is a package. Link another one by its path while you work, or by its Git address, and import from it.
references:
  - website/programs/prices/prices.ista
  - website/programs/prices/package.ista
  - website/programs/till/package.ista
  - website/programs/till/main.ista
  - docs/spec/13-modules-and-packages/01-modules.md
  - docs/spec/13-modules-and-packages/02-packages.md
---

Within one package you just import: `from './prices' import withTax`. When two programs need the same code, make it a package.

## Make the package

```sh
mkdir prices && cd prices
npx ista init
```

Put the code in `prices.ista`:

::program{file="prices/prices.ista"}

Everything is public, except names that start with `_`. There is no list of exports to keep.

## Use it from a folder beside it

In the other package, add a link to `package.ista`:

```ista title="package.ista"
from '/std/package' import Package, Source

const package = Package:
  name: "example.com/acme/shop"
  version: "0.1.0"
  ista: "^0.1"
  license: "UNLICENSED"
  links:
    "/shared/prices": Source.Path(dir: "../prices")
```

```sh
npx ista vendor
```

Then import from the path you chose, followed by the file:

::program{file="till/main.ista"}

`ista run` prints `119`. Changes in `prices` are seen at once.

## Use it from Git

Push the package to a Git repository and give the version a tag, such as `v0.1.0`. Then:

```sh
npx ista add /lib/prices github.com/acme/prices
```

This adds the link at the newest tag, downloads the code to `vendor/`, and pins it in `package-lock.ista`. Commit both. Your colleagues and your build server need no download.

| To | Write |
| --- | --- |
| choose a version | `ista add /lib/prices github.com/acme/prices#v0.1.0` |
| move to another | change `ref` in `package.ista`, then `ista vendor` |
| check that nobody changed the download | `ista verify` |

There is no registry and nothing to publish. The repository is the package.

## Host functions in a package

A package can declare `extern` functions, and then every program that uses it must provide them. The key has the path **you** linked it under: `/shared/prices/prices.rateOf(String)`. `ista add` lists what a package asks for, so you see it before you use it.

Prefer to take a function as a parameter. Then the package needs nothing from the host, and its tests need no [mock](/how-to/mock/).

## Before others use it

- Write a [docstring](/reference/files-and-names/) on each public function. Editors show it.
- Run `ista check` and `ista test`.
- Set `license`, and add the license's text as a file.
- Changing a function's parameters breaks its users. Raise the version, and say so.

## See also

- [Packages](/reference/packages/), for overriding, sharing versions and every field.
