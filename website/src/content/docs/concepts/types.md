---
title: How types fit together
description: A type is a set of values. Unions join sets, traits describe what a type can do, and most types are worked out for you. What fits is decided by shape, not by declared families.
references:
  - docs/spec/04-types/02-unions.md
  - docs/spec/04-types/03-literal-types.md
  - docs/spec/05-declarations/03-enums.md
  - docs/spec/11-control-flow-and-patterns/01-conditionals-and-loops.md
  - docs/spec/11-control-flow-and-patterns/04-exhaustiveness.md
  - docs/spec/08-generics-and-traits/02-traits.md
  - docs/spec/08-generics-and-traits/03-trait-objects.md
  - docs/spec/07-variables-and-references/04-sendable-and-inert-types.md
  - docs/spec/09-marks/01-marks-and-the-data-rule.md
---

You write types where they help a reader: on parameters, on fields, and on results. The compiler works out the rest, and checks all of it before anything runs. Four ideas explain most of what it says.

## A type is a set of values

`Int` is all whole numbers. `"draft"` is a type with one value in it. A union joins sets:

```ista
type Status = "draft" | "sent" | "paid"

fn next(status: Status) -> Status:
  match status:
    case "draft": "sent"
    case "sent" | "paid": "paid"
```

A misspelled `"payed"` isn't in the set, so it is refused. A larger set takes a smaller one: every `Status` is a `String`, but not every `String` is a `Status`.

`String?` is just the union `String | None`. There is no wrapper around the value and no `Some`.

## Looking at a value narrows its type

You can't use a value as one member of a union until you know that it is that one. A test tells the compiler too:

```ista
fn describe(found: Int | String | None) -> String:
  match found:
    case None: "nothing"
    case Int as n: `number ${n + 1}`
    case text: text.toUpperCase()          # only String is left
```

It works with `if` as well: after `if name is not None:`, `name` is a `String`. And since the compiler knows what is left, it knows when a `match` has forgotten something.

**When to use an enum instead?** Use a union for plain values that already have a type: a few words, or a value that may be missing. Use an [enum](/reference/enums/) when the cases have names of their own and carry fields, such as `Rejected(by: "dana", reason: "too late")`.

## A trait says what a type can do

```ista
trait Priced:
  fn price(self: Self) -> Int

struct Ticket { fare: Int }

fn price(self: Ticket) -> Int: self.fare

struct Room { nights: Int, rate: Int }

fn price(self: Room) -> Int: self.nights * self.rate
```

`Ticket` and `Room` both have the function, so both are `Priced`. Neither says so, and you never write `implements` or `impl`. It is like a Go interface or a TypeScript one: what counts is what a type has.

There are two ways to use a trait. They answer different questions:

```ista
# One type at a time, which can be any priced one.
fn dearest<T: Priced>(items: Array<T>) -> Int:
  items.reduce(0) fn(most, item): if item.price() > most: item.price() else: most

# Different types together.
fn total(items: Array<any(Priced)>) -> Int:
  let sum = 0
  for item in items: sum += item.price()
  sum

fn trip() -> Int: total([Ticket{fare: 90}, Room{nights: 2, rate: 110}])
```

With `<T: Priced>` the array holds tickets, or it holds rooms. With `any(Priced)` it can hold both.

:::caution[Watch out]
The functions must stand in the same file as the type or as the trait. If you write `price` for someone else's type in a third file, that type doesn't become `Priced`. So a type means the same everywhere.
:::

## Types are worked out, but never guessed

```ista statements
const amounts = [120, 90]                      # Array<Int>
const doubled = amounts.map(fn n: n * 2)       # n is an Int
const status: Status = "draft"                 # you said which set
```

A value that may be missing is worked out too: `if known: 5 else: none` is an `Int?`. Any other union is not. When two branches give different types, it may be what you want or a mistake, so the compiler asks:

```ista error 5005
fn label(count: Int):
  const shown = if count > 0: count else: "none"
  show(`${shown}`)
```

Say what you mean, and it is accepted:

```ista
fn label(count: Int):
  const shown: Int | String = if count > 0: count else: "none"
  show(`${shown}`)
```

## Two more things a type can carry

- **Whether it can leave.** Data can be copied to another instance or to your host. An inbox or a timer can't. The compiler works this out from what a type contains. [Values and handles](/concepts/values-and-handles/) explains the difference.
- **What code may run.** `ista`, `live` or no mark is a part of a function's type. [Durable and live code](/concepts/durable-and-live/) is about that.

## See also

- [Unions and optionals](/reference/unions-and-optionals/), [Traits and `any`](/reference/traits/) and [Generics](/reference/generics/), for the rules.
- [Type conditions and shapes](/reference/type-conditions/) and [Computed types](/reference/computed-types/), when you write a library.
