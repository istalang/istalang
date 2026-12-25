---
title: Instances
description: An instance is one running piece of durable work. It is reached by its name or started from other durable code, and it keeps constants of its own.
references:
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/07-variables-and-references/01-variables.md
  - src/stdlib/runtime/runtime.ista
---

A shop has one instance for each order, and calls into the right one when something happens to it. Live code opens the store once and then reaches any instance by its name:

```ista
from '/std/runtime' import * as runtime
from '/std/runtime' import Runtime

ista const payments = Inbox.create<Int>()
ista fn paid(euros: Int): payments.send(euros)
ista async fn waitForPayment() -> Int: await payments.receive()

live async fn main():
  const rt = await Runtime.open(runtime.hostStore())
  const waiting = rt.call("order-17") waitForPayment()
  _ = await rt.call("order-17") paid(40)
  if await waiting is Ok(euros): log.info(`order 17 paid ${euros}`)
```

Both calls run in `order-17`, so `paid` puts the 40 into the same inbox that `waitForPayment` reads. In `order-18` there would be another inbox.

## Named by a key

`rt.call("order-17") f(x)` calls `f` in the instance of that name, and makes the instance if there is none.

- Several calls can be in one instance at once. They run side by side and share its memory.
- The name can't contain `/`. The call panics if it does.
- Awaiting the call gives a `Result`. It is an `Err` if the instance panics, and a frozen instance answers every call with that `Err`.
- Letting go of the call stops nothing. The instance goes on.
- What goes in and what comes out must be [sendable](/reference/sendable-values/), which plain data is.

In durable code `runtime.id()` gives the name of the instance it runs in. Send it to a service that must report back, so that the report finds its way.

:::caution[Watch out]
Every `rt.call` starts the function it is given, also after a restart. To carry on what is saved, opening the store is enough. Call a function such as `place` only once for each order, or begin it with [`runtime.once`](/reference/programs/).
:::

Durable code of one instance reaches another by its name too. `rt.call` is live, so the call goes into a live function that is handed over as a [job](/reference/jobs/):

```ista
live async fn tellPaid(order: String, euros: Int):
  const rt = await Runtime.open(runtime.hostStore())
  _ = await rt.call(order) paid(euros)

ista async fn passOn(order: String, euros: Int):
  await runtime.delegate tellPaid(order, euros)
```

A job may run twice, and `paid` then puts the same payment in twice. Where that matters, send an id along and ignore one you have seen.

## Started from durable code

`spawn` starts a call as a new instance. This report asks every shop at the same time, each in an instance of its own:

```ista
ista async fn dayReport(shops: Array<String>) -> Int:
  const reports = [for shop in shops: spawn sales(shop)]
  let total = 0
  for report in reports:
    if await report.result() is Ok(euros): total += euros
  total
```

- The new instance exists once your code is saved. If your code is repeated after a crash, it isn't started twice.
- It goes on after `dayReport` returns.
- What it is given is copied, so it must be sendable.
- It is named after its parent, with a number: `order-17/1` for the first one `order-17` starts. That is why names of your own have no `/`.

`spawn` doesn't wait, so an `ista fn` that isn't async can use it too. You need not keep what it gives.

## Waiting for its end

`spawn` gives an `Instance<Int>` here, since `sales` gives an `Int`. `await report.result()` waits until the instance ends, and gives `Ok` with its value or `Err` with its panic.

A retry doesn't change a result that was already given. An `Instance` can be sent to other instances, so they can wait for the end too.

## A panic as an error

An instance that panics stays frozen until a person looks at it. `runtime.isolate` spares you that for work that may fail. It spawns the block, waits for it, and ends the instance if it panics:

```ista
ista async fn salesOrZero(shop: String) -> Int:
  match await runtime.isolate { sales(shop) }:
    case Ok(euros): euros
    case Err(_): 0
```

## A constant each instance has for itself

A plain `const` of a file is worked out while the program is built, so it can't hold an inbox. An `ista const`, such as `payments` above, is made in each instance, when code there first reads it.

- It is kept for the instance's life, and every call into the instance sees the same one.
- What makes its value can't `await`. It can start an async call, as in `ista const placing = place(order)`, which begins the work once.
- Only code marked `ista` can read it, whatever it holds.

Which version of the program an instance runs is told by [Versions and deploys](/concepts/versions/).
