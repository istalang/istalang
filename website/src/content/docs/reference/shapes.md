---
title: Shapes
description: A shape lists fields that a struct must store. It is a condition for generic code that reads or changes those fields in any struct that has them, whatever else it holds.
references:
  - docs/spec/08-generics-and-traits/06-shapes.md
  - docs/spec/08-generics-and-traits/05-type-conditions.md
---

A lamp and a room both store a `price`. To add up either, you might write a function that takes anything with a price:

```ista error 5882
struct Lamp { name: String, price: Int, watts: Int }
struct Room { number: Int, price: Int }

fn total(items: Array<{ price: Int }>) -> Int:
  items.reduce(0) fn(sum, item): sum + item.price

fn example() -> Int:
  const lamp = Lamp{name: "desk lamp", price: 40, watts: 7}
  total([lamp])
```

As the type of a value, `{ price: Int }` is a [struct with exactly that field](/reference/anonymous-structs/) and no other. That has to be so, because a value of that type is copied, compared and written as JSON with exactly the fields its type names. "At least these fields" is a question about a type, so it is asked of a type parameter.

## The fields a struct must have

The same braces after a type parameter's colon are a **shape**:

```ista
struct Lamp { name: String, price: Int, watts: Int }
struct Room { number: Int, price: Int }

fn total<S: { price: Int }>(items: Array<S>) -> Int:
  items.reduce(0) fn(sum, item): sum + item.price

fn example() -> Int:
  total([Lamp{name: "desk lamp", price: 40, watts: 7}]) + total([Room{number: 3, price: 90}])
```

`S` is `Lamp` in the first call and `Room` in the second, so a function that gives an `S` back gives the caller's own struct with all its fields.

The field must be stored. A [getter](/reference/methods/) called `price` doesn't count, and an optional field must be there too: `{ nick: String? }` refuses a struct without a `nick`.

## Naming one

`shape` gives the braces a name, and can add fields to another shape:

```ista
shape HasPrice { price: Int }
shape LineItem extends HasPrice { quantity: Int }
shape Chain { next: Self? }

fn sum<S: LineItem>(lines: Array<S>) -> Int:
  lines.reduce(0) fn(sum, line): sum + line.price * line.quantity
```

`Self` is the struct that has the shape, so `Chain` fits a struct whose `next` holds another of its own kind. A shape can also take type parameters, and extend several others joined with `&`.

A shape is still no type, so nothing can be declared with it. The message says what to write instead:

```ista error 5835
fn priceOf(item: HasPrice) -> Int: item.price
```

## Writing a field needs `exactly`

A struct may store something narrower than you ask for. Here `price` is always 5, and since a 5 is an `Int`, the struct has the shape `{ price: Int }`:

```ista
struct Sticker { name: String, price: 5 }
```

Reading its price as an `Int` is fine. Writing a 6 into it would break the promise of `Sticker`. So a field asked for as `Int` can be read, but not written:

```ista error 5840
fn free<S: { price: Int }>(item: &S): item.price = 0
```

`exactly Int` asks for a field whose type is `Int` and nothing narrower. That one can be written, and a `Sticker` is refused at the call:

```ista
fn free<S: { price: exactly Int }>(item: &S): item.price = 0

fn raised<S: { price: exactly Int }>(item: S) -> S: struct{...item, price: item.price + 1}

fn dearer(lamp: Lamp) -> Lamp: raised(lamp)
```

`raised` makes a changed copy, which needs `exactly` for the same reason. It is written with `struct`, since the function doesn't know the struct's name. The result is a whole `Lamp`, with its `name` and `watts` as they were.

## A condition on every other field

`[_]` stands for every field that the shape doesn't name. This one asks that all of them can be written as text:

```ista
fn lines<S: { [_]: Stringable }>(item: S) -> Array<String>:
  [for name, value in ...item: `${name}: ${value}`]
```

It is what [a loop over all fields](/reference/field-loops/) needs, since the body handles fields whose names it never sees.

## Fields inside fields

What stands after a field's name is a [condition](/reference/type-conditions/) again. It can be a type, a [trait](/reference/traits/), or braces for the fields inside that field:

```ista
struct Home { id: Int, address: { street: String, city: String } }

fn place<S: { id: Stringable, address: { city: String } }>(from: S) -> String:
  `${from.id} in ${from.address.city}`

fn example(home: Home) -> String: place(home)
```

`status: in Status` asks for one member of a union, and `note: _` only that the field exists.

## A shape, a trait or a struct type?

| You need | Use | Such as |
| --- | --- | --- |
| one struct that you know | its type | `item: Lamp` |
| what a type can do, or a value to read | a trait | `T: Priced` |
| stored fields, to write them, loop over them or keep the rest | a shape | `S: { price: exactly Int }` |

Only a struct has a shape. An enum doesn't, nor does a [union](/reference/unions/), which stores one thing or another, nor a [shared struct](/reference/shared-structs/), whose fields are read with `->`. For those, use a trait with a `fn get price`.
