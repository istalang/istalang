---
description: human's spec decisions for the checker's self-referential declarations (P5b of flaky-debt) — read before changing type-parameter defaults, member unions, bounds, associated bounds or implied constraints
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [spec, generics, cycles]
---

# Spec decisions (2026-11-30)

Each was a checker crash; every case now reports a diagnostic or checks. The spec text (§8.1, §8.2,
§4.6) is updated in the phase that implements it.

1. **A default may name its own declaration.** `struct Tag<T = Array<Tag>>` and `type S<T = S>` are
   legal: a default is resolved only when it fills a missing argument, so `Tag` alone means
   `Tag<Array<Tag>>`, read lazily. A default that can never finish filling (`Tag` reaching `Tag`
   again with no written argument in between, if any such case remains) is the existing default-cycle
   error.
2. **A member union mentioning its own parameter anywhere is an error**: `K in "a" | K`,
   `K in Array<K> | "b"`, generalizing §8.1's `<S in S>` rule (5135).
3. **A struct bound reading its own parameter is an error**: `S is struct { b: S["a"] }`,
   `T is struct { a: keyof(T) }`.
4. **A trait bound depending on its own parameter's bound is an error**:
   `T is Into<any(Into<T>) | T>`.
5. **An associated type's bound may name it through `Self` one level deep.**
   `trait Link { type Child is Link & struct { next: Self.Child } }` checks; `next: Self.Child.Child`,
   which needs `Child`'s bound to resolve `Child`'s bound, is an error.
6. **Implied constraints keep reading the alias body (§4.6 unchanged in reach).** `W<infer T>` keeps
   the constraints declarations inside `W`'s body imply; the re-entry of the alias's type match while
   deriving them (B188, B50 c) gets a stand-in instead of a new derivation.
