---
description: spec questions the language-coverage phases met where the spec is silent or ambiguous — read before writing an expectation the spec doesn't fix
owner: language-coverage
status: active
applies_to: docs/spec
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [spec, testing]
---

# p3f

## Qp3f-1 · §11.3 · Is `case Never` refused, or ruled out?

```ista
fn f(x: Int | String) -> Int:
  match x:
    case Never: 1
    case _: 0
```

§11.3 says "a generic alias stands for no one type, and `Never`, which no value has, names none".
The toolchain refuses a generic alias in a pattern (5416) but only warns that `case Never` is ruled
out (5422), as for a type no member of the subject is.

- **Reading A:** both name no type, so both are errors, as the sentence pairs them.
- **Reading B:** `Never` is a type whose values are none, so a pattern naming it matches nothing and
  is ruled out, a warning; only the generic alias is an error.

Recommendation: B, as today. A pattern on `Never` is harmless, and ruling it out matches how a type
the subject can't hold is treated. If A, the spec should name the error.
