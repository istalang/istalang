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
6. **Implied constraints come from the written pattern only.** `W<infer T>` gets the constraints of
   `W`'s parameters at `T`'s position; an alias body is already checked against its own declared
   constraints (5101/5134), so reading it adds nothing. Removes the B188 / B50 c cycle.
7. **A parameter's member union and default name only earlier parameters** (as TypeScript):
   `<A = B, B = Int>`, `<T = T>` and `K in Array<K> | "b"` are errors. One binder rule; it subsumes
   decision 2 and the bare forms of the cycles.
8. **A kind derivable only through itself is `"simple"`** unless `DataKind<…>` is written on the bound;
   a self-referencing bound with a live field is then refused, and the message names the workaround
   (write `DataKind<"live">`). Part of decision 5.
9. **A default building its own declaration, leaving a default to itself, is an error** (5112), as it
   would never end: `struct Order { retries: Int = Order{id: "x"}.retries }`, `fn f(x: Int = f())`.
   Found through the same value-default cycle as B224: checking a default reads the defaults of
   every call it makes while it computes leaving parameters to defaults, so one reaching itself is
   that cycle; it is refused even where a condition would stop it, and a call inside a lambda the
   default builds runs later, so it counts for nothing.
10. **Only the calls a default makes itself count toward decision 9, never one inside a lambda**,
    called where it is built or not: `fn f(g: fn() -> Int = fn() -> Int: f())` and
    `fn f(a: Int = (fn() -> Int: f())()) -> Int: a` check. One rule a user can state, as eager forms
    through a lambda (`run(fn() -> Int: f())`) can't be told apart from lazy ones by syntax.
