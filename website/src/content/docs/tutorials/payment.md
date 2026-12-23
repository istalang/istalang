---
title: A payment that undoes itself
description: An order that reserves stock, charges a card and books a courier, built and tested step by step. When a later step fails, the finished ones are undone, newest first.
references:
  - website/programs/payment/order.ista
  - website/programs/payment/order.test.ista
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/18-testing/00-testing.md
  - website/programs/payment
next:
  - how-to/idempotent-calls
---

When the courier refuses a parcel, the customer must get their money back and the lamp must go back on the shelf. In this program each undo stands beside the step it undoes. Building it teaches you to pass on a failure, run code when a function ends, and test what a crash repeats.

It takes about ten minutes, and it assumes you have [installed Ista](/start/install/). In the project where you installed `ista`, make a folder for this program:

```sh
mkdir payment && cd payment
npx ista init
```

The program goes in `order.ista`, and its tests in `order.test.ista`.

## Declare the three services

An order needs a stockroom, a card service and a courier. All three are outside the program, so the [host](/concepts/host/) provides their functions:

::program{file="payment/order.ista" part="externs"}

- **The first two steps can be undone.** `releaseStock` undoes `reserveStock`, and `refundCard` undoes `chargeCard`. The courier comes last, so no later step can fail and require an undo for it.
- **A step that can fail returns a `Result`,** which is `Ok` with a value or `Err` with the reason. `Result<Unit>` has no value to give, only success.
- **Each service answers at once here.** One that takes seconds would be called [as a job](/concepts/durable-and-live/).

Between the card and the courier, the warehouse packs the parcel, which may take days. Its report arrives in an inbox, a queue of messages inside the order's instance. Import `Inbox` at the top of the file:

::program{file="payment/order.ista" part="inbox"}

The host calls `packed` with the parcel's number when the warehouse is done:

::program{file="payment/order.ista" part="packed"}

## Write the steps

This first version does everything in order, and undoes nothing yet:

```ista title="order.ista"
ista async fn fulfil(order: Order) -> Result<String>:
  reserveStock(order.id, order.items)?
  chargeCard(order.id, order.total)?
  const parcel = await parcels.receive()
  const label = bookCourier(parcel)?
  Ok(label)
```

The `?` takes the value out of an `Ok`. For an `Err`, it returns that `Err` from `fulfil` at once, so the steps below it don't run.

The steps above it stay done. If `bookCourier` fails, the card is charged and the stock reserved for a parcel that never leaves.

## Undo one step

`onExit` keeps a piece of code and runs it when the block around it ends, here the function. This version leaves out the card, to show one undo alone:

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

- **It runs after a success as well as after a `?`,** so the flag `shipped` says whether there is anything to undo. The code in braces reads the flag when it runs, not where it is written.
- **The name `release` keeps it.** Without a name, nothing would hold the code until the end.

A [panic](/concepts/errors-and-panics/), the stop a bug causes, undoes nothing by itself. The order freezes, and the undo runs if someone ends it.

## Undo every step, newest first

With several steps, one holder can keep all the undos. A holder is a value that keeps others until it goes itself. Replace `fulfil` with the full version:

::program{file="payment/order.ista" part="fulfil"}

`holder()` makes the holder, and `hold onExit { … }` gives it one undo. When `fulfil` ends, the undos run in reverse order, so the refund comes before the release.

A step that didn't happen has no undo. If `chargeCard` fails, its `?` leaves before the refund is registered, and only the stock goes back.

:::caution[Watch out]
Register an undo after its step has succeeded, never before. Otherwise a card that was declined would be refunded.
:::

The holder and its undos are saved at the `await` with everything else. A restart while the warehouse packs loses none of them.

## Test the failure

This test lets the courier refuse, and notes in which order the undos run. Put it in `order.test.ista`:

::program{file="payment/order.test.ista" part="test"}

- **`mock`** replaces a function for as long as you keep its result, which is why each has a name. Here `reserveStock` and `chargeCard` succeed, and `bookCourier` gives the `Err` that `refused` makes.
- **`undone`** is a list that both undo mocks add to. `Shared` makes it one list for all of them, where a plain array would be copied, and `->` reaches the value inside.
- **`fulfil(order)`** has no `await`, so the test goes on beside it and plays the warehouse with `packed("box-1")`. Then `await fulfilling` waits for the result.

Run it:

```sh
npx ista test
```

You should see:

```text
✓ order › a failed courier undoes the charge, then the stock
1 passed, 0 failed, 0 skipped.
```

## See what a crash repeats

A crash loses nothing that `fulfil` holds, but it can repeat an outside call. If the process stops after `chargeCard` and before the save at the `await`, the program goes back to its last save and [runs that code again](/concepts/awaits-and-commits/). Add this test to the same file:

::program{file="payment/order.test.ista" part="crash"}

`spawnCrashingEveryAwait` starts an instance that throws away each step once before saving it, as a crash just before the save would. The first `Ok` around the result says that the instance finished, and the second is what `fulfil` returned.

The order ends well, yet `charge.calls()` shows that the card service was asked twice. Both calls carry the order's id, `o1`, so the service can recognize the second as a repeat and charge once. A refund can repeat in the same way, and gets the id for the same reason. [Make a call safe to repeat](/how-to/idempotent-calls/) covers services where you have no such id.

## The finished program

This is the whole of `order.ista`:

::program{file="payment/order.ista"}

And this is `order.test.ista`, with one more test for an order that ships:

::program{file="payment/order.test.ista"}
