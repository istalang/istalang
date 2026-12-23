---
title: Built-in types and conversions
description: The types every file can use, how text, arrays, maps and ranges behave, and when a value changes type by itself.
references:
  - docs/spec/04-types/01-built-in-types-and-conversions.md
  - docs/spec/19-standard-library/03-built-in-types.md
  - docs/spec/10-expressions-and-operators/02-operators.md
  - docs/spec/08-generics-and-traits/01-generics.md
  - docs/spec/08-generics-and-traits/04-built-in-traits.md
  - docs/spec/04-types/05-tuples.md
  - docs/spec/03-literals-and-values/04-numbers.md
  - docs/spec/05-declarations/02-structs.md
  - docs/spec/06-functions/04-function-types-and-closures.md
next:
  - reference/unions-and-optionals
  - reference/literals
  - std/types/string
  - std/types/array
---

```ista
fn summary(scores: Map<String, Array<Int>>) -> Array<String>:
  let lines: Array<String> = []
  for name, points in scores:
    const best = points.reduce(0) fn(a, b): if a > b: a else: b
    lines.push(`${name}: ${points.length()} games, best ${best}`)
  lines.sort()
  lines

fn example() -> Array<String>:
  summary(["Ada": [3, 9], "Bob": [7]])     # ["Ada: 2 games, best 9", "Bob: 1 games, best 7"]
```

## The types

| Type | Holds | Functions |
| --- | --- | --- |
| `Int`, `Float` | whole numbers of any size; 64-bit fractional numbers | [Int and Float](/std/types/numbers/) |
| `Bool` | `true` or `false` | |
| `String` | text | [String](/std/types/string/) |
| `T?` | a `T`, or `none` | [Optional](/std/types/optional/) |
| `Array<T>` | items in order | [Array](/std/types/array/) |
| `Map<K, V>` | values by key | [Map](/std/types/map/) |
| `Range` | whole numbers between two ends | [Range](/std/types/range/) |
| `Result<T, E>` | a success or a failure | [Result](/std/types/result/) |
| `Future<T, K>` | a value that arrives later | [Future](/std/types/future/) |
| `Slot<T>`, `Shared<T>`, `WeakRef<T>`, `Instance<T>` | handles to something shared | [Slot](/std/types/slot/), [Shared](/std/types/shared/), [Instance](/std/types/instance/) |
| `Unit` | nothing: what a statement gives; written `()` | |
| `Never` | no value at all: what `return` and `panic` give | |

`Time` and `Duration` are in [`/std/time`](/std/time/), `Decimal` in [`/std/decimal`](/std/decimal/), and `Inbox` in [`/std/inbox`](/std/inbox/).

`Never` fits everywhere, so a branch that leaves the function needs no value: `const n = if ok: 1 else: return`.

## Text

Length, indexes, slices and loops count Unicode characters (code points), not bytes. Some emoji are made of several; `strings.graphemes` splits text the way people see it.

`s[0]` is a one-character `String`, and panics outside the text. `s.at(0)` gives `none` instead. Text can't be changed in place.

## Arrays

Arrays have JavaScript's method names, and these differences:

- `xs[i]` panics outside the array. `xs.at(i)`, `xs.find(…)` and `xs.pop()` give an optional.
- A negative index counts from the end: `xs[-1]` is the last item.
- `==` and `includes` compare contents, so two arrays with equal items are equal.
- `sort()` and `reverse()` change the array. The items need an order, or you give one: `xs.sort() fn(a, b): b - a`.
- `reduce` takes its first value before the function: `xs.reduce(0) fn(sum, x): sum + x`.
- A `NaN` is never found by `includes`, `indexOf` or as a map's key, since it isn't equal to itself.
- There is no `forEach`, `concat` or `splice`. Use `for`, `[...a, ...b]` and an assignment to a slice.

A slice is a copy, and assigning to one replaces that part, whatever its length:

```ista statements
let xs = [10, 20, 30, 40]
const middle = xs[1..3]                 # [20, 30]
const start = xs[..-1]                  # [10, 20, 30]
const backwards = xs[.. by -1]          # [40, 30, 20, 10]
xs[1..3] = [5]                          # xs is [10, 5, 40]
```

A slice takes what is there, so its ends may lie outside. A step of 0 panics. Assigning to a slice with another step than 1 needs exactly as many items as it covers, or it panics.

## Maps

```ista statements
let stock = ["lamp": 4]
stock["desk"] = 2                       # add or replace
stock["lamp"] -= 1
const lamps = stock["lamp"]             # panics when the key is missing
const chairs = stock.get("chair") ?? 0  # an optional instead
const known = "desk" in stock
const gone = stock.delete("desk")       # whether it was there
for item, count in stock:
  log.info(`${item}: ${count}`)
```

- A map keeps its keys in the order you first set them. Replacing a value keeps its place.
- Any type can be a key, compared by contents: a tuple, a struct, an enum.
- Two maps with the same entries are equal, whatever their order.
- `Map.groupBy(orders) { it.city }` gives a map from each key to its items.

## Ranges

A range knows its ends and its step, not its items. `for i in 3..` counts up until you leave the loop, and `x in 0..10` tests membership. With a step, only the numbers it lands on are in: `4 in 0..10 by 4` is true, `5` isn't. A range pointing away from its end is empty. Looping over a range without a start panics, and so does a step of 0.

`0..=2` and `0..3` run over the same numbers but aren't equal.

## Converting

`T(x)` converts when it can't fail, and `T.parse(text)` returns a `Result` when it can:

```ista statements
const whole = Int(3.9)                    # 3, toward zero
const exact = Float(3)
const text = String(42)
const typed: Result<Int> = Int.parse("42")
```

`Int(x)` panics when `x` is infinite or not a number.

A value changes type by itself only here:

| From | To | Such as |
| --- | --- | --- |
| a value | a [union](/reference/unions-and-optionals/) or an optional holding its type | `Int` to `Int?` |
| a literal type | its base type | `"draft"` to `String` |
| a value | an [`any` type](/reference/traits/#any) it has the functions for | `Email` to `any(Notifier)` |
| a struct | [a nameless struct](/reference/structs-and-tuples/#structs-without-a-name) with the same fields | `Pixel` to `{ x: Int, y: Int }` |
| a plain function | an async one | `fn() -> Int` to `ista async fn() -> Int` |
| `(T,)` | `T`, and back | |

This reaches into arrays, map values and other types that only hold a value, so an `Array<Int>` fits an `Array<Int?>`. The last row is the exception: it works for a whole value only. It never reaches into a handle: a `Slot<Int>` isn't a `Slot<Int?>`.

`Int` never becomes `Float` by itself, except as a [literal](/reference/literals/#numbers). Adding a value to text writes it as text: `"Total: " + 3`.
