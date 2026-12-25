---
title: Lifetimes and cleanup
description: A timer, a running call or an unread message lives as long as something in the program holds it. When the last holder lets go, it is stopped, so nothing is cancelled by hand.
references:
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/15-concurrency/04-select.md
next:
  - reference/disposal
  - reference/cleanup
---

What waits must also be stopped: a timer that nobody needs any more, or a reminder for an order that is paid. Usually you keep a list of such things and cancel each one, on every way out of the function. In Ista each lives only as long as something holds it.

## A block lets go of what it holds

This order reminds its customer every day until the payment arrives:

```ista
ista async fn remind(id: String):
  while true:
    await time.delay(1d)
    sendEmail("sam@shop.example", `Order ${id} isn't paid yet.`)

ista async fn place(id: String) -> String:
  const reminding = remind(id)            # runs beside the next line
  const euros = await payments.receive()
  `paid ${euros} euros`
```

`remind` never ends by itself. But `reminding` holds that call, and a variable holds its value until its block ends. When `place` returns, the last holder is gone, so the call stops at the `await` where it stands. What it held goes too, here its timer.

Plain values such as numbers and structs need no cleaning up, so none of this concerns them.

## Who else holds it keeps it

A value can have several holders. If `place` returned the call, stored it in a field or used it in a function that lives on, the reminders would go on as long as that. The last one to let go decides.

A variable inside a loop is let go of at the end of each turn. To keep what a loop starts, give it to a `holder`, which holds any number of things until it goes itself:

```ista
ista async fn placeAll(ids: Array<String>):
  const hold = holder()
  for id in ids: hold remind(id)          # all go on until placeAll returns
  await allPaid(ids)
```

## The loser of a race is cancelled

A `select` waits for several things and takes the first. What the other cases made is let go of. A timer written in its case, `case time.delay(14d):`, is therefore cancelled when a payment comes first.

A timer made before the `select` is held by its variable, so losing doesn't end it. That is how one deadline covers several waits:

```ista
ista async fn paidInTime(total: Int) -> Bool:
  const deadline = time.delay(14d)        # made once, held through every turn
  let due = total
  while due > 0:
    await select:
      case payments.receive() as euros: due -= euros
      case deadline: return false
  true
```

## Your own cleanup

`onExit` gives you a value that runs code of yours when it is let go of. Kept in a constant, that is at the end of the block. Here a reserved shelf is freed again:

```ista
ista async fn collected(id: String):
  reserveShelf(id)
  const freeing = onExit freeShelf(id)
  await pickedUp(id)
```

`freeShelf` runs on every way out: at the normal end, at an early `return`, or when `collected` is stopped from outside. Of several cleanups, the last made runs first, because it may still need what an earlier one takes away.

`drop` lets go of a variable before its block ends. In `place`, `drop reminding` would stop the reminders at that line.

## Nothing is dropped by accident

A call that is neither awaited nor held would stop as soon as it had started. Nobody wants that, so it is an error:

```ista error 5025
ista async fn forgetful(id: String) -> Int:
  remind(id)
  await payments.receive()
```

:::caution[Watch out]
A [panic](/concepts/errors-and-panics/) is no way out of a block. The instance freezes with everything it holds, because it may be retried. The cleanup runs only if someone ends the instance.

A panic in live code ends its run instead, since nothing retries one. What it held of its host, such as a connection, is given back, and no other cleanup runs.
:::
