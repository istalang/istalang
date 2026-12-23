---
title: Awaits and commits
description: Durable code is saved at every await. What runs between two awaits is saved together, or runs again.
references:
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/09-marks/01-marks-and-the-data-rule.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/19-standard-library/02-standard-modules.md
  - website/src/content/docs/how-to/idempotent-calls.md
---

An `ista async fn` runs in memory until it reaches an `await`. There the runtime saves the whole program: its variables, where it stands, and what it waits for. That is a **commit**. The process can then stop, for a second or for a month, and the program carries on from that line.

```ista
ista async fn onboard(user: String):
  createAccount(user)
  sendWelcome(user)
  await time.delay(3d)      # commit: everything above is done
  sendTips(user)
```

The code between two awaits is a **segment**. This function has two: before the delay, and after it.

## A segment happens whole, or not at all

If the process dies inside a segment, nothing of it was saved. The program goes back to its last commit and runs the segment again. Its variables, messages and timers are as they were, so it can't end up half done.

You never write a check such as "did I already do this step?" for the program's own state.

## Outside calls are the exception

A commit covers what is inside the program. It can't take back an email. If the process dies after `sendWelcome` and before the `await`, the segment runs again, and so do its outside calls.

:::caution[Watch out]
Any `extern` call may run more than once. Make each one safe to repeat. Most payment and messaging services accept a key for this. When durable code calls an `extern fn` directly, the runtime gives the host one, the same for every repeat. A [job](/concepts/durable-and-live/) gets none, so pass it an id of your own. [Make an external call safe to repeat](/how-to/idempotent-calls/) shows how.
:::

To save between two calls, end the segment there:

```ista
ista async fn settle(order: String):
  chargeCard(order)
  await runtime.commit()    # the charge is never repeated from here on
  bookCourier(order)
```

## Time and chance stay the same

When a segment runs again, it must take the same path. So `time.now()` gives the moment the segment started, and `random` draws the same values. You can use both freely, with no rule to remember.

```ista
ista async fn greet() -> String:
  const started = time.now()
  const lucky = random.integer(1..=6)
  await time.delay(1h)
  `Started at ${started}, drew ${lucky}.`
```

## Live code doesn't commit

A `live async fn` waits in memory. It is for work that belongs to the running process, such as a socket or a screen. When the process stops, that work is gone. [Durable and live code](/concepts/durable-and-live/) says which to write.

## In short

- `await` in an `ista async fn` saves everything.
- A crash takes you back to the last `await`, never to the middle of something.
- Outside calls can repeat, so make them safe to repeat.
