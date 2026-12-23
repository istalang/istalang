---
title: How types fit together
description: A type is a set of values, and a value fits where its set is part of the one expected. That idea explains unions, tests, traits and most messages of the compiler.
references:
  - docs/spec/04-types/01-built-in-types-and-conversions.md
  - docs/spec/04-types/02-unions.md
  - docs/spec/04-types/03-literal-types.md
  - docs/spec/08-generics-and-traits/01-generics.md
  - docs/spec/08-generics-and-traits/02-traits.md
  - docs/spec/11-control-flow-and-patterns/03-patterns.md
---

You write types on parameters and fields. The compiler works out most others and checks all of them before anything runs. Four ideas explain most of what it says.

## A type is a set of values

`Int` is the set of all whole numbers. `"draft"`, written as a type, is a set with one value in it. The sign `|` joins sets into a **union**:

```ista
type Status = "draft" | "sent" | "paid"

fn next(status: Status) -> Status:
  match status:
    case "draft": "sent"
    case "sent" | "paid": "paid"
```

A `Status` is one of three texts, so a misspelled `"payed"` is refused. Every `Status` fits where a `String` is expected, because each of the three is a text. The other way round it doesn't fit, since most texts are no `Status`.

Optional values work the same way. `Int?` is short for the union `Int | None`, where `None` holds the single value `none`. So a plain `Int` fits an `Int?` as it is, with nothing wrapped around it.

## A test makes a type smaller

A test on a variable takes values out of its set. The compiler follows along, which is called **narrowing**:

```ista
fn toPay(price: Int, discount: Int?) -> Int:
  if discount is not None: price - discount
  else: price
```

Without the test, `price - discount` is refused, because `none` can't be subtracted. Where the test holds, `none` is ruled out and `discount` is an `Int`.

A `match` does this case by case. After the last case nothing may be left, and that is how the compiler finds the case you forgot.

## A trait asks what a type can do

A union lists its types. A **trait** lists functions instead, and any type that has them meets it:

```ista
trait Priced:
  fn price(self: Self) -> Int

struct Ticket { fare: Int }
fn price(self: Ticket) -> Int: self.fare

struct Room { nights: Int, rate: Int }
fn price(self: Room) -> Int: self.nights * self.rate
```

`Self` stands for the type that meets the trait. `Ticket` and `Room` both have a `price`, so both are `Priced`, and neither has to say so. The functions stand in the file of the type or in that of the trait, so that a type can do the same everywhere.

There are two ways to ask for a priced type:

```ista
fn dearest<T: Priced>(items: Array<T>) -> Int: items.reduce(0) fn(most, item): max(most, item.price())
fn total(items: Array<any(Priced)>) -> Int: items.reduce(0) fn(sum, item): sum + item.price()
```

- **`<T: Priced>`** is for one type at a time. The list holds tickets or it holds rooms, and `T` is whichever it is.
- **`any(Priced)`** is for several together. One list can hold tickets and rooms.

## Types are worked out, but never guessed

A variable takes its type from its value, and an empty list from what is put into it later:

```ista statements
const prices = [120, 90]              # Array<Int>
let names = []                        # Array<String>, from the next line
names.push("Lamp")
const discount = if prices.length() > 1: 10 else: none    # Int?
```

As the last line shows, `none` beside a number gives an optional. Any other mix of types is an error:

```ista error 5005
fn shown(count: Int) -> String:
  const text = if count > 0: count else: "none"
  `${text} left`
```

Two branches of different types may be what you want, or a mistake. The compiler doesn't guess, so you say it: `const text: Int | String = …`.

## A union or an enum?

A union fits values that already have a type of their own, such as a few fixed texts, or a number that may be missing. An [enum](/reference/enums/) fits when the cases have names and carry fields, such as `Declined(reason: "expired")`. [Unions](/reference/unions/) compares them.

Two more things belong to a type: whether its values can go to another instance, and for a function, its [mark](/reference/marks/). The compiler checks them in the same way.
