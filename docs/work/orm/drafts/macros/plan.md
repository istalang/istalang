---
description: plan of the orm task — embedded languages in the compiler first, the ORM after; read before building or examining a phase
status: draft
applies_to: compiler, editor, examples/orm
last_updated: 2026-12-24
tags: [plan, orm, macros]
---

# orm

> **Draft, not planned.** The ORM records operators instead ([../../design.md](../../design.md)): less in the language, and typed by
> ordinary functions. Its review found what this still lacks: [research/reviews/macros-plan.md](../../research/reviews/macros-plan.md).

A typed ORM whose queries are SQL in the program. That needs a compiler feature first: P1 and P2 build it,
as designed in [design.md](design.md).

The ORM's own phases come after. [the ORM's design](../../design.md) describes them with queries written as named
arguments and is on hold: it is rewritten around `sql` once P1 is merged, with the first review's findings,
and approved again.

## Process

Two phases, one after the other: P2 reads what P1 records. A cold review and QA for each: P1 changes the
language, P2 what every editor shows. A merge review of both, then `herd task release`, so the feature reaches
main before the ORM is built. The plan is reviewed first.

## P1 · Embedded languages

`design.md` §1–8 but the editor: `/std/syntax`, tags giving a `Syntax`, `eval`, the short form, the spec.

- **Acceptance:**
  - a small SQL written only in Ista, in the tests, runs from `` query sql`…` `` to its rows' type, `${value}` included;
  - each is an error at the exact words, on the third line of an indented template too, and after an escape: an unknown
    column, an unknown table, a value of the wrong type, a `Problem`, a wrong `${value}`;
  - a caller's own `gt` or `query` never changes what a library's code means, and a library's names never reach the
    caller;
  - each misuse has its own error: `eval` not a whole body, an argument unknown at build time, code that never
    ends, a clock read while building;
  - a workflow suspended inside a generated lambda resumes after a rebuild with an unrelated edit above it;
  - 200 templates of one macro add under 2 ms each to a check (the spike takes about 40);
  - an edit to one template in an open module runs that one again and no other.

## P2 · Embedded languages in the editor

- **Acceptance**, on the same test SQL, through `ista lsp`:
  - marks colour a template; one with a syntax error keeps the colours it has; a `Mark` out of the text is ignored;
  - no change under `.vscode/`;
  - on a table or a column inside the template, hover, go to definition, find references and rename work as on the same
    name outside it;
  - an import used only inside a template isn't reported unused;
  - completion after `u.` inside a template offers the columns.

## Risks

- **2 ms** is a target, not a measurement: P1 tries it first and reports if it can't be met.
- **Completion in a broken template** depends on what the library's parser gives of it. P2 may bring it back as its own
  question.
