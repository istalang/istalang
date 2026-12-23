---
title: Literals and numbers
description: How to write text, numbers, durations, arrays, maps, ranges and tuples, and how whole and fractional numbers behave.
references:
  - docs/spec/03-literals-and-values/01-literals.md
  - docs/spec/03-literals-and-values/03-brackets.md
  - docs/spec/03-literals-and-values/04-numbers.md
  - docs/spec/02-lexical-structure/03-docstrings.md
  - docs/spec/04-types/05-tuples.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/08-generics-and-traits/04-built-in-traits.md
  - docs/spec/19-standard-library/03-built-in-types.md
next:
  - reference/indented-values
  - reference/built-in-types
  - reference/operators
---

```ista statements
const name = "Ada"
const greeting = `Dear ${name}, you owe ${1_200} euros.`
const prices = [12, 9, 30]
const stock = ["lamp": 4, "desk": 0]
const place = (52.37, 4.89)
const wait = 90m
const week = 0..7
const code = /^[A-Z]{2}\d+$/i
```

## Text

| Written | Gives |
| --- | --- |
| `"…"` or `'…'` | text on one line |
| `` `… ${value} …` `` | text with values in it, over as many lines as you like |
| `"""…"""` | raw text: no escapes, no `${…}`, over several lines |

**Escapes:** `\n` `\t` `\r` `\0` `\\` `\"` `\'` `` \` `` `\$` `\xNN` and `\u{…}`. Any other is an error. `\0` can't stand before a digit: write `\x00`.

**A value in a template** is written with its `toString`. Numbers, booleans, text and optionals of them have one. A missing value reads `none`; write `${note ?? ""}` for nothing at all. An array or a struct doesn't until you [declare it](/reference/built-in-traits/#text), and until then it can't go in a template.

**Text over several lines** drops the first line break, the last one, and the indentation all lines share:

```ista
fn letter(name: String) -> String:
  `
    Dear ${name},
      your order has shipped.
  `

# "Dear Ada,\n  your order has shipped."
```

In a function whose body starts with `"""…"""`, that text is its docstring. To return raw text there, write `return """…"""`.

**A tag** before a template is a call. The function gets the pieces of text, then each value:

```ista
fn query(parts: Array<String>, ...values: Array<String>) -> String:
  parts.join("?") + " with " + values.join(", ")

fn find(name: String) -> String: query`select * from users where name = ${name}`
```

**A regular expression** stands between slashes, on one line, with the flags `i`, `m` and `s`. A mistake in it is a compile error. Its functions are in [`/std/regex`](/std/regex/).

## Numbers

- **`Int`:** `42`, `1_000_000`, `0x1F`, `0b1010`. It has no size limit, so it never overflows.
- **`Float`:** `3.14`, `1e9`, `2.5e-3`. There must be a digit on both sides of the dot.
- **`Decimal`,** from [`/std/decimal`](/std/decimal/), is exact, for money. It is written like a `Float` where a `Decimal` is expected.

Dividing two whole numbers with `/` gives a `Float`. [Operators](/reference/operators/#whole-division) has the whole-number divisions.

A number you write takes the type its place asks for. A number you already hold doesn't change type by itself:

```ista
from '/std/decimal' import Decimal

const rate: Float = 2              # a literal: built as a Float
const price: Decimal = 19.99       # exact, never rounded through a Float

fn half(count: Int) -> Float: Float(count) * 0.5
```

A whole number must fit exactly: `9007199254740993` has no `Float`, so it is refused there. A constant without a written type, such as `const price = 12.5`, keeps its digits and can serve as either. A `let` doesn't: it is a `Float`.

## Durations

A whole number and a unit, with no space: `500ms`, `30s`, `15m`, `2h`, `5d`. Write `90m`, not `1.5h`. The value is a `Duration` from [`/std/time`](/std/time/), which you import only to name the type.

## Arrays and maps

```ista statements
const first = [1, 2]
const more = [...first, 3]                       # spread anything you can loop over
const ages = ["Ada": 36, "Bob": 41]
const older = [...ages, "Bob": 42]               # the later entry wins
const empty: Map<String, Int> = [:]
```

- Map keys are expressions, so text is quoted. `[ada: 36]` uses a variable named `ada`.
- `[...ages]` alone is an array of `(key, value)` pairs. It takes a `key: value` or `[:]` to make a map.
- All items have one type. Mixed ones need it written: `const row: Array<Int | String> = [1, "a"]`.
- An empty `[]` or `[:]` learns its type from how you use it, or from an annotation.

A long value reads better without brackets: see [Indented values](/reference/indented-values/).

## Ranges

`0..3` is 0, 1 and 2. `0..=3` includes 3. Either end may be left out, and `by` sets a step: `0..10 by 2`, `10..=0 by -1`. Ranges drive loops, slices and patterns.

## Tuples, structs and the rest

| Written | Is |
| --- | --- |
| `(1, "x")` | a [tuple](/reference/structs-and-tuples/#tuples); `(1,)` has one element |
| `()` | `Unit`, the empty tuple |
| `true`, `false` | `Bool` |
| `none` | the missing value |
| `Point{x: 1, y: 2}` | a [struct](/reference/structs-and-tuples/) |
| `struct{x: 1}` | a struct whose type comes from its place |
| `Rejected("late")` | an [enum](/reference/enums/) variant |
| `fn(x): x * 2` | a [function value](/reference/closures/) |

## What brackets mean

- `[…]` is a collection, an index or a slice.
- `(…)` is a call, a conversion such as `Float(3)`, a tuple or a grouping.
- `{…}` after a type's name builds a struct, after anything else passes a function ([Trailing lambdas](/reference/trailing-lambdas/)), and on its own runs a block of code.

There is no object literal, and `{}` is not an empty map.
