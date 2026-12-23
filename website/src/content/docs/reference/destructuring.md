---
title: Taking values apart
description: Taking a value apart gives several of its parts names in one line. It works for tuples and structs in declarations, loops, parameters and assignments.
references:
  - docs/spec/04-types/05-tuples.md
  - docs/spec/06-functions/01-function-declarations.md
  - docs/spec/11-control-flow-and-patterns/03-patterns.md
---

Reading three fields of an order takes three lines that each repeat `order.`. A declaration can name them at once, by writing the value's form on the left of the `=`. Here, `range` is the function from [Tuples](/reference/tuples/) that gives the lowest and the highest price:

```ista
struct Item { name: String, price: Int }
struct Order { id: String, items: Array<Item>, total: Int }

fn report(order: Order) -> String:
  const Order{id, items} = order
  const low, high = range(items.map { it.price })
  `${id}: from ${low} to ${high} euros`
```

## In a declaration

A tuple is taken apart by position, a struct by the names of its fields. These lines show the variations:

```ista statements
const order = Order{id: "order-17", items: [], total: 40}
const Order{id, total as sum} = order          # total is called sum here
const struct{items} = order                    # the type needn't be named
const _, highest = range([40, 90, 20])         # _ skips a part
```

- A struct's fields you don't need are left out. A tuple needs a name or `_` for every part, since only the position tells them apart.
- `struct{…}` works for any struct, also for one [without a name](/reference/anonymous-structs/).

## The other fields

`...rest` at the end collects the fields you didn't name in a struct of their own:

```ista statements
const invoice = Order{id: "order-17", items: [], total: 40}
const struct{id, ...rest} = invoice
log.info(`${id} costs ${rest.total}`)          # rest has items and total
```

For a list, `[first, ...rest]` is refused here, because the list may be empty and then has no `first`. It belongs in a [`match`](/reference/patterns/), which has a case for that.

## In a loop and in a parameter

A loop over a map gives each key with its value, and a parameter can take its argument apart:

```ista
fn stocked(stock: Map<String, Int>) -> Int:
  let sum = 0
  for product, count in stock:
    if product != "sample": sum += count
  sum

fn area((width, height): (Int, Int)) -> Int: width * height

fn average(Order{items, total}) -> Float: total / items.length()

fn lines(stock: Map<String, Int>) -> Array<String>:
  stock.entries().map fn((product, count)): `${product}: ${count}`
```

- A pattern that names its type, as `Order{items, total}` does, needs no other type.
- A parameter taken apart has no name, so its argument is given by position, never by name.
- In the last function, the inner parentheses are the tuple's. `fn(product, count)` would be a function of two parameters.

## Assigning several at once

Variables that exist already can be assigned together. The right side is worked out first, so this swaps two values:

```ista statements
let a, b = (1, 2)
a, b = (b, a)
```

## Only what can't fail

These places have no second branch to take, so the form on the left must fit every value. A variant or a literal may not fit and is refused:

```ista error 5203
fn amount(text: String) -> Int:
  const Ok(n) = Int.parse(text)
  n
```

For those, use `match`, or a test with `is`: `if Int.parse(text) is Ok(n): …`.
