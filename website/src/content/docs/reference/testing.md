---
title: Testing
description: Tests live in files ending in .test.ista. They control the clock, replace outside calls, and can crash the program at every step.
references:
  - docs/spec/18-testing/00-testing.md
  - src/stdlib/testing/testing.ista
  - docs/spec/07-variables-and-references/02-value-semantics-and-handles.md
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
next:
  - how-to/test-time
  - how-to/mock
  - how-to/test-crashes
  - std/testing
---

```ista title="remind.test.ista"
from '/std/testing' import *
from '/std/time' import * as time

@Suite{"reminders"}
ista fn reminders() -> Array<Test>: [
  test("waits three days", withClock, async fn(clock): {
    const running = spawn remind("Ada")
    await running.idle()                 # it now waits for its timer
    clock.advance(3d)
    assertEq(await running.result(), Ok("reminded Ada"))
  })
]
```

`remind` is the function being tested: it waits three days and answers. Import yours from its file. `ista test` runs this, and the three days take no time.

## Suites

A function with `@Suite{"title"}` returns the tests as an array. It only lists them: it can't be `async`, call the host, or make an inbox.

| Function | |
| --- | --- |
| `test(title, body)` | one test |
| `test(title, setup, body)` | one that gets what the setup made |
| `group(title, tests)` | several under one title |
| `skip(test)`, `only(test)` | leaves out a test or a group; runs only it |
| `failing(reason, test)` | expects a failure, and fails once it passes |

Write a table of tests with a comprehension: `...[for amount in [10, 50]: test("amount " + amount, …)]`.

Each test runs alone, with a fresh memory and store.

## Setups

A setup is an async function that takes the test and runs it in the middle. What stands before prepares, what stands after cleans up. `withClock` above is one the library has. Your own look like this:

```ista title="folders.test.ista"
struct Env { user: String, folders: Map<String, Int> }

ista async fn withUser(test: ista async fn(Env)):
  await test(Env{user: "Ada", folders: ["inbox": 2]})
```

`setups(a, b)` joins several, up to six, and the test gets a tuple.

## Checking

| Call | Fails when |
| --- | --- |
| `assert(condition)`, `assert(condition, message)` | it is false |
| `assertEq(actual, expected)` | they differ. Shows both, as JSON, so it needs types that [have a JSON form](/reference/externs/#values-as-json). For others use `assert(a == b)` |
| `await expectPanic(f)` | `f` doesn't panic. Gives the message |

`value!` is fine in a test: a failure panics, and a panic fails the test. A panic in an instance the test started fails it too, unless something waits for its `result()`.

## Replacing functions

`mock(target, replacement)` replaces a function for as long as you hold what it returns, in the test and in every instance it starts:

```ista title="pay.test.ista"
ista async fn chargesOnce():
  const charges = mock(charge, fn(card: String, amount: Int) -> Result<String>: Ok("r-1"))
  assertEq(pay("card-1"), "paid r-1")
  assertEq(charges.calls(), [("card-1", 900)])
```

- The target is any named function: an `extern`, one of the std's, or your own, private ones included.
- The replacement takes every parameter, defaults too.
- For an overloaded function, the replacement's written types choose: `mock(isValid, fn(x: Int) -> Bool: true)`.
- Replacing it again wins, until that second one is let go.
- It may not do more to its arguments than the original does. For a call from an instance the test spawned, they must be [sendable](/reference/marks/#sendable-values).
- A lambda or an enum's variant can't be replaced.
- **An `extern` that nothing replaces panics,** so no test reaches the real world by accident. An `extern` *value* can't be replaced, so read it in a function of yours and replace that.
- `handle<Folder>()` makes a [host type's](/reference/externs/#host-types) value for a replacement to give. `FakeQueue` stands in for a host's queues.
- A test runs no [jobs](/reference/awaiting/#work-that-touches-the-outside). Replace the function of yours that delegates.

## Time

The clock `withClock` gives stands still until you call `clock.advance(3d)`. Then every timer that is due goes off, in order. To start at a moment of your own, make a `FakeClock{start: …}` and replace `time.now` and `time.at` with its `now` and `at`. `time.delay` follows.

## Watching an instance

| Call | |
| --- | --- |
| `await running.idle()` | goes on when it waits or has finished |
| `await running.reaches("approval")` | goes on when it waits at that [`@Waypoint`](/reference/annotations/#built-in) |
| `running.waitingAt()` | where it waits |
| `running.state()` | `Running`, `Waiting`, `Panicked`, `Finished` or `Terminated` |

## Crashing on purpose

`spawnCrashingEveryAwait(f)` starts an instance that runs every step, throws it away, and runs it again before saving. If a call that must happen once happens twice, `charges.calls()` shows it.

A test run also fails when an array or a map is copied without a [`clone`](/reference/variables-and-constants/#copies-are-made-when-you-say-so) in the code.

## Running them

`ista test` runs every test in the package. Give files or folders to run fewer.

- `--filter "waits"` runs the tests whose full title holds that text.
- A test that waits for something that can't happen fails and says where. So does one that takes longer than 5 seconds; `--timeout` changes that.
- Random values are the same on every run.
- Each test prints one line: `✓` passed, `✗` failed, `-` skipped, `x` failed as expected.
- The command ends with 0 when all passed, 1 when something failed or nothing ran, and 2 when it couldn't run as asked.
