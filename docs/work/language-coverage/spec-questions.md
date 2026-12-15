---
description: questions the spec leaves open or answers twice, found writing language-coverage tests, each with an example and a recommendation — read before writing an expectation the spec doesn't settle
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [spec, questions, language-coverage]
---

# Spec questions

Where the spec is silent, ambiguous or contradicts itself, no test states an expectation; the
question waits here for the human (design.md §6).

# p2

## Qp2-1 · §10.2, §19.3 · Does an `Array` have a safe `get`?

§10.2 ("Indexing") says `op_index` is the panicking form, and that a type can offer a separate safe
`get(k)` returning an optional, "as `Array` and `Map` do". §19.3 lists `Map`'s `get(k)`, but gives
`Array` `at(i)` as its safe read ("`xs[i]` panics and `xs.at(i)` returns `none`") and no `get`. The
toolchain follows §19.3:

```ista fragment
const xs: Array<Int> = []
xs.get(0)    # 5214: Array<Int> has no field or method 'get'
xs.at(0)     # none
```

- **Reading A:** §19.3 is the list; §10.2's "as `Array` … do" is loose wording for `at`. Change
  §10.2 to say "as `Array`'s `at` and `Map`'s `get` do".
- **Reading B:** both read safely by the same name; add `get` to `Array`, beside `at`.

Recommendation: A. `at` is JavaScript's name for the same read, which §19.3 follows for every array
method, and two names for one read is a double standard.
