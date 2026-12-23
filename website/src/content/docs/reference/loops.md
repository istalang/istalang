---
title: Loops
description: A for goes through the items of a list, a map, a text or a range, and a while repeats as long as a condition holds. How to leave them early, and what can't change inside.
references:
  - docs/spec/11-control-flow-and-patterns/01-conditionals-and-loops.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/08-generics-and-traits/04-built-in-traits.md
next:
  - reference/built-in-traits
  - reference/field-loops
---

A `for` does something for each item, and a `while` goes on until something is so. This `for` looks for the first order above a limit:

```ista
fn firstLarge(orders: Array<Order>, limit: Int) -> Order?:
  for order in orders:
    if order.total > limit: return order
  none
```

`return` leaves the loop and the function together. If no order is large enough, the loop ends by itself, and `none` is the function's last value.

## `for` goes through anything with items

- **A list or a range:** `for order in orders:`, `for page in 1..=5:`.
- **A map,** with a name for the key and one for the value: `for product, count in stock:`.
- **A text,** character by character: `for letter in name:`.

For the position too, go through the positions: `for i in 0..xs.length():`, and read `xs[i]`. Your own types can stand in a `for` once they [say how](/reference/built-in-traits/), and a struct's fields have a [loop of their own](/reference/field-loops/).

A loop is a statement and gives no value. To build a list from one, there is the [comprehension](/reference/comprehensions/), used here for the inner loop:

```ista
fn priceTable(prices: Array<Int>) -> Array<String>:
  let rows: Array<String> = []
  for count in 1..=3:
    const row = [for price in prices: String(price * count)]
    rows.push(`${count}: ${row.join(" ")}`)
  rows
```

For the prices 5 and 8, it gives `1: 5 8`, `2: 10 16` and `3: 15 24`.

## `while`

`while` runs its body as long as its condition holds. `while true:` goes on until a `break` or a `return`. A function that ends in one without a `break` needs no value after it, since that place is never reached:

```ista
fn rounds(euros: Int) -> Int:
  let sum = 1
  let count = 0
  while true:
    if sum >= euros: return count
    sum *= 2
    count += 1
```

## Leaving early

`break` ends the loop, and `continue` goes on with its next turn. Both mean the innermost loop. To reach one around it, give that loop a name:

```ista
fn firstShared(mine: Array<String>, theirs: Array<String>) -> String?:
  let found: String? = none
  search: for a in mine:
    for b in theirs:
      if a == b:
        found = a
        break search
  found
```

`continue search` would go on with the next `a`.

## Changing what you loop over

A list or a map can't be changed inside a loop over it, because it would no longer be clear what the loop goes through:

```ista error 5230
fn withCopies() -> Array<String>:
  let names = ["lamp", "desk"]
  for name in names: names.push(name + " copy")
  names
```

`for name in clone(names):` says it: the loop goes through what the list was at the start, and `names` may change.

The loop's variable can't be changed either, so `item.price += 1` is refused. Go by position, and change the item in its list:

```ista
fn raised(items: Array<Item>) -> Array<Item>:
  let changed = clone(items)
  for i in 0..changed.length(): changed[i].price += 1
  changed
```

## Waiting inside a loop

A loop in an async function may `await` in its body. In durable code each `await` [saves](/concepts/awaits-and-commits/), and after a restart the loop goes on in the same turn.

An `await` for each of thousands of items therefore saves thousands of times. Do many items between two awaits instead.
