---
description: final shape of the `from 'path' import …` / `from 'path' export …` syntax and its completion — read before working on imports, re-exports or import completion
status: active
applies_to: istalang
last_verified: 2026-12-21
last_updated: 2026-12-21
tags: [syntax, imports, completion]
---
# from … import

## Syntax
- Import: `from 'path' import a, b as c, * as m`; parenthesized list `from 'path' import ( … )` as a §2.1 list, multiline allowed. Item forms and binding rules unchanged.
- Re-export: `from 'path' export a, b as c, *`; parenthesized list likewise. Semantics unchanged.
- `from` is a keyword only at the head of a top-level statement, followed by a path; elsewhere an ordinary name (`T.from`, a field `from`).
- The old order `import … from 'p'` / `export … from 'p'` is no longer grammar; the parser recognizes it only to report one diagnostic: write it as `from 'p' import …` (resp. `export`).

## Everything that writes or reads imports
One shape across: spec (`docs/spec/`, cheat sheet), scanner/parser, syntax tree, formatter, every `.ista` file, every `.ista` text embedded in TS tests, quick fixes and code actions that insert imports, VS Code grammar, docs/reuse and examples.

## Completion
- Inside `from '|`: module paths (std, package, relative), as today for import paths if present.
- After `from 'p' import |` or inside its parenthesized list (and `export`): exactly the public exports of `p`, plus `*`; names already listed excluded. Unresolvable path → no items.
