---
title: Instances and messages
description: An instance is one running piece of durable work with memory of its own. Another part of a system finds it by its name and tells it something through an inbox.
references:
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/15-concurrency/01-slots.md
  - docs/spec/07-variables-and-references/01-variables.md
next:
  - reference/instances
  - how-to/deliver-events
---

A shop does many things at once. One order is packed while its label is printed, and a hundred other orders wait for their payment. The first two belong together, so they run inside one instance. The hundred orders have nothing to do with each other, so each is an instance of its own.

## Side by side inside one instance

An async function starts running as soon as it is called. Without `await`, the caller goes on beside it:

```ista
ista async fn prepare(id: String) -> String:
  const packing = pack(id)              # already running
  const label = await printLabel(id)    # beside it
  `${await packing}, ${label}`
```

Both calls share the instance's memory and are saved together. A call lives as long as something holds it, here the constant `packing`. When `prepare` returns, whatever it still holds stops, as [Lifetimes and cleanup](/concepts/lifetimes/) explains.

## On its own, with `spawn`

`spawn` starts a call as a new instance. Here each order is prepared in one of its own:

```ista
ista async fn prepareAll(ids: Array<String>):
  for id in ids: spawn prepare(id)
```

They go on after `prepareAll` has returned. A new instance shares no memory with the one that started it, so what you give it, here `id`, is copied.

| | A call you hold | `spawn` |
| --- | --- | --- |
| Memory | shared with the caller | its own |
| When the caller returns | it stops | it goes on |
| A bug in it freezes | the caller as well | only the new instance |

A frozen instance stands still at its last save, until a person looks at it. [Failures and bugs](/concepts/errors-and-panics/) explains why.

So a call fits a part of the work, such as packing one order, and `spawn` fits another piece of work, such as the next order.

## Found by its name

An instance that others must find is started from outside under a name you choose. A good name is one you have already: order 17 runs in the instance `order-17`, so whoever knows the order's number can find it.

There is no separate step that creates an instance. A program calls a function in the instance of some name, as `runtime.run("order-17") …` does, and if there is none of that name yet, the call makes it. A host written in JavaScript says with each call whether it may make one.

:::caution[Watch out]
Every call into an instance starts the function you name. Calling `place` in `order-17` twice therefore places the order twice, side by side. Start the work once. After a restart it carries on by itself.
:::

## Telling it something

Order 17 waits for its payment, and the payment service reports to your host. Two declarations give the message a way in:

```ista
ista const payments = Inbox.create<Int>()

ista fn paid(euros: Int): payments.send(euros)
```

`payments` is an **inbox**, a queue of messages inside the instance. An `ista const` is made once in each instance and kept with its memory, so every order has an inbox of its own, and every function that runs in that instance sees the same one.

The host calls `paid` in the instance `order-17`. That call runs beside `place`, which is still waiting there:

```mermaid
sequenceDiagram
  participant S as Payment service
  participant H as Host
  participant P as paid
  participant W as place
  S->>H: 40 euros for order 17
  H->>P: call it in order-17
  P->>W: 40, through the inbox
```

[Deliver an event to running work](/how-to/deliver-events/) shows the host's side.

## Waiting for a message

`place` takes the message out of the inbox with `receive`:

```ista
ista async fn place(order: Order) -> String:
  sendInvoice(order)
  const euros = await payments.receive()
  if euros < order.total: "paid in part" else: "paid"
```

If the inbox is empty, the `await` waits until something arrives. If the payment came first, it is already there. The inbox keeps every message until someone takes it, so nothing is lost by coming early.

A report from outside can come twice, because services send again when they are unsure that you heard them. The second one would wait in the inbox like a new payment. Where that matters, send the report's id along and skip one you have seen.

An [inbox](/reference/inboxes/) never makes its sender wait. A [slot](/reference/slots/), which holds a single value, does.
