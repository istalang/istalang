---
title: Test that a crash changes nothing
description: How a test shows what a crash would do to durable work. It runs every step twice, so calls that repeat and outcomes that change become visible.
references:
  - website/programs/shop/orders.test.ista
  - website/programs/shop/orders.ista
  - docs/spec/18-testing/00-testing.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
next:
  - how-to/idempotent-calls
  - concepts/awaits-and-commits
  - reference/testing
---

After a crash, durable code goes on from its last save and [repeats the step after it](/concepts/awaits-and-commits/). That is rare, so you may first see it in production. A test can make it happen at every step:

::program{file="shop/orders.test.ista" part="crash"}

`spawnCrashingEveryAwait` starts an instance like `spawn` does. But before each save it throws away what the code did and runs that step again.

The order itself is unharmed, since it goes on from what was saved. The outside is different: the host was asked for the invoice **twice**. `calls()` shows both, as tuples of one argument.

## Reading what it shows

- **A direct call appears twice.** Every `extern fn` that durable code calls does. That is fine if the host [knows a repeat by its key](/how-to/idempotent-calls/), so check that it does.
- **The outcome changed.** The work depends on something outside that answered differently the second time, such as a counter in the host. If the code acts on that answer, put an `await runtime.commit()` before it does. The answer is then saved, and a repeat acts on the same one.
- **Two calls belong together.** The first may have run when the crash comes, and the second not. If you can't live with that state for a while, make it one call to the host. If only the repeat of the first is the trouble, an `await runtime.commit()` between them makes it rarer.

## Run the tests you have this way

Take a test you have and write `spawnCrashingEveryAwait` where it has `spawn`. The rest stays as it is:

```ista title="approval.test.ista"
from '/std/testing' import *

@Suite{"approval, crashing"}
ista fn crashing() -> Array<Test>: [
  test("still expires after five days", withClock, async fn(clock): {
    const emails = mock(sendEmail, fn(to, text): ())
    const approval = spawnCrashingEveryAwait approve("dana@shop.example")
    await approval.idle()
    clock.advance(5d)
    assertEq(await approval.result(), Ok("expired"))
  })
]
```

`approve` emails a manager and waits five days. Checks of the outcome still hold. A check that counts direct calls has to expect two of each.

## What stays the same by itself

These need no check, because a repeated step can't change them:

- **Time and random values.** The step gets the same `time.now()` and draws the same numbers.
- **Everything saved before it,** such as variables and messages.
- **Logs.** They leave only with the save, so each line is kept once.

## Jobs aren't covered

A [job](/reference/jobs/), a call handed over with `runtime.delegate`, can run twice in production too. A test runs no jobs, so it can't show that. What it can show is that the function handing one over gets the same id each time:

```ista title="charge.test.ista"
from '/std/testing' import *

@Suite{"charge, crashing"}
ista fn charging() -> Array<Test>: [
  test("asks with the same id", async fn(): {
    const charges = mock(askCard, async fn(id, total): Ok("r-1"))
    const paying = spawnCrashingEveryAwait pay("order-17", 40)
    assertEq(await paying.result(), Ok("paid, receipt r-1"))
    assertEq(charges.calls(), [("order-17", 40), ("order-17", 40)])
  })
]
```

`askCard` hands the charge over as a job, and [`mock`](/how-to/mock/) stands in for it.
