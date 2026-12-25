---
title: Share code between packages
description: How two programs use the same code. It becomes a package of its own, which each of them links by its folder or by its Git address.
references:
  - website/programs/prices/prices.ista
  - website/programs/prices/package.ista
  - website/programs/till/package.ista
  - website/programs/till/main.ista
  - docs/spec/13-modules-and-packages/01-modules.md
  - docs/spec/13-modules-and-packages/02-packages.md
next:
  - reference/packages
  - reference/modules
  - tools/cli
---

A folder with a `package.ista` is a package. Files inside one package import each other by path. Code that two programs need becomes a package of its own, and each program links it, by its folder or by its Git address. Here a till uses the package `prices`.

## Make the package

```sh
mkdir prices && cd prices
npx ista init
```

`ista init` writes `package.ista`. Change the `name` in it to the package's Git address, such as `github.com/acme/prices`. The code goes in `prices.ista`:

::program{file="prices/prices.ista"}

Others can import every name in it except `_nearest`, because a name that begins with `_` is private to its file. There is no list of exports to keep.

## Use it from a folder beside it

The till links the folder in its own `package.ista`, under a path of your choice:

::program{file="till/package.ista"}

After a change to `links`, this command brings the lockfile `package-lock.ista` in line:

```sh
npx ista vendor
```

An import then begins with the path from `links`, followed by the file:

::program{file="till/main.ista"}

`npx ista run` prints `119`. Nothing is copied, so a change in `prices` is seen at once.

## Use it from Git

For programs elsewhere, push the package to a Git repository and give the version a tag, such as `v0.1.0`. Each program then adds it:

```sh
npx ista add /lib/prices github.com/acme/prices
```

This links the newest version tag, copies the code to `vendor/` and records the exact commit in `package-lock.ista`. Commit both, so that your colleagues and your build server download nothing.

| To | Do |
| --- | --- |
| choose a version | `npx ista add /lib/prices github.com/acme/prices#v0.1.0` |
| move to another | change `ref` in `package.ista`, then `npx ista vendor` |
| check that nobody changed the copy | `npx ista verify` |

The repository is the package, so there is nothing else to publish.

## Functions it needs from the host

A package can declare `extern` functions, and the host of every program that uses it must provide them. Their keys begin with the path under which you linked the package, as in `/shared/prices/prices.rateOf(String)`. `ista add` lists them, so you see what a package asks for before you use it.

A package that you link by its folder can bring the JavaScript for them. A program uses it by naming the file in its [`hosts`](/reference/programs/#several-programs-in-one-package), as in `hosts: ["/lib/prices/host/rates.js"]`.

It is often better to take a function as a parameter. Then the package asks nothing of the host, and its tests need no [mock](/how-to/mock/).

## Before others use it

- **Add a license.** Set `license` in `package.ista`, and put the text in a file `LICENSE` beside it. `ista add` refuses a package without that file.
- **Describe each public function** in a [docstring](/reference/files-and-names/), the text in `"""` under its first line. Editors show it.
- **Run `ista check` and `ista test`.**
- **Raise `version`** when you change a function's parameters, because that breaks the code of those who use it.
