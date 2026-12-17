---
description: why B100 (`a->x`) and B101 (`a is A{x}`) in a field default still report 5112 after p1b's B99 fix, and the seam their fix needs — read before planning or building them
status: active
last_updated: 2026-12-17
---
# B100, B101: a default reading one field of its own struct through `->` or a pattern

Found by p1b (2026-12-17), on the base where B99 is fixed. Deferred out of p1b to wave 2 as one item
by the lead (2026-12-17), who moves them in `items.md`.

## What p1b changed (B99)
A parameter typed by its default (no written type) is typed alone: `Parameters.#defaulted`, one
entry per parameter, checks its default after the parameters before it, each typed alone too
(`constructs/declarations/functions/parameters.ts`). The layout reads a defaulted field's type
through `CheckerContext.defaultedTypeOf`, never the whole `parametersOf`. So `f = fn(a: A) -> Int:
a.x` reads `x`'s type only (`fieldNamed` was already per field). Repros:
`research/repros/b99`, `b100`, `b101`.

## Why B100 still cycles
`x->f` is `(*x).f` (`constructs/expressions/access/dereference.ts`): the link `x->` is checked as a
dereference whose type is the anonymous struct of ALL the value's fields (`Layouts.sharedValueOf`,
built from `#fields`, every field typed). Typing `f` while its default reads `a->x` types `f`
again: the cycle. The dereference node's recorded type is read by lowering, lifetimes and
narrowing, so typing only `x` changes that contract.

## Why B101 still cycles
A struct pattern takes its fields from `fieldsOf` (every field typed): taking
(`constructs/patterns/walk/taking/taking.ts`, `element-parts.ts`, `walk/kinds/struct-fields.ts`)
and exhaustiveness shapes (`constructs/patterns/exhaustiveness/shapes.ts`). `a is A{x}` thus types
`f` while `f`'s default is being typed.

## The seam both need
"One field of a layout, typed without the rest": names and positions come from the declaration
(no types needed, `namedFieldsOf`); a field's type from the per-field entry (`Layouts.#typed`, as
`fieldNamed` reads it). B100: `x->f` reads `f` behind the handle through it, and the dereference's
whole type is computed only where `*x` is read whole. B101: a struct pattern types only the fields
it names (positions from names), and exhaustiveness asks a field's type only where it splits on it.
