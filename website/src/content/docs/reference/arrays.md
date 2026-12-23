---
title: Arrays
description: An Array is a list of items of one type, in order. How to make one, read it, change it, search and sort it, and cut a part out of it.
references:
  - docs/spec/19-standard-library/03-built-in-types.md
  - docs/spec/03-literals-and-values/01-literals.md
  - docs/spec/03-literals-and-values/03-brackets.md
  - docs/spec/10-expressions-and-operators/02-operators.md
  - src/stdlib/collections
  - src/stdlib/prelude/prelude.ista
next:
  - reference/comprehensions
  - reference/copies
---

The functions of an array, the list type of Ista, are named as in JavaScript. Two things differ: lists are equal when their items are, and a list you give to a function never comes back changed.

These lines work on the items of an order:

```ista statements
let items = [Item{name: "lamp", price: 40}, Item{name: "desk", price: 90}]
items.push(Item{name: "mug", price: 8})
const desk = items.find { it.name == "desk" }
const total = items.reduce(0) fn(sum, item): sum + item.price
items.sort() fn(a, b): b.price - a.price
```

- `find` gives the first item for which the block is true. `it` is the item, and `desk` is an `Item?`, because there may be none.
- `reduce` starts at 0 and adds each price, so `total` is 138.
- `sort` puts the dearest first. The function gives a negative number when `a` goes before `b`.

## Making and joining

`[1, 2]` is an `Array<Int>`. All items have one type, so a mixed list has its union written: `const row: Array<Int | String> = [1, "a"]`. An empty `[]` learns its type from what you put in it.

`...` puts all items of another list in: `[...first, ...second]` joins two, in place of a `concat`. It takes whatever a [`for`](/reference/loops/) does, so `[...1..=3]` is `[1, 2, 3]`.

## Reading

- **`xs[0]`** is the first item, and `xs[-1]` the last. A position outside the list panics, because it is usually a mistake in the code.
- **`xs.at(i)`** gives `none` there instead, for a position that may well be outside.
- **`xs.length()`** counts the items. **`x in xs`** looks for one with equal content.

## Changing

Only a list in a `let` can change:

```ista statements
let queue = ["Sam", "Dana"]
queue.push("Kim")                # at the end
const last = queue.pop()         # takes the last one: a String?
queue[0] = "Alex"                # replaces an item that is there

let shelf = [Item{name: "lamp", price: 40}]
shelf[0].price = 35              # changes an item where it is
```

`pop` gives an optional, since the list may be empty.

## Finding, mapping, sorting

With `const xs = [3, 1, 2]`:

| Call | Gives |
| --- | --- |
| `xs.find { it > 1 }` | `3`, or `none` where nothing fits |
| `xs.filter { it > 1 }` | `[3, 2]` |
| `xs.map { it * 10 }` | `[30, 10, 20]` |
| `xs.some { it > 2 }` | `true`: at least one |
| `xs.every { it > 2 }` | `false`: not all |
| `xs.reduce(0) fn(sum, x): sum + x` | `6` |

Two functions change the list and give nothing, so `const sorted = xs.sort()` isn't what you want:

- **`xs.sort()`** puts the smallest first. Text goes by its characters' codes, so `"Zoe"` stands before `"anna"`. For another order, a function follows: `xs.sort() fn(a, b): b - a`.
- **`xs.reverse()`** turns the order round.

There is no `forEach`: use a `for`. [Array](/std/types/array/) lists every function.

## Slices are copies

A [range](/reference/ranges/) in the brackets cuts a part out. It takes what is there, so ends outside the list are cut and never panic. Assigning to a slice replaces that part, by more or fewer items if you like:

```ista statements
let numbers = [10, 20, 30, 40]
const middle = numbers[1..3]     # [20, 30]
const allButLast = numbers[..-1] # [10, 20, 30]
numbers[1..3] = [5]              # numbers is [10, 5, 40], middle is as before
```

To build a list from a loop, there are [comprehensions](/reference/comprehensions/). When two names lead to one list and it is changed through one, the compiler asks for a [`clone`](/reference/copies/).
