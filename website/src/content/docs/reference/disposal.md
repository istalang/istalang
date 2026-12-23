---
title: Holding and letting go
description: What a program lets go of is cleaned up by itself. A timer stops, a call is cancelled, an unread message is taken back. It happens when nothing holds the value any more.
references:
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/07-variables-and-references/01-variables.md
---

An order that is paid needs no reminder, and one that nobody stops would still be sent. In Ista it stops because nothing holds it any longer:

```ista
ista async fn place(id: String) -> Int:
  const reminder = remind(id)              # runs beside the code below
  const euros = await payments.receive()
  euros                                    # place returns: the reminder stops

ista async fn remind(id: String):
  while true:
    await time.delay(3d)
    log.info(`Order ${id} isn't paid yet.`)
```

The constant `reminder` holds the call. It goes when `place` returns, and the call stops at the `await` where it stands, with the timer it was waiting for.

## What gets cleaned up

| Value | When nothing holds it |
| --- | --- |
| a call that is still running | it stops at its `await`, and what it held is let go of too |
| a [job](/reference/jobs/) | it never starts, or is told to stop |
| a timer, a `receive()` or `take()` that waits | the wait ends and takes nothing |
| a message from [`sendRevertible`](/reference/inboxes/) | it is taken back if nobody has read it |
| an inbox, a slot | it goes, with what is in it |
| what [`onExit`](/reference/cleanup/) gives | its code runs |
| a [type of your own](/reference/disposable-types/) with a cleanup | its cleanup runs |

Plain values, such as numbers, text and lists of them, need nothing.

## Who holds a value

- **A variable** holds its value to the end of its block, even if you no longer use it.
- **A field, an item of a list or a map, and a message not yet read** hold it as long as they are there themselves.
- **A closure** holds what it uses.

Returning a value or storing it somewhere therefore keeps it alive. With several holders, the last one decides.

A value that nobody named goes at the end of its line.

## When it happens

- **At the end of the block.** A `return`, a `break` or a call that is stopped ends the block too. Of several values, the one made last goes first.
- **At an assignment.** In `reminder = remind(id)`, the variable lets go of the call it held before, which stops.
- **When the instance finishes.** Whatever it still holds is cleaned up.

A [panic](/reference/errors/) lets go of nothing. The instance keeps everything it held, so that it can be retried. The cleanup comes when someone ends it.

## Letting go early

`drop` lets go of a variable before its block ends. The variable can't be used after that:

```ista
ista async fn placeAndPack(id: String):
  const reminder = remind(id)
  log.info(`paid ${await payments.receive()} euros`)
  drop reminder                            # no more reminders while it is packed
  await time.delay(1d)
  log.info(`Order ${id} is packed.`)
```

`drop` lets go for this one variable. If a list holds the same call too, the call goes on. It works on variables of the function, not on a plain parameter, whose value the caller still holds.

Something that other code must be able to stop goes into a [`Shared`](/reference/shared-structs/) value, and nowhere else. Setting that to `none` lets go of it for everyone:

```ista
ista const current = new Shared<Future<Unit, Ista>?>{value: none}

ista fn startReminding(id: String): current->value = remind(id)
ista fn stopReminding(): current->value = none
```

## Values you must use

A future, a `Result`, and anything that holds one or needs cleanup can't stand alone on a line. A future let go of at once would never do its work, and a `Result` nobody looks at may hide a failure:

```ista error 5025
ista async fn forget(id: String):
  remind(id)
  await time.delay(1d)
```

Await it, keep it in a name, return it or, for a `Result`, `match` it. `_ = save(x)` ignores a `Result` on purpose. For a value that needs cleanup `_ =` is refused too, since it would end the value on the spot.
