---
title: Shared structs
description: A shared struct has an identity. Every copy of it leads to the same fields, so a change through one is seen through all.
references:
  - docs/spec/05-declarations/04-shared-structs.md
  - docs/spec/07-variables-and-references/02-value-semantics-and-handles.md
  - docs/spec/07-variables-and-references/04-sendable-and-inert-types.md
  - docs/spec/10-expressions-and-operators/02-operators.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/08-generics-and-traits/06-shapes.md
next:
  - concepts/values-and-handles
  - reference/disposal
  - reference/structs-and-tuples
---

```ista
shared struct Counter:
  name: String
  count: Int = 0

fn increase(self: Counter):
  self->count += 1

fn example() -> Int:
  const visits = new Counter{name: "visits"}
  const same = visits                    # the same counter, not a copy
  visits.increase()
  same.increase()
  visits->count                          # 2
```

Structs, arrays and maps are [values](/concepts/values-and-handles/): giving one away gives a copy. When several parts of a program must change one thing, declare it `shared`.

## Using one

| Write | To |
| --- | --- |
| `new Counter{…}` | make one. `new` is only for shared structs, and they always need it |
| `counter->count` | read or change a field |
| `*counter` | read all the fields as one plain value, or replace them |
| `counter.increase()` | call a method, or read a [getter](/reference/structs-and-tuples/#getters) |
| `first?->next` | read through an optional one |

`counter.count` is an error: `->` marks every place where shared data is touched.

A `const` can hold one and still change what is behind it. Only the handle is constant.

```ista statements
const visits = new Counter{name: "visits", count: 5}
const saved = *visits                    # a plain copy of the fields now
visits->count = 0
const again = new Counter{...saved}      # a second counter, from those fields
const different = visits == again        # false: == asks whether they are the same one
```

## Shared, for one value

For a single value there is no need to declare a struct. `Shared<T>` holds one:

```ista
fn addAll(total: Shared<Int>, items: Array<Int>):
  for item in items: total->value += item

fn example() -> Int:
  const total = new Shared{value: 0}
  addAll(total, [1, 2, 3])
  total->value                           # 6
```

## Where it can go

- It stays in the instance that made it. It can't be sent to another instance, given to the host or written as JSON. Send `*counter`, the plain value.
- It is saved with the instance, in durable code: after a restart, every copy still leads to the same fields.
- It may hold itself: `shared struct Node { next: Node? }`.
- A `Shared<Int>` isn't a `Shared<Int?>`. Both sides can write, so the types must match exactly.
- Patterns don't take one apart. Match on `*counter`.

It may say which traits it meets with `implements`. It can't meet a [shape](/reference/type-conditions/#shapes), which is about plain fields.

## Cleaning up

A module can declare `dispose` beside its shared struct. The runtime calls it when nothing holds the value any longer. [Holding and disposal](/reference/disposal/) explains it.
