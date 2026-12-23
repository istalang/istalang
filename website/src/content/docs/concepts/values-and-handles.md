---
title: Values and handles
description: Numbers, structs, arrays and maps are values, so everyone has their own. Shared structs, inboxes and futures are handles, so everyone has the same one.
references:
  - docs/spec/07-variables-and-references/02-value-semantics-and-handles.md
  - docs/spec/07-variables-and-references/03-references.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/05-declarations/04-shared-structs.md
  - website/src/content/docs/reference/closures.md
  - docs/spec/07-variables-and-references/04-sendable-and-inert-types.md
  - docs/spec/10-expressions-and-operators/02-operators.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
next:
  - concepts/lifetimes
  - reference/shared-structs
  - reference/references
---

In most languages, giving a list to a function means it may change your list. Here it can't. An array is a value, like a number:

```ista statements
const mine = [1, 2]
let yours = clone(mine)
yours.push(3)
const lengths = (mine.length(), yours.length())   # (2, 3)
```

So you can read a function on its own. Nothing it holds changes because of code somewhere else.

## Values

Structs, enums, tuples, arrays, maps and text are values. Two are equal when their contents are:

```ista statements
const a = Point{x: 1, y: 2}
const b = Point{x: 1, y: 2}
const same = a == b            # true
```

`const` goes all the way down. In a `const` list of structs, you can't change the list or the structs. To change a value, keep it in a `let`, or build a changed copy:

```ista statements
let here = Point{x: 1, y: 2}
here.x = 5
const there = Point{...here, y: 9}
```

### Why you must write `clone`

Giving a value away costs nothing, since both sides read the same memory until one of them writes. That write makes the copy. Ista wants to see such a copy in your code, so it asks for `clone` where a second holder is about to change its own:

```ista error 5230
fn withOne(numbers: Array<Int>) -> Int:
  let more = numbers
  more.push(1)
  more.length() - numbers.length()
```

Write `let more = clone(numbers)`. The compiler says where, and your editor can insert it. Without a write, no `clone` is needed.

## Changing the caller's variable

Sometimes a function should change what its caller has. Then both sides say so, with `&`:

```ista
fn addTax(price: &Int): price += div(price * 20, 100)

fn total() -> Int:
  let price = 500
  addTax(&price)
  price                      # 600
```

A `&` lasts only for the call. It can't be stored, so nobody keeps a way to change your variable later. [References](/reference/references/) has the rules.

## Handles

Some things exist once, and everybody should mean the same one: a counter that two tasks share, a message queue, a running call. These are handles. Copying a handle gives you the same thing again:

```ista
shared struct Counter { value = 0 }

fn countTwice() -> Int:
  const first = new Counter{}
  const second = first                  # the same counter
  second->value += 1
  first->value                          # 1
```

You can see it in the code: a shared struct is made with `new`, and its fields are reached with `->` where a value's use `.`.

`Slot`, `Inbox`, `Future`, `WeakRef` and `Instance` are handles too. For one value to share, there is `Shared`: `new Shared{value: 0}`.

`==` on handles asks whether they are the same one, not whether their contents match. And a `const` handle can't be pointed elsewhere, but what is behind it can change.

## Between instances, everything is copied

A handle reaches only within one running program. Values can go to another instance or to your host, and they are copied on the way:

```ista error 5644
ista fn start():
  const counter = new Counter{}
  spawn work(counter)
```

Send a value instead, or a message. [Instances and messages](/concepts/instances-and-messages/) shows how.

:::caution[Watch out]
A function you write inside another one shares its `let` variables instead of copying them. If it changes `count`, you see it, and the other way round. [Closures](/reference/closures/) has more.
:::
