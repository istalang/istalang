---
title: The ista command
description: One command checks, formats, tests, runs and builds your code, and manages its packages. Run it as npx ista.
references:
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/13-modules-and-packages/02-packages.md
  - docs/spec/18-testing/00-testing.md
  - docs/spec/13-modules-and-packages/01-modules.md
  - src/cli/command.ts
  - src/cli/commands/init.ts
  - src/cli/commands/check.ts
  - src/cli/commands/fmt.ts
  - src/cli/commands/run.ts
next:
  - tools/editors
  - tools/compiler-errors
  - reference/packages
---

Run it anywhere inside a package. It finds the `package.ista` above the folder you are in. `ista help <command>` shows a command's options.

| Command | Does |
| --- | --- |
| [`ista init`](#init) | makes this folder a package |
| [`ista check`](#check) | reports problems |
| [`ista fmt`](#fmt) | writes your files in the standard format |
| [`ista test`](#test) | runs your tests |
| [`ista run`](#run) | runs `main` |
| [`ista build`](#build) | compiles to a JavaScript module |
| [`ista add`, `remove`, `update`, `vendor`, `verify`](#packages) | manage dependencies |
| [`ista lsp`](#lsp) | serves your editor |

Every command ends with **0** when all is well. It ends with **1** when it found problems, in your code or your packages, and with **2** when it couldn't start, such as for a file that isn't there or an option it doesn't know. So each can stand in a CI script as it is.

## init

```sh
ista init
```

Writes `package.ista`, named after your Git remote if there is one. It changes nothing else, and refuses if there is a `package.ista` already.

## check

```sh
ista check
ista check orders.ista
```

Reports every problem in all `.ista` files of the package, or in the files you name and what they import. Nothing runs. Warnings alone still end with 0. [Compiler errors](/tools/compiler-errors/) says how to read one.

## fmt

```sh
ista fmt
ista fmt --check
```

Rewrites your files in the one standard format. There are no settings. `--check` changes nothing and lists the files that would change, for CI.

To keep a file as you laid it out, write `# disable-ista-formatter` in the comment at its top.

## test

```sh
ista test
ista test orders.test.ista
ista test --filter "two weeks"
```

Runs the tests in files that end in `.test.ista`.

| Option | |
| --- | --- |
| `--filter <text>` | only tests whose full title holds this text |
| `--timeout <ms>` | how long one test may take. 5000 by default |

It ends with 1 if no test was found, so a wrong path doesn't pass for success. See [Testing](/reference/testing/).

## run

```sh
ista run
ista run reindex
ista run tools/reindex.ista
ista run --store saved --host host.mjs
```

Runs a program's `live async fn main()` and prints what it returns, as JSON. Without a name it runs `main`. A name is one from `programs` in `package.ista`. Anything with a `/` or that ends in `.ista` is a file.

| Option | |
| --- | --- |
| `--store <dir>` | keeps instances in this folder, so the next run carries on. Without it, they end with the process |
| `--host <module>` | a JavaScript module whose default export provides the `extern` functions, by key |

What the program logs goes to the error stream, one line of JSON each, so the output holds only the outcome. The command ends with 1 if `main` panics, or an instance does and nobody waited for its end. It also ends with 1 when `main` waits for something that can't come any more: no timer is left, and no promise of your host's. Then it says where the instances wait.

With `--store`, the run prints its own name, which is what `runtime.id()` gives in `main`. Each saved instance goes on with [the version it started with](/concepts/versions/), also after you changed the program: the store keeps each program.

It is meant for development. For production, [write a host](/how-to/node-host/).

## build

```sh
ista build --out app.mjs
ista build orders.ista --out orders.mjs --interface orders.json
ista build --out app.mjs --start render --start save --release
```

Compiles a program to one JavaScript module, for [a host in Node.js](/how-to/node-host/) or [a page](/how-to/browser/). It takes a program or a file as `run` does, and needs no `main`.

| Option | |
| --- | --- |
| `--out <file>` | the module to write. Its folder must be there |
| `--start <function>` | keep only this function for the host to start, and what it uses. Repeat it for more. Without it, every function is kept |
| `--release` | leave out names and lines. Smaller, but a panic's trace is empty. Refuses code with a `todo()` |
| `--interface <file>` | also write what the program offers and asks for, as JSON |
| `--const <name>` | also write this constant's value to the interface. Repeat it for more |
| `--constant-fuel <units>` | how much work a top-level `const` may spend on calling a function. 50,000,000 by default. `run`, `check`, `test` and `lsp` take it too |

`--start` takes a name, `render`, a static function, `Order.parse`, or a key, `'/pkg/orders.place(/pkg/orders.Order)'`. A generic function needs its types: `'wrap<Int>'`. A function whose key your code takes with [`runtime.keyOf`](/std/runtime/#keyof) is kept as well.

The **interface** describes, under `body`: `starts`, the functions a host may start, each with the JSON Schema of its parameters and result; `externs`, the functions it must provide, in the same way; `types`, for every struct and enum they mention; `packages`, with their versions; and `constants`, the ones you named, with a function in them written as its key. [Annotations](/reference/annotations/) stand beside what they are written on, so a host can read your own.

## Packages

```sh
ista add /lib/router github.com/owner/router
ista add /lib/router github.com/owner/router#v1.4.2
ista remove /lib/router
ista update
ista update /lib/router
ista vendor
ista verify
```

| Command | Does |
| --- | --- |
| `add <path> <url>` | links a dependency at this path and downloads it. `#` picks a tag, a branch or a commit. Without it, you get the newest release |
| `remove <path>` | drops the link and what nothing needs any more |
| `update [path]` | looks again at what each tag or branch means now |
| `vendor` | makes `vendor/` and `package-lock.ista` match `package.ista`, after you edited it by hand |
| `verify` | checks that nothing in `vendor/` was changed. Good for CI |

They use the `git` on your machine. See [Share code between packages](/how-to/share-code/) and [Packages](/reference/packages/).

## lsp

```sh
ista lsp
```

Serves an editor over standard input and output. Your editor starts it: see [Editors](/tools/editors/).

## In CI

```sh
npx ista verify
npx ista fmt --check
npx ista check
npx ista test
```

`verify` is for packages with dependencies.
