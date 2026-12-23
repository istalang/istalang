---
title: Marks
description: A mark is the word ista or live before a function. It decides which functions the code may call and which values it may hold, and the compiler checks both.
references:
  - docs/spec/09-marks/01-marks-and-the-data-rule.md
next:
  - reference/mark-parameters
---

Durable code is saved, and live code belongs to a running process. One must not end up holding what only the other can keep, so each function's mark says which kind it is. Here a plain function, two durable ones and a live one work together:

```ista
from '/std/runtime' import * as runtime

fn total(items: Array<Item>) -> Int:                    # plain: calculates
  items.reduce(0) fn(sum, item): sum + item.price

ista async fn checkout(id: String, items: Array<Item>) -> Result<String>:
  await askCard(id, total(items))                       # durable calls plain and durable

ista async fn askCard(id: String, euros: Int) -> Result<String>:
  await runtime.delegate charge(id, euros)              # hands live work over

live async fn charge(id: String, euros: Int) -> Result<String>:
  await cardService(id, euros)                          # live: waits in memory
```

[Durable and live code](/concepts/durable-and-live/) helps you choose between them.

## Who may call whom

| Code | May call |
| --- | --- |
| plain: `fn` | plain |
| durable: `ista fn`, `ista async fn` | plain and `ista` |
| live: `live fn`, `live async fn` | plain and `live` |

The same holds for calls you don't see. An operator, a `for` loop or a cleanup may call a function of your type, and that function's mark counts too.

Two bridges lead across:

- Durable code hands live work over with `runtime.delegate`, as a [job](/reference/jobs/).
- Live code calls durable code [into an instance](/reference/instances/), with `runtime.run` or `rt.call`.

A direct call is refused:

```ista error 5607
ista async fn hurry(id: String) -> Result<String>:
  await charge(id, 40)
```

## What code may hold

Some values belong to one kind of code. A [future](/reference/futures/) of durable code, an [inbox](/reference/inboxes/), a [slot](/reference/slots/) and a timer are durable. An open connection is live. A function that touches such a value needs its mark, even if it never waits.

That includes a struct with one inside. `Desk` holds an inbox, so this function is refused although it only reads the name:

```ista error 5609
from '/std/inbox' import Inbox

struct Desk { name: String, questions: Inbox<String> }

fn label(desk: Desk) -> String: "Desk " + desk.name
```

With `ista fn label` it compiles.

- **Constants of a file** are plain, so `const questions = Inbox.create<String>()` is refused. An [`ista const`](/reference/instances/) can hold an inbox.
- **One struct can't hold both kinds,** because no code could then touch it.
- **A function as a value** can be held by any code, whatever its mark, because holding it calls nothing.

## What takes a mark, and what doesn't

Most functions need no mark. Leave it out until the function waits, or touches something durable or live. The compiler never adds one for you, because the mark tells everyone who reads the function where it can be used. When one is missing, the message names the call or the value that asks for it, and the word to add.

## Async functions without a mark

An `async fn` without a mark works in both kinds of code. It takes the mark of the code that calls it:

```ista
from '/std/time' import * as time

async fn pause(): await time.delay(1s)
```

Called from durable code, `pause` is saved at its `await`. Called from live code, it waits in memory. In return it can call only plain functions and others that work for both, such as `time.delay`.

It can't have type parameters, the `<T>` of a [generic function](/reference/generics/). With those, [name the mark as a parameter](/reference/mark-parameters/). An `async fn` declared inside another function also needs its mark written.

## Lambdas get theirs from where they stand

A function written in place, such as `fn(sum, item): …`, takes the mark its body needs, within what the code around it allows. In durable code it can therefore send to an inbox, and you write no mark on it.
