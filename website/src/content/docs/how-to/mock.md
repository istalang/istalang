---
title: Replace an external call in a test
description: mock(charge, fn(…) …) replaces a function by name for as long as you keep the result, and records every call.
references:
  - docs/spec/18-testing/00-testing.md
  - src/stdlib/testing/testing.ista
  - website/programs/shop/orders.test.ista
  - website/programs/shop/orders.ista
  - docs/spec/15-concurrency/01-slots.md
---

```ista title="pay.test.ista"
from '/std/testing' import *

@Suite{"pay"}
ista fn suite() -> Array<Test>: [
  test("asks for the whole amount once", async fn(): {
    const receipts = mock(printReceipt, fn(order, euros): ())
    settle("7", 40)
    assertEq(receipts.calls(), [("7", 40)])
  })
]
```

Nothing has to be passed in or set up in the program. `mock` takes the function's name, whether it is an `extern`, one of your own or one of the standard library's.

- **Keep what `mock` returns** in a constant. When it goes, the real function is back.
- **`calls()`** lists the arguments of each call, as a tuple. One argument makes `("7",)`, with a comma.
- **An `extern` you don't replace panics** when it is called, so a test never reaches the real world by accident.

## Replace the function that delegates

A test runs no [jobs](/reference/awaiting/#work-that-touches-the-outside). For a call made with `runtime.delegate`, replace the function around it:

```ista
extern live async fn fetchRate(currency: String) -> Decimal

ista async fn rateOf(currency: String) -> Decimal:
  await runtime.delegate fetchRate(currency)
```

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

That is why each `extern live` function here has a small `ista` function of its own.

:::caution[Watch out]
If you replace `fetchRate` instead, the test waits for a job that never runs. It fails at once, and the message says to replace the `ista` function that asks for the job.
:::

## Different answers over time

The replacement is ordinary code, so it can remember:

```ista title="retry.test.ista"
from '/std/testing' import *

@Suite{"retry"}
ista fn retries() -> Array<Test>: [
  test("tries again after a failure", withClock, async fn(clock): {
    const tries = new Shared{value: 0}
    const sending = mock(send, async fn(text) -> Result<Unit>: {
      tries->value += 1
      if tries->value == 1: Err(Error{code: "busy", message: "Busy."}) else: Ok(())
    })
    const sent = spawn sendTwice("hello")
    await sent.idle()
    clock.advance(1m)
    assertEq(await sent.result(), Ok(true))
    assertEq(sending.calls().length(), 2)
  })
]
```

## An answer that never comes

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

A `Slot` that nobody fills waits for ever, as somebody on holiday does.

## The same replacements for many tests

Put them in a setup, a function that runs the test in its middle:

::program{file="shop/orders.test.ista" part="env"}

A test names it, `test("…", withShop, async fn(env): …)`, and gets what the setup made. One that needs something else replaces it again, and the newer one wins:

::program{file="shop/orders.test.ista" part="panic"}

## See also

- [Test a workflow that takes days](/how-to/test-time/).
- [Testing](/reference/testing/#replacing-functions), for every rule.
