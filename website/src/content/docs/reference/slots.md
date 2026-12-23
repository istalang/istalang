---
title: Slots
description: A slot is a place for one value, where the sender waits until the place is free and the taker until it is full. It is for a single answer, or for a turn that one at a time may have.
references:
  - docs/spec/15-concurrency/01-slots.md
---

Two calls in one instance can want the same thing, such as the only seat at a counter. A slot makes the second wait until the first is done:

```ista
from '/std/time' import * as time

ista const seat = Slot.create<String>()

ista async fn serve(name: String) -> String:
  await seat.put(name)               # waits until the seat is free
  await time.delay(10m)
  const served = await seat.take()   # frees it
  `${served} was served`

ista async fn afternoon() -> Array<String>:
  const sam = serve("Sam")
  const dana = serve("Dana")
  [await sam, await dana]
```

Sam sits down at once. Dana's `put` waits for ten minutes, until Sam's `take` has emptied the slot. `Slot` needs no import.

## Room for one value

A slot is either empty or full. `Slot.create<Int>()` makes an empty one, and three functions use it:

| Write | Waits until the slot is | Then |
| --- | --- | --- |
| `await slot.put(value)` | empty | fills it |
| `await slot.take()` | full | gives the value and empties the slot |
| `await slot.read()` | full | gives the value and leaves it there |

Each gives a [future](/reference/futures/), so a bare `slot.put(value)` without `await` is an error.

`read` suits an answer that several calls need. Each of them reads it, and it stays.

## Who gets it

Those who wait are served in the order they came. Of two calls that wait to take, the one that came first gets the next value.

A `put` into an empty slot happens at once, even before you await it. A `take` happens only when it is awaited, also in a `select`. One that loses the `select` therefore leaves the value in the slot.

Like an inbox, a slot is saved with its instance and [can't leave it](/reference/sendable-values/). It lives as long as something holds it, and a value still in it goes with it.

## A slot or an inbox?

| | Slot | [Inbox](/reference/inboxes/) |
| --- | --- | --- |
| Holds | one value | any number of messages |
| The sender | waits until there is room | never waits |

Most programs want an inbox, because whoever reports something shouldn't have to wait. A slot fits where the waiting is the point, as with the seat, or where there is only one value to hand over.
