---
title: Files, names and comments
description: A file holds declarations in any order. Indentation makes blocks, line breaks end statements, and the case of a name's first letter says what it is.
references:
  - docs/spec/02-lexical-structure/01-source-text.md
  - docs/spec/02-lexical-structure/02-reserved-words-and-modifiers.md
  - docs/spec/02-lexical-structure/03-docstrings.md
  - docs/spec/05-declarations/01-top-level-declarations.md
  - docs/spec/05-declarations/02-structs.md
  - docs/spec/03-literals-and-values/03-brackets.md
  - docs/spec/13-modules-and-packages/01-modules.md
next:
  - reference/literals
  - reference/modules
  - reference/variables-and-constants
---

```ista
"""Works out what a parcel costs to send."""

from '/std/math' import * as math

const baseFee = 4

struct Parcel { kilos: Float, express = false }

fn fee(parcel: Parcel) -> Int:
  """The fee in euros, rounded up."""
  const weight = Int(math.ceil(parcel.kilos))   # a comment runs to the end of its line
  if parcel.express: (baseFee + weight) * 2 else: baseFee + weight
```

A file is a module. Its name ends in `.ista`, and other files import from it by path ([Modules and imports](/reference/modules/)).

## What stands at the top level

Imports, and declarations: `struct`, `enum`, `trait`, `shape`, `type`, `fn`, `const` and `extern`. They may refer to each other in any order. There are no top-level statements and no top-level `let`.

A top-level `const` holds what you could write down: literals, other constants, functions and `fn(x): …` values, and the structs, enum variants, tuples, arrays and maps made of these. Nothing may be computed, not even `60 * 1000`:

```ista error 5026
const minute = 60 * 1000
```

A field left out counts too, if its default must be computed. A top-level `const` may take a value apart: `const low, high = limits`.

Write the result, `60_000`, or a function that gives it. For something made while the program runs there is [`ista const`](/reference/variables-and-constants/#one-value-per-context).

## Blocks and lines

- **Indent with spaces.** A tab at the start of a line is an error. Any width works, as long as a block's lines agree. `ista fmt` writes two.
- **A line break ends a statement.** Use `;` to put two on one line: `a = 1; b = 2`.
- **Inside brackets, a line break separates items,** as a comma does. A comma at the end is allowed too.
- **There is no `\` to continue a line.** Put a long expression in parentheses.

```ista statements
const pairs = [
  (1, "a")
  (2, "b")
]
const total = (
  pairs[0].0
    + pairs[1].0          # an operator goes on with the line before
)
```

:::caution[Watch out]
Inside brackets, `- 1` with a space continues the line above, and must be indented deeper than it. `-1` with no space starts a new item. The same goes for `*`, `**`, `&`, `..` and `/`. Opening brackets of a call or an index stay on the line of what they follow.
:::

An `if` or a `match` may be an item itself, with its block indented below it. The next item starts on the line after that block.

`;` never separates the items of a list, and `,` never separates statements. The cases of a `match` and a `select` stand on lines of their own.

## Names

| Names of | Look like |
| --- | --- |
| functions, methods, variables, constants, fields | `camelCase` |
| structs, enums and their variants, traits, shapes, type aliases, type parameters | `PascalCase` |

The compiler checks this, because the first letter decides how code reads: `Point{…}` builds a struct, and `each { … }` passes a function.

- Names use ASCII letters, digits and `_`, and don't start with a digit. Text and comments may hold any character.
- A leading `_` makes a declaration or a field private: only its own module can name it, and that module's tests.
- Types and values share one set of names, so a scope can't have both under the same name.
- Types every file sees without an import, such as `Error`, `Step` and `Shared`, can't be declared again.

## Reserved words

These can't be used as names:

`fn` `async` `await` `let` `const` `if` `elif` `else` `for` `in` `while` `match` `case` `select` `return` `break` `continue` `struct` `enum` `trait` `import` `extern` `drop` `is` `and` `or` `not` `true` `false` `none` `as` `keyof`

Others mean something only in their place and are free elsewhere, so a field may be called `type` or `from`: `type` `shape` `from` `export` `implements` `extends` `within` `exactly` `infer` `any` `typeof` `new` `by` `get` `shared` `sendable` `inert` `live` `ista` `confined` `mut` `esc` `gives` `takes` `transient`.

Words before `fn` or `struct` may come in any order, each once. `ista fmt` puts them in the usual one, such as `extern live async fn`.

The names of the basic types (`Int`, `Float`, `Bool`, `String`, `None`, `Unit`, `Never`) and `Self` can't be declared again.

## Comments and docstrings

`#` starts a comment. There are no block comments.

`"""…"""` as the first line of a module, or of a function's, struct's, enum's or trait's body, documents it. Editors show it on hover. It is plain text, with no escapes and no `${…}`.

A declaration without an indented body takes its docstring on the next line, indented:

```ista
extern fn charge(card: String, amount: Int) -> Result<String>
  """Charges the card, and gives the receipt's number."""

struct Point { x: Int, y: Int }
  """A place on the screen, in pixels."""
```

Fields, variants, aliases and constants have none: use a comment above them.
