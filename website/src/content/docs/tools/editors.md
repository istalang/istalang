---
title: Editors
description: ista lsp is a language server, so any editor that speaks the Language Server Protocol can use it. For VS Code there is an extension.
references:
  - src/editor/lsp/server.ts
  - src/cli/commands/lsp.ts
  - .vscode/extensions/ista/package.json
  - src/editor/vscode-client/server-command.ts
  - src/editor/vscode-client/extension.ts
---

With the language server your editor shows errors as you type, completes names, shows a function's types and docs, goes to a definition, finds uses, renames, formats, and offers fixes for some errors.

## VS Code

The extension isn't in the marketplace yet. Install it from the source:

```sh
git clone https://github.com/istalang/istalang
cd istalang
npm install
npm run build
```

In VS Code, run **Developer: Install Extension from Location…** from the command palette, and choose the folder `.vscode/extensions/ista` in what you cloned.

It uses the `ista` of your project, from `node_modules`, so errors match the version you build with. Without one, it takes `ista` from your `PATH`. The setting `ista.server.path` names another.

In a folder you haven't marked as trusted, you get colors but no server, since starting it would run the project's own code.

## Neovim

Version 0.11 or later. In your `init.lua`:

```lua
vim.filetype.add({ extension = { ista = 'ista' } })

vim.lsp.config('ista', {
  cmd = { 'npx', 'ista', 'lsp', '--stdio' },
  filetypes = { 'ista' },
  root_markers = { 'package.ista' },
})
vim.lsp.enable('ista')
```

## Helix

In `languages.toml`:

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

Start `npx ista lsp --stdio` in the project's folder, for files that end in `.ista`. The server speaks over standard input and output.

It answers these requests:

| Request | |
| --- | --- |
| diagnostics | errors and warnings, sent as you type |
| completion, signature help, hover | |
| definition, references, rename | |
| document symbols, folding ranges | |
| semantic tokens | colors from the compiler itself. An editor without a grammar for Istalang needs no other |
| inlay hints | the types you left out |
| formatting, code actions | the format of `ista fmt`, and quick fixes |

A file belongs to the nearest `package.ista` above it, so one server can serve a folder with several packages.

## When it doesn't work

- **No errors at all?** Run `npx ista check` in a terminal. If that works, the editor doesn't start the server: look at its log for the command it ran.
- **"No module is named …"** in every file: the editor opened a folder outside the package. Open the one with `package.ista`, or one above it.

## See also

- [Set up your coding agent](/start/coding-agents/).
