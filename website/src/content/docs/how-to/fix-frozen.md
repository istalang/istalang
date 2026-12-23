---
title: Look at a frozen instance
description: A panic freezes an instance where it was last saved. See the message, fix the cause, and retry. Or end the instance.
references:
  - website/programs/shop/orders.ista
  - website/programs/shop/host.mjs
  - website/programs/shop/server.mjs
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/14-persistence/00-persistence.md
  - src/runtime/host/entries/instance-calls.ts
  - website/src/content/docs/how-to/node-host.md
---

A frozen instance is the good outcome of a bug. Nothing went out half done, and everything it knew is still there. Now somebody has to look. This page uses the shop from [Write a host in Node.js](/how-to/node-host/). Build that first if you want to follow along.

## Freeze one

The shop looks up the shelf after the money has come. An item that is on no shelf is a mistake in the shop's data, so the program panics. Order something that isn't there, and pay it:

```sh
curl localhost:3000/orders -d '{"id":"9","item":"globe","euros":25}'
curl localhost:3000/payments -d '{"order":"9","id":"p1","euros":25}'
```

```json
{"id":"9","status":"waiting for payment"}
{"id":"9","status":"waiting for payment"}
```

It was paid, and still says "waiting". The server's terminal tells you why:

```text
order-9 froze: No shelf holds a globe.
at /pkg/orders.place (/pkg/orders:32:40)
```

The trace has the function, and the file, line and column in your program.

## Look

```sh
curl localhost:3000/frozen
```

```json
[{"name":"order-9","state":{"kind":"panicked","message":"No shelf holds a globe.","trace":"at /pkg/orders.place (/pkg/orders:32:40)"},"waitingAt":[{"location":"/pkg/orders:29:5"}]}]
```

`trace` is where it failed. `waitingAt` is where it was last saved, and where a retry begins.

While it is frozen, nothing else happens to it. Its timers don't fire. A call into it is answered with the panic and changes nothing:

```sh
curl localhost:3000/payments -d '{"order":"9","id":"p2","euros":5}'
```

```text
Order 9 is frozen. Send this again later.
```

## Fix the cause, and retry

The cause is outside the program: the shelf is missing. Add it, then retry:

```sh
curl localhost:3000/shelves -d '{"item":"globe","shelf":"C2"}'
curl -X POST localhost:3000/retry/9
curl localhost:3000/orders/9
```

```json
null
{"kind":"waiting","watching":[]}
{"id":"9","status":"shipped as C2-9"}
```

A retry runs the stretch that failed again, from the last save, with the call that started it. Here that is the payment of 25 euros, which you didn't have to send again. That stretch runs at the time it first had: `time.now()` gives the moment it failed. If the cause is still there, the instance freezes again and nothing is lost.

:::caution[Watch out]
Time went on while the instance was frozen. A deadline that passed meanwhile goes off right after the retry, before you can send the event it was waiting for.
:::

In the host, a retry is one call to the runtime. The host then runs the instance on, for the jobs it asked for:

::program{file="shop/host.mjs" part="recover"}

## Or end it

Some instances aren't worth saving, or [can't be](#when-the-bug-is-in-the-program). Ending one runs its cleanup: whatever it held is let go of, and its `onExit` code runs. Freeze another order, and end it:

```sh
curl localhost:3000/orders -d '{"id":"10","item":"kite","euros":5}'
curl localhost:3000/payments -d '{"order":"10","id":"p1","euros":5}'
curl -X POST localhost:3000/end/10
```

```json
{"id":"10","status":"waiting for payment"}
{"id":"10","status":"waiting for payment"}
{"kind":"terminated","message":"No shelf holds a kite.","trace":"at /pkg/orders.place (/pkg/orders:32:40)"}
```

An ended instance can't be retried. It doesn't tell the customer or give the money back, so do what the workflow no longer will.

## When the bug is in the program

An instance [stays on the version it started with](/concepts/versions/). If that version has the bug, a retry meets it again. So:

1. Fix the program and [deploy it](/how-to/deploy/). New instances are fine.
2. End the frozen one.
3. If its work still matters, start it again under a new name, with what you know from your own tables.

:::note
A step that went over the host's [budget](/how-to/limit-code/) freezes too. `retry` takes a larger budget for that one run.
:::

## Hear about it

Nobody watches a terminal. In the shop, `report.frozen` is called when an instance freezes, and again for those still frozen when the server starts. Send it where your team looks.

## See also

- [Errors and panics](/concepts/errors-and-panics/), for what should freeze and what shouldn't.
- [Refuse bad input](/how-to/validate/), for what should be an `Err` instead.
