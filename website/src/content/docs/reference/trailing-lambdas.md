---
title: Blocks after a call
description: 'The last argument of a call, when it is a function, can stand after the parentheses: as a block in braces, with parameters, or as one call to make later.'
references:
  - docs/spec/06-functions/05-trailing-lambdas.md
---

A long function between the parentheses of a call is hard to read: the closing `)` comes many lines after the name it belongs to. When a function is the last argument, it can stand after the call instead:

```ista
fn large(orders: Array<Order>) -> Array<Order>:
  orders.filter { it.total > 100 }

ista async fn pay(order: Order) -> Result<String>:
  await retry(times: 5) { askCard(order.id, order.total) }
```

`filter` runs its block for each order, and `it` is that order. `retry`, from `/std/futures`, runs its block again when the card service fails, up to five times.

## The last argument as a block

The braces stand for a [function written in place](/reference/closures/): `orders.filter { it.total > 100 }` is `orders.filter(fn order: order.total > 100)`. The last line is the block's value.

`it` is the one value that the block is given. A block given none or several has no `it` of its own. Inside another block, `it` is then still the outer one's:

```ista
fn attempt(times: Int = 3, work: fn() -> Int) -> Int:
  for _ in 1..times:
    const got = work()
    if got > 0: return got
  work()

fn totals(orders: Array<Order>) -> Array<Int>: orders.map { attempt { it.total } }
```

`attempt` also shows how to declare a function that takes a block: the function comes last, after any options with defaults. Then `attempt { … }` and `attempt(5) { … }` both work.

Two blocks can't both have an `it`, because one would hide the other. Name the inner one:

```ista
fn doubled(rows: Array<Array<Int>>) -> Array<Array<Int>>:
  rows.map { it.map fn(n): n * 2 }
```

## With parameters

Where the function is given several values, or `it` says too little, write its parameters after the call:

```ista
fn sum(orders: Array<Order>) -> Int:
  orders.reduce(0) fn(sum, order): sum + order.total
```

## One call, later

When the block is a single call, the braces may go:

```ista
ista fn placeAll(orders: Array<Order>):
  for order in orders: spawn place(order)
```

`spawn place(order)` is short for `spawn { place(order) }`. It doesn't call `place` here. It gives `spawn` something to call, and `spawn` does so in a new instance. `onExit`, `runtime.delegate` and the `hold` of a [holder](/reference/cleanup/) are used the same way.

Because the call comes later, a variable in it is read when it runs, not where it is written:

```ista
ista async fn pack(id: String):
  let state = "stopped"
  const farewell = onExit log.info(`${id}: ${state}`)
  await time.delay(1h)
  state = "packed"
```

`onExit` runs its call when `pack` ends, so after an hour the log says `packed`. To keep a value as it is now, put it in a `const` first. `spawn` and `runtime.delegate` accept only that, because work elsewhere can't share your `let`.

## What a block can't do

- **`return` is refused,** since it would look like leaving your function. To leave early, write the form with parameters. There, `return` gives the value of that one call:

```ista
fn labels(orders: Array<Order>) -> Array<String>:
  orders.map fn(order): {
    if order.total == 0: return "free"
    `${order.total} euros`
  }
```

- **`?` leaves the block,** not your function. The function that runs the block gets the `Err` or `none`.
- **`break` and `continue` can't leave it,** because the loop is outside.
- **`await` makes the block async,** so each run of it gives a [future](/reference/futures/), a value that arrives later.

## A call inside takes braces

Without braces, a call among the arguments would seem to run now, while the rest runs later. So it is refused:

```ista error 2140
ista fn placeNamed(id: String):
  spawn place(find(id))
```

`spawn { place(find(id)) }` says that both run later. To run `find` now, work it out first: `const order = find(id)`, then `spawn place(order)`.

The same holds for a `?`, an `await`, or a variant with fields such as `Ok(x)` among the arguments.
