---
title: Enums
description: An enum is exactly one of several named variants, each with fields of its own. A match over one must handle them all.
references:
  - docs/spec/05-declarations/03-enums.md
  - docs/spec/05-declarations/02-structs.md
  - docs/spec/11-control-flow-and-patterns/03-patterns.md
  - docs/spec/11-control-flow-and-patterns/04-exhaustiveness.md
next:
  - reference/patterns
  - reference/unions-and-optionals
---

```ista
enum Decision:
  Approved(by: String)
  Rejected(by: String, reason: String = "no reason given")
  Expired

fn text(decision: Decision) -> String:
  match decision:
    case Approved(by): `approved by ${by}`
    case Rejected(by, reason): `${by} said no: ${reason}`
    case Expired: "too late"

fn example() -> String:
  text(Rejected("legal"))                # "legal said no: no reason given"
```

## Declaring one

A variant with fields lists them in parentheses, like a function's parameters. Defaults come last, and the final field may take the rest: `Group(title = "", ...items: Array<Node>)`. A variant without fields is its name alone.

On one line, use braces around the variants: `enum Color { Red, Green, Blue }`.

An enum may take [type parameters](/reference/generics/), hold itself, and carry [`implements`](/reference/structs-and-tuples/#checking-what-it-can-do) and [types of its own](/reference/structs-and-tuples/#types-inside-a-struct), as a struct may.

## Building a variant

A variant with fields is built by calling it, by position or by name: `Rejected("legal")`, `Rejected(by: "legal", reason: "no contract")`. Braces are for structs only.

A variant without fields is written bare: `Expired`. One whose fields all have defaults still needs its parentheses: `Group()`.

The value's type is the enum. A variant isn't a type, so a parameter can't ask for an `Approved`.

## When the name needs its enum

`Expired` is enough where a `Decision` is expected: in a `match`, an argument, a field, a `return`. It is also enough when only one enum in the file has that variant. Otherwise write `Decision.Expired`.

```ista
enum Health { Ok, Degraded }

fn check(errors: Int) -> Health:
  if errors == 0: Ok else: Degraded      # a Health is expected

const best = Health.Ok                   # Result has an Ok too
```

## Taking one apart

Write the variant as you would build it. `...` skips the fields you don't need.

```ista
enum Vote { Approved(by: String), Rejected(by: String, reason: String), Expired }

fn blocker(vote: Vote) -> String?:
  if vote is Rejected(...): vote.by else: none

fn who(vote: Vote) -> String:
  match vote:
    case Approved(by) | Rejected(by, ...): by
    case Expired: "nobody"
```

After a test, the variant's fields can be read with `.`, as `vote.by` is above. [Patterns](/reference/patterns/) has every form.

A `match` that misses a variant is an error, so adding one shows you each place to update:

```ista error 5400
enum Color { Red, Green, Blue }

fn hex(color: Color) -> String:
  match color:
    case Red: "#f00"
    case Green: "#0f0"
```

`case _:` handles the rest, and silences that help.

## A variant as a function

A variant with fields can be passed where a function is expected:

```ista
enum Shape { Circle(radius: Int), Square(side: Int) }

fn circles(sizes: Array<Int>) -> Array<Shape>: sizes.map(Shape.Circle)
```

## Values, compared by content

Enums are copied like structs. Two values are equal when they are the same variant with equal fields.

An optional isn't an enum: see [Optionals](/reference/unions-and-optionals/#optionals). `Result` is one: see [Errors](/reference/errors/).
