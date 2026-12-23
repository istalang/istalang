---
title: Type aliases
description: A type alias gives a type another name, with the word type. It is for long types that you would otherwise repeat, and for types that contain themselves, such as a tree.
references:
  - docs/spec/04-types/06-type-aliases.md
next:
  - reference/type-matches
---

A shop's prices are a map from a product to a number. Writing `Map<String, Int>` in every function is long, and doesn't say what the numbers are. An alias gives the type a name that does:

```ista
type Prices = Map<String, Int>

fn priceOf(prices: Prices, product: String) -> Int: prices.get(product) ?? 0

const prices: Map<String, Int> = ["lamp": 40, "desk": 250]
fn lamp() -> Int: priceOf(prices, "lamp")
```

## Another name for the same type

`Prices` and `Map<String, Int>` are one type, so `prices` can be passed although its type is written the long way.

An alias can take types of its own, which stand in angle brackets. `Entries<Int>` below is an `Array<(String, Int)>`:

```ista
type Entries<T> = Array<(String, T)>

fn first(entries: Entries<Int>) -> String: entries[0].0
```

- **A [method](/reference/methods/) on an alias** belongs to the type behind it, so one with `self: Prices` can be called on every `Map<String, Int>`. Other files import it by name.
- **An alias of a declared struct** can't build one. With `type Row = Order`, you still write `Order{…}` and not `Row{…}`.

## A new type, not a new name

Because the names mix freely, `type OrderId = String` doesn't stop you from passing a customer's id for an order's. A struct with one field does, since every struct is a type of its own:

```ista error 5001
struct OrderId { value: String }
struct CustomerId { value: String }

fn cancel(id: OrderId): log.info(id.value)

fn wrong(customer: CustomerId): cancel(customer)
```

## Types that contain themselves

An alias may use its own name inside its type. This tree is either one value or a list of smaller trees:

```ista
type Tree<T> = T | Array<Tree<T>>

const parts: Tree<String> = ["desk", ["lamp", "bulb"]]
```

The name must stand inside something that holds it, such as a list, a map or a field. `type Loop = Loop | Int` says nothing about what a `Loop` is, so it is refused.

Every value must also be able to end. A field `next: Chain?` can be `none` at some point, but `next: Chain` would need another chain for ever:

```ista
type Chain = { name: String, next: Chain? }
```

An alias can also [choose its type with a `match`](/reference/type-matches/).
