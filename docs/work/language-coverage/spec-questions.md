---
description: spec questions the language-coverage phases met where the spec is silent, ambiguous or self-contradictory, each with an example and readings, for the human to decide; no test states an expectation for them
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [spec, questions, conformance]
---

# Spec questions

# p3d

## Qp3d-1 · §5.2 · A declared struct converting into an anonymous struct type with its fields

```ista
struct Point { x: Int, y: Int }

fn f(q: Point) -> { y: Int, x: Int }: q
```

Today this reports 5001 (the value doesn't fit the anonymous struct type).

- **Reading A, refused:** declared structs are nominal (§5.2), so `Point` is no `{ x: Int, y: Int }`. A
  value is copied into one by building it, `struct{...q}`.
- **Reading B, accepted:** an anonymous struct type names fields, and §5.2 already gives one by
  "copying to an explicit `{ _n: Int }`" a shared struct's dereference. A declared struct's value
  converts into one with exactly its fields, in any order, as it converts into a struct type a
  condition names.

Recommendation: A. It keeps declared types nominal everywhere outside conditions, and a spread
states the copy. §5.2 then says so in one sentence, beside the shared-struct case it would otherwise
seem to contradict.
