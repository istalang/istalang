---
title: Context parameters
description: A context parameter is a value that a function takes from around its call, with the word using. It suits what many functions need, such as a currency or a user.
references:
  - docs/spec/06-functions/01-function-declarations.md
  - docs/spec/19-standard-library/01-prelude.md
---

Every function that prints a price needs to know the currency. Passed as an argument, it would also have to go through all the functions in between, which only hand it on. A context parameter is provided once, and reaches every function that asks for it:

```ista
fn price(amount: Int) using { currency: String } -> String: `${amount} ${currency}`

fn total(amounts: Array<Int>) using { currency: String } -> String:
  const sum = amounts.reduce(0) fn(sum, amount): sum + amount
  "Total: " + price(sum)

fn receipt() -> String:
  Using{currency: "EUR"} { total([40, 250]) }        # "Total: 290 EUR"
```

`receipt` provides the currency, `total` passes it on without a word in the call, and `price` uses it.

## Asking for something from around you

`using { currency: String }` stands after the parameters. In the body, `currency` is read by its name, and can't be changed. For several values, list them with commas. Their order doesn't matter, since each is found by its name.

`using { currency: String } as c` gives the values one name together, so you read `c.currency`. After `using` there can also be the name of a [shape](/reference/shapes/), a list of fields declared once for many functions, or a [type parameter](/reference/generics/) that stands for any such list. Their fields are read only through `as`.

## Providing it

`Using{currency: "EUR"} { … }` provides the value to every call written in its block. A function called there may hand it on to the functions it calls, however many lie between.

The nearest one wins, so a part of the work can have another value:

```ista
fn prices() -> String:
  Using{currency: "EUR"} {
    const abroad = Using{currency: "USD"} { price(40) }
    price(40) + ", " + abroad                        # "40 EUR, 40 USD"
  }
```

A struct without a name can provide all its fields at once, spread with `...` as the call's last argument. The function then takes its values only from there:

```ista
shape Shop { currency: String, country: String }

fn label(amount: Int) using Shop as shop -> String:
  `${amount} ${shop.currency}, sent from ${shop.country}`

fn example() -> String:
  const context = struct{currency: "EUR", country: "Spain"}
  label(40, ...context)                              # "40 EUR, sent from Spain"
```

## Leaving `using` out

A function without `using` takes on what the calls in its body need. `total` would work the same without its clause, and your editor shows what it needs.

Write the clause on functions that other files use. If the body later needs something more, the error is then reported inside the function, not at every caller. `using {}` says that a function needs nothing.

## When nobody provides it

A call without the value is refused:

```ista error 5553
fn tag() using {} -> String: price(40)
```

If the field is optional, as in `using { currency: String? }`, it is `none` instead.

:::caution[Watch out]
Nobody stands around `main`, a test suite or a function that your host starts, so provide what they call with `Using` inside them. For `main` and a suite, the compiler reports a value that is needed there. For the others it doesn't: `ista build` leaves such a function out of those a host can start. An optional field is fine in all three, and is `none`.
:::

## In a function's type

A function that takes a block can provide something to it. The type of the block says so:

```ista
fn printed(line: fn() using { currency: String } -> String) -> String:
  Using{currency: "EUR"} { line() }

fn lamp() -> String: printed { price(40) }        # "40 EUR"
```

The block needs no `using` of its own, because its type has one.

Where the type provides nothing, a function that needs a value can't be passed by its name. `map` calls it without a currency, so `amounts.map(price)` is refused. In a block, the call takes the currency from around it:

```ista
fn all(amounts: Array<Int>) using { currency: String } -> Array<String>:
  amounts.map { price(it) }
```

## Who called this function

`__caller` is a value that the compiler provides by itself: a key for the function that made the call. A library uses it to keep something for each caller, such as a count, without asking for a name:

```ista
fn traced(message: String) -> String: `${message}, from ${__caller}`

fn save() -> String: traced("saved")
```

- It stands for the calling function, not for the line. Two calls in `save` give the same key.
- The key stays the same when code around `save` changes. It is a new one when `save` is renamed or takes other parameters.
- It is `none` when `traced` is called through a variable that holds it, or by the host.
