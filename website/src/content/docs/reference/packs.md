---
title: Functions of any parameters
description: A pack is a type parameter that stands for a whole list of parameter types. It is for functions that wrap another function whatever it takes, to count, log or time its calls.
references:
  - docs/spec/08-generics-and-traits/01-generics.md
  - docs/spec/06-functions/04-function-types-and-closures.md
---

You want to know how often a function is called. A wrapper can count: it takes the function and gives back another that does the same and adds one. For a function with one parameter, that is easy to write:

```ista
fn countedOne<A, R>(calls: Shared<Int>, esc f: fn(A) -> R) -> fn(A) -> R:
  fn(a: A) -> R: {
    calls->value += 1
    f(a)
  }
```

[`Shared<Int>`](/reference/shared-structs/) is a number that the wrapper and its caller both see. [`esc`](/reference/parameter-words/) says that the wrapper keeps `f`.

But a function with two parameters doesn't fit `fn(A) -> R`:

```ista error 5001
fn area(width: Int, height: Int) -> Int: width * height

fn example(calls: Shared<Int>): countedOne(calls, area)
```

You would need a `countedTwo` and a `countedThree`, which differ only in how many values they pass through.

## `...A` stands for a list of types

A type parameter with three dots takes any number of types at once:

```ista
fn area(width: Int, height: Int) -> Int: width * height

fn counted<...A, R>(calls: Shared<Int>, esc f: fn(...A) -> R) -> fn(...A) -> R:
  fn(...args: A) -> R: {
    calls->value += 1
    f(...args)
  }

fn example() -> Int:
  const calls = new Shared{value: 0}
  const measure = counted(calls, area)
  _ = measure(3, 4)
  _ = measure(5, 6)
  calls->value                             # 2
```

`...A` is a **pack**. For `area` it is `(Int, Int)`, so `fn(...A) -> R` is `fn(Int, Int) -> Int`. The result `measure` therefore takes two numbers, and the compiler refuses `measure(3)` as it would refuse `area(3)`. A function without parameters works too, with `()` for `A`.

## Taking them and handing them on

The three dots appear in two more places, with opposite meanings:

- **`...args: A`** in a parameter list collects all arguments into one [tuple](/reference/tuples/), such as `(3, 4)`.
- **`f(...args)`** in a call takes the tuple apart again, one argument for each item.

Between the two, `args` is a value like others. It can be compared with `==`, and kept if you write [`clone(args)`](/reference/copies/). This wrapper tells whether it has seen the same arguments before:

```ista
fn repeats<...A>(seen: Shared<Array<A>>) -> fn(...A) -> Bool:
  fn(...args: A) -> Bool: {
    const known = args in seen->value
    seen->value.push(clone(args))
    known
  }
```

A function can also take the other function's arguments itself, after parameters of its own:

```ista
fn logged<...A, R>(label: String, f: fn(...A) -> R, ...args: A) -> R:
  log.info(`calling ${label}`)
  f(...args)

fn example() -> Int: logged("area", area, 3, 4)
```

The arguments after `area` must be what `area` takes. A missing or wrong one is an error at this call.

## Keeping the function's mark

`counted` refuses a [live or durable function](/reference/marks/), because `fn(...A) -> R` is the type of a function without a mark. The mark is part of a function's type, and the full way to write that type has a place for it: `Fn<A, R, M, S>`.

| Part | Is | In `live fn(Int, String) -> Bool` |
| --- | --- | --- |
| `A` | the parameters, as a tuple | `(Int, String)` |
| `R` | the result | `Bool` |
| `M` | the mark: `Ista`, `Live`, or `Never` for none | `Live` |
| `S` | what keeps the function from [leaving its instance](/reference/sendable-values/) | the default: it may hold anything |

So `fn(Int, String) -> Bool` is short for `Fn<(Int, String), Bool>`. You need the long form only to name one of the last two parts. Here `M` stands for any mark:

```ista
extern live fn redraw(text: String) -> Bool

fn countedAny<...A, R, M: Persistence>(calls: Shared<Int>, esc f: Fn<A, R, M>) -> Fn<A, R, M>:
  fn(...args): {
    calls->value += 1
    f(...args)
  }

live fn example() -> Bool: countedAny(new Shared{value: 0}, redraw)("Order sent")
```

`M: Persistence` says that `M` is a mark or none. A counted `redraw` is a live function again, and a counted `area` has no mark. A wrapper that captures nothing but `f` can pass on `S` in the same way, with `S: Captures`, and then gives a sendable function when it gets one.

## What can't be done with one

Inside the function, nothing is known about the types in a pack, not even how many there are. So it is only for passing on:

- `args.0` is refused. To look at an argument, give it a parameter of its own before the pack.
- A pack takes no [condition](/reference/type-conditions/), so you can't ask that all arguments can be printed.
- It can be spread only into a call that takes the same pack.
- A function has one pack, collected by its last parameter. A struct, an enum, a trait or an alias can't have any.
