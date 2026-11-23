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
