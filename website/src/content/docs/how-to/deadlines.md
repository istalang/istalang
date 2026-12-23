---
title: Set a deadline
description: Race what you wait for against time.delay in a select. The loser is cancelled for you.
references:
  - docs/spec/15-concurrency/04-select.md
  - src/stdlib/time/time.ista
  - docs/spec/15-concurrency/03-inboxes.md
---

```ista
ista const answers = Inbox.create<String>()

ista async fn answerWithin(limit: time.Duration) -> String?:
  await select:
    case answers.receive() as answer: answer
    case time.delay(limit): none
```

`select` waits until one case is ready, runs it, and lets go of the others. If the answer comes first, the timer is cancelled. If the time runs out first, the wait for an answer is withdrawn.

The answer comes into an inbox: [Deliver an event](/how-to/deliver-events/) shows who puts it there.

## One deadline over several waits

A timer starts when you create it. Create it once, before the loop, and every turn races the same one:

```ista
ista async fn collect(count: Int) -> Array<String>:
  const deadline = time.delay(2d)
  let collected: Array<String> = []
  while collected.length() < count:
    await select:
      case answers.receive() as answer: collected.push(answer)
      case deadline: return collected
  collected
```

:::caution[Watch out]
`case time.delay(2d)` inside the loop would start a new timer each turn, so a slow trickle of answers would never reach the deadline.
:::

## A deadline at a clock time

`time.at` takes a moment instead of a length:

```ista
ista async fn untilNoon(noon: time.Time) -> String?:
  await select:
    case answers.receive() as answer: answer
    case time.at(noon): none
```

A moment that has passed is ready at once.

## See also

- [Send reminders](/how-to/reminders/) while you wait.
- [`select`](/reference/select/), for every rule.
- [Test a workflow that takes days](/how-to/test-time/).
