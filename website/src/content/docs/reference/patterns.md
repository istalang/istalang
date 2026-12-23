---
title: Patterns and exhaustiveness
description: A pattern tests a value and takes it apart, in a match that must cover every value, or in a single test with the is operator.
references:
  - docs/spec/11-control-flow-and-patterns/03-patterns.md
  - docs/spec/11-control-flow-and-patterns/04-exhaustiveness.md
  - docs/spec/04-types/02-unions.md
next:
  - reference/enums
  - reference/unions-and-optionals
  - reference/errors
---

```ista
enum Event:
  Paid(by: String, amount: Int)
  Refunded(amount: Int)
  Closed

fn describe(event: Event?) -> String:
  match event:
    case None: "nothing yet"
    case Paid(by, amount) if amount > 1000: `a large payment by ${by}`
    case Paid(by, ...): `paid by ${by}`
    case Refunded(amount): `${amount} given back`
    case Closed: "closed"
```

The first case that fits runs, and its value is the `match`'s value.

## All the forms

| Pattern | Fits |
| --- | --- |
| `_` | anything |
| `name` | anything, and names it |
| `"draft"`, `42`, `none`, `true` | that value |
| `1..=5`, `90..` | an `Int` in the range |
| `Int`, `Email`, `Status` | a value of that type |
| `Paid(by, amount)` | that variant, naming its fields in order |
| `Paid(amount: 0, ...)` | that variant, looking at some fields |
| `Order{total, id as key}` | the struct, naming some fields |
| `Order{total > 100}` | the struct, when the field compares so |
| `Order{state is Paid(...)}` | the struct, when the field fits a pattern |
| `struct{x, ...rest}` | a nameless struct; `rest` is its other fields |
| `(a, _)` | a tuple |
| `[]`, `[first, ...rest]`, `[a, ..._, z]` | an array of that length, or at least that long |
| `A \| B` | either; both must give the same names |
| `any(Named)` | a value whose type meets the trait |

`pattern as name` names the whole value: `case Int as n`, `case Paid(...) as payment`.

`if` after a pattern adds a condition.

:::caution[Watch out]
A lowercase name in a pattern makes a new variable. It never compares with one you have. To compare with a constant, use a condition, `case n if n == limit:`, or a name with a dot, `case limits.max:`. If a constant of that name is in sight, the compiler stops you.
:::

- A variant without fields has no parentheses: `case Closed`. For one with fields, write them or `...`.
- For a struct, leave out what you don't need. For a variant, end with `...` to skip the rest.
- A generic type is named without its arguments: `case Box as box`. Only where a union holds two of one type do you write them: `case Box<Int>{value}`.
- `const` and `for` take patterns that always fit, such as tuples and structs.

## `is`

`value is pattern` gives a `Bool`. What the pattern names can be used where the test is known to hold: in the body of the `if`, or after `and`:

```ista
fn half(text: String) -> Int?:
  if Int.parse(text) is Ok(n) and n % 2 == 0: div(n, 2) else: none
```

`x is not pattern` is the opposite, and can't name anything.

## Every value must be covered

A `match` that misses a value is an error that names an example. Closed sets can be covered case by case: enums, optionals, `Bool`, unions, unions of literals, and arrays by length. Numbers, text and `any` need a `case _` or a name at the end. A case with an `if` doesn't count.

```ista error 5400
type Status = "draft" | "sent" | "paid"

fn done(status: Status) -> Bool:
  match status:
    case "draft": false
    case "paid": true
```

A case that can never run gets a warning.

A final name has the type that is left:

```ista
fn text(value: Int | String | None) -> String:
  match value:
    case None: "nothing"
    case Int as n: `number ${n}`
    case rest: rest                      # a String
```

## Narrowing

After a test, a variable has the type the test leaves, with no new name. A variant's fields can then be read, but not changed:

```ista
fn next(id: Int?) -> Int:
  if id is None: return 1
  id + 1                                 # an Int here

enum Decision { Approved(by: String), Rejected(by: String, reason: String) }

fn reason(decision: Decision) -> String?:
  if decision is Rejected(...): decision.reason else: none
```

- It works with `is`, `==` and `!=` against `none`, a literal or a bare variant, combined with `and`, `or` and `not`.
- It holds in the branch, in the other branch the opposite way, and after an `if` that always leaves.
- A `let` narrows too, until it is assigned again.
- **It works for variables, their fields and tuple parts.** It doesn't work for what might change between the test and the use: a value read through `->`, `x[i]`, a call, a getter, or a `&` parameter. Put it in a `const` first, or name it: `if lease->owner is String as owner: …`.
- A `let` that a closure assigns never narrows.
