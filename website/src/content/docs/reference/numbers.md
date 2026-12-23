---
title: Numbers
description: Int is a whole number of any size, Float a fast number with a fraction, Decimal an exact one for money. Dividing two Ints gives a Float, and four functions divide to whole numbers.
references:
  - docs/spec/03-literals-and-values/01-literals.md
  - docs/spec/03-literals-and-values/04-numbers.md
  - docs/spec/10-expressions-and-operators/02-operators.md
  - src/stdlib/math/math.ista
---

Whole numbers and fractions behave differently when they grow large or are divided, so they are two types, and the compiler doesn't mix them up silently.

This function splits a bill among several people:

```ista
fn split(euros: Int, people: Int) -> String:
  const share = div(euros, people)
  const left = euros % people
  `${share} euros each, ${left} left over`
```

`split(100, 3)` gives `33 euros each, 1 left over`. `div` divides and drops the fraction, and `%` gives what is left.

## `Int` is exact at any size, `Float` isn't exact

An `Int` never overflows, because it grows as large as it must. A `Float` is the usual 64-bit number with a fraction. It can't hold most decimal fractions exactly, so `0.1 + 0.2` gives `0.30000000000000004`, not `0.3`.

## Division gives a `Float`

`7 / 2` is `3.5`, and `6 / 2` is `3.0`, still a `Float`. For a whole result, there are two pairs. They differ only when a number is negative:

| For `-7` by `3` | Result | Rest | Rounds |
| --- | --- | --- | --- |
| `div(a, b)` and `a % b` | `-2` | `-1` | toward zero |
| `floorDiv(a, b)` and `mod(a, b)` | `-3` | `2` | down |

`mod` suits anything that goes round, such as days of the week, because its result is never negative for a positive `b`. All four panic when `b` is zero. `/` doesn't: `1 / 0` is an infinity.

## Ways to write a number

- `1_000_000` is an `Int`. The `_` between digits is for the reader.
- `0x1F` and `0b1010` are `Int`s in base sixteen and two.
- `3.14` and `1e9` are `Float`s. A digit stands on both sides of the point: `0.5`, never `.5`.

## Mixing and converting

`+`, `-`, `*`, `/` and `<` take an `Int` beside a `Float`. `==` doesn't: with `count: Int` and `size: Float`, `count == size` is an error, and `Float(count) == size` is right.

A number you write takes the type its place asks for. So does a constant that holds one and has no type written, because its value is known:

```ista
const n = 2
const rate: Float = n

fn scaled(count: Int) -> Float: Float(count) * rate
```

A `let` or a parameter has the type `Int` and keeps it, so where a `Float` is asked for, it is converted, as in `Float(count)`. The other way, `Int(3.9)` is `3`.

`**` is the power. `2 ** 10` is an `Int` and exact. A negative power of an `Int` panics, since the result isn't whole; `2.0 ** -1` is `0.5`.

## Exact decimals

`Decimal` holds decimal fractions exactly, for [money](/how-to/money/). It is imported, and written like any number where a `Decimal` is expected:

```ista
from '/std/decimal' import Decimal

const price: Decimal = 19.99

fn cost(count: Int) -> Decimal: price * count
```

A `Decimal` never mixes with a `Float`, whose rounding would spoil it. An `Int` is exact, so it may.

## Rounding and the rest

`round(2.5)` is `3.0`, and `floor` and `ceil` round down and up. They give a `Float`, so write `Int(round(x))` for an `Int`. These, `min`, `max` and the rest of [`/std/math`](/std/math/) for numbers need no import.
