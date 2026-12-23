---
title: Awaiting
description: At an await a function waits for a value, and in durable code the instance is saved. It is how a program waits for a time, a call or a message, and where it carries on after a restart.
references:
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/06-functions/01-function-declarations.md
  - src/stdlib/runtime/runtime.ista
next:
  - reference/jobs
  - reference/select
---

Work that waits a month needs a point from which it can carry on. Every `await` in durable code is such a point. This subscription charges a card, waits thirty days and sends a reminder:

```ista
from '/std/time' import * as time

ista async fn subscribe(id: String, email: String) -> Result<String>:
  const receipt = (await askCard(id, 9))?       # saved while the card is asked
  await time.delay(30d)                         # saved; takes no memory meanwhile
  sendEmail(email, "Your next payment is due.")
  Ok(receipt)
```

`askCard` charges the card and gives a `Result`. The `?` returns from `subscribe` if that failed. If the process stops during the thirty days, the reminder is still sent on day thirty, or as soon as the program runs again after that.

## `await` waits and saves

`await` stands only in an `async fn`.

- **In durable code** it saves the instance every time, also when the value is already there. So the code alone shows where the saves are.
- **In live code** it only waits, in memory.

[Awaits and commits](/concepts/awaits-and-commits/) explains what a save means for the code around it.

## Waiting for a time

| Write | It is ready |
| --- | --- |
| `await time.delay(5d)` | five days after the timer was made |
| `await time.at(due)` | at the point in time `due` |

- The time counts from where the timer is made, not from its `await`. With `const limit = time.delay(1h)` at the top of a function, the hour runs while the lines below it work.
- A timer is saved with its end, so a process that was stopped in between doesn't make the wait longer.
- A time that has passed is ready at once.

[Dates, times and durations](/reference/dates-and-times/) shows how to work out a `due`.

## An async call starts at once

Calling an async function runs it up to its own first `await`. Then the caller goes on, and the call continues beside it. Keep the call in a constant and await it later, and two calls run side by side:

```ista
ista async fn both(first: String, second: String) -> Array<Result<String>>:
  const one = askCard(first, 9)        # started
  const two = askCard(second, 9)       # started as well
  [await one, await two]
```

`[await askCard(first, 9), await askCard(second, 9)]` would ask for the second only after the first has answered.

The first `await` inside a called function doesn't save by itself. It hands back to the caller, and the caller's next `await` saves both. Whatever `askCard` did up to there is therefore saved, or repeated, together with what `both` did.

## Saving without waiting

`await runtime.commit()` saves and goes on. It belongs after a call that shouldn't be repeated without need, because a crash later in the function then no longer repeats it:

```ista
from '/std/runtime' import * as runtime

ista async fn settle(id: String, email: String):
  bookCourier(id)
  await runtime.commit()
  sendEmail(email, `Order ${id} is on its way.`)
```

## What a repeated stretch sees

After a crash, the code since the last save runs again. It gets the same `time.now()` and the same random values from `/std/random` as the first time. An id made with `random.uuid()` is therefore the same in both runs, so you can send it to a service, which then recognizes the repeat.

What your host answers may differ the second time. An `extern fn` that gave a stock of 3 may now give 2, and the code may take another path.

## How large a save can be

A save holds everything the instance can still use: its variables, its place in the code, timers, messages and shared values. Two things limit it:

- **Depth.** Values may lie inside each other at most 256 levels deep, as in a list in a struct in a list. A deeper value panics at the save.
- **Your host's own limits.** A host may [limit](/how-to/limit-code/) how large a save is and how much work the code between two saves does. Going beyond either panics.

After such a [panic](/reference/errors/) the instance stands frozen at the save before.
