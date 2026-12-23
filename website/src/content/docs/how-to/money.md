---
title: Calculate with money
description: How to add, tax, round and split amounts of money without losing a cent, using exact decimal numbers, and how amounts go in and out as text.
references:
  - src/stdlib/decimal/decimal.ista
  - src/stdlib/math/math.ista
  - docs/spec/03-literals-and-values/04-numbers.md
next:
  - std/decimal
---

A `Float` can't hold most amounts exactly: `0.1 + 0.2` gives `0.30000000000000004`. `Decimal` holds them as you write them. This function adds prices and works out the tax:

```ista
from '/std/decimal' import Decimal

struct Invoice { net: Decimal, tax: Decimal, total: Decimal }

fn invoice(prices: Array<Decimal>, rate: Decimal) -> Invoice:
  let net: Decimal = 0
  for price in prices: net += price
  const tax = (net * rate).round(2)
  Invoice{net, tax, total: net + tax}
```

`invoice([19.99, 5], 0.19)` has a net of 24.99, a tax of 4.75 and a total of 29.74, exactly.

A number written where a `Decimal` is expected is a `Decimal`, so there is nothing to convert. An `Int` may be mixed in. A `Float` may not, because its error would spread, and the compiler refuses it.

## Round once, where a rule says so

Adding and multiplying never round. Round where a rule asks for it, such as tax to the cent, and only there, because each rounding adds a small error.

`round(2)` keeps two digits, and sends a tie away from zero: 0.125 becomes 0.13. Banks often send a tie to the even digit, which makes it 0.12:

```ista
from '/std/math' import Rounding

fn interest(balance: Decimal, rate: Decimal) -> Decimal:
  (balance * rate).round(2, Rounding.HalfEven)
```

Only dividing rounds by itself, to 34 digits, because a third has no end. Dividing by zero panics.

## Split without losing a cent

A third of 10.00 is 3.33, and three of those make 9.99. This function counts in cents and gives the remaining ones to the first people:

```ista
fn split(total: Decimal, people: Int) -> Array<Decimal>:
  const cents = Int(total * 100)
  const each = floorDiv(cents, people)
  const left = mod(cents, people)
  [for i in 0..people: Decimal(if i < left: each + 1 else: each) / 100]
```

`split(10, 3)` is `[3.34, 3.33, 3.33]`. `floorDiv` divides and rounds down, and `mod` gives what is left. Together they also split a negative amount, such as a refund, correctly. `Int(…)` drops what is smaller than a cent, so round the total first.

## Keep the currency with the amount

Ten euros and ten dollars don't make twenty of anything. A struct keeps the two parts together:

```ista
struct Money { amount: Decimal, currency: "EUR" | "USD" }

fn plus(left: Money, right: Money) -> Money:
  if left.currency != right.currency: panic("Convert first.")
  Money{...left, amount: left.amount + right.amount}
```

It panics because adding two currencies is a mistake in the program, not something a person typed.

## From text, to text, as JSON

- **From text:** `Decimal.parse("12.50")` gives a `Result`. It takes a point, no comma and no currency sign.
- **To text:** `toFixed(2)` always shows two digits. `toString()` drops zeros at the end, so 12.50 reads `12.5`.
- **As JSON** a `Decimal` is text, `"12.5"`, so no reader rounds it. A JavaScript host gets it, and gives it, the same way.

If a service works in whole cents, an `Int` of cents is just as exact.
