---
title: Something of your own to wait for
description: An awaitable is a type that await and select can wait on. Declaring one gives a wait that futures and inboxes don't offer, such as waiting until three people have arrived.
references:
  - docs/spec/15-concurrency/02-futures-and-resolvers.md
  - docs/spec/19-standard-library/01-prelude.md
---

Most waits are made from the ones you have: a call, a timer, an inbox. An async function that awaits several of them is nearly always enough. But a type that you hand to others, such as a barrier that lets everyone through once enough have come, reads best as something to `await`.

This barrier opens when `needed` calls have arrived:

```ista
shared struct Barrier:
  needed: Int
  arrived: Int = 0
  waiting: Array<Resolver<Unit, Ista>> = []

ista fn onAwait(self: Barrier, done: Resolver<Unit, Ista>):
  if self->arrived >= self->needed: done.resolve(())
  else: self->waiting.push(done)

ista fn arrive(self: Barrier):
  self->arrived += 1
  if self->arrived == self->needed:
    for done in self->waiting: done.resolve(())
    self->waiting = []
```

It is a [shared struct](/reference/shared-structs/), so all who hold it see one count. A tour starts when its barrier opens, or after an hour:

```ista
from '/std/time' import * as time

ista async fn tour(everyone: Barrier) -> String:
  await select:
    case everyone: "all here"
    case time.delay(1h): "leaving without the rest"
```

## `onAwait` makes a type awaitable

A type can be awaited when it has a function `onAwait`. `await everyone` calls it, and so does a case of a `select`. It starts the wait and returns at once, since it can't wait itself. Its mark says which code can await the type, here durable code.

The function gets a **resolver**, the thing that answers this one wait. `Resolver<Unit, Ista>` says what `await` will give, here nothing, and the kind of code that waits.

The shortest `onAwait` hands the resolver on to a [future](/reference/futures/), which answers when it arrives:

```ista
from '/std/inbox' import Inbox

struct Doorbell { rings: Inbox<String> }

ista fn onAwait(self: Doorbell, done: Resolver<String, Ista>):
  self.rings.receive().onAwait(done)

ista async fn visitor(bell: Doorbell) -> String: await bell
```

The `receive()` then lives exactly as long as somebody waits.

## A resolver answers a wait

- **`done.resolve(value)`** gives the wait its value, and the waiting code goes on. A second time panics, because a wait has one answer.
- **`done.tryResolve(value)`** does the same if there was no answer yet, and says with a `Bool` whether it was the first.
- **It must be answered or kept.** `Barrier` keeps it in a list, `Doorbell` gives it to a future. If `onAwait` lets go of it without either, nothing could ever end the wait, so the waiting code panics.

## Cancelled waits

A wait ends without an answer when another case of its `select` wins, or when the waiting call is let go of. Its resolver is then **cancelled**, and resolving it does nothing. That is why `Barrier` needn't remove those who gave up.

If there is something to tidy up, `done.onCancel { … }` runs it at that moment. It never runs after the resolver has answered.

## Racing safely

`Resolver.at(done, n)` makes a resolver for one of several things you wait for. The first that arrives answers `done` with its number and its value:

```ista
struct Desks { inboxes: Array<Inbox<String>> }

ista fn onAwait(self: Desks, done: Resolver<(Int, String), Ista>):
  for n in 0..self.inboxes.length():
    self.inboxes[n].receive().onAwait(Resolver.at(done, n))

ista async fn next(desks: Desks) -> String:
  const (desk, question) = await desks
  `desk ${desk}: ${question}`
```

The other inboxes keep their messages, as after a `select`.

`Resolver.of { … }` makes a resolver that runs your code with the value when it arrives. With it you can watch a future without waiting.

:::caution[Watch out]
That code runs a moment later, as a step of its own. By then another case of a `select` may have won, and a message it was given is lost: it is out of the inbox, and nobody has it. To change a value on its way, await it in an async function and return the new one.
:::
