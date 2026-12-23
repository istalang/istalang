---
title: Several functions of one name
description: Several functions may share a name when they take different things. The arguments of a call choose one while the program is compiled.
references:
  - docs/spec/06-functions/03-overloading.md
  - docs/spec/05-declarations/05-annotations.md
---

The area of a circle and that of a square are worked out differently, but both are an area. Without a shared name you would write `circleArea` and `squareArea`, and every reader would have to learn both. In Ista each type can have its own `area`:

```ista
struct Circle { radius: Float }
struct Square { side: Float }

fn area(self: Circle) -> Float: 3.14 * self.radius ** 2
fn area(self: Square) -> Float: self.side ** 2

fn both(circle: Circle, square: Square) -> Float: circle.area() + square.area()
```

Functions that share a name are **overloads** of it.

## The arguments choose

The compiler looks at how many arguments a call has, at their types, and at their names if it gives any. What the function gives back plays no part, so two overloads can't differ only in their result.

The choice is made before the program runs, from the types the compiler knows. It never looks at the value inside.

## The closest one wins

When several fit a call, the closest is chosen. The table is read from the top, and the first row that tells two of them apart decides:

| Preferred | Over | Such as |
| --- | --- | --- |
| one for exact types | a [generic](/reference/generics/) one | `show(x: Int)` over `show<T>(x: T)` |
| a fixed number of parameters | one that takes the rest | `show(x: Int)` over `show(...xs: Array<Int>)` |
| one that takes the argument as it is | one that needs it converted | `draw(p: Point)` over `draw(p: { x: Int, y: Int })`, for a `Point` |
| the narrower type | the wider one | `show(x: String)` over `show(x: String?)` |

Here are three of them at work:

```ista
fn show(x: Int) -> String: "an int"
fn show(x: Int?) -> String: "maybe an int"
fn show<T>(x: T) -> String: "anything"

fn example() -> Array<String>:
  const missing: Int? = none
  [show(5), show(missing), show("five")]     # ["an int", "maybe an int", "anything"]
```

A written number counts as an `Int`, and one with a point as a `Float`, where both would fit.

## A union needs a function for the whole

A shape that is a circle or a square fits neither `area`, since each takes only one of the two:

```ista error 5002
fn cost(shape: Circle | Square) -> Float: area(shape) * 20
```

Take the value apart first, so that each branch has one type:

```ista
fn price(shape: Circle | Square) -> Float:
  const size = match shape:
    case Circle as circle: circle.area()
    case Square as square: square.area()
  size * 20
```

If you need this often, declare a [trait](/reference/traits/) with `area`. A union meets a trait when each of its members does, and `area` can then be called on the union itself.

## When two clash

If some call could fit two functions equally well, they are refused where they are declared. No caller ever has to find out:

```ista error 5105
fn fee(euros: Int) -> Int: 5
fn fee(cents: Int) -> Float: 0.5
```

- Other parameter names, another result, a default or a [`using`](/reference/context-parameters/) don't make two functions different.
- `fn grow(self: Square)` beside `fn grow(self: &Square)` is refused as well, because `square.grow()` couldn't choose.
- A function declared inside another can't be overloaded.

A call can ask for another overload than the closest one. `show(5 as Int?)` reads the number as an `Int?` and so takes the second `show`. `show<Int>(5)` gives a type argument, which only the generic one takes.

## Another name for a function

`@AliasFor` gives a function a second name. A library uses it to rename a function without breaking the code that calls it by the old name:

```ista
fn next(day: Int, step: Int = 1) -> Int: day + step
@AliasFor{"next"} fn advance(from: Int, by: Int) -> Int

fn tomorrow(today: Int) -> Int: advance(from: today)
```

`advance` has no body. A call to it runs `next`, with the default that `next` has. The types must be those of the original, while the parameters may have other names. The original stands in the same file and has no overloads.

`ista fmt` rewrites a call through the second name to the original one where it is sure what is meant.
