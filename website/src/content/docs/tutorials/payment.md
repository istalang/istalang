---
title: A payment that undoes itself
description: Build an order that reserves stock, charges a card and books a courier. If a later step fails, the finished ones are undone, newest first.
references:
  - website/programs/payment/order.ista
  - website/programs/payment/order.test.ista
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - website/src/content/docs/reference/closures.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/18-testing/00-testing.md
  - website/src/content/docs/how-to/idempotent-calls.md
---

When the courier can't come, the customer must get their money back and the lamp must go back on the shelf. You will write each undo beside the step it undoes, once. It takes about ten minutes, and it assumes you have [installed `ista`](/start/install/).

In the project where you installed `istalang`, make a folder for this program:

```sh
mkdir payment && cd payment
npx ista init
```

All of the program goes in `order.ista`.

## Say what the outside world does

An order has three steps, and two of them can be undone:

::program{file="payment/order.ista" part="externs"}

A step that can fail returns a `Result`.

Between the card and the courier, the warehouse packs. That takes hours or days, and it tells you when it is done. So the order gets an inbox, and a function that puts the parcel's number in it:

::program{file="payment/order.ista" part="inbox"}

::program{file="payment/order.ista" part="packed"}

The import goes at the top of the file. Whoever hosts the program calls `packed` in the right order.

## Write the steps

Leave the undoing aside for now:

```ista title="order.ista"
ista async fn fulfil(order: Order) -> Result<String>:
  reserveStock(order.id, order.items)?
  chargeCard(order.id, order.total)?
  const parcel = await parcels.receive()
  const label = bookCourier(parcel)?
  Ok(label)
```

`?` takes the value of a success. On a failure it returns that failure from `fulfil` at once. So if `bookCourier` fails, `fulfil` ends there, with the card charged and the stock reserved.

## Undo one step

`onExit` runs a piece of code when the function ends, whichever way it ends. A flag tells it whether there is anything to undo:

```ista title="order.ista"
ista async fn fulfil(order: Order) -> Result<String>:
  let shipped = false
  reserveStock(order.id, order.items)?
  const release = onExit {
    if not shipped: releaseStock(order.id)
  }
  const label = bookCourier(await parcels.receive())?
  shipped = true
  Ok(label)
```

The code in the braces reads `shipped` when it runs, not when you write it. After a success it is `true`, and nothing is released.

## Undo every step

With several steps, give each undo to one `holder`:

::program{file="payment/order.ista" part="fulfil"}

A holder lets go of what it holds in reverse order, so the refund comes before the release. A step that never happened has registered no undo. If `chargeCard` fails, only the stock goes back.

:::caution[Watch out]
Register the undo after its step has succeeded, never before. Otherwise a failed charge would be refunded.
:::

All of this survives a restart. While the warehouse packs, the holder and what it will undo are saved with the rest of the function.

## Test the failure

Put this in `order.test.ista`. Each outside call is replaced by a `mock`, and the courier always refuses:

::program{file="payment/order.test.ista" part="test"}

`packed("box-1")` is the warehouse, reporting at once. Run it:

```sh
npx ista test
```

```text
✓ order › a failed courier undoes the charge, then the stock
1 passed, 0 failed, 0 skipped.
```

## See what a crash repeats

What `fulfil` holds is safe in a crash. An outside call is not: if the process dies after `chargeCard` and before the next `await`, the program goes back to its last save and calls it again. A test can crash at every `await` to show it. Add this to the same file:

::program{file="payment/order.test.ista" part="crash"}

The order is right in the end, but the card service was asked twice. So the service must know a repeat when it sees one. Here the order's id tells it. [Make an external call safe to repeat](/how-to/idempotent-calls/) shows what to do when there is no such id.

## The finished program

::program{file="payment/order.ista"}

## Where to go next

- [Lifetimes and cleanup](/concepts/lifetimes/) explains what else is let go of when a function ends.
- [Errors and panics](/concepts/errors-and-panics/) says when to return a failure, and what a bug does.
- [An AI agent that waits for people](/tutorials/agent/) runs a program with a real host.
