---
description: what a compile-time SQL template (macros) costs in the compiler, from a working spike; read before planning macros or the ORM's query language
owner: orm
status: active
applies_to: compiler, examples/orm
last_verified: 2026-12-24
last_updated: 2026-12-24
tags: [orm, macros, research]
---

# Macros: compiler cost

Spike on main at e3eeedcbfa, sources in `macro-spike/`. Throwaway: it skips the points under "Missing".

## Rule tried

A tag whose function returns `Code` runs while the body is checked. The `Code` it gives is checked in the
template's place. `Code` is a plain Ista enum: name, field, call, lambda, struct, literals, and a hole for `${x}`.

    sql`select id, u.name as who from users as u where u.age > ${than}`
    # checked as
    query(columns: fn(u): struct{id: u.id, who: u.name}, from: users, where: fn(u): gt(u.age, than))

## Already there

- Running Ista functions while checking: the constants' evaluator, with fuel and refusal of clock, random, host.
- Checking syntax as other code: desugaring. Lowering, runtime and codegen needed no change.
- Late binding: `visibleAt` (names at the site), `topLevelNamed` (names of the macro's module), `bound`.

## Seen

- A query with a filter and `${than}` ran end to end (it returns its SQL; no database).
- Wrong column, table and `${x}` type are reported at the word; a wrong literal and a grammar error at the whole template.
- 36-46 ms per template after the first: about 16 ms lowering, 21 ms compiling and running, since the text is part of the
  compiled program. Lowering the macro once and passing the text as data should remove most; not measured.
- `query sql`...`` is a syntax error today, so the grammar is free.

## Missing

1. A macro compiled once per program, its texts passed as data; edits in the editor rerun only what changed.
2. Positions through escapes and stripped indentation (the spike's are right on one line only); errors a macro reports at a position.
3. Durable keys for lambdas a macro makes (the spike's counter is not stable across builds).
4. `Code` in std, for every expression form wanted; recursion and `Code` arguments (`query sql`...``: the AST passed on).
5. Editor: hover, go to definition, rename, completion inside the text. Used names counted as used.
6. Spec, diagnostics, formatter, tests.

## Limits

- A macro sees no types. `select name from users join teams` can't say whose `name` it is, so with several tables columns
  are qualified. `select *` should work by leaving the columns out; not tried.
- What `query` gives must be `Code` for the row type to be known; a function handling the AST at run time can't type its rows.

## Side finding

Main since took two of design.md §8's fixes: a key of a key set (e2d2f06d89) and `make().typed<Int>()` (cb0bef2a8e).

## Second spike: the tag apart from `eval`

`macro-spike/` holds this version. `sql` gives a `Syntax<Select>`; ``ask sql`…` `` is parsed as the short form, and
`ask`'s body is one `eval(...)`. Same results as the first: the query ran, and the same seven mistakes were reported.

- The call is computed as an unnamed top-level constant, reusing all of constants' machinery.
- The lambda's durable key asked for the body still being checked, a cycle; the spike gives it a counter.
- `${than}` reached the tag as its position, an `Int`; `Code` isn't built for it.
- Only one template a call, and no colours yet.
