---
title: Function types and closures
description: Functions are values. Pass one by name, or write one in place, where it can use the variables around it.
references:
  - docs/spec/06-functions/04-function-types-and-closures.md
  - docs/spec/06-functions/01-function-declarations.md
  - docs/spec/07-variables-and-references/04-sendable-and-inert-types.md
  - docs/spec/09-marks/02-mark-parameters.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
next:
  - reference/trailing-lambdas
  - reference/marks
  - reference/functions
---

```ista
fn twice(f: fn(Int) -> Int, x: Int) -> Int: f(f(x))

fn double(x: Int) -> Int: x * 2

fn counter(start: Int) -> fn() -> Int:
  let count = start
  fn next() -> Int:
    count += 1                           # changes the variable outside
    count
  next

fn example() -> Array<Int>:
  const next = counter(10)
  [twice(double, 5), twice(fn(x): x + 1, 5), next(), next()]     # [20, 7, 11, 12]
```

## Writing one in place

| Written | |
| --- | --- |
| `fn(x, y): x + y` | the body is one expression |
| `fn x: x * 2` | one parameter, without parentheses |
| `fn(x: Int) -> Int: x * 2` | with its types |
| `fn(x): { save(x); x.id }` | several statements |
| `fn((name, count)): name` | takes its argument apart |
| `async fn(x): await send(x)` | waits |
| `xs.map { it * 2 }` | as the last argument: see [Trailing lambdas](/reference/trailing-lambdas/) |

- Parameter types may be left out where a function type is expected. Elsewhere they are needed.
- `return` leaves the lambda, not the function around it. `break` and `continue` can't leave it.
- Defaults, `...rest` and type parameters aren't possible.
- To call itself, it takes a name: `const factorial = fn go(n: Int) -> Int: if n < 2: 1 else: n * go(n - 1)`.

A `fn` inside a function is a constant holding a lambda, so declare it before you use it. It can't be overloaded.

## What it captures

- A `const` or a parameter is copied.
- A `let` is shared. A change on either side is seen on the other, as in JavaScript.
- A loop's variables are fresh each round, so closures made in a loop don't share them.
- A `&` parameter can't be captured.

Copying a function value shares what it captured: both copies count with the same `count`.

## Named functions as values

`xs.map(double)` works for a top-level, local or static function, and for an enum's variant: `xs.map(Result.Ok)`.

- A generic one can be given its types: `parse<Int>`. Often the place it goes gives them.
- An overloaded name needs an expected type to choose by.
- A method can't be passed. Wrap it: `fn(x): cart.has(x)`.
- One with defaults also fits a type without those parameters. A rest parameter becomes one array.

Through a value, every argument is given by position.

A function in a field is called like a method: `button.onClick()`.

Two function values are equal when they run the same code with equal captures.

## Function types

`fn(Int, String) -> Bool` is a type. Words before `fn` narrow it:

| Type | Holds |
| --- | --- |
| `fn(A) -> R` | any function without a mark |
| `ista async fn(A) -> R` | durable code that may wait; the call gives a `Future<R, Ista>` |
| `live async fn(A) -> R` | in-memory code that may wait |
| `sendable fn(A) -> R` | one that captures only [sendable](/reference/marks/#sendable-values) values, so another instance can run it |
| `inert fn(A) -> R` | one that captures nothing that needs cleaning up |

- `async` in a type always needs `ista` or `live`.
- A plain function fits where an async one is expected. A sendable one fits where an inert one is, and either fits a plain `fn`. Never the other way round.
- A function that takes more and gives less than asked fits too: `fn(Int?) -> Int` where `fn(Int) -> Int?` is expected.
- `&T`, `mut T` and `esc T` in a type mean what they mean on a [parameter](/reference/functions/#changing-or-keeping-an-argument).
- `Fn<(A, B), R, Mark, Send>` is the long form. Generic code uses it to pass on the mark of the function it is given:

```ista
fn logged<...A, R, M: Persistence, S: Captures>(esc f: Fn<A, R, M, S>) -> Fn<A, R, M, S>: f
```

A function value never leaves the program: it can't be JSON, and can't be given to the host.

## A closure and cleanup

A closure holds what it captures, so an inbox it uses stays alive as long as the closure does. When something keeps a callback that captures its own keeper, the two would keep each other alive forever. The compiler refuses that for values that need cleanup. Take `inert fn` for such callbacks, or capture a [`WeakRef`](/reference/disposal/#watching-without-holding).
