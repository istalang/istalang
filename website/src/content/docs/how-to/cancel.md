---
title: Cancel work and clean up
description: Let go of a call and it stops. Put what must be undone in onExit, and it runs however the block ends.
---

```ista
ista async fn preview(id: String) -> String:
  const drawing = drawPlan(id)       # runs beside us
  await select:
    case drawing as plan: plan
    case cancelled(id): "cancelled"
```

When `cancelled` comes first, `preview` returns and lets go of `drawing`. The call stops at the `await` it stands at, and everything it held stops too: its timers, its jobs, the calls it had started.

There is no token to pass along and nothing to check. Whoever holds the call decides.

## Stop one earlier

`drop` lets go of a variable before its block ends:

```ista
ista async fn browse(id: String) -> String:
  const music = playMusic()
  const plan = await drawPlan(id)
  drop music                         # it stops here
  await confirmed(id)
  plan
```

## Undo what was done

Code in `onExit` runs when the block is left: at its end, at a `return` or a `?`, and when the call is stopped from outside:

```ista
ista async fn holdRoom(room: String, id: String) -> String:
  reserve(room)
  const releasing = onExit release(room)
  await confirmed(id)
  drop releasing                     # releases now
  "used"
```

To keep the room when it all went well, decide at the exit:

```ista
ista async fn bookRoom(room: String, id: String) -> String:
  let booked = false
  reserve(room)
  const releasing = onExit { if not booked: release(room) }
  await confirmed(id)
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
    case shipped(id) as parcel: `shipped: ${parcel}`
    case cancellations.receive() as reason: `cancelled: ${reason}`
```

Your host calls `cancel` in the instance, as in [Deliver an event](/how-to/deliver-events/). `shipped` is let go of, and its cleanup runs before `fulfil` returns.

## What a job does when it is cancelled

A job that hasn't started never runs. One that is running is let go of: an `extern live async fn` learns it in JavaScript through [`onCancel`](/tools/runtime-api/#functions-that-answer-later), so it can abort its request. What the service has done by then is done.

## See also

- [Lifetimes and cleanup](/concepts/lifetimes/), for the idea.
- [Holding and disposal](/reference/disposal/), for the exact order.
