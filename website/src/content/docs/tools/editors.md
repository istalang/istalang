---
title: Editors
description: How an editor shows the errors, types and docs of Ista code while you type. There is an extension for VS Code, and a language server for any other editor.
references:
  - src/editor/lsp/server.ts
  - src/cli/commands/lsp.ts
  - .vscode/extensions/ista/package.json
  - src/editor/vscode-client/server-command.ts
  - src/editor/vscode-client/extension.ts
  - src/editor
next:
  - tools/cli
  - start/coding-agents
  - tools/compiler-errors
---

`ista lsp` is a language server, a program that an editor asks about your code. With it your editor shows errors as you type, completes names, shows a function's types and docs, goes to a definition, finds uses, renames, formats, and offers a fix for some errors.

## VS Code

The extension isn't in the marketplace yet, so it is installed from the source:

```sh
git clone https://github.com/istalang/ista
cd ista
npm install
npm run build
```

Then run **Developer: Install Extension from Location…** from VS Code's command palette, and choose the folder `.vscode/extensions/ista` in what you cloned.

- **Which `ista` it uses:** the one in your project's `node_modules`, so the errors are those of the version you build with. Without one, it takes `ista` from your `PATH`. The setting `ista.server.path` names another, and takes effect when the window is reloaded.
- **In a folder you haven't marked as trusted,** you get colors only. Starting the server would run the project's own code.

## Neovim

Neovim 0.11 or later needs no plugin. This goes in your `init.lua`:

```lua
vim.filetype.add({ extension = { ista = 'ista' } })

vim.lsp.config('ista', {
  cmd = { 'npx', 'ista', 'lsp', '--stdio' },
  filetypes = { 'ista' },
  root_markers = { 'package.ista' },
})
vim.lsp.enable('ista')
```

`root_markers` tells Neovim that a project is the folder with `package.ista`.

## Helix

This goes in `languages.toml`:

```toml
[[language]]
name = "ista"
scope = "source.ista"
file-types = ["ista"]
roots = ["package.ista"]
comment-token = "#"
indent = { tab-width = 2, unit = "  " }
language-servers = ["ista"]

[language-server.ista]
command = "npx"
args = ["ista", "lsp", "--stdio"]
```

## Any other editor

An editor that speaks the Language Server Protocol needs two things: the command `npx ista lsp --stdio`, started in the project's folder, and the ending `.ista` of the files it is for. The server speaks over standard input and output.

It answers these requests:

| Request | Gives |
| --- | --- |
| diagnostics | errors and warnings, sent as you type |
| completion | names that fit where you type |
| signature help | the parameters of the call you are writing |
| hover | the type and the docs of a name |
| definition, references, rename | where a name comes from, where it is used, and a new name everywhere |
| document symbols, folding ranges | the outline of a file, and the parts you can fold |
| semantic tokens | colors from the compiler itself, so an editor without a grammar for Ista needs no other |
| inlay hints | the types you left out |
| formatting | the format of `ista fmt` |
| code actions | quick fixes, such as writing a missing `esc` or `clone` |

A file belongs to the nearest `package.ista` above it, so one server can serve a folder with several packages.

## When nothing shows

- **No errors, no colors from the server, nothing on hover:** run `npx ista check` in a terminal. If that works, the editor didn't start the server. Its log shows the command it tried.
- **"No module is named …" in every file:** the editor opened a folder outside the package. Open the one with `package.ista`, or one above it.
