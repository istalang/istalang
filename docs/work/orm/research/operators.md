---
description: what `==`, `or` and `it.age = 31` over SQL expressions need of the compiler, from a spike on main at 0e09d76b74; read before designing the ORM's conditions or extending operator overloading
status: active
last_updated: 2026-12-24
tags: [research, orm, operators]
---

# Operators over SQL expressions

Spike: `operator-spike/compiler.patch` (throwaway, against `0e09d76b74`), `lib.ista.txt` the ORM side,
`use.test.ista.txt` the uses, `bad.ista.txt` the mistakes, `right.test.ista.txt` and `badright.ista.txt` the column on the right.
SQL text was read; no database ran.

## No compiler change
- `expr { … }` and `expr fn(a, b): …` are one function:
  `fn expr<...A, B>(esc body: inert fn(...A) -> B) -> inert fn(...A) -> B: body`. It only returns its
  lambda, so `where: fn u: u.id == 3` works too.
- `it.age` is a keyed `op_index`, typed per column.
- `expr` must name the context its callback reads, `using{ depth: Int }`, on its parameter and its result.
  Without it nothing is reported, and a nested query's alias is its outer one's: `t0.id = t0.bossId`
  (`context.test.ista.txt`). So it can't be a std function for every library.
- `where` giving `Expr<Bool> | Bool` takes `expr { true }` and `expr { admin }`.
- A pack takes no `&` parameter, so `expr` can't hand over a `&Patch<R>`: 5001, 5645.

## What the spike added
- A struct type may declare `op_equal`, `op_notEqual`, `op_less`, `op_lessOrEqual`, `op_greater`,
  `op_greaterOrEqual`, `op_and`, `op_or`, `op_not`, giving any type. An operator calls one where its
  left operand's type is taken as the function's `self`; every other type keeps today's meaning.
- Where only the right operand's type declares it, the call is flipped, as Python reflects its
  comparisons: `3 == c` is `c == 3`, `18 < c` is `c > 18`, `flag or c` is `c or flag`. Operands are
  still computed left to right. So `18 < c < 65` works, being two comparisons joined by `and`.
- `x in c` gives what `includes` gives, where that is a struct.
- `x.k = v`, where `x` has no field `k`, calls a keyed `op_setIndex(x, "k", v)`, `x` by value. The
  writes are recorded in a shared struct `x` holds; an update built in a constant works.

## Results
- The four statements of the human's sketch check, and give the expected SQL text.
- Mistakes found where written: a value or column of another type, an unknown column, `none` for a
  required column, `or` with a non-condition, a write of another type or to an unknown column, and an
  SQL condition given to an `if`.
- `vitest run test/conformance src/compiler`: 316 files, 18378 tests pass. Rest of the suite not run.

## Not covered by the spike
- `not in`, `it.visits += 1`.
- A generic function's `==` over a `T` stays structural, whatever `T` declares.

## Rejected for the column on the right
- **Mirrored overloads,** `(value: T, self: Expr<T>)` beside `(self: Expr<T>, value: T)`: they clash (5105).
- **One signature,** `(a: T | Expr<T>, b: T | Expr<T>)`: `T` isn't inferred for two columns (5100).

## Operators overloaded only inside a lambda (not tried)
It would also redefine `Int`'s `==` there, so ordinary code in the lambda changes meaning:
`it.id in ids.filter(fn x: x > 1)` would get SQL where `filter` needs a `Bool`, and `min > 5` would be
sent to the database rather than computed. Moving such code to a function would change it again.

## Without rules on who may declare one (tried)
- An `op_equal` for another module's type changes `==` in the files importing it, unreported.
- A type with no `op_equal` is compared by its fields, unreported.
- Two conditions on two lines keep the last, unreported.
