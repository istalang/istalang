---
title: Blocks and conditions
description: An if chooses between values, and a block of code is worth its last line. Both can stand wherever a value can.
references:
  - docs/spec/10-expressions-and-operators/01-blocks.md
  - docs/spec/11-control-flow-and-patterns/01-conditionals-and-loops.md
next:
  - reference/patterns
---

In many languages, choosing a value takes a variable that each branch fills. In Ista the `if` is the value itself, so the result can be a `const`, and no branch can forget to give one.

```ista
fn shipping(kilos: Int, express: Bool) -> Int:
  const base = if kilos < 5: 4 elif kilos < 20: 9 else: 25
  if express: base * 2 else: base
```

`base` is 4, 9 or 25. The second `if` is the function's last line, so its value is what `shipping` gives: `shipping(7, true)` is `18`.

## `if` gives a value

A branch can also hold several lines. `elif` and `else` line up with the line that the `if` is on:

```ista
fn label(euros: Int) -> String:
  const size = if euros > 500:
    "large"
  else:
    "normal"
  `a ${size} order`
```

- **All branches give one type,** even where nobody uses the value. The branches of a [`match`](/reference/patterns/) must agree too.
- **`else` is needed when the value is used,** since there would be nothing to give without it.
- **The condition is a `Bool`,** never a number, a text or a list. Write `if names.length() > 0:`.

Without an `else`, an `if` has nothing to give. Used for its value, it is refused:

```ista error 5006
fn label(euros: Int):
  const size = if euros > 500: "large"
  _ = size
```

On a line of its own, it runs its branch for what the branch does and drops what the last line gives, as the body of a loop does. `pop` gives the item it removes, and nobody has to take it:

```ista
fn trimmed(names: Array<String>, full: Bool) -> Array<String>:
  let kept = clone(names)
  if full: kept.pop()
  kept
```

## A block's last line is its value

This holds for every block: a function's body, a branch, and a block in braces inside an expression. The variables of a block stay inside it, as `base` does here:

```ista
fn total(price: Int, count: Int) -> Int:
  const taxed = { const base = price * count; base + div(base, 10) }
  if taxed > 100: taxed - 5 else: taxed
```

A block that ends in a statement, such as an assignment, gives [`Unit`](/reference/built-in-types/), which means nothing.

## On one line

After a colon, one statement may stand on the same line. For more, there are braces: `if urgent: { alert(); save() }`.

- `if urgent: alert(); save()` is refused, since `save()` would look like a part of the `if`.
- Braces around a single expression are refused as well, because they add nothing. Write `if urgent: alert()`.

## Leaving early

An `if` that returns keeps the rest of the function free of nesting:

```ista
fn greeting(name: String?) -> String:
  if name is None: return "Hello"
  `Hello ${name.trim()}`
```

After that line `name` is no longer optional, so `trim` can be called. [Optionals](/reference/optionals/) explains why.

## Tests the compiler already knows

A condition whose answer the types settle, such as `count is Int` for an `Int`, gets a warning, since it tests nothing. The branch that can't run isn't checked for types.
