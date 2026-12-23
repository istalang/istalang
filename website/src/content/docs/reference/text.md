---
title: Text
description: 'A String is text: how to write it, put values in it, cut it, search it and check it with a regular expression.'
references:
  - docs/spec/03-literals-and-values/01-literals.md
  - docs/spec/19-standard-library/03-built-in-types.md
  - src/stdlib/strings/strings.ista
  - src/stdlib/regex/regex.ista
---

Text in a program is mostly put together from values, tidied after someone typed it, or checked. Each has a short form.

```ista
fn message(name: String, euros: Int) -> String:
  `Dear ${name.trim()}, your order comes to ${euros} euros.`

fn isPhone(text: String) -> Bool: /^\+?\d{6,15}$/.test(text)
```

`message(" Sam ", 40)` gives `Dear Sam, your order comes to 40 euros.` The slashes in `isPhone` hold a regular expression: an optional `+`, then 6 to 15 digits.

## Strings and templates

`"…"` and `'…'` are text on one line. Backticks make a template, and only there `${…}` puts a value in. `\${` writes the sign itself.

Numbers, `Bool`s, text and optionals of these can stand in a template. A missing value reads `none`, so write `${note ?? ""}` for nothing. A struct can't until it has a [`toString`](/reference/built-in-traits/), and neither can a list or a map: `${names}` is refused, `${names.join(", ")}` works.

`"Total: " + 3` joins a value to text in the same way.

The usual escapes work in all of these: `\n`, `\t`, `\"`, `\\`. An unknown one is an error, so `"\d"` is refused.

## Text over several lines

A template may span lines. The first and the last line break go, and so does the indentation that all lines share, so the text can be indented with your code:

```ista
fn letter(name: String) -> String:
  `
    Dear ${name},
      your order has shipped.
  `

# "Dear Sam,\n  your order has shipped."
```

## Characters and slices

Positions count Unicode characters from 0. A negative one counts from the end.

- `s[0]` is the first character, as a `String`. It panics outside the text, where `s.at(0)` gives `none`.
- `s[-3..]` is the last three characters. [Ranges](/reference/ranges/) has all forms of a slice.
- Text never changes in place: `s[0] = "x"` is refused, and every function gives a new text.

Some emoji are several characters: `"👍🏽".length()` is 2. `text.graphemes()` gives them as a reader sees them, here one.

## Common functions

| Call | Result |
| --- | --- |
| `"  Sam ".trim()` | `"Sam"` |
| `"a,b".split(",")` | `["a", "b"]` |
| `["a", "b"].join(", ")` | `"a, b"` |
| `"lamp, red".includes("red")` | `true` |
| `"a-b-c".replaceAll("-", "+")` | `"a+b+c"` |
| `"ab".toUpperCase()` | `"AB"` |

[String](/std/types/string/) lists them all.

## Raw text and tagged templates

`"""…"""` is raw text: no escapes and no `${…}`, over as many lines as you like. `"""\d"""` is a backslash and a `d`.

:::caution[Watch out]
As the first line of a function's body, `"""…"""` is its docstring, not its value. Write `return """…"""` there.
:::

A name before a template calls that function. It gets the pieces of text and the values apart, so it can escape the values, as SQL needs:

```ista
fn query(parts: Array<String>, ...values: Array<any(Stringable)>) -> String:
  parts.join("?") + " with " + values.map(fn value: value.toString()).join(", ")

fn find(id: Int) -> String: query`select * from orders where id = ${id}`
```

`find(7)` gives `select * from orders where id = ? with 7`. There is always one piece more than there are values, here an empty one at the end. `...values` collects any number of arguments, and `any(Stringable)` is anything with a `toString`.

## Regular expressions

A regular expression stands between slashes and is checked while compiling. After it may stand `i` (ignore case), `m` (`^` and `$` at each line) and `s` (`.` takes line breaks too).

```ista
fn orderNumber(subject: String) -> String?:
  /order #(\d+)/i.find(subject)?.captures[0]

fn tidy(text: String) -> String: /\s+/.replaceAll(text, " ")
```

`test` says whether it matches anywhere, `find` gives the first match or `none`, and `captures` holds what its parentheses took. There is no `g`, because `findAll` and `replaceAll` take every match. [`/std/regex`](/std/regex/) has the rest.

Lookahead and references back, such as `\1`, don't exist. In exchange, no pattern can run for ever.
