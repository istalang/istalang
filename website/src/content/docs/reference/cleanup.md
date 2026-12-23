---
title: Your own cleanup
description: Code of your own can run when a function ends, however it ends. onExit registers it, and a holder keeps many calls or cleanups until a moment you choose.
references:
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - src/stdlib/lifetimes/lifetimes.ista
---

A seat that was reserved must be given back if the buyer doesn't pay. A function can end in many places, and a line at its bottom covers only one of them. `onExit` covers all:

```ista
ista async fn buySeat(seat: String, price: Int) -> Result<String>:
  reserve(seat)
  let paid = false
  const giveBack = onExit {
    if not paid: free(seat)
  }
  const receipt = (await askCard(seat, price))?
  paid = true
  Ok(receipt)
```

If the card is declined, the `?` returns, and the block after `onExit` runs `free`. If the call is cancelled while it waits for the card, the block runs as well. After a payment `paid` is true, so the seat stays taken.

## At the end of a block

`onExit { … }` gives a value, and its code runs when that value is let go of. Kept in a constant, that is the end of the block: at its last line, at a `return` or a `?`, or when the call is cancelled.

- **It must be kept in a name.** A bare `onExit { … }` would run at once, so the compiler refuses it.
- **It reads variables as they are then,** not as they were when it was written. That is why the flag `paid` works.
- **The last one made runs first,** so steps are undone in the reverse order.
- **For a single call** the braces can go: `const done = onExit log.info("done")`.

## When a call is cancelled

A call is cancelled when [nothing holds it any longer](/reference/disposal/), for example because it lost a `select`. It stops at the `await` where it waits, and its `onExit` blocks run.

To do something only in that case, put the work in a `try` and await the whole:

```ista
ista async fn pack(order: String):
  await try { await warehouse(order) } catch fn(problem): tellWarehouse(order, "stop packing")
```

`problem` is `Cancelled` here. If the work can also fail with an `Err`, `problem` may be that error too, and a [`match` tells them apart](/reference/errors/).

The call an instance was started with is never cancelled, since nothing in the program holds it. It ends only when the instance does.

## Keeping many things until later

A constant holds one call. For a number you don't know beforehand, such as calls made in a loop, there is a **holder**. It keeps whatever you give it and lets go of everything when it goes itself:

```ista
ista async fn collect(people: Array<String>, needed: Int):
  const hold = holder()
  for person in people:
    hold remind(person)                        # all run side by side
  hold onExit log.info("no more reminders")
  for _ in 0..needed: _ = await answers.receive()
```

A constant inside the loop would let go of each reminder at the end of its turn. With `hold`, they all run until `collect` has enough answers and returns.

| Write | It keeps |
| --- | --- |
| `hold remind(person)` | the call |
| `hold start { … }` | a block that waits, started now |
| `hold onExit …` | a cleanup |

A holder can be returned or stored in a field, and what it keeps then goes on as long. Its type is `Holder<Ista>` in durable code. That type is imported from `/std/lifetimes`, while `holder`, `start` and `onExit` need no import.

## What cleanup can't do

- **It can't `await`,** neither in `onExit` nor in the function after `catch`. It can send a message or call an `extern fn`.
- **It doesn't run after a [panic](/reference/errors/).** The instance is frozen and may be retried, so it still needs what it holds. If someone ends the instance instead, the cleanup runs then.
