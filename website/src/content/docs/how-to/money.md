---
title: Calculate with money
description: Use Decimal. Write amounts as plain numbers, multiply exactly, and round once, where a rule says so.
references:
  - src/stdlib/decimal/decimal.ista
  - src/stdlib/math/math.ista
  - docs/spec/03-literals-and-values/04-numbers.md
---

```ista
from '/std/decimal' import Decimal

struct Invoice { net: Decimal, tax: Decimal, total: Decimal }

fn invoice(prices: Array<Decimal>, rate: Decimal) -> Invoice:
  let net: Decimal = 0
  for price in prices: net += price
  const tax = (net * rate).round(2)
  Invoice{net, tax, total: net + tax}

fn shown(invoice: Invoice) -> String: `€ ${invoice.total.toFixed(2)}`
```

`invoice([19.99, 5], 0.19)` has a net of 24.99, a tax of 4.75 and a total of 29.74, exactly.

A number written where a `Decimal` is expected is a `Decimal`, so there is nothing to convert. Never use `Float`: `0.1 + 0.2` isn't `0.3` there. The compiler won't let you mix the two.

## Round once

Adding and multiplying never round. Round when a rule asks for it, such as tax to the cent, and do it in one place. A tie goes away from zero. To send ties to the even digit, as banks do:

```ista
from '/std/decimal' import Decimal
from '/std/math' import Rounding

fn interest(balance: Decimal, rate: Decimal) -> Decimal:
  (balance * rate).round(2, Rounding.HalfEven)
```

## Divide, and lose no cent

A third of 10.00 is 3.33, and three of those are 9.99. Give the rest to the first ones:

```ista
from '/std/decimal' import Decimal

fn split(total: Decimal, people: Int) -> Array<Decimal>:
  const cents = Int(total * 100)
  const each = div(cents, people)
  const left = cents - each * people
  [for i in 0..people: Decimal(if i < left: each + 1 else: each) / 100]
```

`split(10, 3)` is `[3.34, 3.33, 3.33]`.

## Keep the currency with it

Two amounts of different currencies must not be added. Say so with a type:

```ista
from '/std/decimal' import Decimal

struct Money { amount: Decimal, currency: "EUR" | "USD" }

fn plus(left: Money, right: Money) -> Money:
  if left.currency != right.currency: panic("Convert first.")
  Money{...left, amount: left.amount + right.amount}
```

## In and out

- **From text:** `Decimal.parse("12.50")` gives a `Result`. It takes a point, no comma and no currency sign.
- **To text:** `toFixed(2)` always shows two digits. `toString()` drops zeros at the end, so 12.50 reads `12.5`.
- **As JSON** it is text, `"12.5"`, so no reader rounds it. Give it to JavaScript the same way.

If a service works in whole cents, an `Int` of cents is just as exact.

## See also

- [`/std/decimal`](/std/decimal/), for every function.
