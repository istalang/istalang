---
title: Testing an instance
description: Functions of the testing library wait until an instance waits, say where it stands and crash it at every step. They are for tests of durable work that runs beside the test.
references:
  - docs/spec/18-testing/00-testing.md
next:
  - how-to/test-crashes
---

A test often has to act while the work it tests is waiting: move the clock, or check that the invoice went out. If it acts too early, the work isn't there yet. So a test can start an instance, wait until it stands still, and then look at it.

The order here sends an invoice and waits for its payment:

```ista title="orders.ista"
ista const payments = Inbox.create<Int>()
ista fn paid(euros: Int): payments.send(euros)

ista async fn place(order: Order) -> String:
  sendInvoice(order)
  @Waypoint{"payment"}
  const euros = await payments.receive()
  if euros < order.total: "paid in part" else: "paid"
```

## Start it, and wait until it waits

`lamp` is an order for 40 euros:

```ista title="orders.test.ista"
from '/std/testing' import *

@Suite{"an order"}
ista fn orderSuite() -> Array<Test>: [
  test("sends its invoice first", async fn(): {
    const invoices = mock(sendInvoice, fn(order): ())
    const run = spawn place(lamp)
    await run.idle()                         # until it waits for the payment
    assertEq(invoices.calls(), [(lamp,)])
  })
]
```

`spawn` starts `place` in an instance of its own. It begins once the test itself waits, so right after `spawn` no invoice has been sent. `await run.idle()` goes on when everything in the instance waits, or when it has finished.

`idle` and the other functions below come from `/std/testing`. A test that names its imports has to name them too, or the compiler reports that an `Instance` "has no field or method 'idle'" (error 5214). Only `result()` needs no import.

## Naming a place

`@Waypoint{"payment"}` stands above a line that waits, with `await` or `select`, and gives that place a name, a **waypoint**. A test can wait for it, and people who look after running instances see the same name.

- **`await run.reaches("payment")`** goes on when the instance waits at that line.
- **`run.waitingAt()`** lists every place where it waits now. A line without a waypoint is given by file, line and column: `/pkg/orders:29:3`.

A name stays right when lines move, so a waypoint is worth having wherever a test asks for the place.

## Its end and its state

`await run.result()` waits for the end. It gives `Ok` with what the function returned, or an `Err` with the message of a panic.

This test lets the payment come a day later. The inbox `payments` belongs to the instance, and the test can't reach it from outside. So the instance is started with a block that also plays the customer:

```ista title="paid.test.ista"
from '/std/testing' import *

@Suite{"a paid order"}
ista fn paidSuite() -> Array<Test>: [
  test("ends once it is paid", withClock, async fn(clock): {
    const invoices = mock(sendInvoice, fn(order): ())
    const run = spawn {
      const placing = place(lamp)
      await time.delay(1d)
      paid(40)                               # in the same instance as place
      await placing
    }
    await run.reaches("payment")
    assert(run.state() == InstanceState.Waiting)
    clock.advance(1d)
    assertEq(await run.result(), Ok("paid"))
  })
]
```

`run.state()` is one of these, as of the instance's last save:

| State | The instance |
| --- | --- |
| `Running` | has something to do now |
| `Waiting` | waits at an `await` |
| `Panicked` | is [frozen](/concepts/errors-and-panics/) by a panic |
| `Finished` | has returned |
| `Terminated` | was ended from outside |

## Crashing at every step

After a crash, the code since the last save [runs again](/concepts/awaits-and-commits/). `spawnCrashingEveryAwait` makes that happen at every step: it runs the step, throws away what it did, and runs it again before saving.

```ista title="crash.test.ista"
from '/std/testing' import *

@Suite{"a crashing order"}
ista fn crashSuite() -> Array<Test>: [
  test("asks for the invoice twice", async fn(): {
    const invoices = mock(sendInvoice, fn(order): ())
    const run = spawnCrashingEveryAwait place(lamp)
    await run.idle()
    assertEq(invoices.calls(), [(lamp,), (lamp,)])
  })
]
```

A call to the host that comes twice shows in `calls()`, as here. Whatever happens inside the program comes out the same as without crashes. [Test that a crash changes nothing](/how-to/test-crashes/) tells what to do about each repeat.
