---
title: Test work that takes days
description: How a test runs through days of waiting in a moment. The test starts the work, moves a clock forward and looks at what happened.
references:
  - website/programs/shop/orders.ista
  - website/programs/shop/orders.test.ista
  - docs/spec/18-testing/00-testing.md
  - src/stdlib/testing/testing.ista
  - src/stdlib/time/time.ista
next:
  - how-to/mock
  - how-to/test-crashes
  - reference/testing
---

An order that isn't paid within two weeks is cancelled. A test can't wait two weeks, so it moves a clock of its own. This is the order:

::program{file="shop/orders.ista" part="place"}

And this is its test:

::program{file="shop/orders.test.ista" part="deadline"}

`withShop` puts stand-ins in place of the host's functions and sets up the clock. [Replace an outside call in a test](/how-to/mock/) shows it. If time is all you need, use `withClock` from `/std/testing`, which gives the test the clock alone.

## Start, wait, move, look

1. **`spawn place(lamp)`** starts the order as an instance of its own, beside the test.
2. **`await order.idle()`** lets it run until everything in it waits. Without this, the clock would move before the order had set its timer, and the two weeks would begin only then.
3. **`env.clock.advance(…)`** moves the time forward. Every timer due by then goes off, the earliest first.
4. **`await order.result()`** waits for the end. It gives `Ok` with what `place` returned, or `Err` if it panicked.

The test stops one second before the deadline and finds nothing cancelled. A deadline of 13 days would pass a test that looks only after 14.

:::caution[Watch out]
After `advance`, the instance has been woken but hasn't run yet. Await `idle()` or `result()` before you check what it did.
:::

## Many days in a row

`remindDaily` sends an email each day, and sets its next timer only after that. One jump of three days would set off one timer, so the test takes a step for each day:

```ista title="remind.test.ista"
from '/std/testing' import *

@Suite{"daily reminder"}
ista fn daily() -> Array<Test>: [
  test("reminds on each of three days", withClock, async fn(clock): {
    const emails = mock(sendEmail, fn(to, text): ())
    const reminding = spawn remindDaily("sam@shop.example")
    for _ in 0..3:
      await reminding.idle()
      clock.advance(1d)
    await reminding.idle()
    assertEq(emails.calls().length(), 3)
  })
]
```

## Begin on a certain day

The clock of `withClock` begins at 1 January 1970. For a rule about weekends or the end of a month, make a clock that begins where you need it:

```ista title="weekend.test.ista"
from '/std/testing' import *
from '/std/time' import * as time

@Suite{"weekend"}
ista fn weekend() -> Array<Test>: [
  test("moves a Saturday to Monday", async fn(): {
    const saturday = time.Time.of(
      time.DateTime{year: 2026, month: 10, day: 24}
      time.utc()
    )
    const clock = FakeClock{start: saturday}
    const now = mock(time.now, clock.now)
    assertEq(nextWorkday(time.utc()).weekday(), 1)
  })
]
```

`mock(time.now, clock.now)` makes `time.now()` read this clock for as long as `now` is held. Weekday 1 is Monday.

`nextWorkday` only reads the time. Work that also waits needs its timers on the same clock, so add `const at = mock(time.at, clock.at)`. That covers `time.delay` too.

[Tests](/reference/testing/), [Standing in for the outside](/reference/mocks/) and [Testing an instance](/reference/testing-instances/) have every function used here.
