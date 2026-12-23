---
description: which rules of spec chapters 2 to 4 (text, literals, types) the docs outline covers, and the sentences to add where it doesn't; read before changing the outline's blocks on text, numbers, values or types
owner: tech-lead
status: active
applies_to: website
last_verified: 2026-12-23
last_updated: 2026-12-23
tags: [docs, outline, review]
---

# Spec coverage: text, values, types

| Spec | Rule | Verdict | Outline page, section (or why not) | Weight |
| --- | --- | --- | --- | --- |
| 2.1 | Blocks by indentation, spaces only, any consistent width | covered | files-and-names, Indentation makes blocks |  |
| 2.1 | `#` comments, no block comments | covered | files-and-names, Comments and docstrings |  |
| 2.1 | Declarations in any order | covered | files-and-names, A file holds declarations |  |
| 2.1 | `;` between statements only, `,` between list items only | thin | files-and-names, Indentation / Lists | skip |
| 2.1 | Outside brackets nothing continues a line | covered | files-and-names, Indentation makes blocks |  |
| 2.1 | A chain of calls over several lines stands in parentheses, a line beginning with `.` going on | thin | files-and-names, Indentation makes blocks | should |
| 2.1 | Inside brackets a line break separates items | covered | files-and-names, Lists over several lines |  |
| 2.1 | A `match` or `if` with its block can be a list item or an argument | missing | files-and-names, Lists over several lines | should |
| 2.1 | `- 1` continues, `-1` is an item | covered | files-and-names, Must warn |  |
| 2.1 | What else starts or continues an item; a postfix bracket stands on its operand's line | not for users | Left out on purpose; the message is enough |  |
| 2.1 | A comma after the last item is allowed | missing | files-and-names, Lists over several lines | should |
| 2.1 | Names are ASCII letters, digits, `_`; text and comments hold any Unicode | missing | files-and-names, How things are named | should |
| 2.1 | Line endings, byte order mark | not for users | Left out on purpose |  |
| 2.2 | The reserved words | covered | files-and-names, How things are named |  |
| 2.2 | Words reserved only in their place | not for users | Left out on purpose; such names simply work |  |
| 2.2 | Modifiers in any order, the formatter sorts them | missing | marks | skip |
| 2.2 | Built-in type names can't be declared again | missing | built-in-types | skip |
| 2.3 | `"""` first in a file or body; on the next line, indented, without a body | covered | files-and-names, Comments and docstrings |  |
| 2.3 | Fields, variants, aliases and constants take no docstring | missing | files-and-names, Comments and docstrings | should |
| 2.3 | Docstring text is raw, laid out like a template | thin | files-and-names, Comments and docstrings | skip |
| 3.1 | `"…"` and `'…'` on one line | covered | text, Strings and templates |  |
| 3.1 | `${…}` is plain text in quotes; `\${` and `` \` `` in backticks | thin | text, Strings and templates | should |
| 3.1 | The other escapes (`\t`, `\u{…}`, `\xNN`) | covered | text (rarer ones left out) |  |
| 3.1 | Any other escape is an error, so `"\d"` is refused | missing | text, Strings and templates | should |
| 3.1 | Raw text `"""…"""`; `return` before it at a body's start | covered | text, Raw text; Must warn |  |
| 3.1 | Regex literals, checked while compiling, flags `i` `m` `s` | covered | text, Regular expressions |  |
| 3.1 | RE2: no lookaround, no back-references; no `g` flag | missing | text, Regular expressions | should |
| 3.1 | When a slash divides; flag order | not for users | How it is parsed; left out on purpose |  |
| 3.1 | A template writes each value with `toString`; an optional gives `none` | covered | text, Strings and templates |  |
| 3.1 | A list or a map has no `toString`, so it can't stand in `${…}` | missing | text, Strings and templates | must |
| 3.1 | A tagged template calls the tag with the pieces and the values | covered | text, Raw text and tagged templates |  |
| 3.1 | How a tag declares its parameters | thin | text, Raw text and tagged templates | should |
| 3.1 | Text over several lines: breaks and shared indentation go | covered | text, Text over several lines |  |
| 3.1 | Ways to write a number | covered | numbers, Ways to write a number |  |
| 3.1 | Array and map literals, empty ones | covered | arrays, maps |  |
| 3.1 | A spread takes anything a `for` takes: a range, text, a map | missing | arrays, Making and joining | should |
| 3.1 | `[...m]` alone is a list of pairs, a map only with an entry of its own | missing | maps, Making one | should |
| 3.1 | Tuples and `()` | covered | tuples; built-in-types |  |
| 3.1 | Ranges, open ends, `by` | covered | ranges |  |
| 3.1 | Struct literals, one field without its name, no fields bare | covered | structs, Declaring and building one |  |
| 3.1 | A variant is built by a call, never with braces | thin | enums, Building one | skip |
| 3.1 | Duration literals, whole numbers only | covered | dates-and-times, Durations |  |
| 3.1 | A duration needs no import, only the name `Duration` does | missing | dates-and-times, Durations | should |
| 3.2 | The three kinds of line, nesting, spreads, `name` alone | covered | indented-values |  |
| 3.2 | The type's name stands before the opening colon (`= Service:`); a list or map has none | thin | indented-values, Where one can start | must |
| 3.2 | As a function's last line it needs `return`; `Service:` alone is read as a label | missing | indented-values, Where one can start | must |
| 3.2 | Not inside brackets | covered | indented-values, Where one can start |  |
| 3.2 | `- Point:` opens a struct with a name as an item | thin | indented-values, Nesting them | should |
| 3.2 | Keys are quoted; a map with other keys is written in brackets | thin | indented-values, first section | should |
| 3.2 | Mixed entries are errors; a single field needs its name | missing | indented-values | skip |
| 3.2 | How an item is told from a key | not for users | Left out on purpose |  |
| 3.3 | What `[…]`, `(…)`, `{…}` mean, told by the first letter | covered | files-and-names, What brackets mean |  |
| 3.3 | A collection has one item type; an empty one learns it | covered | arrays; type-inference |  |
| 3.3 | Later of two equal keys wins | covered | maps, Making one |  |
| 3.3 | `[k: v]` builds your own type with `op_setIndex` and `default` | missing | operator-functions, Reading and writing by key | should |
| 3.3 | How a literal picks a union's member | not for users | It works as expected; ambiguity has its message |  |
| 3.4 | `Int` exact, `Float` 64-bit, `/` gives a `Float`, zero | covered | numbers |  |
| 3.4 | `Decimal` division: 34 digits, half to even, panics for zero | missing | how-to/money, Round once | should |
| 3.4 | A written number takes the type of its place | covered | numbers, Mixing and converting |  |
| 3.4 | A `const` holding a written number does too; a `let` or a parameter doesn't | wrong | numbers, Mixing and converting ("a variable doesn't") | should |
| 3.4 | An `Int` too large for an exact `Float` is refused | not for users | Left out on purpose; a clear message |  |
| 3.4 | `Float \| Decimal`, fractional patterns, size limits | not for users | Rare, or a limit of the compiler |  |
| 4.1 | The table of types | covered | built-in-types, The types |  |
| 4.1 | A type is a set of values | covered | concepts/types |  |
| 4.1 | What fits without a word | covered | built-in-types; anonymous-structs |  |
| 4.1 | `Unit`, `Never` | covered | built-in-types, `Unit` and `Never` |  |
| 4.1 | Operating on a `Never`; where primitives are declared | not for users | Only dead code meets it; left out on purpose |  |
| 4.2 | A union, its set semantics, taking it apart | covered | unions |  |
| 4.2 | How members merge, factored forms | not for users | Left out on purpose |  |
| 4.2 | `&` and `-`, what can be taken away, parts read only, `Int & String` | covered | type-operators |  |
| 4.2 | What binds first among `?`, `-`, `&`, `\|` | covered | type-operators |  |
| 4.2 | `fn() -> Int?` gives an optional; an optional function is `(fn() -> Int)?` | missing | closures, The type of a function | must |
| 4.2 | `T??` is `T?`; stored `none` against a missing key | covered | optionals; maps |  |
| 4.2 | `none` alone has the type `None`, so `let found = none` can't take a value later | missing | variables-and-constants, The type is worked out | must |
| 4.2 | A value goes into a union, inside lists too, never inside a handle | covered | built-in-types; variance |  |
| 4.2 | Fitting several members is an error | missing | unions | skip |
| 4.2 | Unions never invented, `none` makes an optional | covered | unions; type-inference |  |
| 4.2 | A field all members share is read, not written; its literal narrows | covered | unions; literal-types |  |
| 4.3 | Text, whole numbers, `true`, `false` as types | covered | literal-types |  |
| 4.3 | `const` keeps a literal's type, `let` doesn't | covered | literal-types; variables-and-constants |  |
| 4.3 | A list and a function's worked-out result take the general type, even in a `const` | missing | literal-types, When a literal keeps its exact type | should |
| 4.3 | A `Status` fits `String`, not the other way | covered | literal-types |  |
| 4.3 | Turning text into a `Status`: which tests narrow it | thin | literal-types, A status is a text | should |
| 4.3 | Written numbers agree: `1` and `2.5` give a `Float` | missing | type-inference, When branches differ | should |
| 4.3 | Joins part by part, invariant parts, one-element cases | not for users | How the compiler finds a common type |  |
| 4.4 | Types required on parameters and fields, unless a default gives them | covered | type-inference |  |
| 4.4 | Results worked out, but for recursion | covered | functions; type-inference |  |
| 4.4 | A lambda's parameter types from its place; one that calls itself | covered | closures |  |
| 4.5 | Tuples: building, `.0`, equality, `(x,)` | covered | tuples |  |
| 4.5 | A tuple of one converts to its element | not for users | Left out on purpose |  |
| 4.5 | Destructuring in declarations, loops, parameters; `_`; rest | covered | destructuring |  |
| 4.5 | Only patterns that can't fail | covered | destructuring |  |
| 4.5 | `a, b = (b, a)` | covered | destructuring |  |
| 4.5 | Assigning into fields and struct targets; nested targets; one place twice | thin | destructuring, Assigning several at once | skip |
| 4.5 | A tuple up to three values, else a struct | covered | tuples |  |
| 4.6 | An alias is the same type; with parameters; its static functions | covered | type-aliases |  |
| 4.6 | An alias of a struct can't build it; one of an enum names its variants | missing | type-aliases, Another name | should |
| 4.6 | A new type is a one-field struct | covered | type-aliases |  |
| 4.6 | Recursive aliases, guarded and finite | covered | type-aliases |  |
| 4.6 | Structural identity, regular recursion, spelling in messages | not for users | Never noticed, or a clear message |  |
| 4.6 | `match` on a type: cases in order, conditions, `infer` | covered | type-matches |  |
| 4.6 | It stands only as the whole of an alias or of a struct's inner type | thin | type-matches, first section | should |
| 4.6 | `match (A, B):` for two types at once | missing | type-matches, Matching a union whole | should |
| 4.6 | `...infer A` binds a function's parameters | missing | type-matches, Naming a part | should |
| 4.6 | `infer V within U`, names in `or` alternatives, a name used twice | missing | type-matches | skip |
| 4.6 | Unions go member by member; an unmatched member drops out | covered | type-matches |  |
| 4.6 | A union whole, with a tuple and `exactly` | covered | type-matches |  |
| 4.6 | A value of an unsettled one fits the union of what its cases give | thin | type-matches, What generic code can do with one | should |
| 4.6 | Unreachable cases warn | missing | type-matches | skip |
| 4.6 | Marks of an unsettled match, how recursion is reduced | not for users | How the compiler works |  |
| 4.6 | `@OnEmpty` | covered | type-matches |  |

## Gaps

Every example below was checked, and the refused ones were refused, with this worktree's `ista check`. Page slugs are under `reference/` unless they say otherwise.

### Must

**text, Strings and templates.** After "a struct can't until it has a `toString`", add: A list or a map has none either, so `${names}` is refused for an `Array<String>`: join it, `${names.join(", ")}`.

**variables-and-constants, The type is worked out.** Replace "a union, an empty list nobody fills" with: a union, an empty list nobody fills, a variable that begins as `none`. `let found = none` can only ever be `none`; write `let found: Int? = none`.

```ista
fn best(prices: Array<Int>) -> Int?:
  let found: Int? = none
  for price in prices:
    if price > 100: found = price
  found
```

**closures, The type of a function.** Add: What follows `->` belongs to the result, so `fn() -> Int?` gives an optional; a function that may be missing stands in parentheses: `(fn() -> Int)?`. The same holds for `|`.

```ista
struct Button { label: String, onClick: (fn() -> Unit)? }
```

**indented-values, Where one can start.** Replace the first sentence with: after `=`, `return`, a field's `:` or an item's `-`, at the end of the line; a struct's name stands there with a colon, `const api = Service:`, and a list or a map has only the `=`, its type written on the constant: `const stock: Map<String, Int> =`.

**indented-values, Where one can start.** Add: As the last line of a function it needs `return`: `Item:` alone on a line is read as a loop's label, and refused.

```ista
fn lamp() -> Item:
  return Item:
    name: "Lamp"
    price: 40
```

### Should

**numbers, Mixing and converting (wrong).** "A written number takes the type its place asks for (`const rate: Float = 2`); a variable doesn't." A constant does: after `const n = 2`, `const rate: Float = n` compiles, and so does a `Decimal` from `const price = 19.99`. Correct to: A written number takes the type its place asks for (`const rate: Float = 2`), and so does a constant that holds one without a written type; a `let` or a parameter doesn't: `Float(n)`.

**files-and-names, Indentation makes blocks.** Add: A chain of calls over several lines stands in parentheses too, each line beginning with its dot.

```ista
fn dear(items: Array<Item>) -> Array<String>:
  (
    items
      .filter { it.price > 100 }
      .map { it.name }
  )
```

**files-and-names, Lists over several lines.** Add: A comma after the last item is allowed. An item may be an `if` or a `match` with its block below it; the next item starts on a line of its own, with no comma after the block.

```ista
fn lines(status: Status) -> Array<String>:
  [
    "Order 17"
    match status:
      case "paid": "Thank you"
      case _: "Please pay"
    "The shop"
  ]
```

**files-and-names, How things are named.** Add: Names are made of the letters a to z, digits and `_`; `café` is refused as a name, and fine in text and comments.

**files-and-names, Comments and docstrings.** Add: A field, a variant, an alias or a constant takes no docstring: write a `#` comment.

**text, Strings and templates.** Add: Only backticks fill in `${…}`; in quotes it is plain text. In backticks, `\${` and `` \` `` write the signs themselves. A backslash before any other character is an error, so `"\d"` is refused: write `"\\d"` or `"""\d"""`.

**text, Raw text and tagged templates.** Add the function a tag needs: `fn query(parts: Array<String>, ...values: Array<any(Stringable)>) -> String`; there is always one piece more than there are values.

**text, Regular expressions.** Add: Patterns are RE2's, so there is no lookahead, no lookbehind and no `\1`, and no pattern can take endlessly long; there is no `g` flag: `findAll` and `replaceAll` take every match.

**arrays, Making and joining.** Add: A spread takes whatever a `for` does: `[...1..=3]` is `[1, 2, 3]`, `[..."abc"]` its characters.

**maps, Making one.** Add: A spread makes a map only beside an entry of its own: `[...stock]` alone is a list of pairs, and refused where a map is asked.

**dates-and-times, Durations.** Add: `5d` needs no import; only the name of its type does.

**indented-values, Nesting them.** Add: An item with a named type begins with it, its fields deeper below: `- Point:`.

```ista
const corners =
  - Point:
      x: 0
      y: 0
  - Point{x: 1, y: 1}
```

**indented-values, Structs, maps and arrays without brackets.** After "A map's keys are always quoted", add: so a map with keys other than text is written in brackets: `[1: "one"]`.

**operator-functions, Reading and writing by key.** Add: With `op_setIndex` and a `default` function, a map literal builds the type where it is expected: `const shelf: Stock = ["lamp": 4]`.

```ista
struct Stock { counts: Map<String, Int> }
fn Stock.default() -> Stock: Stock{counts: [:]}
fn op_setIndex(self: &Stock, name: String, count: Int): self.counts[name] = count
```

**how-to/money, Round once, where a rule says so.** Add: Dividing is the one operation that rounds by itself, to 34 digits (`Decimal(10) / 3`), and it panics for a zero, where a `Float` gives an infinity.

**literal-types, When a literal keeps its exact type.** Add: Inside a list, and as a function's worked-out result, it becomes the general type, even in a `const`: `const all = ["draft", "sent"]` is an `Array<String>`; write `const all: Array<Status> = …`.

**literal-types, A status is a text, a text is no status.** Give the function, since the obvious `match` is refused: `case "draft" | "sent": text` leaves `text` a `String`, and so does `text in [...]`. A comparison, or a case with one literal, makes it smaller.

```ista
fn statusOf(text: String) -> Status?:
  if text == "draft" or text == "sent" or text == "paid": text else: none
```

**type-inference, When branches differ.** After "`none` makes an optional", add: written numbers with and without a point are a `Float` together: `if c: 1 else: 2.5`, `[1, 2.5]`. An `Int` variable beside `2.5` stays an error.

**type-aliases, Another name for the same type.** Add: An alias of a declared struct can't build it: with `type Row = Order`, write `Order{…}`. One of an enum names its variants: with `type Outcome = Payment`, `Outcome.Expired`.

**type-matches, A `match` on a type.** Add: It stands only as the whole of an alias, or of a type inside a struct (`type Data = match T: …`); elsewhere, name it first.

**type-matches, Naming a part.** Replace "a function's result" with: a function's result, or its parameters as a tuple.

```ista
type ParametersOf<F> = match F:
  case fn(...infer A) -> infer R: A
const args: ParametersOf<fn(String, Int) -> Bool> = ("a", 1)
```

**type-matches, Matching a union whole.** Add: A tuple also matches two types at once: `match (A, B):` with `case (Int, Int): Int` and `case _: Float`.

**type-matches, What generic code can do with one.** Add: A value of it can go where all that its cases give can go: if they give `"number"` and `"text"`, into a `String`. Making one there is refused, since the case isn't known.

```ista
type NameOf<T> = match T:
  case Int: "number"
  case String: "text"
fn label<T>(name: NameOf<T>) -> String: name
```
