---
description: design of embedded languages (tags giving a Syntax, eval), the compiler feature the ORM waits for; read before building or examining P1 or P2
status: draft
applies_to: compiler, editor, std
last_updated: 2026-12-24
tags: [design, macros, orm]
---

# Embedded languages

> **Draft, not planned.** The ORM records operators instead ([../../design.md](../../design.md)): less in the language, and typed by
> ordinary functions. Its review found what this still lacks: [research/reviews/macros-plan.md](../../research/reviews/macros-plan.md).

A library can give a language of its own to a tagged template: parsed and checked as the program is,
coloured in every editor, with no plugin to edit. SQL is the first user; the compiler knows nothing of it.

```ista
query sql`select id, name from users as u where u.age > ${than}`
```

## 1. Two steps

```ista
from '/std/syntax' import Code, eval, Syntax

fn sql(parts: Array<String>, ...values: Array<Code>) -> Syntax<Select>: ...   # text to tree
fn query(ast: fn() -> Syntax<Select>): eval(toCode(ast()))                    # tree to code
```

- `sql` only parses. Its result is enough for colours and syntax errors, wherever the template stands.
- `query` gives the tree its meaning. Another function can give it another (`explain sql`…``).

## 2. `/std/syntax`

```ista
struct Span { part: Int, start: Int, end: Int }    # code points of one of the template's texts
struct Mark { at: Span, kind: TokenKind }          # one coloured token
struct Problem { at: Span, message: String }
struct Syntax<T> { tree: T, marks: Array<Mark> = [], problems: Array<Problem> = [] }

enum TokenKind { Keyword, Type, Function, Variable, Property, Text, Number, Comment, Operator }
enum Code: ...                                     # an expression: §4
fn eval(code: Code) -> ...
```

`Syntax` is what the compiler and the editor know. `T` is the library's own tree, so `query` matches on
typed cases (`case Binary(op, left, right)`) rather than on node names in strings.

## 3. A tag giving a `Syntax`

- It runs at build time, always: its texts are known there.
- Each `${value}` is passed as its `Code`: a place for the expression, which nothing computes yet.
- Each `Problem` is a compile error at its place in the template. A tag reports instead of panicking, so a
  half-written template keeps its colours.
- Its marks colour the template in every editor that `ista lsp` serves.

## 4. `eval`

- **Where:** the whole body of a function, which declares no result type. Anywhere else is an error.
- **What a call of it means:** the build computes the code with the call's arguments, as a top-level constant's
  call is computed (§5.1 of the spec: fuel; no clock, random or host), then checks that code in the call's place. The
  call's type is the code's, so rows, columns and `${than}` are checked by the ordinary rules.
- **Arguments** are known at build time, as a constant's are. A lambda is, if it captures nothing; a tag's
  `${value}` inside it isn't a capture, as it is passed as code.
- **Not run** where the tree has problems: they are the errors.
- **Names.** `Code` has two: `Name`, written in the template, means what it means where the template stands and
  carries its span; `Own`, written by the library, means what it means in the module of the `eval` function,
  whatever the caller has by that name. A lambda's parameter is seen only inside that lambda.
- **Errors** in a part with a span are shown there, else at the whole call.
- Code may hold calls of other `eval` functions; a chain that doesn't end is an error naming it.

## 5. Short form

`` query sql`…` `` is `` query { sql`…` } ``: a tagged template is a call, so §6.5's short form takes one.

## 6. Cost

- The build compiles a macro once and passes each call's texts to it as data.
- An edit runs again only the calls whose texts changed.

## 7. Limits

- A macro sees no types. With several tables, columns are written `u.name`.
- An `eval` function has one overload and no type parameters.

## 8. How it is built

- A call of an `eval` function is computed as a constant of its own, apart from the body it stands in, which is still
  being checked; its code is kept as that call's core tree, which flow, lowering and tools read as a sugar's.
- Generated lambdas take durable keys from the written call and their order in its code, so a saved run survives a
  rebuild as it does with a written lambda.
- Proven by a spike: [research/macros.md](../../research/macros.md).
