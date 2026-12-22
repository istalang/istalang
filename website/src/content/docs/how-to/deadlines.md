---
title: Set a deadline
description: Race what you wait for against time.delay in a select. The loser is cancelled for you.
---

```ista
ista async fn answerWithin(id: String, limit: time.Duration) -> String?:
  await select:
    case answerOf(id) as answer: answer
    case time.delay(limit): none
```

`select` waits until one case is ready, runs it, and lets go of the others. If the answer comes first, the timer is cancelled. If the time runs out first, the wait for an answer is withdrawn.

## One deadline over several waits

A timer starts when you create it. Create it once, before the loop, and every turn races the same one:

```ista
ista async fn collect(ids: Array<String>) -> Array<String>:
  const deadline = time.delay(2d)
  let answers: Array<String> = []
  for id in ids:
    await select:
      case answerOf(id) as answer: answers.push(answer)
      case deadline: return answers
  answers
```

:::caution[Watch out]
`case time.delay(2d)` inside the loop would start a new timer each turn, so a slow trickle of answers would never reach the deadline.
:::

## A deadline at a clock time

`time.at` takes a moment instead of a length:

```ista
ista async fn untilNoon(id: String, noon: time.Time) -> String?:
  await select:
    case answerOf(id) as answer: answer
    case time.at(noon): none
```

A moment that has passed is ready at once.

## See also

- [Send reminders](/how-to/reminders/) while you wait.
- [`select`](/reference/select/), for every rule.
- [Test a workflow that takes days](/how-to/test-time/).
