---
title: Values and handles
description: A value, such as a number or a list, is copied when it is given away, so nobody else can change yours. A handle, such as an inbox, leads everyone to the same thing.
references:
  - docs/spec/07-variables-and-references/02-value-semantics-and-handles.md
  - docs/spec/07-variables-and-references/03-references.md
  - docs/spec/05-declarations/04-shared-structs.md
next:
  - reference/copies
  - reference/references
---

In most languages, a list you give to a function may come back changed. To know what your list holds, you must read that function, and every function it calls. In Ista it can't happen, because a list is a value, as a number is. So you can read each function on its own.

## A value is yours alone

Numbers, text, structs, enums, arrays and maps are **values**. Giving one away gives a copy, whether you assign it, pass it or return it. Two values are equal when their contents are:

```ista statements
const order = Order{id: "17", items: [Item{name: "Lamp", price: 40}], total: 40}
const free = Order{...order, total: 0}       # a changed copy
const same = order == Order{...free, total: 40}   # true
```

`...order` fills in the fields that aren't written. `order` itself keeps its total of 40.

A `const` can't change at any depth: not the order, not its list, not an item in the list. What should change stands in a `let`.

## A copy is written as `clone`

A copied list isn't really copied at once. Both names read the same memory until one of them changes the list, and only then is the copy made. For a long list that takes time, so Ista wants it to be visible in the code. It refuses a change that would copy silently:

```ista error 5230
fn withGift(items: Array<Item>) -> Int:
  let more = items
  more.push(Item{name: "Gift", price: 0})
  more.length() - items.length()
```

`let more = clone(items)` is the fix, and your editor offers to write it. Without a change to the list, or once the first name is no longer used, no `clone` is needed.

Only lists and maps ask for this. Setting a field in a copy of a struct needs nothing:

```ista
fn withoutCharge(order: Order) -> Order:
  let after = order
  after.total = 0
  after
```

## A handle leads to one shared thing

Some things must exist once, and everyone should mean the same one: a queue of messages, a running call, a counter that several functions raise. A variable for such a thing holds a **handle**, which leads to it. Copying the handle copies only the way there.

Inboxes and running calls are handles. You declare one of your own as a [`shared struct`](/reference/shared-structs/):

```ista
shared struct Counter { count: Int = 0 }

fn visit(counter: Counter): counter->count += 1

fn visitTwice() -> Int:
  const first = new Counter{}
  const second = first
  visit(first)
  visit(second)
  first->count              # 2
```

`new` makes the counter, and `->` reads or changes a field behind the handle, where a plain struct has a dot. So shared data can be recognized wherever it is used. The two names lead to one counter:

```mermaid
flowchart LR
  A["first"] --> C["Counter: count 2"]
  B["second"] --> C
```

`==` on handles asks whether both lead to the same thing, not whether the contents are alike. A `const` handle always leads to the same thing, but that thing can change, as `first` shows.

## Changing the caller's variable is visible

Sometimes a function should change a list that its caller has. Then both sides write `&`:

```ista
fn addGift(cart: &Array<Item>): cart.push(Item{name: "Gift", price: 0})

fn packed(items: Array<Item>) -> Array<Item>:
  let cart = clone(items)
  addGift(&cart)
  cart
```

The `&` holds for that one call. A function can't keep it, so nobody can change your variable later. [Changing the caller's variable](/reference/references/) has the rules.

## Another instance always gets a copy

A handle leads to something in the memory of one [instance](/concepts/instances-and-messages/), and instances share no memory. So a handle can't be sent to another instance, and the compiler refuses to try:

```ista error 5644
ista fn start():
  const counter = new Counter{}
  spawn visit(counter)
```

A value can go, and arrives as a copy. Here that would be the number itself, `counter->count`. To tell another instance about later changes, send it a message.
