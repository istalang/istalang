---
title: Changing the caller's variable
description: A parameter of type &T is the caller's own variable, so the function can change it. The & also stands at the call, where the reader sees that something may change.
references:
  - docs/spec/07-variables-and-references/03-references.md
---

A parameter can't be changed, so a function normally gives back a new value and the caller stores it. When a function's purpose is to change something, `&` lets it do so directly:

```ista
struct Item { name: String, price: Int }
struct Cart { items: Array<Item>, total: Int = 0 }

fn add(cart: &Cart, item: Item):
  cart.items.push(item)
  cart.total += item.price

fn example() -> Int:
  let cart = Cart{items: []}
  add(&cart, Item{name: "lamp", price: 40})
  add(&cart, Item{name: "desk", price: 250})
  cart.total                             # 290
```

## `&` in the parameter and at the call

Both sides say it. `cart: &Cart` in the head means that `add` changes what it is given, and `&cart` at the call means that you know. A reader finds each change of a variable by looking for the sign.

- By name, the `&` stands before the value: `add(cart: &cart, item: lamp)`.
- A function that hands its `&` parameter on writes the `&` again: `add(&cart, item)`.
- A [method](/reference/methods/) with `self: &Cart` is the one exception. `cart.clear()` changes `cart` and shows no sign of it.

## What can be passed

| What | Written |
| --- | --- |
| a `let` variable, or a `&` parameter | `&cart` |
| a field, or a part of a tuple | `&cart.total`, `&pair.0` |
| an item of a list or a map | `&prices[0]`, `&stock["lamp"]` |
| what a [shared struct](/reference/shared-structs/) holds, or one field of it | `&*counter`, `&counter->count` |

A constant can't be passed, because it never changes. A slice such as `&prices[1..3]` can't either, since it is a new list and not a part of the old one. An item that isn't there panics, as reading it does.

The types must match exactly. An `Int` variable can't be passed as a `&Int?`, because the function could put `none` in it.

## Not two overlapping places

If two arguments were the same place, each change would also change the other. The compiler refuses a call where that is possible:

```ista error 5308
fn swap(a: &Int, b: &Int):
  const kept = a
  a = b
  b = kept

fn reorder(i: Int, j: Int):
  let prices = [30, 10]
  swap(&prices[i], &prices[j])
```

Here `i` and `j` may be equal. Two different fields, `swap(&size.width, &size.height)`, are fine. Two items of one list can be exchanged without a function: `prices[i], prices[j] = (prices[j], prices[i])`.

For the same reason, a function that was given `&prices[0]` can't also be given a block that changes `prices`: the item could be gone while the function still works on it.

## It ends with the call

A reference can't be kept: not in a variable or a field, not as a result, and not in a [closure](/reference/closures/). Once the call has returned, nobody else can change your variable.

An async function is called before its work is done, so it can't take an item of a list or what a shared struct holds. By the time it changes the item, the list may have none there. Copy the item into a `let`, pass that, and write it back:

```ista
ista async fn raise(price: &Int):
  await time.delay(1d)
  price += 10

ista async fn raiseFirst() -> Array<Int>:
  let prices = [30, 10]
  let first = prices[0]
  await raise(&first)
  prices[0] = first
  prices                                 # [40, 10]
```

A whole `let` can go to an async function. Two calls that run side by side then change the same variable, and each sees what the other did.
