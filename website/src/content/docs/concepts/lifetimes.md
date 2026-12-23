---
title: Lifetimes and cleanup
description: What a block holds is let go of when the block ends, and then it is cleaned up. Timers, calls and unread messages are cancelled for you.
references:
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - src/stdlib/lifetimes/lifetimes.ista
  - website/src/content/docs/how-to/deadlines.md
---

Things that wait must also be stopped: a timer nobody needs, a request that was answered elsewhere, a call whose result no longer matters. Here you never list them. Each lives as long as something holds it:

```ista
ista async fn quickest(id: String) -> String:
  const spare = quoteFrom("north", id)     # already running
  const quote = await quoteFrom("south", id)
  quote                                    # spare is stopped here
```

When `quickest` returns, its variables go. `spare` was the only thing holding that call, so the call is stopped, and whatever *it* held goes too.

## What gets cleaned up

| When nobody holds it any more | This happens |
| --- | --- |
| a running call | it stops at its `await` |
| a timer | it is cancelled |
| a job given to `runtime.delegate` | it is withdrawn, or cancelled if it runs |
| a message sent with `sendRevertible` | it is taken back, if nobody has read it |
| something made with `onExit` | its code runs |

Plain values, such as numbers and structs, need no cleaning. You never think about them.

## Holding something

Three things hold a value: a variable until its block ends, a field for as long as its struct lives, and a `holder`. Use a holder when there are several, or when they are made in a loop:

```ista
ista async fn ask(roles: Array<String>, claim: String) -> String:
  const hold = holder()
  for role in roles:
    hold remindDaily(role, claim)          # each keeps running
  await answerTo(claim)                    # all stop when ask returns
```

A variable inside the loop would be let go of at the end of each turn, and the reminder would stop at once.

## Losing a race

In a `select`, the cases that lose are let go of:

```ista
ista async fn answerWithin(claim: String) -> String:
  await select:
    case answerTo(claim) as answer: answer
    case time.delay(5d): "too late"
```

After the answer there is no timer left. After five days, nobody waits for the answer any more. A timer made *before* the `select` stays, since your variable holds it. That is how [one deadline covers several waits](/how-to/deadlines/).

## Cleaning up your own things

`onExit` runs code when it is let go of, on every way out of the block: a normal end, an early `return`, a `?`, or because someone stopped the call:

```ista
ista async fn withLock(name: String) -> String:
  lock(name)
  const unlocking = onExit unlock(name)
  await answerTo(name)
```

Give it a name or a holder. Cleanups run in reverse order, the last one first, so each finds in place what was there when it was made. [A payment that undoes itself](/tutorials/payment/) builds on this.

## Letting go early

`drop` lets go of a variable now:

```ista
ista async fn untilOpened(claim: String) -> String:
  const reminding = remindDaily("dana", claim)
  await opened(claim)
  drop reminding                           # no more reminders
  await answerTo(claim)
```

## You can't lose one by accident

A call that is neither awaited nor kept would be stopped as soon as it started. That is never what you want, so it is an error:

```ista error 5025
ista async fn forgets(claim: String) -> String:
  remindDaily("dana", claim)
  await answerTo(claim)
```

:::caution[Watch out]
A [panic](/concepts/errors-and-panics/) is not a way out of the block. The instance freezes where it was last saved, still holding everything, and no cleanup runs. That happens when the instance is ended.
:::

## See also

- [Holding and disposal](/reference/disposal/), for the exact order and for [a resource of your own](/reference/disposal/#a-resource-of-your-own).
- [Cancel work and clean up](/how-to/cancel/).
