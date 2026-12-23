---
title: Blocks, conditionals and loops
description: if and match give values, a block gives its last line, and for runs over anything with items.
references:
  - docs/spec/02-lexical-structure/01-source-text.md
  - docs/spec/10-expressions-and-operators/01-blocks.md
  - docs/spec/11-control-flow-and-patterns/01-conditionals-and-loops.md
  - docs/spec/08-generics-and-traits/04-built-in-traits.md
  - docs/spec/19-standard-library/03-built-in-types.md
next:
  - reference/patterns
  - reference/comprehensions
  - reference/trailing-lambdas
---

```ista
fn shipping(kilos: Int, express: Bool) -> Int:
  const base = if kilos < 5: 4 elif kilos < 20: 9 else: 25
  if express: base * 2 else: base

fn firstLate(days: Array<Int>, limit: Int) -> Int?:
  for day in days:
    if day > limit: return day
  none
```

## `if`

- The condition is a `Bool`. A number, text or an empty array isn't one: write `if names.length() > 0:`.
- As a value, every branch must give one type, and `else` is needed. Without an `else`, the body must give nothing: write `if full: _ = xs.pop()`.
- `if x is None: return …` changes the type of `x` on the lines after it: see [Narrowing](/reference/patterns/#narrowing).

```ista
fn label(amount: Int) -> String:
  const size = if amount > 50_000:
    "large"
  else:
    "normal"
  "a " + size + " order"
```

`else` and `elif` line up with the line that holds the `if`.

## Blocks

A block's value is its last expression. A block ending in a statement gives `Unit`.

After a colon you may put one statement on the same line: `if urgent: alert()`. For more on one line, use braces: `if urgent: { alert(); save() }`. A `;` straight after a one-line body is an error, since it would look like part of it.

Braces also make a block inside an expression. Its variables stay inside:

```ista
fn total(price: Int, count: Int) -> Int:
  { const base = price * count; base + div(base, 10) }
```

## `for`

`for x in xs:` works for arrays, text (its characters), [ranges](/reference/literals/#ranges), and maps (`for key, value in map:`), and for your own types with [`iterate`](/reference/built-in-traits/#loops).

```ista
fn table(size: Int) -> Array<String>:
  let rows: Array<String> = []
  for i in 1..=size:
    rows.push([for j in 1..=size: String(i * j)].join(" "))
  rows
```

- For the position too, loop over `0..xs.length()`.
- The loop runs over what `xs` was when it started. Changing `xs` inside doesn't affect it.
- A loop is a statement. To build an array, use a [comprehension](/reference/comprehensions/).
- `await` inside is fine. After a restart, the loop goes on where it was.

## `while`

`while condition:` runs until the condition is false. `while true:` runs until a `break` or a `return`.

## Leaving a loop

`break` ends the innermost loop and `continue` starts its next round. To reach an outer loop, name it:

```ista
fn firstPair(xs: Array<Int>, sum: Int) -> (Int, Int)?:
  let found: (Int, Int)? = none
  outer: for a in xs:
    for b in xs:
      if a + b == sum:
        found = (a, b)
        break outer
  found
```

Two loops inside each other can't share a name, and an unused name gets a warning.

## `match`

`match` picks by [pattern](/reference/patterns/) and must cover every possible value. Its cases stand one per line. `await select` picks by [what happens first](/reference/select/).

## Conditions that never change

A test whose answer the types already settle, such as `x is Int` for an `x: Int`, gets a warning. The branch that can't run isn't checked.
