---
title: Replace an outside call in a test
description: How a test runs without the real service. A stand-in takes the place of a function by its name, answers as the test needs, and records every call.
references:
  - docs/spec/18-testing/00-testing.md
  - src/stdlib/testing/testing.ista
  - website/programs/shop/orders.test.ista
  - website/programs/shop/orders.ista
  - docs/spec/15-concurrency/01-slots.md
next:
  - how-to/test-time
  - how-to/test-crashes
  - reference/testing
---

A test has no host, so there is nobody to print a receipt or ask a service. `mock` puts a function of yours in the place of another. Here `finish` ends an order and calls the host's `printReceipt`:

```ista
extern fn printReceipt(id: String, total: Int)

fn finish(id: String, total: Int): printReceipt(id, total)
```

The test gives `printReceipt` a stand-in that does nothing, and then looks at how it was called:

```ista title="receipt.test.ista"
from '/std/testing' import *

@Suite{"receipt"}
fn receipt() -> Array<Test>: [
  test("prints the whole amount once", fn(): {
    const receipts = mock(printReceipt, fn(id, total): ())
    finish("17", 40)
    assertEq(receipts.calls(), [("17", 40)])
  })
]
```

The program needs no preparation for this. `mock` takes any function with a name: an `extern`, one of your own, or one of the standard library's.

- **The mock works as long as you hold it.** When the constant `receipts` goes, at the end of the test, the real function is back.
- **`calls()`** lists the arguments of each call as a tuple. A single argument gives `("17",)`, with a comma.
- **An `extern` without a mock panics** when it is called, so a test never reaches the real world by accident.

## A call made through a job

A [job](/reference/jobs/), a call handed over with `runtime.delegate`, is made by the host's process. A test has none and runs no jobs, so replace the durable function around the call:

```ista
extern live async fn fetchRate(currency: String) -> Decimal

ista async fn rateOf(currency: String) -> Decimal:
  await runtime.delegate fetchRate(currency)

ista async fn inDollars(euros: Int) -> Decimal: await rateOf("USD") * euros
```

The test replaces `rateOf`, and `fetchRate` is never called:

```ista title="rate.test.ista"
from '/std/testing' import *

@Suite{"rate"}
ista fn rates() -> Array<Test>: [
  test("converts at the day's rate", async fn(): {
    const rate = mock(rateOf, async fn(currency): 1.1)
    assertEq(await inDollars(100), 110)
  })
]
```

This is one reason to give each `extern live` function a small `ista` function of its own.

If you forget the mock, the test fails at once, and its message ends with `mock the ista function delegating it`. Replacing `fetchRate` itself is a compile error, since a durable test can't hold a stand-in for live code.

## Different answers over time

The stand-in is ordinary code, so it can count. `payWithRetry` charges a card and tries once more after a minute. Here the first try fails:

```ista title="retry.test.ista"
from '/std/testing' import *

@Suite{"retry"}
ista fn retries() -> Array<Test>: [
  test("tries again after a failure", withClock, async fn(clock): {
    let tries = 0
    const charges = mock(askCard, async fn(id, total) -> Result<String>: {
      tries += 1
      if tries == 1: Err(Error{message: "Busy.", code: "busy"}) else: Ok("r-1")
    })
    const paying = spawn payWithRetry("17", 40)
    await paying.idle()
    clock.advance(1m)
    assertEq(await paying.result(), Ok("paid"))
    assertEq(charges.calls().length(), 2)
  })
]
```

The stand-in runs in the test, even when an instance the test started calls it, so both see the same `tries`.

## An answer that never comes

`ask` gives a manager five days. A [slot](/reference/slots/), a place for one value, that nobody fills waits for ever, like someone on holiday:

```ista title="silence.test.ista"
from '/std/testing' import *

@Suite{"silence"}
ista fn silence() -> Array<Test>: [
  test("gives up on a silent manager", withClock, async fn(clock): {
    const silent = mock(answerFrom, async fn(person): await Slot.create<Bool>().take())
    const asked = spawn ask("dana")
    await asked.idle()
    clock.advance(5d)
    assertEq(await asked.result(), Ok("expired"))
  })
]
```

## The same replacements in many tests

Put them in a [setup](/reference/testing/), a function that runs the test in its middle:

::program{file="shop/orders.test.ista" part="env"}

A test names it, `test("…", withShop, async fn env: …)`, and gets the `Env`. A test that needs another answer replaces the function again, and the newer mock wins:

::program{file="shop/orders.test.ista" part="panic"}
