---
title: The ista command
description: The ista command checks, formats, tests, runs and builds a program, and manages its packages. All its commands and options are here, with what each prints and how it ends.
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
  - src/cli
next:
  - tools/editors
  - tools/compiler-errors
  - reference/packages
---

| Command | Does |
| --- | --- |
| [`ista init`](#init) | makes this folder a package |
| [`ista check`](#check) | reports every problem, without running anything |
| [`ista fmt`](#fmt) | writes your files in the standard format |
| [`ista test`](#test) | runs your tests |
| [`ista run`](#run) | runs a program's `main` |
| [`ista build`](#build) | compiles a program to a JavaScript module |
| [`ista add`, `remove`, `update`, `vendor`, `verify`](#packages) | manage the packages you use |
| [`ista lsp`](#lsp) | serves your editor |

In a project that has the npm package, write `npx` before each: `npx ista check`. A command works anywhere inside a package, because it looks for `package.ista` in the folder you are in and those above it. `ista help build` lists the options of one command, and `ista --version` prints the version.

Every command tells by its exit code how it went, so each fits a CI script as it is:

| Exit code | Means |
| --- | --- |
| 0 | all is well |
| 1 | it found problems, in your code or your packages |
| 2 | it couldn't start, for instance because a file isn't there or it doesn't know an option |

## init

```sh
ista init
```

Writes a `package.ista`, the file that describes a package, and changes nothing else. The package is named after your Git remote `origin`. Without one, it gets a placeholder name for you to change.

If there is a `package.ista` already, the command refuses and ends with 2. A folder inside another package becomes a package of its own, and a warning says so.

## check

```sh
ista check
ista check orders.ista
```

Reports every problem in all `.ista` files of the package, or in the files you name and what they import. In the packages you use, it checks only the code that your package uses. Nothing runs. Warnings alone still end with 0. [Reading compiler errors](/tools/compiler-errors/) explains what it prints.

## fmt

```sh
ista fmt
ista fmt orders.ista
ista fmt --check
```

Rewrites all files of the package, or those you name, in the one standard format. It has no settings. A file with syntax errors is reported and left as it is.

`--check` changes nothing. It lists the files that would change and ends with 1 if there are any.

To keep one file as you laid it out, write `# disable-ista-formatter` in the comment at its top.

## test

```sh
ista test
ista test orders.test.ista billing
ista test --filter "two weeks"
```

Runs the tests in files that end in `.test.ista`: all of the package, or those in the files and folders you name.

| Option | Does |
| --- | --- |
| `--filter <text>` | runs only the tests whose full title holds this text |
| `--timeout <ms>` | how long one test may take, in milliseconds. 5000 without it |

An error in a test file, or in code it uses, stops all tests. If no test was found, the command ends with 1, so a wrong path doesn't pass for success. [Tests](/reference/testing/) explains how to write them and what the output shows.

## run

```sh
ista run
ista run reindex
ista run tools/reindex.ista
ista run reindex -- lamps chairs
ista run --store saved --host host.mjs
```

Runs a program's `live async fn main()` and prints what it gives, as JSON. Without a name it runs the program `main`, which is `main.ista` unless `package.ista` says otherwise. A name is one from `programs` in [`package.ista`](/reference/packages/). Anything with a `/` in it, or with `.ista` at its end, is a file.

What follows `--` is given to a [`main` that takes arguments](/reference/programs/#main-starts-a-program). The `extern` functions come from the files that `package.ista` lists as the program's [`hosts`](/reference/programs/#several-programs-in-one-package).

| Option | Does |
| --- | --- |
| `--store <dir>` | keeps instances in this folder, so the next run carries on with them. Without it, they end with the process |
| `--host <module>` | takes the `extern` functions from this JavaScript module, in place of the program's `hosts`. Its default export is an object of functions, each under its [key](/reference/externs/) |

The outcome goes to the standard output, and nothing else does. What the program logs goes to the error stream, one line of JSON each, and so do warnings and panics.

The command ends with 1 in these cases:

- The code that `main` uses has errors, or there is no `main`.
- `main` panics.
- An instance panics and nothing was waiting for its end.
- `main` waits for something that can't come any more, because no timer and no promise of your host is left. The message says where the instances wait.

With `--store`, the run also prints its own name to the error stream. It is what `runtime.id()` gives in `main`. The store keeps each program beside its instances, so a saved instance goes on with [the build it started with](/concepts/versions/), also after you changed the code.

`ista run` is meant for development. In production your own application runs the program: see [Write a host in Node.js](/how-to/node-host/).

## build

```sh
ista build --out app.mjs
ista build orders.ista --out orders.mjs --interface orders.json
ista build --out app.mjs --start render --start save --release
```

Compiles a program to one JavaScript module, for [a host in Node.js](/how-to/node-host/) or [a page in the browser](/how-to/browser/). It takes a program's name or a file, as `run` does. No `main` is needed, because a host starts functions by their keys.

`run` and `build` check only the code that the program uses. A mistake elsewhere doesn't stop them, so run `ista check` too: it checks every file of your package.

| Option | Does |
| --- | --- |
| `--out <file>` | the module to write. This option is required, and the file's folder must exist |
| `--start <function>` | keeps only this function for the host to start, and what it uses. Repeat it for more. Without it, every function a host can start is kept |
| `--release` | leaves out names and places in the code. The module is smaller, but a panic's trace is empty. It refuses a program that still has a [`todo()`](/reference/own-messages/) |
| `--interface <file>` | also writes what the program offers and asks for, as JSON |
| `--const <name>` | also writes the value of this constant to the interface, so it needs `--interface`. It is a constant at the top level of a file. Repeat it for more |
| `--constant-fuel <units>` | how much work a constant at the top level of a file may spend on calling a function, since that happens while the program is compiled. 50,000,000 without it |

`run`, `check`, `test` and `lsp` take `--constant-fuel` too, since they work out the same constants.

`--start` names a function in one of these ways:

| Written | Names |
| --- | --- |
| `--start render` | a function, and all [overloads](/reference/overloads/) of that name |
| `--start Order.parse` | a function that belongs to a type |
| `--start 'wrap<Int>'` | a generic function, which needs its types |
| `--start '/pkg/orders.place(/pkg/orders.Order)'` | one function by its key |

The quotes keep your shell from reading `<` and `(` itself. A function whose key your code asks for with [`runtime.keyOf`](/std/runtime/) is kept as well.

## What a build's interface holds

The interface describes a program to its host, so the host needs no list of its own. The file is a JSON object, and `body` in it has these parts:

| Part | Holds | A host reads it to |
| --- | --- | --- |
| `starts` | the functions a host may start, each with its key and the JSON Schema of its parameters and its result | know what to call, and check what it passes |
| `externs` | the functions the host must provide, described in the same way | see that none is missing |
| `types` | every struct and enum that those mention | know the fields of a value |
| `packages` | the packages in the program, with their versions and where each one's links lead | record what is in a build, and [use a package's own JavaScript](/tools/runtime-api/#functions-of-a-package) |
| `constants` | the constants you named with `--const`. A function in one is written as its key | take settings or a list of functions from the program |

[Annotations](/reference/annotations/) stand beside what they are written on, so a host can read your own.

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
| `add <path> <url>` | links a package at this path and downloads it. After `#` stands a tag, a branch or a commit. Without it you get the newest release, or the default branch where there is no release |
| `remove <path>` | drops the link, and every downloaded package that nothing needs any more |
| `update [path]` | looks again at what each tag or branch means now, for one package or all |
| `vendor` | makes the folder `vendor/` and `package-lock.ista` match `package.ista`, after you edited it by hand |
| `verify` | checks that nothing in `vendor/` was changed |

They use the `git` on your machine. [Packages](/reference/packages/) explains the files, and [Share code between packages](/how-to/share-code/) shows the commands in use.

## lsp

`ista lsp` serves an editor over standard input and output. You don't start it yourself, your editor does: see [Editors](/tools/editors/).

## In CI

These four check a package, in this order:

```sh
npx ista verify
npx ista fmt --check
npx ista check
npx ista test
```

`verify` is only for a package that uses others.
