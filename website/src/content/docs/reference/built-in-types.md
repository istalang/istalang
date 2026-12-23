---
title: Built-in types
description: The types every file can use without an import, where each is explained, how to turn one into another, and when a value fits another type by itself.
references:
  - docs/spec/04-types/01-built-in-types-and-conversions.md
  - docs/spec/19-standard-library/03-built-in-types.md
  - docs/spec/08-generics-and-traits/04-built-in-traits.md
---

These types and their functions are there in every file. The second column of links leads to every function of a type.

## The types

| Type | Holds | Explained in | Functions |
| --- | --- | --- | --- |
| `Int` | a whole number of any size | [Numbers](/reference/numbers/) | [Int and Float](/std/types/numbers/) |
| `Float` | a 64-bit number with a fraction | [Numbers](/reference/numbers/) | [Int and Float](/std/types/numbers/) |
| `Bool` | `true` or `false` | [Operators](/reference/operators/) | |
| `String` | text | [Text](/reference/text/) | [String](/std/types/string/) |
| `T?` | a `T`, or `none` | [Optionals](/reference/optionals/) | [Optional](/std/types/optional/) |
| `Array<T>` | items in order | [Arrays](/reference/arrays/) | [Array](/std/types/array/) |
| `Map<K, V>` | values by key | [Maps](/reference/maps/) | [Map](/std/types/map/) |
| `Range` | whole numbers from one to another | [Ranges](/reference/ranges/) | [Range](/std/types/range/) |
| `Result<T>` | a success, or a failure with its error | [Results](/reference/errors/) | [Result](/std/types/result/) |
| `Future<T, K>` | a value that arrives later; `K` is the kind of code that waits | [Futures](/reference/futures/) | [Future](/std/types/future/) |
| `Slot<T>` | a place for one value | [Slots](/reference/slots/) | [Slot](/std/types/slot/) |
| `Shared<T>` | one value that several parts change | [Shared structs](/reference/shared-structs/) | [Shared](/std/types/shared/) |
| `WeakRef<T>` | a way to something, without keeping it alive | [Weak references](/reference/weak-references/) | |
| `Instance<T>` | a way to a running instance | [Instances](/reference/instances/) | [Instance](/std/types/instance/) |
| `Unit` | nothing, written `()` | below | |
| `Never` | no value at all | below | |

Four more are imported by name: `Time` and `Duration` from [`/std/time`](/std/time/), `Decimal` from [`/std/decimal`](/std/decimal/) and `Inbox` from [`/std/inbox`](/std/inbox/).

## Turning one type into another

A type's name, called like a function, converts a value where that can't fail. Text may hold anything, so reading a number from it gives a `Result`, which is `Ok` or `Err`:

```ista statements
const whole = Int(3.9)              # 3: the fraction is cut off
const exact = Float(3)              # 3.0
const text = String(42)             # "42"
const typed = Int.parse("42")       # Ok(42), a Result<Int>
```

`Int(x)` panics when `x` is infinite or isn't a number, since no `Int` stands for that.

## What fits without a word

A value goes where another type is expected in these cases, because it already is what that type asks for:

| What | Where | Such as |
| --- | --- | --- |
| a value | a [union](/reference/unions/) or an optional with its type | an `Int` as an `Int?` |
| a literal type | its general type | `"draft"` as a `String` |
| a value | an [`any(…)`](/reference/any-types/) it has the functions for | an `Email` as an `any(Notifier)` |
| a struct | a [struct without a name](/reference/anonymous-structs/) with the same fields | a `Point` as a `{ x: Int, y: Int }` |
| a plain function | an async one with the same parameters | `fn() -> Int` as `ista async fn() -> Int` |

This reaches into lists: an `Array<Int>` fits an `Array<Int?>`. It never reaches into a handle. A `Slot<Int>` isn't a `Slot<Int?>`, because somebody could put a `none` in it that the other side doesn't expect.

An `Int` never becomes a `Float` by itself. Write `Float(count)`.

## `Unit` and `Never`

`Unit` has one value, `()`. It is what a statement gives, such as an assignment or a loop, and so what a function gives that has nothing to say.

`Never` is what `return` and `panic("…")` give: the code after them doesn't run, so there is no value. It fits every type, so a branch that leaves needs no value of its own:

```ista
fn half(text: String) -> Int?:
  const number = match Int.parse(text):
    case Ok(n): n
    case Err(_): return none
  div(number, 2)
```

`number` is an `Int`, since the second case never gives one.
