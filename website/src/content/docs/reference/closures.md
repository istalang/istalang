---
title: Functions as values
description: A function is a value you can pass, store and return. One written in place can use the variables around it, and remembers them.
references:
  - docs/spec/06-functions/04-function-types-and-closures.md
next:
  - reference/sendable-values
  - reference/parameter-words
---

A list can filter itself, but it can't know which items you want. So `filter` takes a function that decides, and you write that function where you need it:

```ista
struct Item { name: String, price: Int }

fn dear(items: Array<Item>, limit: Int) -> Array<String>:
  const chosen = items.filter(fn item: item.price > limit)
  chosen.map(fn item: `${item.name}: ${item.price} euros`)
```

A function written in place, without a name, is a **lambda**. `filter` calls the first one with each item and keeps those for which it gives `true`. `map` calls the second and collects the texts it gives.

The first lambda uses `limit`, which belongs to `dear`. A function together with the variables it remembers is a **closure**.

## Writing one in place

| Written | For |
| --- | --- |
| `fn x: x * 2` | one parameter |
| `fn(a, b): a + b` | several, or none: `fn(): 5` |
| `fn(x): { log.info(x); x.length() }` | several statements |
| `fn((product, count)): product` | one value, a tuple here, [taken apart](/reference/destructuring/) |
| `async fn(id): await load(id)` | one that waits |

- **Types come from the place.** `filter` on an `Array<Item>` passes an `Item`, so `item` needs no type. A lambda put in a constant has no such place, so there you write it: `const double = fn(x: Int): x * 2`.
- **`return` leaves only the lambda,** not the function around it. `break` and `continue` can't leave it.

As the last argument, a lambda can also stand [after the call](/reference/trailing-lambdas/): `items.filter { it.price > limit }`.

## What it remembers

A lambda can outlive the function that made it. This counter is still counting after `counter` has returned:

```ista
fn counter() -> fn() -> Int:
  let count = 0
  fn(): { count += 1; count }

fn example() -> Array<Int>:
  const next = counter()
  const other = counter()
  [next(), next(), other()]              # [1, 2, 1]
```

- **A `let` is shared.** A change on either side is seen on the other. Each call of `counter` makes a new `count`, so `other` begins at 1.
- **A `const` or a parameter is copied,** which makes no difference to you, since it never changes.
- **The variables of a loop are fresh in each turn,** so closures made in a loop don't share them.
- **A parameter with `&` can't be used in a closure,** because it is the [caller's variable](/reference/references/), lent for one call.

A copy of a closure shares its variables too: after `const same = next`, both count on together.

## Passing a named function

A function's name without parentheses is the function itself:

```ista
fn withShipping(price: Int, shipping: Int = 5) -> Int: price + shipping

fn totals(prices: Array<Int>) -> Array<Int>: prices.map(withShipping)
```

`map` gives one argument, so `shipping` takes its default at each call. In a variable, a function takes all its arguments, and only by position, because names and defaults belong to the declaration: after `const add = withShipping`, write `add(40, 5)`.

- A [method](/reference/methods/) can't be passed. Put the call in a lambda: `names.map(fn name: cart.has(name))`.
- When [several functions have the name](/reference/overloads/), or it is [generic](/reference/generics/), the place it goes to decides which one is meant. A generic one can also be given its types: `parse<Int>`.

## The type of a function

Parameters and fields that hold a function say what it takes and what it gives:

```ista
struct Button:
  label: String
  onClick: fn() -> Unit
  onHover: (fn(Int) -> Unit)? = none

fn press(button: Button): button.onClick()
```

- **What follows `->` belongs to the result.** `fn() -> Int?` gives an optional. A function that may be missing needs parentheses, as `onHover` has.
- **An async function's type has a [mark](/reference/marks/):** `ista async fn(String) -> Bool`, or `live`. The type says what `await` gives.
- **A plain function fits where an async one is asked,** because its result is there at once. The other way round is refused, since the caller wouldn't wait.

A parameter for a function that is stored or returned needs the word [`esc`](/reference/parameter-words/). A function that goes to another instance must be [sendable](/reference/sendable-values/), and one of any parameters takes a [pack](/reference/packs/).

## One that calls itself

A lambda can't use the constant it is being put in. It takes a name of its own, seen only inside it:

```ista
const factorial = fn go(n: Int) -> Int: if n < 2: 1 else: n * go(n - 1)
```
