---
title: Overloads and function aliases
description: Several functions can share a name when their parameters differ. The arguments choose one, before the program runs.
references:
  - docs/spec/06-functions/03-overloading.md
  - docs/spec/05-declarations/05-annotations.md
  - docs/spec/04-types/01-built-in-types-and-conversions.md
  - docs/spec/13-modules-and-packages/01-modules.md
next:
  - reference/functions
  - reference/methods
  - reference/generics
---

```ista
struct Circle { radius: Float }
struct Square { side: Float }

fn area(self: Circle) -> Float: 3.14 * self.radius ** 2
fn area(self: Square) -> Float: self.side ** 2

fn total(circle: Circle, square: Square) -> Float:
  circle.area() + square.area()
```

## How one is chosen

The compiler looks at the arguments: how many there are, their types, their names. What the function returns plays no part. Among those that fit, it prefers, in this order:

1. one for exact types over a [generic](/reference/generics/) one;
2. one with a fixed number of parameters over one that takes the rest;
3. one that takes the arguments as they are over one that has to [convert](/reference/built-in-types/#converting) them;
4. the most specific one: `String` over `String?`, `"draft"` over `String`.

If two are equally good, the call is an error. Give the type arguments, `show<Int>(5)`, or write the argument's type with `as`: `show(x as Int?)`.

```ista
fn show(x: Int) -> String: "an int"
fn show(x: Int?) -> String: "maybe an int"
fn show<T>(x: T) -> String: "anything"

fn example() -> Array<String>:
  const some: Int? = none
  [show(5), show(some), show("five")]    # ["an int", "maybe an int", "anything"]
```

A written number prefers `Int`, and one with a point prefers `Float`.

:::caution[Watch out]
A union needs a function that takes the whole union. `area` above has no version for `Circle | Square`: take the value apart with `match` first, or use a [trait](/reference/traits/).
:::

A generic function whose [condition](/reference/type-conditions/) the types don't meet steps aside when there is another that fits.

## When two clash

Two functions of one name are an error if some call could fit both equally well. Names of parameters, return types, defaults and `using` don't make a difference. `fn f(self: Cart)` beside `fn f(self: &Cart)` is an error too, since `cart.f()` couldn't choose.

A local function can't be overloaded.

Overloads of one name may live in different files. Your own top-level function may even add to a name every file has, such as `op_add` or `length`.

## Another name for a function

`@AliasFor` gives a function a second name, with parameter names of its own:

```ista
fn next(n: Int, step: Int = 1) -> Int: n + step
@AliasFor{"next"} fn advance(value: Int, by: Int) -> Int

fn answer() -> Int: advance(value: 41)   # next's default for step
```

- It has no body. The types, `async` and the mark must match the original, which stands in the same module and has no overloads.
- Defaults and warnings come from the original.
- `ista fmt` rewrites a call through an alias to the original's name where it is sure of it. This lets a library rename a function without breaking its users.
- `main`, test suites and `dispose` can't be aliases.
