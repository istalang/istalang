---
title: Structs without a name
description: A struct type can be written in place, as its fields in braces, without a declaration or a name. It fits a small group of fields that is used in one spot.
references:
  - docs/spec/05-declarations/02-structs.md
  - docs/spec/04-types/06-type-aliases.md
---

An order's address has two fields and is used only inside the order. A declared struct would need a name and a place of its own. Instead, the type can stand right in the field:

```ista
struct Order:
  id: String
  address: { street: String, city: String }

const order = Order{
  id: "order-17"
  address: struct{street: "Dam 1", city: "Amsterdam"}
}

fn cityOf(order: Order) -> String: order.address.city
```

## A type written in place

`{ street: String, city: String }` can stand wherever a type can, for example in a list: `Array<{ name: String, count: Int }>`.

A value is built with the word `struct` before the braces, because braces alone are a block of code. `struct{…}` takes its type from where it goes, so it can also build a declared struct when one is expected. With nothing expected, its fields decide: `struct{count: 1}` is a `{ count: Int }`.

In a declaration, the fields may also stand in a block below the name:

```ista
struct Delivery:
  id: String
  address:
    street: String
    city: String
```

## The same fields, the same type

Two such types with the same fields are one type, in whatever order and file they are written. So the address of an `Order` can go into a `Delivery`:

```ista
fn delivery(order: Order) -> Delivery: Delivery{id: order.id, address: order.address}
```

## A named struct fits one with exactly its fields

Where `{ x: Int, y: Int }` is expected, a declared struct with those two fields is accepted:

```ista
struct Point { x: Int, y: Int }

fn sum(at: { x: Int, y: Int }) -> Int: at.x + at.y

fn example() -> Int: sum(Point{x: 1, y: 2})
```

The other way round never works, because a declared struct is a type of its own. A struct with one field more doesn't fit either:

```ista error 5882
struct Pin { x: Int, y: Int, label: String }

fn wrong(pin: Pin) -> Int: sum(pin)
```

To accept any struct with at least some fields, ask for a [shape](/reference/shapes/). A struct with an [annotation](/reference/annotations/), a value attached with `@`, on one of its fields fits no type written in place.

## Naming one

`type` gives such a type a name, which can then build values:

```ista
type Size = { width: Int, height: Int }

const small = Size{width: 20, height: 30}
```

`Size` stays the same type as any other with its fields, so nothing keeps a size and another pair of width and height apart. Declare a `struct` when the type means something of its own, has [methods](/reference/methods/), or needs annotations.
