---
title: Files, names and comments
description: An Ista file holds declarations in any order. Indentation makes its blocks, a line's end ends a statement, and the first letter of a name says what kind of thing it names.
references:
  - docs/spec/02-lexical-structure/01-source-text.md
  - docs/spec/02-lexical-structure/02-reserved-words-and-modifiers.md
  - docs/spec/02-lexical-structure/03-docstrings.md
  - docs/spec/05-declarations/01-top-level-declarations.md
---

Ista looks much like Python, with a few differences you meet in the first file: nothing runs at the top level, and a name's first letter has a meaning.

```ista title="orders.ista"
"""What we write to customers about their orders."""

from '/std/time' import Duration

const paymentTime: Duration = 14d

struct Order { id: String, total: Int }

fn reminder(order: Order, waited: Duration) -> String?:
  """The text for a customer who hasn't paid, once it is time for one."""
  if waited < paymentTime: return none
  `Order ${order.id} is unpaid: ${amount(order)}.`

fn amount(order: Order) -> String: `${order.total} euros`
```

`reminder` calls `amount`, which stands below it. `String?` means a text or `none`, the missing value, and `14d` is a length of fourteen days.

## A file holds declarations

It may hold imports, structs, enums, traits, type aliases, functions, constants and `extern` declarations. Their order means nothing, because the compiler reads the whole file before it checks any of it.

No statement runs by itself, and there is no top-level `let`. Code runs only when a function is called, so importing a file never does anything.

## Indentation makes blocks

The lines of a block are indented equally, with spaces. A tab is an error. Any width works, and `ista fmt` writes two.

A line's end ends its statement. A `;` puts two on one line: `sent = 0; paid = 0`. An operator at the end or the start of a line doesn't continue it, so a long expression goes in parentheses. So does a chain of calls, each line beginning with its dot:

```ista
fn cost(price: Int, count: Int, shipping: Int) -> Int:
  (
    price * count
      + shipping
  )

fn code(typed: String) -> String:
  (
    typed
      .trim()
      .toUpperCase()
  )
```

## Lists over several lines

Inside brackets, a line's end separates two items, so commas are optional there. A comma after the last item is fine. An item may also be an `if` or a `match`, with its block below it:

```ista
fn lines(order: Order, express: Bool) -> Array<String>:
  [
    order.id
    amount(order)
    if express:
      "sent today"
    else:
      "sent this week"
  ]
```

:::caution[Watch out]
Inside brackets, a line beginning with `- 1`, with a space, goes on with the item above. `-1` without a space is a new item.
:::

## How things are named

| Written in | Names of |
| --- | --- |
| `PascalCase` | types, type parameters and the variants of enums |
| `camelCase` | everything else: functions, variables, constants, parameters, fields |

The compiler checks this, because the first letter decides how braces read: `Point{…}` builds a struct, and `each { … }` hands a function to `each`.

- A leading `_`, as in `_draft`, makes a name private to its file.
- Names use the letters a to z in either case, digits and `_`, and don't begin with a digit. `café` is refused as a name, and fine in text.
- These words can't be names: `fn` `async` `await` `let` `const` `if` `elif` `else` `for` `in` `while` `match` `case` `select` `return` `break` `continue` `struct` `enum` `trait` `import` `extern` `drop` `is` `and` `or` `not` `true` `false` `none` `as` `keyof`.

## Comments and docstrings

A `#` begins a comment, which runs to the end of the line. There are no block comments.

Text between `"""` and `"""` as the first line of a file, or of the body of a function, struct, enum or trait, is its docstring. Editors show it wherever the name is used. A declaration without a body has it on the next line, indented:

```ista
extern fn findOrder(id: String) -> Order?
  """The order with this number, or `none` if there is none."""
```

Fields, variants, type aliases and constants take no docstring. A `#` comment above them does the job.

## What brackets mean

- `[…]` is a collection, such as a list or a map, or an index into one.
- `(…)` is a call or a group. It is also a [tuple](/reference/tuples/), a few values together.
- `{…}` builds a struct after a type's name, and is a function after anything else that can take one. Standing alone in an expression, it is a [block](/reference/blocks-and-conditions/).
