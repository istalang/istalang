---
title: Cancel work and clean up
description: Let go of a call and it stops. Put what must be undone in onExit, and it runs however the block ends.
references:
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - src/runtime/host/boundary/host-natives.ts
---

```ista
ista async fn sign(id: String) -> String:
  const collecting = signatures(id)  # runs beside us
  await select:
    case collecting as signed: signed
    case time.delay(5d): "expired"
```

When the five days are over first, `sign` returns and lets go of `collecting`. The call stops at the `await` it stands at, and everything it held stops too: its timers, its jobs, the calls it had started.

There is no token to pass along and nothing to check. Whoever holds the call decides.

## Stop one earlier

`drop` lets go of a variable before its block ends:

```ista
ista async fn browse(id: String) -> String:
  const music = playMusic()
  const plan = await drawPlan(id)
  drop music                         # it stops here
  await confirmations.receive()
  plan
```

## Undo what was done

Code in `onExit` runs when the block is left: at its end, at a `return` or a `?`, and when the call is stopped from outside:

```ista
ista async fn holdRoom(room: String) -> String:
  reserve(room)
  const releasing = onExit release(room)
  await confirmations.receive()
  drop releasing                     # releases now
  "used"
```

To keep the room when it all went well, decide at the exit:

```ista
ista async fn bookRoom(room: String) -> String:
  let booked = false
  reserve(room)
  const releasing = onExit { if not booked: release(room) }
  await confirmations.receive()
  booked = true
  "booked"
```

:::caution[Watch out]
- `onExit` can't wait. For cleanup that has to call a service, call an `extern fn`, or [undo the steps in the workflow](/tutorials/payment/).
- A [panic](/concepts/errors-and-panics/) doesn't run it. The instance freezes with everything still held, and the cleanup runs if an operator [ends the instance](/how-to/fix-frozen/).
:::

## Cancel from outside

Nobody can stop an instance from outside in the middle of its work. It has to listen. Give it an inbox and a function that others call:

```ista
ista const cancellations = Inbox.create<String>()

ista fn cancel(reason: String): cancellations.send(reason)

ista async fn fulfil(id: String) -> String:
  await select:
    case packed(id) as parcel: `on its way: ${parcel}`
    case cancellations.receive() as reason: `cancelled: ${reason}`
```

Your host calls `cancel` in the instance, as in [Deliver an event](/how-to/deliver-events/). `packed` is let go of, and its cleanup runs before `fulfil` returns.

## A job

A job that hasn't started never runs. One that is running is let go of: an `extern live async fn` learns it in JavaScript through [`onCancel`](/tools/runtime-api/#functions-that-answer-later), so it can abort its request. What the service has done by then is done.

Your own host [can't interrupt a job](/how-to/node-host/#5-the-host) with a timer or a call, since the instance waits until the job is done. So give a slow request its limit in the host function, not in a `select`.

## See also

- [Lifetimes and cleanup](/concepts/lifetimes/), for the idea.
- [Holding and disposal](/reference/disposal/), for the exact order.
