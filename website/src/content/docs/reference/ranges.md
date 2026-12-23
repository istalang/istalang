---
title: Ranges
description: A Range is a run of whole numbers from one to another, with or without the end. It drives loops, cuts lists and text, and tests whether a number lies within it.
references:
  - docs/spec/19-standard-library/03-built-in-types.md
  - docs/spec/03-literals-and-values/01-literals.md
  - docs/spec/10-expressions-and-operators/02-operators.md
---

"The first ten", "from 1 to 5" and "every second one" are written with two dots. A range holds only its ends and its step, never its numbers, so a long one costs nothing.

This function gives one page of ten orders, the first page being number 0:

```ista
fn page(ids: Array<String>, number: Int) -> Array<String>:
  const start = number * 10
  ids[start..start + 10]
```

Page 0 has the items 0 to 9. The next page begins at 10, and none is given twice, because a range leaves its end out.

## With and without the end

`0..3` is 0, 1 and 2, and `0..=3` has the 3 too. The ends are whole numbers: a range of `Float`s is refused.

`for i in 0..xs.length():` therefore goes through exactly the positions of a list.

## Steps, and counting down

`by` gives the step:

- `0..10 by 2` is 0, 2, 4, 6, 8.
- `10..=1 by -1` counts down from 10 to 1. The step is needed, since `10..1` counts up and so is empty.
- A step of 0 panics when the range is used, because it would never move.

## Open ends

Either end may be left out. In a loop, `3..` goes on until you leave it:

```ista
fn freeNumber(taken: Array<Int>) -> Int:
  let free = 1
  for number in 1..:
    free = number
    if number not in taken: break
  free
```

A loop over a range without a start, such as `..5`, panics, since it has nowhere to begin.

## As a slice

In the brackets of a list or a text, a range cuts a part out. There a negative number counts from the end:

| Slice | Gives |
| --- | --- |
| `xs[2..5]` | the items at 2, 3 and 4 |
| `xs[..3]` | the first three |
| `xs[-2..]` | the last two |
| `xs[.. by -1]` | all of them, in reverse |

Ends outside are cut to what is there. [Arrays](/reference/arrays/) shows how to assign to a slice.

## As a test

`in` asks whether a number lies in a range, and a [`match`](/reference/patterns/) can have one as a case:

```ista
fn shipping(kilos: Int) -> String:
  match kilos:
    case 0..5: "letterbox"
    case 5..=20: "parcel"
    case _: "truck"

fn isWeekday(day: Int) -> Bool: day in 1..=5
```

With a step, only the numbers it lands on are in: `4 in 0..10 by 4` is true, and `5 in 0..10 by 4` is false. A `case` takes no step.

[Range](/std/types/range/) has the parts of a range as fields.
