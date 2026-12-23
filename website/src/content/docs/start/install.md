---
title: Install
description: Istalang is one npm package. It brings the compiler, the test runner, the formatter and the language server.
references:
  - package.json
  - website/src/content/docs/tools/cli.md
  - website/src/content/docs/tools/editors.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
---

You need Node.js 22.18 or later. Add the package to a project:

```sh
npm i -D istalang
```

Its command is `ista`. In a folder of its own, start a package:

```sh
mkdir hello && cd hello
npx ista init
```

`ista init` writes the package's manifest, `package.ista`. That is all a package needs.

## Check that it works

Put a program in `main.ista`:

```ista title="main.ista"
live async fn main() -> String: "It works."
```

Then run it:

```sh
npx ista run
```

It prints the program's outcome, `"It works."`.

## Everyday commands

| Command | What it does |
| --- | --- |
| `ista check` | Reports every problem in your code, without running it |
| `ista fmt` | Writes your files in the one standard format |
| `ista test` | Runs the tests in your `*.test.ista` files |
| `ista run` | Runs `main` and prints its outcome |

## Set up your editor

`ista lsp` is a language server, so any editor that speaks the Language Server Protocol can show errors, types and completions. [Editors](/tools/editors/) shows how to connect it.

## Next

- [Quickstart](/start/quickstart/): a program that waits, is killed, and carries on.
- [Set up your coding agent](/start/coding-agents/), if one writes code with you.
