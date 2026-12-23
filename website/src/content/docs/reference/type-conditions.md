---
title: Conditions on a type
description: A condition says what a type parameter must be, such as a type with certain functions or fields. It lets generic code do more with a value than pass it on.
references:
  - docs/spec/08-generics-and-traits/05-type-conditions.md
  - docs/spec/08-generics-and-traits/01-generics.md
next:
  - reference/member-parameters
  - reference/shapes
---

A shop wants the dearest of its items, and a hotel the dearest of its rooms. Both structs have a `price`, so one [generic function](/reference/generics/) should do. But its body is checked for every type there is, and not every type has a price:

```ista error 5013
fn dearest<T>(items: Array<T>) -> T:
  items.reduce(items[0]) fn(best, item): {
    if item.price > best.price: item else: best
  }
```

A condition limits `T` to the types that have one, and then the body may read it:

```ista
fn dearest<T: { price: Int }>(items: Array<T>) -> T:
  items.reduce(items[0]) fn(best, item): {
    if item.price > best.price: item else: best
  }

fn lamp() -> Item: dearest([Item{name: "lamp", price: 40}, Item{name: "cup", price: 5}])
fn suite() -> Room: dearest([Room{number: 1, price: 90}, Room{number: 2, price: 200}])
```

The caller gets back what it gave: an `Item` in one call and a `Room` in the other.

## After the colon

A condition answers "which types may stand here?" for the caller, and "what can I do with a `T`?" for the body. Three things can follow the colon:

| Write | `T` is | The body may |
| --- | --- | --- |
| `T: Comparable`, a [trait](/reference/traits/) | any type with the trait's functions | call them, here with `a < b` |
| `T: { price: Int }`, fields in braces | any struct with at least these fields | read them |
| `T: Status`, a type | `Status` or a part of it | use a `T` wherever a `Status` is asked |

Braces mean two things, depending on where they stand. After a type parameter's colon, they ask for *at least* these fields. As the type of a parameter, as in `p: { x: Int }`, they are a [struct type](/reference/anonymous-structs/) with *exactly* these.

## What the colon stands for

The last row asks something else than the other two. A type *has* functions or fields, but it *is* a part of `Status`. Two words say which is meant, and the colon is short for one of them:

- **`extends`** means *has these*. `T: Comparable` is short for `T extends Comparable`, and `T: { price: Int }` for `T extends { price: Int }`.
- **`within`** means *each of its values is one of these*. `T: Status` is short for `T within Status`.

What follows the colon decides, so the short form is never unclear. You may write either, and `ista fmt` turns the long one into the colon. The wrong word is refused, with the right one in the message:

```ista error 5830
type Status = "draft" | "sent" | "paid"

fn same<T extends Status>(status: T) -> T: status
```

## Four questions about a type

Two more words exist, `in` and `exactly`. Each of the four asks one question about a type. `Point3` here has the fields of `Point` and a third:

```ista
type Status = "draft" | "sent" | "paid"
struct Point { x: Int, y: Int }
struct Point3 { x: Int, y: Int, z: Int }
```

| Write | It asks | Passes | Doesn't pass |
| --- | --- | --- | --- |
| `T extends Point` | Does it have `Point`'s fields? | `Point`, `Point3` | `Int` |
| `T within Status` | Is every value of it a `Status`? | `"draft"`, `"draft" \| "sent"`, `Status` | `String` |
| `S in Status` | Is it one member of `Status`? | `"draft"` | `"draft" \| "sent"`, `Status` |
| `exactly Status` | Is it this very type? | `Status` | `"draft"` |

The first three stand after a type parameter's name. `exactly` can't, because a parameter that is one known type is that type under a second name. It stands on a field of a [shape](/reference/shapes/), and in a [`match` on types](/reference/type-matches/). `in` has [a page of its own](/reference/member-parameters/).

## When you must write the word

`Point` is a type, so `T: Point` asks for types whose values are all `Point`s. Only `Point` itself is that, and you get a warning. To accept every struct with the fields of `Point`, write `extends`:

```ista
fn isOrigin<T extends Point>(point: T) -> Bool: point.x == 0 and point.y == 0

fn example() -> Bool: isOrigin(Point3{x: 0, y: 0, z: 9})     # true
```

`in` and `exactly` have no short form, so they are always written.

## More than one

`&` asks for both sides, and `|` for either. Between conditions that have a word, the joining is written in words too, `and` and `or`:

| Write | `T` or `S` is |
| --- | --- |
| `T: Comparable & Stringable` | a type that can be ordered and be written as text |
| `T: Point \| None` | a `Point`, `None`, or either of the two |
| `S in Status and Stringable` | one member of `Status`, which can be written as text |
| `T: None or extends Point` | `None`, or a struct with `Point`'s fields, or either |

With an "either", the body can only rely on what all the choices have. For the rest it tests first:

```ista
fn column<T: None or extends Point>(point: T) -> Int: if point == none: 0 else: point.x
```

## What a caller sees

A type that doesn't meet the condition is refused at the call. The message names what is missing:

```ista error 5101
fn largest<T: Comparable>(items: Array<T>) -> T:
  items.reduce(items[0]) fn(best, item): if item > best: item else: best

fn furthest(points: Array<Point>) -> Point: largest(points)
```

Here you would declare `op_compare`, which says [how two points are ordered](/reference/operator-functions/), in the file of `Point`. For a missing field, you add the field, or pass another type.

## Why not a plain parameter?

A `Status` parameter takes the same values as one of type `T: Status`. The difference is what comes back:

```ista
fn plain(a: Status, b: Status) -> Status: if a == "draft": b else: a
fn pick<T: Status>(a: T, b: T) -> T: if a == "draft": b else: a

fn example() -> "draft" | "sent": pick("draft", "sent")
```

`plain` forgets what it was given and gives a `Status`, which might be `"paid"`. `pick` keeps the caller's type, `"draft" | "sent"`. If nothing in the result or in another parameter needs that type, the plain parameter is simpler and does the same.

## A condition between two parameters

A condition can name an earlier type parameter. This method adds an item to a list, and the item may be of a wider type than the list holds:

```ista
fn with<U, T: U>(self: Array<T>, item: U) -> Array<U>: [...self, item]

fn example(prices: Array<Int>) -> Array<Int?>: prices.with(none)
```

`T: U` says that every `T` is also a `U`. So the old items fit the new list, and `prices.with(none)` is an `Array<Int?>`. With one parameter `T` for both, the list would fix `T` as `Int`, and `none` would be refused.
