# from-import

Python-order imports so completion knows the module before the names (spec: design.md).

**Process:** two sequential phases (P2 needs P1's grammar), each forked with reviewer + qa; merge review at the end. Structural (P1) kept apart from behavioural (P2).

## P1 · from … import syntax
Swap imports and re-exports to `from 'p' import|export …` everywhere (design.md § Syntax, § Everything that writes or reads imports): spec, scanner/parser, formatter, codemod over all `.ista` and TS-embedded `.ista`, import-writing quick fixes, VS Code grammar, docs. Old order removed; one migration diagnostic.

Acceptance:
- `rg "^\s*(import|export) .* from '" -g '*.ista'` and the same over TS test strings: zero hits.
- Parsing `import a from 'p'` / `export a from 'p'` gives exactly the migration diagnostic.
- Formatter round-trips every form in design.md § Syntax; `T.from` and a field named `from` still parse.
- Full verify green (behaviour unchanged).

## P2 · Import completion
design.md § Completion.

Acceptance:
- Completion at `from '/std/json' import |` lists exactly `json`'s public exports plus `*`; inside `( … )` the same minus names already listed; same for `export`.
- Completion inside `from '|` lists module paths.
- Unresolvable path → empty list, no error.
