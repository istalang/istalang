---
title: Holding and disposal
description: Timers, calls, messages and your own resources are cleaned up when nothing holds them, which is usually when the block that made them ends.
references:
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/05-declarations/04-shared-structs.md
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
  - docs/spec/14-persistence/00-persistence.md
  - src/stdlib/lifetimes/lifetimes.ista
  - website/src/content/docs/concepts/lifetimes.md
next:
  - concepts/lifetimes
  - how-to/cancel
  - std/lifetimes
---

```ista
from '/std/inbox' import Inbox
from '/std/log' import * as log
from '/std/time' import * as time

ista async fn deliver(item: String) -> String:
  reserve(item)
  let shipped = false
  const cleanup = onExit {
    if not shipped: release(item)        # runs however this function ends
  }
  const reminder = remindLater(item)     # runs alongside
  await ship(item)
  shipped = true
  "delivered " + item                    # reminder, still waiting, is cancelled here
```

## What is cleaned up

| Value | When nothing holds it |
| --- | --- |
| a future of an async call | the call stops at its `await`, and cleans up in turn |
| a future of `runtime.delegate` | the job never starts, or is cancelled |
| a timer, a waiting `receive()` or `take()` | the wait ends and takes nothing |
| what `sendRevertible` gave | the message is taken back, if unread |
| an inbox, a slot | it ends, with the messages in it |
| what `onExit` gave | its code runs |
| your own shared struct with a `dispose` | `dispose` runs |

Plain values, such as numbers, arrays and structs of them, need no cleanup.

## Who holds a value

Variables, fields, array items, closures that use it, and messages waiting in a slot all hold what they contain. A block that ends lets go of its variables, in reverse order: last made, first cleaned up.

- **Returning, storing or passing it on keeps it alive.** The last holder decides.
- **A value nobody named** goes at the end of its line.
- A variable holds such a value until its block ends, even if you no longer use it.
- `drop x` lets go of a variable early, if it may need cleanup. It can't be used after that.

```ista
ista async fn first(inbox: Inbox<String>) -> String:
  const nudge = remindLater("mail")
  const mail = await inbox.receive()
  drop nudge                             # no need to wait for the block's end
  log.info("got " + mail)
  mail
```

## Values you must use

A future, a `Result`, and anything that holds one or needs cleanup can't just be ignored: the compiler reports error 5025. Await it, `match` it, pass it on with `?`, or keep it in a variable. `_ = save(x)` ignores a `Result`. It doesn't work for a value that needs cleanup, because that would end it at once. Skipping such a part with `_` when you take a value apart is refused for the same reason.

## Keeping many things

A holder keeps whatever you give it until it goes itself. Use one for work started in a loop:

```ista
ista async fn shipAll(items: Array<String>) -> Int:
  const done = Inbox.create<String>()
  const hold = holder()
  for item in items:
    hold report(item, done)              # all run at the same time
  let count = 0
  while count < items.length():
    log.info(await done.receive())
    count += 1
  count
```

`hold start { … }` runs a block that waits. `hold onExit { … }` adds cleanup. `holder`, `start` and `onExit` need no import.

## Code that runs at the end

`onExit { … }` runs its block when the variable that keeps it goes: at a normal end, a `return`, or when the call is cancelled. It reads variables as they are *then*. It can't `await`.

It doesn't run after a [panic](/reference/errors/#panic), since the instance is frozen and may be retried.

To react to being cancelled, wrap the work in [`try`](/reference/errors/#try-and-catch). Its `catch` gets `Cancelled`.

The first call of an instance is never cancelled, unless someone ends the instance.

## A resource of your own

Declare `dispose` beside a [shared struct](/reference/shared-structs/), in the same file:

```ista
shared struct Lease { name: String }

fn dispose(self: Lease): log.info("released " + self->name)

fn work() -> Int:
  const lease = new Lease{name: "db"}
  lease->name.length()                   # logs "released db" as the function ends
```

- You never call `dispose` yourself.
- It can't be `async`. It can use `self->name` and `*self`, and give `self` to an `extern` function, but not to a function of yours, and can't keep it.
- Only shared structs and [host types](/reference/externs/#host-types) can have one. A plain struct is copied, so it has no single end.

What holds something is cleaned up before what it holds.

## Watching without holding

A `WeakRef` leads to a value without keeping it alive:

```ista
ista async fn serve(client: WeakRef<Inbox<String>>, work: Inbox<String>):
  while true:
    await select:
      case work.receive() as item:
        client.deref()?.send("did " + item)     # none once it is gone
      case client.disposed():
        return
```

- `WeakRef(box)` makes one. `deref()` gives the value or `none`.
- `disposed()` arrives when the value ends.
- It works for anything that needs cleanup: an inbox, a future, your own shared struct.

## No circles

Two values that hold each other would never end. The compiler refuses code that could make such a circle with values that need cleanup. Let one side hold a `WeakRef`: a child refers to its parent weakly.

## With an instance's end

When an instance finishes, everything it still holds is cleaned up. An instance that panicked keeps everything until someone retries or ends it.
