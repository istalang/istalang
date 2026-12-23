---
title: Test a workflow that takes days
description: Give the test withClock, start the workflow with spawn, and move the clock. Two weeks pass at once.
references:
  - website/programs/shop/orders.ista
  - website/programs/shop/orders.test.ista
  - docs/spec/18-testing/00-testing.md
  - src/stdlib/testing/testing.ista
  - src/stdlib/time/time.ista
---

This order is cancelled when it isn't paid within two weeks:

::program{file="shop/orders.ista" part="place"}

The test waits those two weeks:

::program{file="shop/orders.test.ista" part="deadline"}

`withShop` replaces the calls to the outside and sets up the clock. [Replace an external call](/how-to/mock/) shows it.

## The steps

1. **`spawn` it.** The test and the workflow then run side by side.
2. **`await order.idle()`.** The workflow runs until everything in it waits. Without this, you would move the clock before it had set its timer.
3. **`env.clock.advance(…)`.** Time passes, and every timer due by then goes off, in order.
4. **`await order.result()`.** The outcome is `Ok` of what it returned, or `Err` if it panicked.

Test just before the deadline too, as above. A deadline of 13 days would pass a test that only looks after 14.

:::caution[Watch out]
After `advance`, the workflow has been woken but may not be done. Await `idle()` or `result()` before you check what it did.
:::

## Many days in a row

A loop that sets a new timer each day needs a step for each day:

```ista title="remind.test.ista"
@Suite{"daily reminder"}
ista fn daily() -> Array<Test>: [
  test("reminds on each of three days", withClock, async fn(clock): {
    const reminded = mock(remind, fn(person): ())
    const reminding = spawn remindDaily("sam")
    for _ in 0..3:
      await reminding.idle()
      clock.advance(1d)
    await reminding.idle()
    assertEq(reminded.calls().length(), 3)
  })
]
```

## Start on a certain day

For a rule about weekends or the end of a month, choose when the test begins:

```ista title="weekend.test.ista"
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

A workflow that also waits needs its timers on that clock: replace `time.at` with `clock.at` in the same way. `time.delay` follows.

## See also

- [Test that a crash changes nothing](/how-to/test-crashes/).
- [Testing](/reference/testing/), for everything a test can use.
