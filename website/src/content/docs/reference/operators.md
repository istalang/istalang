---
title: Operators
description: What each operator does, how tightly it binds, and how to give your own types operators.
references:
  - docs/spec/10-expressions-and-operators/02-operators.md
  - docs/spec/10-expressions-and-operators/03-precedence.md
  - docs/spec/10-expressions-and-operators/04-optionals.md
  - docs/spec/03-literals-and-values/04-numbers.md
  - docs/spec/05-declarations/02-structs.md
  - docs/spec/11-control-flow-and-patterns/01-conditionals-and-loops.md
next:
  - reference/built-in-traits
  - reference/unions-and-optionals
  - reference/literals
---

```ista
from '/std/decimal' import Decimal

struct Money { amount: Decimal, currency: String }

fn op_add(left: Money, right: Money) -> Money:
  if left.currency != right.currency: panic("Two currencies.")
  Money{...left, amount: left.amount + right.amount}

fn op_multiply(left: Money, times: Int) -> Money:
  Money{...left, amount: left.amount * times}

fn bill(price: Money, count: Int, shipping: Money) -> Money:
  price * count + shipping
```

## All of them

From the tightest to the loosest. Operators on one line bind alike, from left to right.

| Operators | |
| --- | --- |
| `f(x)` `x[i]` `.` `?.` `->` `?->` `x?` `x!` | after a value |
| `**` | power, from right to left |
| `-x` `~x` `*x` `&x` `await x` | before a value |
| `*` `/` `%` | |
| `+` `-` | |
| `<<` `>>` | shift bits |
| `&` | bits: and |
| `^` | bits: one or the other |
| `\|` | bits: or |
| `..` `..=` `by` | [ranges](/reference/literals/#ranges) |
| `as` | read as another type |
| `<` `<=` `>` `>=` `==` `!=` `in` `not in` `is` `is not` | compare, test |
| `not` | |
| `and` | |
| `or` | |
| `??` | a value for [`none`](/reference/unions-and-optionals/#optionals) |

`-x ** 2` and mixing `??` with `and` or `or` are errors: add parentheses. There is no `++`, no `&&` and no `? :`. Write `if a: b else: c`.

## Comparing

- **`==` compares contents,** for every type: structs, arrays, maps. Handles are equal when they are the same one. It can't be redefined.
- **Two types that can't be equal don't compare:** `count == name`, an `Int` and a `String`, is an error.
- **Comparisons chain:** `0 < x <= 10` is `0 < x and x <= 10`, with `x` worked out once.
- **`in`** looks for an item in an array, a key in a map, a piece in a text, or a number in a range.
- **`is`** tests a [pattern](/reference/patterns/).
- **`and`, `or`** stop as soon as the answer is known. Both sides must be `Bool`.
- `NaN` isn't equal to itself.

A comparison that can only give one answer gets a warning.

## Whole division

Between two `Int`s, `/` gives a `Float`: `7 / 2` is `3.5`. For a whole result, choose how to round:

| | `-7` by `3` | Rounds | The rest has the sign of |
| --- | --- | --- | --- |
| `div(a, b)` and `a % b` | `-2` and `-1` | toward zero | `a` |
| `floorDiv(a, b)` and `mod(a, b)` | `-3` and `2` | down | `b` |

Dividing by zero panics in these four. With `/`, it gives an infinity or `NaN`. All four work on `Decimal` too, whose `/` gives a `Decimal`, rounded to 34 digits, and panics on zero.

## Mixed types

In arithmetic and with `<`, an `Int` mixes with a `Float`, and with a `Decimal`. For `==`, convert the `Int` first: `Float(count) == size`. `Float` and `Decimal` don't mix, since the rounding would spoil the exact value: convert one yourself.

Text and anything with a `toString` can be added: `"Total: " + 3`.

`Int ** Int` stays whole and exact. A negative power of an `Int` panics: use `2.0 ** -1`.

Bit operators work on `Int` only, as if it had endless bits. A negative shift panics.

## `as`

`x as Type` reads a value as a wider type it already fits: `5 as Int?`. It never converts and never narrows. To take a value out of a union, use [`is` or `match`](/reference/patterns/).

## Changing in place

`x += y` is `x = x + y`, for each two-sided arithmetic and bit operator. `x[i] = v` needs `x` to be a `let`.

`xs[1..3] = [5]` replaces a slice. With a step other than 1, the number of items must match.

## Your own types

An operator is a function with a fixed name. Declare it in the file of your type.

| Operator | Function | Trait |
| --- | --- | --- |
| `+` `-` `*` `/` `%` `**` | `op_add` `op_subtract` `op_multiply` `op_divide` `op_remainder` `op_power` | `Addable` `Subtractable` `Multipliable` `Divisible` `Remaindering` `Powerable` |
| `-x` | `op_negate` | `Negatable` |
| `<` `<=` `>` `>=` | `op_compare`, giving a negative number, 0 or a positive one | `Comparable` |
| `&` `\|` `^` `~` | `op_bitAnd` `op_bitOr` `op_bitXor` `op_bitNot` | `Bitwise` |
| `<<` `>>` | `op_shiftLeft` `op_shiftRight` | `Shiftable` |
| `x[k]`, `x[k] = v` | `op_index`, `op_setIndex` | `Indexable`, `IndexAssignable` |
| `x(…)` | `op_call` | |
| `item in x`, `for item in x`, `T(x)` | `includes`, `iterate`, `T.from` | [others](/reference/built-in-traits/) |

- The two sides may have different types, as in `Money * Int` above. `Int * Money` would be another function.
- How tightly an operator binds never changes, and new ones can't be invented.
- `and`, `or`, `not`, `=`, `==`, `.` and `->` can't be redefined.

**`op_index` with fixed keys** makes them readable with a dot too. Here `row.name` works, and `row.nmae` is an error:

```ista
struct Row { cells: Map<String, String> }

fn op_index<K in "name" | "city">(self: Row, key: K) -> String: self.cells[key]

fn label(row: Row) -> String: `${row.name}, ${row["city"]}`
```

## A struct by key

`settings[key]` reads the field that `key` names, for a key of type [`keyof(Settings)`](/reference/computed-types/#types-about-fields). With one known key it can be written too. If the key may be one of several, a new value must fit every one of them.
