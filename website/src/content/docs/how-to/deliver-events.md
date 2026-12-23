---
title: Deliver an event to running work
description: How a payment, a click or a report from another service reaches the one instance that waits for it, how the same event sent twice counts once, and when to answer its sender.
references:
  - website/programs/shop/orders.ista
  - website/programs/shop/host.mjs
  - website/programs/shop/server.mjs
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
next:
  - how-to/node-host
  - how-to/idempotent-calls
  - reference/inboxes
---

A payment arrives at your application, and one order among thousands is waiting for it. Three things bring them together: an inbox in the instance, a small function that fills it, and your host, which calls that function in the instance of the right name.

In the shop's program, the function is `paid`:

::program{file="shop/orders.ista" part="paid"}

`payments` is an [inbox](/reference/inboxes/), a queue of messages. An `ista const` is made once in each instance, so every order has an inbox of its own. `paid` puts the amount in it and returns at once.

`place`, which runs in the same instance, takes the payments out:

::program{file="shop/orders.ista" part="place"}

A payment that comes early isn't lost. It stays in the inbox until `place` asks for it.

## Find the right instance

The name of the instance comes from what the event carries. The shop runs order 8 in the instance `order-8`, and a payment names its order, so nothing has to be looked up:

::program{file="shop/server.mjs" part="routes"}

The route `POST /payments` calls `paid` with `host.call`. It names the function by its key: the file, the function's name and the types of its parameters. This command writes the keys of all your functions to `orders.json`:

```sh
npx ista build orders.ista --out orders.mjs --interface orders.json
```

`host.call` is part of the shop's host, which [Write a host in Node.js](/how-to/node-host/) builds. Live Ista code makes the same call with [`rt.call`](/reference/instances/).

## Try it

With the shop's server running, place an order and pay it in two parts. The first part is sent twice, as a payment service might do:

```sh
curl localhost:3000/shelves -d '{"item":"desk","shelf":"A1"}'
curl localhost:3000/orders -d '{"id":"8","item":"desk","total":90}'
curl localhost:3000/payments -d '{"order":"8","id":"p1","euros":50}'
curl localhost:3000/payments -d '{"order":"8","id":"p1","euros":50}'
curl localhost:3000/payments -d '{"order":"8","id":"p2","euros":40}'
```

The second `p1` changes nothing, and `p2` completes the sum:

```json
null
{"id":"8","status":"waiting for payment"}
{"id":"8","status":"waiting for payment"}
{"id":"8","status":"waiting for payment"}
{"id":"8","status":"shipped as A1-8"}
```

A payment for an order that isn't there is refused:

```sh
curl localhost:3000/payments -d '{"order":"99","id":"p1","euros":50}'
```

The answer names what is missing:

```text
The store holds no instance 'order-99'.
```

## Ignore the same event sent twice

Services report again when they are unsure that you heard them. So `paid` takes the payment's id too, and returns if `received` has it already. `received` is a `Shared`, one value that every call in the instance sees and can change. It is saved together with the inbox, so the two always agree.

## Answer the sender after the save

When `host.call` returns, the event is saved with the instance. Only then does the route answer. If the server stops before that, the sender gets no answer and sends the event again, which does no harm.

A [frozen](/how-to/fix-frozen/) instance keeps nothing. The answer of `host.call` then has the `kind` `'panicked'`, and the route replies with an error, so that the service tries again later.

## Give the caller something back

What the called function returns is the answer to the call:

```ista
ista fn paymentsSeen() -> Int: received->value.length()
```

After one payment, `await host.call('order-8', '/pkg/orders.paymentsSeen()')` gives `{ kind: 'returned', value: 1n, … }`. The `n` is there because an `Int` arrives as a `bigint`.

:::caution[Watch out]
Don't wait for an event with a [job](/reference/jobs/) that takes days, such as an `extern live async fn nextPayment()`. In a host like this one, the instance's timers and the calls to it wait while a job runs, so no deadline would go off. Jobs are for answers that come in seconds or minutes.
:::
