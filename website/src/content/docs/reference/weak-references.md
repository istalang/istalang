---
title: Watching without holding
description: A WeakRef leads to a value without keeping it alive, and tells when the value is gone. It is for lists of listeners, and for a child that needs something of its parent.
references:
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/15-concurrency/03-inboxes.md
---

Holding a value keeps it alive, which is wrong for someone who only wants to reach it while it exists. A shop that sends news to its visitors shouldn't keep the inbox of one who has left. So it holds each inbox weakly:

```ista
from '/std/inbox' import Inbox

ista const visitors = new Shared<Array<WeakRef<Inbox<String>>>>{value: []}

ista fn join(news: Inbox<String>): visitors->value.push(WeakRef(news))

ista fn announce(text: String):
  for visitor in clone(visitors->value):
    visitor.deref()?.send(text)       # nothing happens for one who has left
```

`visitors` is a list that the whole instance shares. Each visitor's own code holds its inbox. When that code lets go, the inbox is gone, although the list still has its reference. The compiler asks for `clone` because it can't rule out that a call in the loop changes the list.

## `WeakRef` and `deref()`

`WeakRef(inbox)` makes a weak reference to `inbox`. `deref()` gives the inbox, or `none` once nothing holds it any longer. With `?.`, the message is sent only if it is still there.

- It works for anything with a cleanup of its own: an inbox, a slot, a running call, a shared struct that has a [`dispose`](/reference/disposable-types/).
- What `deref()` gives is an ordinary holder. Kept in a variable, it keeps the inbox alive until the block ends, so use it in one line where you can.
- Two weak references are equal when they lead to the same value.
- It can't be sent to another instance.

To keep something about each value for as long as the value exists, use a `WeakMap` from [`/std/collections`](/std/collections/).

## Knowing when it is gone

`disposed()` gives a [future](/reference/futures/) that arrives when the value goes. In a [`select`](/reference/select/) it ends work that nobody needs any more:

```ista
from '/std/time' import * as time

ista async fn greetDaily(visitor: WeakRef<Inbox<String>>):
  while true:
    await select:
      case time.delay(1d): visitor.deref()?.send("Good morning")
      case visitor.disposed(): return
```

If the value has already gone, `disposed()` is ready at once.

## Parents and children

A room keeps a list of its guests, and each guest wants to reach the room. If both hold each other, neither ever loses its last holder, and what they hold is never cleaned up. Where that includes something that needs cleanup, such as an inbox, the compiler refuses the code that would close the circle:

```ista error 5721
shared struct Hall { news: Inbox<String>, guests: Array<Visitor> = [] }
shared struct Visitor { name: String, hall: Hall }

ista fn enter(hall: Hall, name: String):
  hall->guests.push(new Visitor{name, hall})
```

The guest doesn't need the whole room, only its inbox, and a weak reference to that is enough:

```ista
shared struct Room { news: Inbox<String>, guests: Array<Guest> = [] }
struct Guest { name: String, news: WeakRef<Inbox<String>> }

ista fn enter(room: Room, name: String):
  room->guests.push(Guest{name, news: WeakRef(room->news)})

ista fn say(guest: Guest, text: String):
  guest.news.deref()?.send(guest.name + ": " + text)
```

The room holds its guests, and nothing holds the room from below. When the last one outside lets go of it, the room, its guests and its inbox all go.

A `WeakRef` to the room itself is possible only if `Room` has a `dispose` of its own, since only then is there a moment at which it is gone.
