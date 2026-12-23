---
title: Install
description: Ista is one npm package with the compiler, the test runner, the formatter and the editor support. This page covers installing it and running a first program.
references:
  - package.json
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - src/cli
next:
  - start/coding-agents
  - tools/editors
---

Everything you need comes with one npm package, `ista`. There is no server to set up and no account to make.

## Add the package

You need Node.js 22.18 or later. Make a folder and install the package in it:

```sh
mkdir hello && cd hello
npm i -D ista
npx ista --help
```

The last command shows that it is there: it prints the list of commands that `ista` has.

## Start a project

In the same folder, run:

```sh
npx ista init
```

It writes `package.ista`, the package's manifest: a short file with the package's name, its version and the version of Ista it needs. A folder with this file is an Ista package.

Next to it, make a file `main.ista` with one line:

```ista title="main.ista"
live async fn main() -> String: "It works."
```

`main` is where a program starts, and what it returns is the program's outcome. The words `live async` say that it runs in this process and may wait for something. Run it:

```sh
npx ista run
```

It prints `"It works."`.

While you write, `npx ista check` reports every problem in the package without running anything. [The ista command](/tools/cli/) lists all the others.

## Connect your editor

There is an extension for VS Code, and `ista lsp` is a language server for any other editor that supports one. [Editors](/tools/editors/) shows how to set up both, so that you see errors and types as you type.
