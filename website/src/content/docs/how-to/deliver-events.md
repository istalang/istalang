---
title: Deliver an event to a running workflow
description: Give the workflow an inbox and a small function that puts the event in it. Your host calls that function in the instance, by name.
references:
  - website/programs/shop/orders.ista
  - website/programs/shop/host.mjs
  - website/programs/shop/server.mjs
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - website/src/content/docs/how-to/node-host.md
---

A payment arrives, a manager clicks "approve", a sensor reports. The workflow that waits for it is one of thousands. This page uses the shop from [Write a host in Node.js](/how-to/node-host/). Build that first if you want to follow along.

## In the program: an inbox and a door

::program{file="shop/orders.ista" part="paid"}

- **An `ista const`** is made once in each instance. So every order has an inbox of its own.
- **`paid`** is the door. It puts the payment in the inbox and returns at once.
- **`received`** remembers which payments came. Payment services often report the same one twice, and the second must not count.

The workflow waits on the inbox like on anything else:

::program{file="shop/orders.ista" part="place"}

An event that comes early isn't lost. It stays in the inbox until the workflow asks for it.

## In the host: call it in the right instance

The instance's name must lead you to it. The shop names an order's instance after the order, so the payment's order number is enough:

::program{file="shop/server.mjs" part="routes"}

`host.call` runs `paid` in the instance named `order-7`. The key, `/pkg/orders.paid(String, Int)`, is the module, the function's name and the types of its parameters. `npx ista build orders.ista --out orders.mjs --interface orders.json` lists the keys of all your functions.

## Try it

With the server running, place an order and pay it in two parts. Send the first part twice, as a payment service might:

```sh
curl localhost:3000/shelves -d '{"item":"desk","shelf":"A1"}'
curl localhost:3000/orders -d '{"id":"8","item":"desk","euros":90}'
curl localhost:3000/payments -d '{"order":"8","id":"p1","euros":50}'
curl localhost:3000/payments -d '{"order":"8","id":"p1","euros":50}'
curl localhost:3000/payments -d '{"order":"8","id":"p2","euros":40}'
```

```json
null
{"id":"8","status":"waiting for payment"}
{"id":"8","status":"waiting for payment"}
{"id":"8","status":"waiting for payment"}
{"id":"8","status":"shipped as A1-8"}
```

An order that isn't there is refused:

```sh
curl localhost:3000/payments -d '{"order":"99","id":"p1","euros":50}'
```

```text
The store holds no instance 'order-99'.
```

## Say "received" only when it is

When `host.call` returns, the event is saved with the instance. Answer the sender after that, not before. If your server dies first, the sender gets no answer and sends the event again, which `received` makes harmless.

If the instance is [frozen](/how-to/fix-frozen/), the event is **not** kept. The call's answer says so, with `kind: 'panicked'`. The route above then answers with an error, so that a payment service tries again later.

:::caution[Watch out]
In a host like this one, don't wait for an event with a job that takes days, such as an `extern live async fn nextPayment()`. While a job runs, its activation doesn't end: no deadline of that instance goes off, and calls to it wait in line. That works under `ista run`, which keeps the whole program in memory. Here, jobs are for answers that come in seconds or minutes. For the rest, use an inbox.
:::

## An answer for the caller

A called function can give something back. What it returns is the call's answer:

```ista
ista fn paymentsSeen() -> Int: received->value.length()
```

`await host.call('order-7', '/pkg/orders.paymentsSeen()')` gives `{ kind: 'returned', value: 1n, … }` after one payment. An `Int` arrives as a `bigint`.

## Without a host of your own

From Istalang, live code does the same with `store.call("order-7") paid("p1", 40)`: see [Instances and messages](/concepts/instances-and-messages/).

## See also

- [Inboxes and slots](/reference/slots-and-inboxes/).
- [Make an external call safe to repeat](/how-to/idempotent-calls/), for the other direction.
