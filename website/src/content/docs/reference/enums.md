---
title: Enums
description: An enum is a type whose value is exactly one of several named forms, each with its own fields. It fits data that comes in kinds, such as a payment that was made, declined or never came.
references:
  - docs/spec/05-declarations/03-enums.md
next:
  - reference/unions
---

With a struct, a payment would need a field for the kind, an amount that means something only when it was paid, and a reason that means something only when it was declined. An enum gives each form only the fields it has:

```ista
enum Payment:
  Paid(by: String, amount: Int)
  Declined(reason: String)
  Expired

fn describe(payment: Payment) -> String:
  match payment:
    case Paid(by, amount): `${by} paid ${amount} euros`
    case Declined(reason): `declined: ${reason}`
    case Expired: "nobody paid"

fn example() -> String: describe(Paid("Sam", 40))     # "Sam paid 40 euros"
```

`match` runs the case for the form the payment has. If a case were missing, the program wouldn't compile. [Match and patterns](/reference/patterns/) has all it can do.

## One of several, each with its own fields

Each form is called a **variant**. A variant with fields lists them in parentheses, and one without fields is its name alone. A short enum fits on one line in braces: `enum Color { Red, Green, Blue }`.

Two values are equal when they are the same variant with equal fields. As on a [struct](/reference/structs/), `implements` after the enum's name has the compiler check what it promises.

## Building one

A variant with fields is built like a function call, by position or by name. One without fields is written bare:

```ista
const first: Payment = Paid("Sam", 40)
const second: Payment = Paid(by: "Sam", amount: 40)
const third: Payment = Expired
```

The type of all three is `Payment`. A variant isn't a type, so a parameter can't ask for a `Paid`. Where each form should be a type of its own, a [union](/reference/unions/) of structs fits better.

## When the enum's name can be left out

`Expired` alone is enough where a `Payment` is expected: in a `case`, an argument, a field, or a constant with its type written. It is also enough when only one enum your file knows has that variant. Otherwise, write the enum's name before it:

```ista
enum Voucher { Valid, Expired }

const late = Payment.Expired              # Voucher has an Expired too
const voucher: Voucher = Expired          # a Voucher is expected
```

Adding `Voucher` to a file can therefore make a bare `Expired` elsewhere in it an error, until you say which one is meant.

## Defaults and lists in a variant

A variant's fields can have defaults, like a function's parameters, and the last field can take any number of values as a list:

```ista
enum Reply:
  Accepted
  Refused(reason = "no reason given")
  Questions(...texts: Array<String>)

const refused = Refused()
const questions = Questions("Which color?", "How many?")
```

`Refused` has a field, so it keeps its parentheses even when the default fills it.

## A variant is a function

A variant with fields can be passed where a function is expected. Here each text becomes a declined payment:

```ista
fn declined(reasons: Array<String>) -> Array<Payment>: reasons.map(Payment.Declined)
```
