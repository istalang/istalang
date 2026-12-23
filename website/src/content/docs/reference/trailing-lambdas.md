---
title: Trailing lambdas
description: A function's last argument, when it is a function, can stand after the call, as a block, a short lambda, or a single call to make later.
references:
  - docs/spec/06-functions/05-trailing-lambdas.md
  - docs/spec/06-functions/04-function-types-and-closures.md
  - docs/spec/06-functions/02-methods-and-static-functions.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
next:
  - reference/closures
  - reference/indented-values
---

```ista
struct Order { id: String, total: Int }

fn summary(orders: Array<Order>) -> String:
  const large = orders.filter { it.total > 100 }
  const sum = large.reduce(0) fn(total, order): total + order.total
  `${large.length()} large orders, ${sum} in all`
```

## Three forms

| Form | Is short for |
| --- | --- |
| `xs.map { it * 2 }` | `xs.map(fn(x): x * 2)` |
| `xs.reduce(0) fn(a, b): a + b` | `xs.reduce(0, fn(a, b): a + b)` |
| `spawn ship(order)` | `spawn { ship(order) }` |

The last argument must be a function, and only the last. Other arguments go in parentheses as usual, by name if they come after defaults: `retry(times: 5) { save(order) }`.

## Blocks

A block takes no parameter list. When the function passes it exactly one value, that value is `it`. When it passes none or several, there is no `it`: use `fn(a, b): …`.

- **`return` isn't allowed inside.** The last expression is the block's value.
- **`?` leaves the block,** not your function.
- **`await` makes the block async.** `break` and `continue` can't leave it.
- **`it` can't hide another `it`,** or a variable of that name. Give the inner one a name:

```ista
fn doubled(rows: Array<Array<Int>>) -> Array<Array<Int>>:
  rows.map { it.map(fn x: x * 2) }
```

A block sees the variables around it, and can change a `let`, as any [closure](/reference/closures/#what-it-captures) can.

## A single call, later

`spawn ship(order)` hands over the call itself. `ship` doesn't run now: `spawn` runs it, in a new instance.

```ista
ista async fn handle(order: String):
  const cleanup = onExit log.info("done with " + order)
  await runtime.delegate charge(order)
  spawn ship(order)
```

`spawn`, `onExit`, `runtime.delegate` and `runtime.run` are ordinary functions used this way.

Nothing inside such a call may run early, so it can't contain another call, an `await` or a `?`. The compiler asks for braces, which make it plain that everything waits:

```ista error 2140
ista fn handle(id: String):
  spawn ship(id.trim())
```

Write `spawn { ship(id.trim()) }`, or work it out first: `const clean = id.trim()`.

## Reading it right

- `{` after a value or a camelCase name passes a block. After a PascalCase name it builds a struct: `Point{x: 1}`.
- A condition still ends with `:`, as in `if xs.some { it > 0 }: …`. Writing `if ready { … }` is an error that says so.
- `await retry save(x)` awaits what `retry` gives.
- `Panel{title: "Hi"} { … }` calls the struct, if it is [callable](/reference/methods/#calling-a-struct).
- With overloads, the other arguments choose first. If what is left takes different numbers of parameters, write `fn(…)`.
