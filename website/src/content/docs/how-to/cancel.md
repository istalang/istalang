---
title: Cancel work
description: How to stop durable work that is running, from inside or because someone outside asks, how to undo what it did, and what becomes of a request on its way.
references:
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - src/runtime/host/boundary/host-natives.ts
next:
  - concepts/lifetimes
  - reference/disposal
  - how-to/deadlines
---

An order is being packed, and it should stop: the time is up, or the customer changed their mind. In Ista a call runs only as long as something holds it, so you let go of it:

```ista
ista async fn packInTime(id: String) -> String:
  const packing = packed(id)          # runs beside the next lines
  await select:
    case packing as parcel: `packed as ${parcel}`
    case time.delay(5d): "not packed in time"
```

If the five days are over first, `packInTime` returns and its constant `packing` goes. Nothing else holds the call, so it stops. There is no token to pass along, and `packed` needs no check whether it was cancelled. [Lifetimes and cleanup](/concepts/lifetimes/) has the idea behind it.

## Stop one early

`drop` lets go of a variable before its block ends:

```ista
ista async fn deliver(id: String) -> String:
  const informing = informDaily(id)   # a mail each day
  const parcel = await packed(id)
  drop informing                      # no more mails
  await pickedUp(parcel)
  parcel
```

The call stops at the `await` it is in, never in the middle of the code between two. Its own calls and timers go with it, as far as nothing else holds them.

## Undo what was done

`onExit` keeps code that runs when its block is left: at the end, at a `return` or a `?`, and when the call is stopped from outside. Here a shelf is needed only while the order is packed, so it is always freed:

```ista
ista async fn packOnShelf(id: String) -> String:
  reserveShelf(id)
  const freeing = onExit freeShelf(id)
  await packed(id)
```

To undo only what didn't go well, let a variable say how it went:

```ista
ista async fn packForPickup(id: String) -> String:
  let ready = false
  reserveShelf(id)
  const freeing = onExit { if not ready: freeShelf(id) }
  const parcel = await packed(id)
  ready = true
  parcel
```

The shelf stays reserved for a packed parcel. If `packForPickup` is stopped before that, the shelf is freed.

:::caution[Watch out]
- **`onExit` can't wait.** It can call an `extern fn`, which answers at once. An undo that takes a slow request has to be a step of its own in the code.
- **A panic doesn't run it.** The [instance freezes](/concepts/errors-and-panics/) with everything it holds, and the cleanup runs if somebody [ends it](/how-to/fix-frozen/).
:::

[A payment that undoes itself](/tutorials/payment/) undoes several steps, newest first.

## When someone outside asks

An instance is told by a message, and decides itself what a cancellation means. Give it an inbox for them, and wait on that beside the work:

```ista
ista const cancellations = Inbox.create<String>()
ista fn cancel(reason: String): cancellations.send(reason)

ista async fn fulfil(id: String) -> String:
  await select:
    case packForPickup(id) as parcel: `on its way: ${parcel}`
    case cancellations.receive() as reason: `cancelled: ${reason}`
```

Your host calls `cancel` in the order's instance, as in [Deliver an event](/how-to/deliver-events/). The `select` lets go of `packForPickup`, whose cleanup frees the shelf before the text is made.

A cancellation that comes after the packing finds nobody waiting. It stays in the inbox and changes nothing.

## A job on its way

A [job](/reference/jobs/), such as a request to a carrier, is let go of in the same way:

- **One that hasn't started** never runs.
- **One that is running** is told to stop. The host's function hears of it through [`onCancel`](/tools/runtime-api/) and can break off its request.
- **What the service has done by then** is done. To take it back, call the service again.

In a host of your own, neither a timer nor a call reaches an instance while its job runs. A slow request there needs its [time limit in the host's function](/how-to/call-an-api/).
