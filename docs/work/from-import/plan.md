# from-import

Python-order imports so completion knows the module before the names (spec: design.md).

**Process:** one phase, forked, reviewer + qa; its review sees the whole merged diff, so the merge review is skipped. The plan review showed the completion depends on the grammar too closely to split, and P2 would have been one new candidate. Inside the phase the commits go structural first: (1) parser reads both orders into one node, printer writes only the new order, quick fixes print through the formatter; (2) `ista fmt` rewrites the corpus, a throwaway, uncommitted script rewrites TS-embedded `.ista`; (3) old order dropped (plain syntax error, no migration diagnostic), old-order machinery deleted, completion adapted, `*` / `* as` added.

## P1 · from … import
Everything in design.md.

Acceptance:
- Compiling the whole corpus (every `.ista`, TS-embedded `.ista` included) parses with no syntax errors; fmt-corpus sweep green; `rg "\) from '|(import|export) [^'\"]* from '"` over TS test strings: zero hits.
- `import a from 'p'` / `export a from 'p'` is a plain syntax error; no code recognizes the old order.
- Formatter round-trips every form in design.md § Syntax; `T.from` and a field named `from` still parse.
- Completion at `from '/std/json' import |` lists `json`'s public exports less those already imported from it, plus `* as`; at `export |`, plus `*`; inside `from '|`, module paths; unresolvable path → empty.
- No import text built outside `formatter/imports.ts`; the old-order code named in design.md is gone.
- Full verify green.
