---
title: What can leave an instance
description: Sendable values are data that is complete by itself, so it may go to another instance or to the host. The compiler works out which types are sendable and refuses the others.
references:
  - docs/spec/07-variables-and-references/04-sendable-and-inert-types.md
  - docs/spec/06-functions/04-function-types-and-closures.md
  - docs/spec/08-generics-and-traits/04-built-in-traits.md
---

Instances share no memory, so whatever goes from one to another goes as a copy. A copied order is still an order. A copied inbox would be another inbox that nobody reads, so it isn't allowed. Here an order goes to an instance of its own:

```ista
ista async fn placeAll(orders: Array<Order>):
  for order in orders: spawn place(order)
```

`Order` holds text, numbers and a list of items, so the new instance gets a full copy. An inbox given along is refused:

```ista error 5644
from '/std/inbox' import Inbox

ista async fn placeWith(id: String, payments: Inbox<Int>):
  spawn payFrom(id, payments)

ista async fn payFrom(id: String, payments: Inbox<Int>):
  log.info(`${id}: ${await payments.receive()}`)
```

The new instance can make an inbox of its own as an [`ista const`](/reference/instances/), and others reach it by calling a function there.

## Plain data can, handles can't

| Can leave | Can't leave |
| --- | --- |
| numbers, text, `Bool`, `none` | futures, inboxes, slots |
| structs, enums, tuples, lists and maps of these | shared structs, `Shared`, `WeakRef` |
| `Instance`, so that others can wait for its end | plain functions |
| functions of a `sendable fn` type | `any(…)`, unless it asks for `Sendable` |

You declare nothing. The compiler looks at what a type is made of, and one part that can't leave keeps the whole value in.

The table holds for `spawn`, for calls into an instance and for what a [job](/reference/jobs/) is given. What goes to the host becomes [JSON](/reference/json-values/), which allows less: no functions and no `Instance`.

## Functions that can be sent

A function written in place remembers the variables it uses. It can be sent if all of them are sendable constants. A `let` can't go along, because the function would share it with the code around it, and two instances share nothing:

```ista error 5647
ista async fn remindAll(names: Array<String>):
  let sent = 0
  for name in names: sent += 1
  spawn report(sent)
```

`spawn report(sent)` is short for `spawn { report(sent) }`, a function that uses `sent`. A constant made first fixes the value at that moment:

```ista
ista async fn countAll(names: Array<String>):
  let sent = 0
  for name in names: sent += 1
  const total = sent
  spawn report(total)
```

A function that takes such a function says so in its type. Then the compiler checks each one where it is given:

```ista
ista fn inBackground(work: sendable ista async fn() -> Unit):
  spawn(work)
```

A `sendable fn` goes only to an instance, never to the host. It fits wherever a plain `fn` is expected, but not the other way round.

## In generic code

A [type parameter](/reference/generics/) may stand for any type, sendable or not. A function that sends a `T` asks for it with a condition:

```ista
ista fn later<T: Sendable>(value: T, use: sendable ista async fn(T) -> Unit):
  spawn { use(value) }
```

## Values that need no cleanup

`Inert` is a wider group: values that hold nothing needing [cleanup](/reference/disposal/). Every sendable value is inert, and so is a `Shared<Int>`, which can't leave its instance but needs no cleanup either. A future or an inbox isn't inert.

You meet the word in libraries that keep a function you give them, as in `fn onChange(listener: inert fn() -> Unit)`. Such a function may use inert values only. If it could hold a call or an inbox, it might hold the very thing that keeps it, and neither would ever be let go of. A [weak reference](/reference/weak-references/) is the way out there.
