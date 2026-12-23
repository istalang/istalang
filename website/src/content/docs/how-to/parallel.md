---
title: Run work in parallel
description: 'How durable code starts several calls at once and gathers their results: all of them, the first that works, a few at a time, or each in an instance of its own.'
references:
  - src/stdlib/futures/futures.ista
  - docs/spec/15-concurrency/02-futures-and-resolvers.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
next:
  - how-to/cancel
  - std/fanout
  - std/futures
---

Asking five suppliers one after the other takes five times as long as it has to. Start every call first, then wait for them together:

```ista
ista async fn quotes(suppliers: Array<String>, item: String) -> Result<Array<Int>>:
  await futures.all([for supplier in suppliers: quoteFrom(supplier, item)])
```

An async call starts when it is made. The [comprehension](/reference/comprehensions/), a list made by a loop, makes one for each supplier, so all of them run side by side. `futures.all` gives the prices in the order of the list.

If one call gives an `Err`, `all` returns that `Err` at once and the calls still running are stopped.

## Different things at once

Values of different types don't fit one list. Keep each call in a constant, then await each:

```ista
ista async fn summary(id: String) -> String:
  const customer = customerOf(id)
  const weight = weightOf(id)          # both are running now
  `${await customer}: ${await weight} kg`
```

This version looks alike, but takes as long as both calls together:

```ista
ista async fn slowSummary(id: String) -> String:
  const customer = await customerOf(id)
  const weight = await weightOf(id)    # starts only when the first is done
  `${customer}: ${weight} kg`
```

## Not all of them

| You want | Use |
| --- | --- |
| every value, or the first `Err` | `futures.all` |
| every result, failures too | `futures.allSettled` |
| the first that works | `futures.any` |
| the first `n` that work | `futures.quorum(n, …)` |
| the first to end, whatever it gives | `futures.race` |

One supplier that fails shouldn't spoil the comparison. This takes the cheapest price of those that answered:

```ista
ista async fn cheapest(suppliers: Array<String>, item: String) -> Int?:
  const answers = await futures.allSettled(
    [for supplier in suppliers: quoteFrom(supplier, item)]
  )
  let best: Int? = none
  for answer in answers:
    if answer is Ok(price):
      best = if best is None: price else: min(best, price)
  best
```

`answer is Ok(price)` tests for success and names the price. If nobody answered, the result is `none`. A supplier that never answers would hold this up, so [give each request a time limit](/how-to/call-an-api/).

## A few at a time

A service may not take a hundred calls at once. Let a few workers share one inbox, a queue that here holds the work to do:

```ista
ista async fn printAll(ids: Array<String>, workers: Int):
  const waiting = Inbox.create<String>()
  for id in ids: waiting.send(id)
  await futures.allSettled([for _ in 0..workers: printFrom(waiting)])

ista async fn printFrom(waiting: Inbox<String>):
  while true:
    select:
      case waiting.receive() as id: await printLabel(id)
      else: return
```

With three workers, three labels are printed at any time, and each worker takes the next order when it is done with its last. A [`select` with `else`](/reference/select/) doesn't wait, so a worker stops when the inbox is empty.

## In instances of their own

All calls above belong to one instance. They are saved together, and a panic in one freezes them all. Long work whose parts don't depend on each other fits better into instances of its own, started with [`spawn`](/reference/instances/):

```ista
ista async fn prepareAll(ids: Array<String>) -> Int:
  const orders = [for id in ids: spawn prepare(id)]
  const ends = await futures.allSettled([for order in orders: order.result()])
  let done = 0
  for end in ends:
    if end is Ok(_): done += 1
  done
```

`result()` waits for an instance to end. If one panics, its result is an `Err` and only that order is frozen. The others go on, also when `prepareAll` itself is stopped.
