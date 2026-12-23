---
title: Run work in parallel
description: Start every call first, then wait for them together. futures.all gives all the values, or the first error.
references:
  - src/stdlib/futures/futures.ista
  - docs/spec/15-concurrency/02-futures-and-resolvers.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - website/src/content/docs/reference/awaiting.md
---

```ista
ista async fn quotes(suppliers: Array<String>, item: String) -> Result<Array<Int>>:
  await futures.all([for supplier in suppliers: quoteFrom(supplier, item)])
```

An async call starts when it is made. The comprehension makes one for each supplier, so they all run side by side, and `all` waits for them. The values come in the order of the list.

If one gives an `Err`, `all` gives it at once and the other calls are stopped.

## Different things at once

With values of different types, keep each call and await them one by one. They still run together:

```ista
ista async fn profile(user: String) -> String:
  const name = nameOf(user)          # both have started here
  const orders = countOrders(user)
  `${await name} has ${await orders} orders`
```

:::caution[Watch out]
`await nameOf(user)` on its own line, then `await countOrders(user)` on the next, runs one after the other. Start first, then wait.
:::

## Not all of them

| You want | Use |
| --- | --- |
| every value, or the first error | `futures.all` |
| every result, failures included | `futures.allSettled` |
| the first one that works | `futures.any` |
| the first `n` that work | `futures.quorum(n, …)` |
| the first to end, whatever it gives | `futures.race` |

```ista
ista async fn cheapest(suppliers: Array<String>, item: String) -> Int?:
  const answers = await futures.allSettled(
    [for supplier in suppliers: quoteFrom(supplier, item)]
  )
  let best: Int? = none
  for answer in answers:
    if answer is Ok(price):
      best = if best is None: price else: math.min(best, price)
  best
```

## A few at a time

A hundred calls at once may be more than a service takes. Let a few workers share one list:

```ista
ista async fn importAll(files: Array<String>, workers: Int):
  const waiting = Inbox.create<String>()
  for file in files: waiting.send(file)
  _ = await futures.allSettled([for _ in 0..workers: importFrom(waiting)])

ista async fn importFrom(waiting: Inbox<String>):
  while true:
    select:
      case waiting.receive() as file: await importFile(file)
      else: return
```

Each worker takes the next file when it is done with its last. A `select` with `else` doesn't wait, so a worker leaves when the inbox is empty.

## As instances of their own

Everything above is one instance: it is saved as one, and a panic in one call freezes all of it. When the pieces of work are independent and long, such as one workflow for each customer, [`spawn`](/concepts/instances-and-messages/) them:

```ista
ista async fn reviewAll(customers: Array<String>) -> Int:
  const reviews = [for customer in customers: spawn review(customer)]
  const ends = await futures.allSettled([for each in reviews: each.result()])
  let done = 0
  for end in ends: if end is Ok(_): done += 1
  done
```

A review that panics is an `Err` here, and only that review is frozen.

## See also

- [Cancel work and clean up](/how-to/cancel/).
- [`/std/futures`](/std/futures/), for each function's rules.
