---
title: Standing in for the outside
description: A mock replaces a function while a test runs and records each call of it. A test needs one for everything outside the program, such as a card service, an email or the time.
references:
  - docs/spec/18-testing/00-testing.md
  - src/stdlib/testing/testing.ista
next:
  - how-to/mock
---

A test has no host, so nobody provides the functions a program declares with `extern`. The test puts a function of its own in the place of each one it needs. This also lets it decide what the card service answers.

`pay` charges a card through a job and emails the receipt:

```ista title="orders.ista"
extern fn sendEmail(to: String, text: String)
extern live async fn charge(id: String, total: Int) -> Result<String>

ista async fn askCard(id: String, total: Int) -> Result<String>:
  await runtime.delegate charge(id, total)

ista async fn pay(id: String, total: Int, email: String) -> String:
  match await askCard(id, total):
    case Ok(receipt):
      sendEmail(email, `Your receipt is ${receipt}.`)
      "paid"
    case Err(error): error.message
```

The test replaces the charge and the email, then looks at what each was called with:

```ista title="orders.test.ista"
from '/std/testing' import *

@Suite{"paying"}
ista fn paying() -> Array<Test>: [
  test("sends the receipt", async fn(): {
    const charges = mock(askCard, async fn(id, total): Ok("r-1"))
    const emails = mock(sendEmail, fn(to, text): ())
    assertEq(await pay("17", 40, "sam@shop.example"), "paid")
    assertEq(charges.calls(), [("17", 40)])
    assertEq(emails.calls(), [("sam@shop.example", "Your receipt is r-1.")])
  })
]
```

## Replacing a function

`mock(target, replacement)` replaces the target for as long as something holds what `mock` gives, here the constants `charges` and `emails`. At the end of the test they let go, and the functions are themselves again. A `mock(…)` that nothing keeps is an error.

- **The target** is any function with a name: an `extern`, one of your own or one of the standard library's. A private one is imported by its name, `from './orders' import _rounded`.
- **It holds in other instances too,** in all those that the test starts with `spawn`.
- **The replacement takes every parameter,** also those with a default. One that has nothing to give back gives `()`, as for `sendEmail`.
- **Of several functions with one name,** the types you write choose: `mock(area, fn(shape: Circle): 1)` leaves the `area` of a `Square` alone.
- **A second mock of the same function** wins while it is held. After that, the first one is back.
- **To keep an argument** in a variable of the test, keep a copy, `clone(order)`. A replacement may keep nothing that the target itself doesn't keep.

## What it was called with

`charges.calls()` lists the calls so far, the oldest first. Each is a tuple of the arguments. For a function with one parameter that is a tuple of one, written with a comma: `[("17",)]`.

## A clock you move

Time in a test is real, so a wait of three days would take three days. The setup `withClock` replaces it with a clock that stands still until the test moves it:

```ista title="remind.test.ista"
from '/std/testing' import *

@Suite{"reminding"}
ista fn reminding() -> Array<Test>: [
  test("waits three days", withClock, async fn(clock): {
    const reminder = spawn remind("17")
    await reminder.idle()              # it now waits for its timer
    clock.advance(3d)
    assertEq(await reminder.result(), Ok("order 17 is still open"))
  })
]
```

`clock.advance(3d)` moves the time forward and sets off every timer that is due, the earliest first. The code must have reached its wait by then, which is what `idle()` [makes sure of](/reference/testing-instances/).

The clock begins at 1970-01-01. For another day, a setup of your own makes a `FakeClock` and puts it in the place of the two functions that all time comes from:

```ista title="christmas.test.ista"
from '/std/testing' import *

ista async fn onChristmasEve(body: ista async fn(FakeClock)):
  const clock = FakeClock{start: time.Time.parse("2026-12-24T09:00:00Z")!}
  const now = mock(time.now, clock.now)
  const at = mock(time.at, clock.at)
  await body(clock)
```

`time.delay` follows, because it is built on them.

## A host's values and queues

Some functions give a value that [only the host understands](/reference/externs/), such as a `Folder`. `handle<Folder>()` makes one up, equal to no other: `mock(openFolder, fn(name): handle<Folder>())`. A [`FakeQueue`](/std/testing/) stands in for queues that a host provides.

## Everything not replaced panics

An `extern` that no mock replaces panics when it is called, so no test sends a real email by accident. The test fails and says which one:

```text
✗ paying › sends the receipt
    No mock replaces /pkg/orders.sendEmail, which a test's host would implement.
```

Two things can't be replaced themselves, so you replace a function of yours around them:

- **Work that a job does.** A test runs no jobs, and durable code can't stand in for a live function such as `charge`. That is why the test above replaces `askCard`, the function that hands the job over.
- **A value the host sets,** such as `extern supportEmail: String`. Read it in a function, and replace that function.
