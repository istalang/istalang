---
title: Operators
description: The signs and words that combine values, with how tightly each binds, what counts as equal, and which types each one takes.
references:
  - docs/spec/10-expressions-and-operators/02-operators.md
  - docs/spec/10-expressions-and-operators/03-precedence.md
next:
  - reference/optionals
  - reference/shared-structs
---

Most operators are those of other languages. What differs is mostly in words: `and`, `or`, `not`, `in` and `is` are written out, and only a `Bool` counts as true or false.

## All of them

From the tightest to the loosest. Those in one row bind alike, from left to right, but for `**`, which goes from right to left.

| Operators | Such as |
| --- | --- |
| `f(…)` `x[…]` `.` `?.` `->` `?->` `x?` `x!` | `order.items[0].price` |
| `**` | `2 ** 10` |
| `-x` `~x` `*x` `&x` `await x` | `-price`, `await reply` |
| `*` `/` `%` | `price * count` |
| `+` `-` | `total - discount` |
| `<<` `>>` | `1 << 4` |
| `&` | `flags & 4` |
| `^` | `flags ^ 1` |
| `\|` | `flags \| 1` |
| `..` `..=` `by` | `0..count + 1` |
| `as` | `5 as Int?` |
| `<` `<=` `>` `>=` `==` `!=` `in` `not in` `is` `is not` | `total + 5 > 100` |
| `not` | `not found` |
| `and` | `paid and sent` |
| `or` | `late or urgent` |
| `??` | `name ?? "unknown"` |

There is no `++`, no `&&` and no `? :`. Write `count += 1`, `and`, and `if a: b else: c`.

Three places need parentheses:

- **`??` before a comparison or a sum:** `??` gives a value in place of `none`, and comes last of all. Write `(discount ?? 0) > 10`, because without parentheses it reads as `discount ?? (0 > 10)`, which is refused. `discount ?? 0 + 1` compiles, and adds the 1 only to the 0.
- **`??` beside `and` or `or`:** mixing them is an error.
- **A minus before a power:** `-x ** 2` is an error, since languages disagree on what it means. Write `(-x) ** 2` or `-(x ** 2)`.

[Numbers](/reference/numbers/) explains division, [Optionals](/reference/optionals/) `?.`, `??`, `?` and `!`, [Shared structs](/reference/shared-structs/) `->` and `*x`, [References](/reference/references/) `&x`, [Patterns](/reference/patterns/) `is`, and [Narrowing](/reference/narrowing/) `as`. Your own types can have [operators](/reference/operator-functions/) too.

## Equality compares contents

`==` compares what values hold, for structs, lists and maps too: two orders with equal fields are equal. Two [handles](/concepts/values-and-handles/), such as inboxes, are equal when they are the same one.

Types that can never be equal are refused, because such a test is a mistake: `count == name` is an error for an `Int` and a `String`. `NaN`, the `Float` that stands for "not a number", isn't equal to itself.

## Comparisons chain

`0 <= x < 10` means `0 <= x and x < 10`, with `x` worked out once.

`in` looks for a member, and what counts as one follows from the right side:

```ista
fn known(id: String, ids: Array<String>, prices: Map<String, Int>) -> Bool:
  (
    id in ids                     # an item of a list
      or id in prices             # a key of a map
      or "test" in id             # a piece of a text
      or id.length() in 1..=8     # a number of a range
  )
```

The opposites read as words: `id not in ids`, `email is not None`.

## `and`, `or` and `not`

They take only a `Bool`. A list, a text or a number isn't one, so write `names.length() > 0`, not `names`.

`and` and `or` stop once the answer is known. In `i < xs.length() and xs[i] > 0`, the second part runs only when the item exists.

## Changing in place

`x += y` is short for `x = x + y`, and every arithmetic operator has such a form. The left side is a `let`, or something inside one: `items[0].price -= 5`.

Since `/` gives a `Float`, `count /= 2` is refused for an `Int`. Write `count = div(count, 2)`.

## Bits

`&`, `|`, `^`, `~`, `<<` and `>>` work on the bits of an `Int`, and on no other number.
