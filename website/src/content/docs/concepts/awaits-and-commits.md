---
title: Awaits and commits
description: A commit is the moment durable code is saved, at every await. It lets a workflow wait for days and carry on after a crash, repeating only the code since the last commit.
references:
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/09-marks/01-marks-and-the-data-rule.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/19-standard-library/02-standard-modules.md
  - website/src/content/docs/how-to/idempotent-calls.md
next:
  - concepts/durable-and-live
  - how-to/idempotent-calls
  - reference/awaiting
  - how-to/test-crashes
---

A process that stops loses its memory. Without commits, you would save each step to a database yourself, and work out after a restart which steps were done.

The mark `ista` on an `ista async fn` makes it durable: Ista saves the whole program at every `await` in it. The variables, the place in the code and what the program waits for are all kept. This is a **commit**, and it happens even when the awaited result is already there, so the code alone shows you where the program is saved.

This workflow waits three days between two steps:

```ista
ista async fn onboard(user: String):
  createAccount(user)
  sendWelcome(user)
  await time.delay(3d)      # commit: everything above is done
  sendTips(user)
```

- **During the three days,** the process can stop and start again. The account and the welcome aren't repeated, and the timer still ends on day three.
- **Before the `await`,** nothing is saved yet. If the process stops right after `sendWelcome`, both calls run again.

## A segment happens whole, or not at all

A **segment** is a stretch of code that ends at an `await` or at the end of the function. `onboard` has two. What a segment changes in the program is saved together, so a crash can't leave it half changed.

After a crash, the program goes back to its last commit and runs the segment after it again. You therefore never need a check such as "did I already do this step?" for the program's own variables, messages and timers.

A [panic](/concepts/errors-and-panics/), which signals a bug, also discards the segment. The program then stays frozen at its last commit until someone retries or ends it.

## Outside calls are the exception

A commit covers only what is inside the program. An `extern fn` is a function provided by the host, the application that runs your program, and its effects are outside. When a segment is discarded, an email it sent stays sent, and the repeat sends another.

:::caution[Watch out]
Any `extern` call may run more than once, so make each one safe to repeat. Most payment and messaging services accept a key by which they recognize a repeat. When durable code calls an `extern fn` directly, the host receives a key that is the same when the segment runs again. A [job](/reference/awaiting/), outside work handed over with `runtime.delegate`, gets none, so pass it an id of your own. [Make an external call safe to repeat](/how-to/idempotent-calls/) shows both.
:::

A commit right after an important call makes a repeat less likely. `await runtime.commit()` saves the program without waiting for anything:

```ista
ista async fn settle(order: String):
  chargeCard(order)
  await runtime.commit()    # commit: the charge is saved as done
  bookCourier(order)
```

A crash during `bookCourier` now repeats only the booking. A crash between the charge and the commit still repeats the charge, so `chargeCard` needs its key all the same.

## Time stands still inside a segment

A repeated segment could take another path if the time or a random number had changed. So `time.now()` gives the moment the segment started, and `random` draws the same values again. Here `1..=6` means a whole number from 1 to 6:

```ista
ista async fn greet() -> String:
  const started = time.now()
  const lucky = random.integer(1..=6)
  await time.delay(1h)
  `Started at ${started}, drew ${lucky}.`
```

The `await` saves both values with the program, so the text made an hour later still has them.

Two calls of `time.now()` in one segment give the same time, so they can't measure how long the code between them took.

## Live code doesn't commit

An `await` in a `live async fn` waits in memory and saves nothing. When the process stops, that work is gone, which suits work that belongs to the process, such as a socket or a screen. [Durable and live code](/concepts/durable-and-live/) helps you choose between the two.
