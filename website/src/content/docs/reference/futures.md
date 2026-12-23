---
title: Futures
description: A future is a value that arrives later, such as the result of a call that is still running. It lets a function start several things at once and collect their results.
references:
  - docs/spec/15-concurrency/02-futures-and-resolvers.md
  - docs/spec/06-functions/01-function-declarations.md
  - src/stdlib/futures/futures.ista
next:
  - reference/select
  - reference/awaitables
---

Asking three suppliers for a price one after the other takes as long as all three together. A future lets you start all three and then wait once. `ask` is an async function that gives a `Result<Int>`:

```ista
from '/std/futures' import * as futures

ista async fn prices(product: String) -> Result<Array<Int>>:
  const offers = [for name in ["north", "south", "east"]: ask(name, product)]
  await futures.all(offers)        # takes as long as the slowest
```

Each `ask(…)` without `await` starts the call and gives a future. `futures.all` waits for all of them and gives their prices in the order of the list, or the first `Err`.

## A value that arrives later

Calling an async function gives a future. So do `time.delay(5d)`, an inbox's `receive()` and a [job](/reference/jobs/).

You can keep a future in a variable or a list, do something else and await it later. Its value arrives once and stays, so a second `await` gives the same value at once.

## All of them, or the first

These functions of [`/std/futures`](/std/futures/) take a list of futures, except `timeout`, which takes one:

| Function | Waits for | Gives |
| --- | --- | --- |
| `futures.all` | every `Ok`, or the first `Err` | `Ok` with the values in order, or that `Err` |
| `futures.allSettled` | every value | the values in order, each `Err` among them |
| `futures.any` | the first `Ok` | that `Ok`, or an `Err` with every error |
| `futures.race` | the first to arrive | its value, whatever it is |
| `futures.quorum(n, …)` | `n` of them to be `Ok` | `Ok` with those `n`, or an `Err` with the errors once `n` can't be reached |
| `futures.timeout(call, 2m)` | the value, or the end of the time | the value, or `none` |

Once a function has its answer, it lets go of the rest. A call that nothing else holds is then stopped. One that you also keep in a variable goes on.

## It must be used

A call whose future nobody keeps would stop at once, because [letting go of a call](/reference/disposal/) ends it. The compiler therefore refuses one that stands alone:

```ista error 5025
ista async fn order(product: String) -> String:
  ask("north", product)
  "ordered"
```

There are three ways to go on, and each means something else:

- `await` it to have its value now.
- Keep it in a constant, or in a [holder](/reference/cleanup/), to let it run beside your code until the block ends.
- [`spawn`](/reference/instances/) it to let it go on after your function has returned.

On the last line of a function whose result type you left out, a forgotten `await` isn't reported there. The function then gives a future of a future, and the error appears at the caller, which expected a value.

## `Future<T, Ista>`

A message may name a type such as `Future<Int, Ista>`. The first part is the value that will arrive. The second is the kind of code that may hold the future, `Ista` for durable code and `Live` for live code.

You write the type only for a field or a parameter that takes a future. A function's head names what `await` gives, so `ista async fn ask(…) -> Int` is right, without `Future`:

```ista
struct Offer { supplier: String, price: Future<Result<Int>, Ista> }

ista fn offerFrom(supplier: String, product: String) -> Offer:
  Offer{supplier, price: ask(supplier, product)}
```

[`select`](/reference/select/) waits for the first of several different things, such as a call and a time limit.
