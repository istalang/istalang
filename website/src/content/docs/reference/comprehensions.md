---
title: Comprehensions
description: A comprehension builds a list from a loop, in one expression, and can leave items out. It is for a list that follows from another in one step.
references:
  - docs/spec/10-expressions-and-operators/05-comprehensions.md
next:
  - reference/field-loops
---

To make one list from another, you could begin with an empty one and push to it in a loop. A comprehension says the same in one line, and its result can be a `const`.

```ista
type Status = "draft" | "sent" | "paid"
struct Order { id: String, status: Status }

fn unpaid(orders: Array<Order>) -> Array<String>:
  [for order in orders if order.status != "paid": order.id]
```

It reads from left to right: it goes through the orders, keeps those that aren't paid, and gives the id of each.

## An array from a loop

The loop comes first, then a colon, then what each turn gives: `[for order in orders: order.id]`. It goes over anything a [`for`](/reference/loops/) takes, such as a range, a text or a map:

```ista statements
const squares = [for n in 1..=4: n * n]                                # [1, 4, 9, 16]
const labels = [for product, count in stock: `${product}: ${count}`]
```

The whole list is built at once, and all its items have one type, as in any list. A struct's fields have a [form of their own](/reference/field-loops/).

## Keeping some of the items

An `if` after the loop leaves items out. With `is`, which tests what a value looks like, it also takes the value apart, and the names it finds can be used after the colon:

```ista
fn numbers(texts: Array<String>) -> Array<Int>:
  [for text in texts if Int.parse(text) is Ok(n): n]
```

`Int.parse` gives a `Result`. For `["4", "x", "7"]` only the first and the last are `Ok`, so `numbers` gives `[4, 7]`.

## Inside a larger array

`...` puts the items of a comprehension among others:

```ista
fn menu(names: Array<String>) -> Array<String>:
  ["Home", ...[for name in names: `› ${name}`], "Log out"]
```

## When a loop is better

- **More than one statement for each item.** A block in braces fits, `[for x in xs: { const y = x * 2; y + 1 }]`, but a loop is easier to read.
- **A map as the result.** There is no comprehension for one. Fill a map in a loop, or [group](/reference/maps/) with `Map.groupBy`.
