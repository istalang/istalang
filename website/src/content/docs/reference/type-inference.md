---
title: How types are worked out
description: Type inference is how the compiler finds the types you don't write. Knowing where it looks tells you which types to write, and what to add when it asks.
references:
  - docs/spec/04-types/04-type-annotations.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/08-generics-and-traits/01-generics.md
  - docs/spec/04-types/02-unions.md
---

Writing every type would repeat what the values already say. Leaving all of them out would let a mistake in one function show up in another. So Ista asks for types where a function or a struct meets the rest of the program, and finds those in between:

```ista
struct Item { name: String, price: Int }

fn dearest(items: Array<Item>, limit = 100):
  let names = []
  for item in items:
    const price = item.price
    if price > limit: names.push(item.name)
  names
```

Only the type of `items` is written. The default makes `limit` an `Int`, `price` has the type of the field, and `push` makes `names` an `Array<String>`. That is also what the function gives back.

## What you write and what is found

| Place | Is the type written? |
| --- | --- |
| a function's parameters | yes, unless a default gives it |
| a struct's or variant's fields | yes, unless a default gives it |
| a function's result | only if the function calls itself |
| `const` and `let` | only if the value says too little |
| the parameters of a function written in place | no, where a function is expected |

A result type is still worth writing on functions that others use. A mistake in the body is then reported there, and not at the callers.

## From how it is used

An empty list doesn't say what it holds, so the compiler looks at what you do with it. In `dearest`, `names.push(item.name)` settles it. If the list is given back or its items are used before anything settles it, the error stands at its `[]`:

```ista error 5300
fn nothing():
  const names = []
  names
```

Write its type there: `const names: Array<String> = []`.

## From where it goes

Where a type is expected, a value is built to fit it. That can be a type you wrote, a parameter or a field:

```ista
const rate: Float = 2
const row: Array<Int | String> = [1, "a"]

fn prices(items: Array<Item>) -> Array<Int>: items.map(fn item: item.price)
```

- `2` alone would be an `Int`. The written type makes it a `Float`.
- `row` can hold both types only because its type says so.
- `item` has no type written. `map` on an `Array<Item>` passes an `Item`, so that is what it is.

A text or number inside a value of a [generic type](/reference/generics/), one with a type in angle brackets, counts as its general type. To keep the exact words of a [literal type](/reference/literal-types/), write it:

```ista
type Status = "draft" | "sent"
struct Box<T> { value: T }

const plain = Box{value: "draft"}                 # a Box<String>
const exact: Box<Status> = Box{value: "draft"}
```

## When branches differ

The branches of an `if` or a `match`, and the items of a list, must agree on one type:

- If one type can hold all of them, it is that type.
- If one is `none`, the result is optional: `if found: 1 else: none` is an `Int?`.
- Written numbers with and without a point are `Float`s together: `[1, 2.5]` is an `Array<Float>`.
- Anything else is an error, since [a union is never invented](/reference/unions/).

## When the compiler asks

Two kinds of message are about inference. "Can't infer …" and "needs an expected type" mean that nothing says what a type is, as for the empty list above. The other kind means that two types disagree:

```ista error 5005
fn mixed(first: Bool):
  const place = if first: 1 else: "last"
```

Writing the type on the variable answers both: `const place: Int | String = …`. If the second kind surprises you, one of the branches is probably wrong.
