---
title: References
description: A parameter of type &T refers to the caller's own variable, so the function can change it.
references:
  - docs/spec/07-variables-and-references/03-references.md
  - docs/spec/07-variables-and-references/02-value-semantics-and-handles.md
  - docs/spec/06-functions/01-function-declarations.md
  - docs/spec/06-functions/02-methods-and-static-functions.md
---

```ista
struct Cart { items: Array<String>, total = 0 }

fn add(cart: &Cart, item: String, price: Int):
  cart.items.push(item)
  cart.total += price

fn example() -> Int:
  let cart = Cart{items: []}
  add(&cart, "lamp", 40)
  cart.total                           # 40
```

An ordinary parameter can't be changed. `&T` is how a function says it changes what it is given, and `&x` is how the caller agrees.

## Passing one

- Write `&` at the call: `add(&cart, …)`. This holds when you pass on a reference you were given, too.
- With a name, the `&` goes on the value: `add(cart: &cart, …)`.
- A method is the exception. When its first parameter is `self: &T`, `cart.clear()` passes `cart` by reference with nothing to write.
- The variable must be one that can change: a `let`, or a `&` parameter. A `const` can't be passed.
- The types must match exactly. An `Int` variable can't be passed as `&Int?`.

## What can be passed

| Place | Written |
| --- | --- |
| A variable | `&cart` |
| A field | `&cart.total` |
| An element of an array or a map | `&prices[0]`, `&stock["lamp"]` |
| A tuple's part, or a field by its [key](/reference/operators/#a-struct-by-key) | `&pair.0`, `&settings[key]` |
| What a shared struct holds | `&*lease`, `&lease->renewals` |

A slice such as `&xs[1..3]` can't, and neither can an element of a type with an indexing operator of its own. Change a copy, and assign it back.

## Limits

**A reference lives only for its call.** It can't be stored in a variable or a field, returned, or captured by a function value.

**Two arguments of one call can't overlap,** since each could change the other. Two elements at unknown positions may be the same one:

```ista error 5308
fn swap(a: &Int, b: &Int):
  const kept = a
  a = b
  b = kept

fn reorder(i: Int, j: Int):
  let prices = [30, 10]
  swap(&prices[i], &prices[j])
```

**What you pass can't be changed another way during the call.** A function that got `&prices[0]` can't also be given a closure that changes `prices`.

**An async function can't take an element, or what a shared struct holds.** The call goes on after the line that made it, and the element could be gone by then. Copy it into a `let`, pass that, and assign it back. A whole variable is fine, and lives as long as the call needs it.

## See also

- [Values and handles](/concepts/values-and-handles/), for when to share instead.
- [Methods](/reference/methods/).
