---
description: spec questions the language-coverage task's phases found while writing expectations, for the human — read before answering them or writing a test on a rule they name
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [spec, questions, conformance]
---

# Spec questions

One `## Q<phase>-<n> · §<section> · <title>` per question, under its phase's heading
(contracts.md): an example program, the readings, and the one the phase would choose. No phase
waits on an answer; no expectation is written for the rule until it is answered.

# p3a

## Qp3a-1 · §4.4 · How a recursive lambda refers to itself

§4.4 says a recursive function writes its own return type "unless it is a lambda taking its result
from the function type it is expected as (§6.4)". A lambda has no name of its own, and a constant
holding one can't be read in its own initializer:

```ista
fn factorial(n: Int) -> Int:
  const go: fn(Int) -> Int = fn(k): if k <= 1: 1 else: k * go(k - 1)
  go(n)
```

reports 4002 ("'go' is used before its declaration").

- **Reading A:** the sentence means a local named function, `fn go(k: Int): …`, declared where a
  function type is expected; the lambda in the example is no recursion at all.
- **Reading B:** a lambda bound by a `const` with a written function type may call the constant
  inside its body, the binding being in scope there; the example should check and run.

Recommendation: A, and reword §4.4 to say "a local function" if that is meant, since nothing else in
§6.4 gives a lambda a way to name itself.
