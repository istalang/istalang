---
title: Set a deadline
description: How durable code stops waiting after two days or at a set time, with a timer beside the thing it waits for. Also one deadline over several waits, and one that can be extended.
references:
  - docs/spec/15-concurrency/04-select.md
  - src/stdlib/time/time.ista
  - docs/spec/15-concurrency/03-inboxes.md
next:
  - how-to/reminders
  - reference/select
  - how-to/test-time
---

A question to a person may never be answered, and the work behind it shouldn't wait for ever. Put a timer beside the wait, in a `select`, which goes on with whichever happens first:

```ista
ista const answers = Inbox.create<String>()
ista fn answer(text: String): answers.send(text)

ista async fn answerInTime() -> String?:
  await select:
    case answers.receive() as text: text
    case time.delay(2d): none
```

The result is the answer, or `none` after two days. Your host calls `answer` when the person has replied, as in [Deliver an event](/how-to/deliver-events/).

[`select`](/reference/select/) withdraws the case that loses, so nothing is left to cancel: an answer ends the timer, and the timer ends the wait for an answer. The timer is saved, so a restart doesn't make the two days longer.

:::caution[Watch out]
In a host of your own, this doesn't cut a [job](/reference/jobs/) short, because an instance's timers don't go off while its job runs. Give a slow request its limit in the host's function, as in [Call an API](/how-to/call-an-api/).
:::

## One deadline over several waits

A timer counts from the moment it is made. To collect several answers within two days in all, make it once, before the loop:

```ista
ista async fn collect(count: Int) -> Array<String>:
  const deadline = time.delay(2d)
  let texts: Array<String> = []
  while texts.length() < count:
    await select:
      case answers.receive() as text: texts.push(text)
      case deadline: return texts
  texts
```

The variable `deadline` holds the timer, so it goes on counting when an answer wins a turn.

This version makes the timer inside the loop, which is a mistake the compiler can't see:

```ista
ista async fn collectTooLong(count: Int) -> Array<String>:
  let texts: Array<String> = []
  while texts.length() < count:
    await select:
      case answers.receive() as text: texts.push(text)
      case time.delay(2d): return texts      # two new days in each turn
  texts
```

Each answer starts the two days anew. With one answer a day, the deadline never comes.

## Until a time of day

`time.at` takes a point in time in place of a length:

```ista
ista async fn answerBefore(closing: time.Time) -> String?:
  await select:
    case answers.receive() as text: text
    case time.at(closing): none
```

If `closing` has passed already, the timer is ready at once. An answer that is already in the inbox still counts, because the first case listed wins when both are ready. [Dates, times and durations](/reference/dates-and-times/) shows how to work out "Friday at noon in Berlin".

## Extending a deadline

Hold the timer in a `let`, and assign a new one when somebody gives more time:

```ista
ista const extensions = Inbox.create<Int>()
ista fn extend(days: Int): extensions.send(days)

ista async fn answerOrExtend() -> String?:
  let deadline = time.delay(2d)
  while true:
    await select:
      case answers.receive() as text: return text
      case extensions.receive() as days: deadline = time.delay(days * 1d)
      case deadline: return none
```

The old timer is let go of with the assignment, so only the new one can end the wait. The new days count from now. To add them to the old end, keep that end as a `Time` and wait with `time.at`.

[Test work that takes days](/how-to/test-time/) lets the two days pass at once.
