---
title: Written types and aliases
description: Where a type must be written, how type gives one another name, and how an alias can refer to itself.
references:
  - docs/spec/04-types/06-type-aliases.md
  - docs/spec/04-types/04-type-annotations.md
  - docs/spec/05-declarations/02-structs.md
  - docs/spec/07-variables-and-references/01-variables.md
next:
  - reference/generics
  - reference/computed-types
---

```ista
type Money = Int                          # in cents
type Entries<T> = Array<(String, T)>
type Tree<T> = T | Array<Tree<T>>

fn count<T>(tree: Tree<T>) -> Int:
  match tree:
    case Array<Tree<T>> as branches: branches.reduce(0) fn(sum, branch): sum + count(branch)
    case _: 1

const prices: Entries<Money> = [("lamp", 40_00), ("desk", 250_00)]
```

## Where types are written

| Place | Written? |
| --- | --- |
| parameters of a declared function | yes, unless a default value gives it |
| struct and variant fields | yes, unless a default value gives it |
| what a function returns | optional, but a function that calls itself needs it |
| `const` and `let` | optional when the value's type is clear |
| parameters of a `fn(x): …` value | optional where a function type is expected |

A type the compiler can't settle, such as an empty array nobody fills, is reported where you wrote the value.

## An alias is the same type

`type UserId = String` makes a second name. The two mix freely, and messages show the name you wrote.

To keep two things apart, use a struct with one field. It costs nothing to write:

```ista error 5001
struct UserId { value: String }
struct OrderId { value: String }

fn open(order: OrderId): log.info(order.value)

fn wrong(user: UserId): open(user)
```

An alias can name a struct type with no name of its own. It can then build values:

```ista
type Point = { x: Int, y: Int }

fn Point.origin() -> Point: Point{x: 0, y: 0}

fn example() -> Point: Point.origin()
```

A plain alias of an enum reaches its variants too: with `type Hue = Color`, `Hue.Red` is `Color.Red`. One that fills in type arguments, `type Found = Result<Int>`, doesn't. An alias of a declared struct is a type only. To build a value, use the struct's name.

A function declared on an alias belongs to the type behind it. That is how `Optional.default()` works for every `T?`.

## Aliases that refer to themselves

An alias may use itself inside something that holds it: an array, a map, a struct field, a tuple, a function type. That describes trees, JSON and linked lists:

```ista
type List = { head: Int, tail: List? }
type Machine = fn(Int) -> Machine

const two: List = struct{head: 1, tail: struct{head: 2, tail: none}}
```

- It can't be its own whole body or a direct member of its own union: `type A = A | Int` is an error.
- Every value must be able to end, so `tail: List` without the `?` is an error.
- A generic one passes its own parameters on unchanged.
- Two aliases that describe the same shape are one type.

An alias can also choose its type with a `match`: see [Computed types](/reference/computed-types/).
