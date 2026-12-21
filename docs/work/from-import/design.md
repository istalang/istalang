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
One shape across: spec (`docs/spec/`, cheat sheet, §2.2's list of where `from` is a keyword), parser, formatter, every `.ista` file, every `.ista` text embedded in TS tests, quick fixes that insert imports, VS Code grammar, docs/reuse and examples.
- **One printer.** `formatter/imports.ts` is the only home of how an import/re-export is spelled; quick fixes (`quick-fixes/import-edits.ts`) build imports through it, no hand-built import text.
- **No old-order machinery.** Lookahead and recovery that existed only because the path came last (parser's `exportedName` lookahead for `from` + string; completion's `awaitsFrom`, `endsNames`, `namePrefixes`, `word('from')`, `startsName` import/export cases, placeholder's `lineOpensWith(cursor, 'import')`) is deleted, not adapted.

## Completion
The existing import completion (`completion/places/imports/`) is kept and adapted to the new order, not rewritten beside it.
- Inside `from '|`: module paths, as `module-paths.ts` offers today.
- After `from 'p' import |` or inside its parenthesized list: `p`'s public exports less those the file already imports from `p` (today's rule, unchanged), plus `* as`. After `from 'p' export |`: same exports plus `*`. Unresolvable path → no items.
