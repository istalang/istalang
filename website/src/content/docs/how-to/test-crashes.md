---
title: Test that a crash changes nothing
description: spawnCrashingEveryAwait runs each stretch of your workflow twice, as if it had crashed just before every save. Calls that repeat show up in the test.
references:
  - website/programs/shop/orders.test.ista
  - website/programs/shop/orders.ista
  - docs/spec/18-testing/00-testing.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
---

::program{file="shop/orders.test.ista" part="crash"}

`spawnCrashingEveryAwait` starts the workflow like `spawn`. But before each save it throws away what the code did and runs that stretch again. The program ends up the same, since it goes on from what was saved. What differs is the outside: the invoice was asked for **twice**.

That is what a badly timed crash does in production. The test makes it happen every time.

## What to look for

- **An `extern` called directly shows up twice.** Fine, if the host [recognizes the repeat](/how-to/idempotent-calls/) by the key it gets. Make sure it does.
- **The outcome must be the same** as without crashes. If it isn't, the workflow depends on something from outside that changed between the two runs, such as a counter in the host.
- **Two calls that belong together.** If the first one ran and the crash came before the second, is that a state you can live with? Put an `await runtime.commit()` between them to save in the middle.

## Run your usual tests this way

Take a test you have and swap `spawn` for the crashing one:

```ista title="approval.test.ista"
@Suite{"approval, crashing"}
ista fn crashing() -> Array<Test>: [
  test("still expires after five days", withClock, async fn(clock): {
    const reminded = mock(remind, fn(person): ())
    const approval = spawnCrashingEveryAwait(async fn(): await approve("sam"))
    await approval.idle()
    clock.advance(5d)
    assertEq(await approval.result(), Ok("expired"))
  })
]
```

It takes a function without parameters, so wrap the call in one.

## What can't differ

The program's own values are the same in both runs: `time.now()`, random numbers, uuids, and everything it had saved. Logs and messages leave only with the save, so they aren't doubled.

## Jobs

A job from `runtime.delegate` can also run twice in production, but a test runs no jobs at all. For those, pass a key and [test that the key is what you expect](/how-to/mock/).

## See also

- [Awaits and commits](/concepts/awaits-and-commits/).
- [Testing](/reference/testing/#crashing-on-purpose).
