---
title: Match and patterns
description: A pattern describes what a value looks like and names its parts. It is used in match, which chooses by what a value is and must cover every case, and in a single test with is.
references:
  - docs/spec/11-control-flow-and-patterns/03-patterns.md
  - docs/spec/11-control-flow-and-patterns/04-exhaustiveness.md
next:
  - reference/narrowing
  - reference/type-matches
---

Choosing by `if` takes two steps, first asking what a value is and then reading its parts, and nothing tells you about a kind you forgot. `match` does both at once and checks that every value has a case. Here it is on the payment from [Enums](/reference/enums/):

```ista
enum Payment { Paid(by: String, amount: Int), Declined(reason: String), Expired }

fn describe(payment: Payment) -> String:
  match payment:
    case Paid(by, amount) if amount > 1000: `a large payment by ${by}`
    case Paid(by, ...): `paid by ${by}`
    case Declined(reason): `declined: ${reason}`
    case Expired: "nobody paid"
```

## Every case, checked

Cases are tried from top to bottom. The first that fits runs, and its value is the value of the `match`. Each case stands on its own line.

A value without a case is an error, and the message names an example of it:

```ista error 5400
fn isPaid(payment: Payment) -> Bool:
  match payment:
    case Paid(...): true
    case Expired: false
```

- **Numbers and text** have too many values to list, so their `match` ends with `case _:`, which takes anything.
- **On an enum,** `case _:` also takes the variants somebody adds later, so the compiler can't point you to this place then. List the variants where that matters.
- **`case other:`** at the end takes anything too, and names it. `other` has the type that is left after the cases above.
- **A case nothing can reach,** such as a misspelled `case "snet":` for a status, gets a warning.

## Variants, structs and tuples

A pattern looks like the code that builds the value. These examples use an order with a customer and a payment:

```ista
struct Customer { name: String, email: String? }
struct Order { id: String, total: Int, customer: Customer, payment: Payment }

fn summary(order: Order) -> String:
  match order:
    case Order{total == 0}: "free"
    case Order{payment is Paid(by, ...), customer as buyer}: `${by} paid for ${buyer.name}`
    case Order{id}: `${id} is open`
```

A **variant** with fields lists them in parentheses. `Paid(by, amount)` names them in order, `Paid(by: "Sam", ...)` looks at one by name, and `...` skips the rest. A bare `Paid` gets a warning, so write `Paid(...)`.

A **struct** lists fields in braces, and ignores those it doesn't mention:

| In the braces | Means |
| --- | --- |
| `id` | names the field `id` |
| `customer as buyer` | names the field `buyer` |
| `total == 0`, `total > 100` | fits only if the comparison holds |
| `customer is Customer{name}` | fits only if the field fits that pattern |
| `...rest` | names a struct of all other fields |

`total: 0` isn't valid in these braces, though `by: "Sam"` is right in a variant's parentheses.

A **tuple**, a few values in parentheses, is matched by position: `case (0, _):`. It also lets you match two values at once:

```ista
fn winner(first: Payment, second: Payment) -> String:
  match (first, second):
    case (Paid(by, ...), _): by
    case (_, Paid(by, ...)): by
    case _: "nobody"
```

## Literals, ranges and alternatives

A literal fits the value equal to it. A range fits the whole numbers in it, and `|` stands between patterns of which one must fit:

```ista
fn size(count: Int) -> String:
  match count:
    case 0: "empty"
    case 1..=5: "small"
    case 6 | 12: "a box"
    case _: "other"
```

Both sides of a `|` must give the same names, as in `case Paid(by: name, ...) | Declined(name):`. The ends of a range are written numbers, never names of constants.

## Arrays

An array pattern fits by length. `...` takes any number of items, and `..._` skips them without a name:

```ista
fn listed(names: Array<String>) -> String:
  match names:
    case []: "nobody"
    case [one]: one
    case [first, ..._, last]: `${first} to ${last}`
```

`[first, ...rest]` names the others `rest`, as an array.

## By type

On a [union](/reference/unions/), a type that is one of several, a type's name fits the values of that type. `as` gives the value a name:

```ista
fn shown(value: Int | String) -> String:
  match value:
    case Int as n: `number ${n}`
    case String as text: text
```

`as` works after any pattern and names the whole value: `case Paid(...) as payment:`.

## A condition on a case

`if` after a pattern adds a condition, as `amount > 1000` does in the first example. The condition may fail, so such a case doesn't count as covering its values: `Paid` still needs a case without one.

## One test with `is`

When one form matters, `is` tests for it and gives a `Bool`:

```ista
fn payer(payment: Payment) -> String:
  if payment is Paid(by, ...) and by != "": by else: "unknown"
```

The names can be used only where the test is known to hold: after an `and`, and in the body of the `if`. A `while` works the same way, `while stack.pop() is Int as top:`. An `or` can't give names, because either side may be the one that holds.

`payment is not Expired` is the opposite test. It can't name anything, since the pattern didn't fit.

A test also changes the type its variable has from there on, which is called [narrowing](/reference/narrowing/). A `match` on a type instead of a value [chooses a type](/reference/type-matches/).

## A name binds, it doesn't compare

A lowercase name in a pattern always makes a new variable. To compare with a constant, use a condition, or for a constant of an imported module its name with a dot, `case limits.max:`. This function uses a condition:

```ista
const limit = 100

fn atLimit(amount: Int) -> Bool:
  match amount:
    case n if n == limit: true
    case _: false
```

`case limit:` would take every amount, so the compiler stops you when a constant has that name:

```ista error 4025
fn wrong(amount: Int) -> Bool:
  match amount:
    case limit: true
```
