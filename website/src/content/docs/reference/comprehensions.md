---
title: Comprehensions
description: Build an array from a loop, in one expression, with a filter if you like.
references:
  - docs/spec/10-expressions-and-operators/05-comprehensions.md
  - docs/spec/08-generics-and-traits/04-built-in-traits.md
  - docs/spec/19-standard-library/03-built-in-types.md
next:
  - reference/blocks-and-loops
  - reference/computed-types
  - std/types/array
---

```ista
struct Order { id: String, total: Int, paid: Bool }

fn example(orders: Array<Order>) -> Array<String>:
  const squares = [for n in 1..=4: n * n]                 # [1, 4, 9, 16]
  const large = [for n in squares if n > 3: n]            # [4, 9, 16]
  [for order in orders if not order.paid: `${order.id} owes ${order.total}`]
```

The loop comes first, then the filter, then what each round gives.

- It runs over anything a `for` can: arrays, maps, text, ranges, and types with [`iterate`](/reference/built-in-traits/#loops).
- It builds the whole array at once.
- The value is one expression. Use a block for more: `[for x in xs: { const y = f(x); y + 1 }]`.
- All values must have one type, as in any array.

## Filter and take apart

What the filter's pattern finds can be used in the value:

```ista
fn numbers(texts: Array<String>) -> Array<Int>:
  [for text in texts if Int.parse(text) is Ok(n): n]

fn cities(stock: Map<String, Int>) -> Array<String>:
  [for city, count in stock if count > 0: city]
```

## Into another array

A comprehension can be spread among other items:

```ista
fn menu(names: Array<String>) -> Array<String>:
  ["Home", ...[for name in names: "› " + name], "Log out"]
```

There is no comprehension for maps. Use a loop, or `Map.groupBy`.

## Over a struct's fields

`[for name, value in ...order: …]` gives one item per field, and `struct{for name, value in ...order: [name]: …}` builds a struct. Neither takes an `if`. See [Field loops](/reference/computed-types/#looping-over-fields).
