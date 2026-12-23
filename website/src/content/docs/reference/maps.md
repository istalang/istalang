---
title: Maps
description: A Map keeps values by key, in the order the keys were first set. How to make one, read it safely, change it, go through it, and group a list by key.
references:
  - docs/spec/19-standard-library/03-built-in-types.md
  - docs/spec/03-literals-and-values/01-literals.md
  - docs/spec/03-literals-and-values/03-brackets.md
---

A list finds a value by its position. A map finds it by a key of your own, such as the name of a product.

This one is a shop's stock, a number for each product:

```ista
fn sell(stock: Map<String, Int>, product: String) -> Map<String, Int>:
  let left = clone(stock)
  if (left.get(product) ?? 0) > 0: left[product] -= 1
  left
```

`get` gives `none` for a product the shop doesn't know, and `?? 0` puts a zero in its place. After that test the key is there, so `left[product]` is safe. [`clone`](/reference/copies/) makes a copy to change, since `stock` belongs to the caller.

## Making one

```ista statements
const stock = ["lamp": 4, "chair": 6]
const empty: Map<String, Int> = [:]
const more = [...stock, "desk": 2, "lamp": 5]
```

`...` puts all entries of another map in, and of two equal keys the later one wins, so `more["lamp"]` is 5. Keys are expressions. Text is therefore quoted, and `[lamp: 4]` would use a variable called `lamp`.

A spread alone makes no map: `[...stock]` is a list of pairs. It takes a `key: value` beside it.

## Reading

- **`stock["lamp"]`** gives the value, and panics when the key is missing.
- **`stock.get("lamp")`** gives an optional. `stock.get("lamp") ?? 0` is the usual form.
- **`"lamp" in stock`** says whether the key is there.
- **`stock.size()`** counts the entries. There is no `length()`.

:::caution[Watch out]
In a map whose values may be `none`, `get` gives `none` for such a value and for a missing key alike. Only `in` tells them apart.
:::

## Adding and removing

```ista statements
let stock = ["lamp": 4, "chair": 6]
stock["desk"] = 2                      # adds the key, or replaces its value
stock["lamp"] -= 1                     # panics if the key is missing
const removed = stock.delete("chair")  # true: it was there
```

The map must be in a `let`.

## Going through one

A `for` gives each key with its value, in the order the keys were first set. Replacing a value keeps its place:

```ista
fn list(stock: Map<String, Int>) -> Array<String>:
  let lines: Array<String> = []
  for product, count in stock:
    lines.push(`${product}: ${count}`)
  lines
```

`stock.keys()` and `stock.values()` give each as a list. [Map](/std/types/map/) has every function.

## What can be a key

Any value can, and keys are compared by content. So a [tuple](/reference/tuples/), a few values in parentheses, makes a key of two parts:

```ista statements
const seats = [("A", 1): "Sam", ("A", 2): "Dana"]
const first = seats[("A", 1)]          # "Sam"
```

A struct or an enum works the same way. Two maps are equal when they have equal entries, whatever their order.

## Grouping

`Map.groupBy` makes a map from each key to the items that have it:

```ista
struct Customer { name: String }
struct Order { id: String, customer: Customer }

fn byCustomer(orders: Array<Order>) -> Map<String, Array<Order>>:
  Map.groupBy(orders) { it.customer.name }
```

[Comprehensions](/reference/comprehensions/), which build a list from a loop, don't build maps. For anything but grouping, fill one in a loop.
