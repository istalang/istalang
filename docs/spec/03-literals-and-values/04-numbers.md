---
description: Int precision, Float semantics, division and division by zero; read before changing numeric operators
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-23
last_updated: 2026-11-24
tags: [language, spec]
---

# 3.4 Numbers

**Numbers.** `Int` has arbitrary precision, as in Python, so it never overflows. `Float` is an IEEE 754 double. On `Int` and `Float` operands, `/` yields a `Float` and divides as IEEE 754 does, so dividing by zero gives an infinity or NaN. For integer quotients and remainders, §10.2 defines `div` with `%` and `floorDiv` with `mod`. A zero divisor in either pair panics (§12). For exact decimal arithmetic, such as money, the standard library has `Decimal`. Its `/` returns a Decimal rounded half to even to 34 significant digits and panics on division by zero (§19.2).

**Constructing a number.** An expression whose static type fixes one integer can supply a `Float` or `Decimal`. This includes a type parameter bounded to that integer and an intersection with its singleton type. The expression runs once, including calls, panics and early returns. The integer must be exactly representable in the destination: `9007199254740994` fits a Float, while `9007199254740993` does not. A general `Int` requires an explicit conversion.

A numeric literal written with a decimal point or exponent keeps its exact decimal digits until its destination is known. A `Decimal` destination constructs that value exactly. Otherwise the literal defaults to the nearest IEEE Float, preserving the sign of zero. An inferred `const` initialized with the literal or another such constant preserves those digits across reads and imports. For example, `const price = 1_2.5e-1` can initialize either a Float or a Decimal. A Float annotation, a mutable binding, an inferred function result, or storage in an aggregate fixes the representation. A subsequent read or pattern match on that Float cannot recover the source digits. Fractional values do not add literal types to §4.3.

Overloads and unions prefer the default numeric base (§6.3). `Float | Decimal` takes `1.5` as Float, also in an equality or a literal pattern on that union. An integer with only those two alternatives needs an explicit destination. With a Decimal subject, `x == 1.5`, `1.5 != x`, and `case 1.5:` use the exact Decimal. A Float subject uses a Float and binds a Float even in `case 2 as n:`. A fractional pattern leaves other values of either numeric type uncovered (§11.4).

The shipped compiler accepts a canonical Decimal coefficient of up to 1,000,000 decimal digits and a scale of up to 1,000,000 places. It checks these limits before expanding a power of ten and reports 5032 at an unrepresentable use. `1e999999999` therefore remains inexpensive as a Float, while using it as a Decimal reports an error.
