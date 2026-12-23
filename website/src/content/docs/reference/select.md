---
title: select
description: An expression that waits for several things at once and runs the code of the first to happen. It is for deadlines, reminders and any wait that something else may end.
references:
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/15-concurrency/02-futures-and-resolvers.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
next:
  - how-to/deadlines
  - how-to/reminders
  - reference/futures
---

An `await` waits for one thing. `select` waits for several and carries on with the first, so one function can wait for a vote and a time limit together.

This function waits for a vote, logs a line for each day without one, and gives up after five days:

```ista
from '/std/inbox' import Inbox
from '/std/log' import * as log
from '/std/time' import * as time

ista async fn decision(id: String, votes: Inbox<Bool>) -> String:
  const expiry = time.delay(5d)
  while true:
    await select:
      case votes.receive() as yes:
        return if yes: "approved" else: "rejected"
      case expiry:
        return "expired"
      case time.delay(1d):
        log.info(id + " still waits")
```

- `votes` is an inbox, a queue of messages inside the program. `as yes` names the message received.
- `time.delay(5d)` makes a timer that fires after five days. `expiry` is made once, before the loop, so it counts through every round.
- `time.delay(1d)` is made in its case, so each round starts a new one-day timer.

## What a case can wait for

A case takes anything you can await: a receive, a timer, an async call, or a [future](/reference/futures/) (a value that arrives later) held in a variable.

Cases stand one per line. They are evaluated from top to bottom, all of them before any can win, so an `await` inside one case's expression delays the cases below it.

A case without `as` discards its value. A value that must be used, such as a `Result`, therefore needs `as`.

## The first to happen wins

While the `select` waits, the order of events decides, not the order of the cases. If several cases have already happened before it begins to wait, the first one listed wins. In `decision`, a vote already in the inbox therefore beats an expiry that has also passed.

This order matters in a loop, because `select` doesn't take turns between cases. This function handles items for one hour, and lists its time limit first:

```ista
ista async fn handledInAnHour(work: Inbox<String>) -> Int:
  let done = 0
  const limit = time.delay(1h)
  while true:
    await select:
      case limit: return done
      case work.receive() as item:
        log.info(item)
        done += 1
```

:::caution[Watch out]
A case that is always ready first always wins. If `work.receive()` stood first here, an inbox that never runs empty would keep the loop going past its hour.
:::

## Losing cases are cancelled

Before the winning body runs, the `select` lets go of everything the losing cases made. What nothing else holds, such as a variable, is cancelled:

- A timer never fires.
- An async call stops and [cleans up](/reference/disposal/).
- A [revertible message](/reference/slots-and-inboxes/), one that is taken back if its sender lets go of it before it is read, is taken back.
- A `receive()` takes nothing, so its message stays in the inbox.

A future in a variable declared outside the `select` survives, because the variable still holds it. A call started there continues after losing a round.

What the winning case started lives until the block around the `select` ends. In `decision`, that block is the loop's body.

If you build your own [awaitable](/reference/futures/), a value that `await` accepts, on `Resolver.of`, which calls a function when a value arrives, it isn't safe to lose. The value it was about to get, such as a message, can be lost with it.

## Every case gives a value

The value of `await select` is that of the winning body. The bodies agree on one type, as in a `match`, unless they leave with `return` or `break`. Here silence counts as a no:

```ista
ista async fn verdict(votes: Inbox<Bool>) -> String:
  const approved = await select:
    case votes.receive() as yes: yes
    case time.delay(5d): false
  if approved: "approved" else: "rejected"
```

## Checking without waiting

Without `await`, a `select` needs an `else`, which runs when no case has happened yet. This function gives the next item, or `none` if the inbox is empty, so its result type is `String?`:

```ista
ista fn next(work: Inbox<String>) -> String?:
  select:
    case work.receive() as item: item
    else: none
```

This form never waits, so it also works in functions that aren't `async`. It saves nothing, because durable code is saved [at an `await`](/concepts/awaits-and-commits/). When `else` runs, a future held in a variable is left as it was.
