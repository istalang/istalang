---
title: select
description: Wait for several things at once. The first to happen decides which case runs, and the others are called off.
references:
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/15-concurrency/02-futures-and-resolvers.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
---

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
        log.info(id + " still waits")    # a day passed: ask again
```

## Rules

- Each case is something you can await: a receive, a timer, an async call, a future in a variable. `as name` gives its value.
- **The first to happen wins.** If several have already happened, the first one listed does.
- `await select` is an expression. Every case must give the same type, or leave the function.
- A value that must be used, such as a `Result`, needs `as`.
- Cases stand one per line. They are started from top to bottom, and all of them before any can win.

## What happens to the others

Before the winning case runs, everything the other cases started is called off. Timers are cancelled, calls stop and [clean up](/reference/disposal/), revertible messages are taken back, and a `receive()` leaves its message in the inbox.

So a `select` never loses a message, and never leaves work behind.

What you made **outside** the `select` lives on. That is why `expiry` above keeps counting through every round, while the one-day timer starts anew each time.

```ista
ista async fn slowest(work: Inbox<String>) -> Int:
  let done = 0
  const pause = time.delay(1h)           # one hour for the whole loop
  while true:
    await select:
      case work.receive() as item:
        log.info(item)
        done += 1
      case pause: return done
```

What the winning case started stays until the block around the `select` ends.

## Without waiting

Leave out `await` and add `else` to look without waiting:

```ista
ista fn next(work: Inbox<String>) -> String?:
  select:
    case work.receive() as item: item
    else: none
```

It works in any function that isn't `async` too, and saves nothing.

:::caution[Watch out]
A case that is always ready first always wins. In a loop, put the one that must not be starved, such as a deadline, first.
:::
