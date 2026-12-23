---
title: Shared structs
description: A shared struct is made once and reached from many places. Every copy of it leads to the same fields, so a change made in one place is seen in all.
references:
  - docs/spec/05-declarations/04-shared-structs.md
  - docs/spec/10-expressions-and-operators/02-operators.md
next:
  - reference/disposable-types
  - reference/weak-references
---

Structs and lists are values: whoever is given one has a value of their own. That keeps code apart that should stay apart, but sometimes several parts of a program must change one thing. For that, a struct is declared `shared`.

Here two calls run side by side and raise the same counter after a minute:

```ista
shared struct Counter:
  name: String
  count: Int = 0

ista async fn visit(page: String, visits: Counter):
  await time.delay(1m)                   # who stays for a minute counts
  visits->count += 1
  log.info(page)

ista async fn example() -> Int:
  const visits = new Counter{name: "visits"}
  const first = visit("home", visits)
  const second = visit("prices", visits)
  await first
  await second
  visits->count                          # 2
```

An ordinary struct would give each call a constant counter of its own, and the one in `example` would stay at 0.

## Made with `new`, read with `->`

`new Counter{…}` makes one, with fields and defaults as in any [struct](/reference/structs/). `->` reads or changes a field. A dot is refused, so that every place that touches shared data can be seen:

```ista error 5221
fn countOf(visits: Counter) -> Int: visits.count
```

- **Methods are called with a dot,** as always. They need no `&` to change a field: in `fn increase(self: Counter)`, write `self->count += 1`.
- **A `const` may hold one that changes.** The constant always leads to the same counter, while the counter's fields can change.
- **One that may be missing** is read with `?->`: `found?->count`.
- **A field isn't enough for a [trait](/reference/traits/) that asks for `fn get name`,** because it is read with `->` and not with a dot. Declare a getter beside the struct: `fn get name(self: Counter) -> String: self->name`.

## Every copy leads to the same fields

A shared struct is a [handle](/concepts/values-and-handles/), a value that leads to something. Assigning it, passing it or putting it in a list copies the way there, not the fields. `==` asks whether two handles lead to the same one:

```ista statements
const lamps = new Counter{name: "lamps"}
const same = lamps
const other = new Counter{name: "lamps"}
log.info(`${lamps == same}, ${lamps == other}`)       # true, false
```

A field may hold the shared struct itself: `shared struct Node { next: Node? }`.

## The whole value

`*visits` is a plain value with all the fields as they are now. It no longer changes with the counter, so it is what you compare, match or send:

```ista statements
const visits = new Counter{name: "visits", count: 5}
const saved = *visits
*visits = struct{name: "visits", count: 0}            # replaces every field at once
const again = new Counter{...saved}                   # a second counter, at 5
log.info(`${saved.count}, ${visits->count}, ${again->count}`)     # 5, 0, 5
```

`saved` is a [struct without a name](/reference/anonymous-structs/), so its fields are read with a dot. A pattern can't take `visits` itself apart: write `match *visits:`.

## One shared value

For a single value you don't need a struct of your own. `Shared` holds one of any type, in a field called `value`:

```ista
fn addAll(total: Shared<Int>, prices: Array<Int>):
  for price in prices: total->value += price

fn sum() -> Int:
  const total = new Shared{value: 0}
  addAll(total, [40, 250])
  total->value                           # 290
```

A `Shared<Int>` can't go where a `Shared<Int?>` is asked. Someone there could put `none` in it, and you would read it as an `Int`.

## It stays in its instance

A shared struct belongs to the memory of one [instance](/concepts/instances-and-messages/). It can't be sent to another, given to the host or written as JSON, because a copy elsewhere couldn't lead back to the same fields. Send `*visits` in its place.

In durable code it is saved with the instance. After a restart, all the copies still lead to one counter.

A shared struct can clean up after itself when nothing holds it any longer: see [A resource of your own](/reference/disposable-types/). Two that hold each other need [a reference that doesn't hold](/reference/weak-references/).
