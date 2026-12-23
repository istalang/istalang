---
title: Repair a frozen instance
description: What to do when a bug or bad data has frozen an instance. It covers finding the cause, retrying the step that failed, ending the instance, and being told in time.
references:
  - website/programs/shop/orders.ista
  - website/programs/shop/host.mjs
  - website/programs/shop/server.mjs
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/14-persistence/00-persistence.md
  - src/runtime/host/entries/instance-calls.ts
next:
  - how-to/observe
  - how-to/deploy
  - concepts/errors-and-panics
---

A frozen instance has lost nothing: it stands at its last save, with everything it knew. Somebody has to look at it, remove the cause and retry it, or end it. The commands below use the shop from [Write a host in Node.js](/how-to/node-host/).

## Make one freeze

The shop looks for the shelf once an order is paid. An item on no shelf is a mistake in the shop's data, so the program panics. Order a globe, which has no shelf, and pay it:

```sh
curl localhost:3000/orders -d '{"id":"9","item":"globe","total":25}'
curl localhost:3000/payments -d '{"order":"9","id":"p1","euros":25}'
```

Both answer the same:

```json
{"id":"9","status":"waiting for payment"}
{"id":"9","status":"waiting for payment"}
```

The order is paid and still waits. The server's terminal says why:

```text
order-9 froze: No shelf holds a globe.
at /pkg/orders.place (/pkg/orders:31:40)
```

## Look at it

This route lists what is frozen:

```sh
curl localhost:3000/frozen
```

The globe's order is there:

```json
[{"name":"order-9","state":{"kind":"panicked","message":"No shelf holds a globe.","trace":"at /pkg/orders.place (/pkg/orders:31:40)"},"waitingAt":[{"location":"/pkg/orders:28:5"}]}]
```

- **`message`** is what the panic said.
- **`trace`** is where it failed: the function, and the file, line and column.
- **`waitingAt`** is where it was last saved, and where a retry begins.

Until someone acts, its timers don't go off, and a call to it changes nothing. Another payment is refused, so its sender has to repeat it later:

```text
Order 9 is frozen. Send this again later.
```

## Fix the cause and retry

Here the cause is outside the program. Put globes on a shelf, then retry:

```sh
curl localhost:3000/shelves -d '{"item":"globe","shelf":"C2"}'
curl -X POST localhost:3000/retry/9
curl localhost:3000/orders/9
```

The order goes on and ships:

```json
null
{"kind":"waiting","watching":[]}
{"id":"9","status":"shipped as C2-9"}
```

A retry runs the failed step again from the last save, together with the call that began it. Here that is the payment, so nobody has to send it again. `time.now()` gives the time the step first had. If the cause is still there, the instance freezes again and nothing is lost.

:::caution[Watch out]
Time went on while the instance was frozen. A deadline that passed meanwhile goes off right after the retry, before you can send the event it was waiting for.
:::

In the host, `runtime.retry` does this. If the instance waits afterwards, the host activates it, so that its jobs and timers go on:

::program{file="shop/host.mjs" part="recover"}

A step that used up the host's [budget](/how-to/limit-code/) freezes too, and `retry` can take a larger one.

## Or end it

Some orders aren't worth saving. Freeze another one, and end it:

```sh
curl localhost:3000/orders -d '{"id":"10","item":"kite","total":5}'
curl localhost:3000/payments -d '{"order":"10","id":"p1","euros":5}'
curl -X POST localhost:3000/end/10
```

The last command answers:

```json
{"kind":"terminated","message":"No shelf holds a kite.","trace":"at /pkg/orders.place (/pkg/orders:31:40)"}
```

Ending lets go of everything the instance held and runs its [cleanup](/reference/cleanup/). It can't be retried after that. Nobody tells the customer or gives the money back, so that is yours to do.

## When the program is wrong

The instance stays on [the build it began with](/concepts/versions/), so a retry meets the same bug. Then:

1. Fix the program and [deploy it](/how-to/deploy/), so that new orders are fine.
2. End the frozen instance.
3. If its work still matters, start it again under a new name, with what your own tables know.

## Be told

Nobody watches a terminal. The shop's host calls `report.frozen` when an instance freezes, and again at each start for those still frozen. Send that to where your team looks.
