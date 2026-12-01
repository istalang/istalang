---
description: a std encoding of try/catch whose five rows resolve with today's overload ranking — a row tag computed by a type match at `try` — with every attempt, what infallible and bare `try` do under it, and two checker bugs met on the way
owner: tech-lead
status: active
applies_to: src/stdlib/prelude, src/compiler/checker/resolution/choosing, src/compiler/lowering/tables/type-table, docs/spec/06-functions, docs/spec/04-types
last_verified: 2026-12-01
last_updated: 2026-12-01
tags: [exit-outcomes, try-catch, overloads, type-match, research]
---

# Making try/catch's five rows resolve (main `e427b5303`)

Probes: fresh `dist`, scratch `test/zz-rows*.ista` (deleted); `e` probed with `const y: Never = e`.

**Verdict: option (b) works; no ranking change.** `try` computes a row tag from the concrete `W`
with a type `match` and puts it in `Tried`'s type, so the rows' `self` types are disjoint, exactly one
`op_call` applies, and specificity never compares the handlers.

## Attempts

| # | Encoding | Result |
|---|---|---|
| 0 | review's: rows on `self: Tried<Result<T,E>,M>` / `Tried<T?,M>`, handlers `Caught<E,U>` / `Caught<None,U>` | 5003 (reproduced) + 5100 'E', 5214 |
| 1 | **row tag**: `Tried<W, M, R>`, `try` returns `Tried<W, M, RowOf<W>>`, `RowOf` a type `match` giving `"result"`/`"optional"`/`"futureResult"`/`"futureOptional"`/`"future"`; each row's `self` names its tag | **all five resolve**, `e` exact, value `T \| U`; runs `[5,1,0,2,7,8,3]` |
| 2 | failure tag `FailureOf<W>` as the third argument | all five resolve, but rows overlap (`Result<T, None>` fits two) and specificity on `self` picks: two homes for the row |
| 3 | handler keyed by work type `Caught<W, U>` | 5003 on every row (`Caught` invariant); `FailureOf<Future<…,K>>` unreduced in generic bodies |
| — | one `op_call` with `Caught<FailureOf<W>, U>` | not run: a generic body can't branch on `W`, and one function can't be both sync and `K async` |

Attempt 1 recommended: the row has one home (`RowOf`), disjoint by construction.

### Attempt 1, as run

    struct Cancelled

    type RowOf<W> = match (W,):                      # a tuple subject: `T?` matched whole, not distributed
      case (Future<Result<infer T, infer E>, "ista">,): "futureResult"
      case (Future<Result<infer T, infer E>, "live">,): "futureResult"
      case (Future<infer T | None, "ista">,): "futureOptional"
      case (Future<infer T | None, "live">,): "futureOptional"
      case (Future<infer T, "ista">,): "future"
      case (Future<infer T, "live">,): "future"
      case (Result<infer T, infer E>,): "result"
      case (infer T | None,): "optional"
      case (None,): "optional"                       # `infer T | None` doesn't match `None` alone
      case _: "infallible"                           # see bug 1

    struct Tried<W, M in Mark, R> { work: Fn<(), W, M> }
    struct Caught<E, U> { handler: Fn<(E,), U> }

    M fn try<W, M in Mark>(work: Fn<(), W, M>) -> Tried<W, M, RowOf<W>>: Tried<W, M, RowOf<W>>{work}
    fn catch<E, U>(handler: Fn<(E,), U>) -> Caught<E, U>: Caught<E, U>{handler}

    M fn op_call<T, E, U, M in Mark>(self: Tried<Result<T, E>, M, "result">, handler: Fn<(), Caught<E, U>>) -> T | U:
      const c = handler()
      match self.work():
        case Ok(v): v
        case Err(e): c.handler(e)

    M fn op_call<T, U, M in Mark>(self: Tried<T?, M, "optional">, handler: Fn<(), Caught<None, U>>) -> T | U:
      const c = handler()
      const v = self.work()
      if v is None: c.handler(none) else: v

    K async fn op_call<T, E, U, K in Persistence>(self: Tried<Future<Result<T, E>, K>, K, "futureResult">, handler: Fn<(), Caught<E | Cancelled, U>>) -> T | U:
      const c = handler()
      match await self.work():
        case Ok(v): v
        case Err(e): c.handler(e)

    # "futureOptional" (Caught<None | Cancelled, U>) and "future" (Caught<Cancelled, U>) alike

The future bodies here omit the `onExit` + flag cancellation (report-disposing); they prove choice
and types only.

| Call (in `live async fn main`) | `e` | expression |
|---|---|---|
| `try { parse("") } catch fn(e): e.length()` | `String` | `Int` |
| `try { find("") } catch fn(e): 0` | `None` | `Int` |
| `await try { await loadR("") } catch fn(e): 7` | `String \| Cancelled` | `Int` |
| `await try { await loadO("") } catch fn(e): "x"` | `Cancelled?` | `Int \| String` |
| `await try { await load("") } catch fn(e): true` | `Cancelled` | `Int \| Bool` |
| `catch { h }`, all five rows | — | `Int` / `Int \| String` |
| `await try { loadR("") }` (no inner `await`) | `String \| Cancelled` | futureResult row |

**Mixed exits (review #2) as one std rule:** `case (Result<infer T, infer E> | None,): "mixed"` (and
its future form) before the other rows, with no `op_call` for `"mixed"`, gives 5002 "No 'op_call'
takes (Tried<Result<Int, String>?, …>, _)". The rows can't clash at declaration.

## Infallible and bare `try`

| Program | with `case _: "infallible"` | no fallback (needs `_row: R?`, bug 1) |
|---|---|---|
| `try { 5 } catch { 0 }` | 5002 naming the tag, plus 5100 'E' at `catch` | **5170** "No case of RowOf<Int> matches its subject" at `try { 5 }`, only error |
| `const j = try { 5 }` | accepted | 5170 |
| `try { none } catch { 0 }` | ok, `e: None` | same |
| `try { charge() }` bare | **accepted silently** | same |
| bare, `Tried` a `shared struct` with a no-op `dispose` | 5025 "must be used: keep it in a variable, or release …" | — |

Infallible: rejected for free either way (generic wording); a clear message needs its own check; or
allow it with a `"infallible"` row typed `e: Never`. Bare `try`: only disposal makes it must-use —
`dispose` needs a `shared struct` (5700 otherwise); works (`[5,0,7,8,3]`) at a heap object and a
disposal per `try`, and 5025's hint is wrong for it; a `W?` field makes only Result rows must-use.

## Bugs met (no tracker rows yet)

1. **Lowering crash:** a struct type parameter no field uses (a phantom), instantiated with a type
   `match` with no `case _`, crashes lowering: `Unreachable: A error type can't reach lowering`
   (`lowering/tables/type-table/layouts.ts:125`, `declaredLayout` → `context.reference`). Repro:
   `type RowOf<W> = match (W,): case (infer T | None,): "optional"`,
   `struct Tried<W, R> { work: Fn<(), W> }`, `fn try<W>(work: Fn<(), W>) -> Tried<W, RowOf<W>>`,
   `try { [1].at(0) }`; `check` passes. Workarounds: a `case _`, or a field `_row: R?`.
2. **5131 on `infer` at a member-constrained parameter:** `case (Future<infer T, infer K>,)` gives
   5131 "'K' stands for one member of Persistence, which K isn't"; §4.6 says a variable at a
   constrained parameter meets its constraints; `infer K in Persistence` doesn't parse (2001).
   Workaround: one case per persistence, doubling the future cases.
3. Aside: a lambda parameter typed `FailureOf<Int?>` with a concrete argument showed unreduced in a
   5001 message. Not investigated.

## Option (a)

Not needed: the tag moves the choice onto `self`, which §6.5:41 ranks first. The root (B227, Q140,
report-inference §1: "the placeholder accepts too much, specificity decides first") stands; the
naive two-row shape still gives 5003.

## Notes

- `try(fn() -> Int?: find(s)) catch { 0 }` gives 5004: the short form attaches to the parenthesized
  call (§6.5); only `try { … } catch` chains.
- `?` bodies still fail until phase 1 (5107/5437, then 5003 on an error `W`).
- Spec impact of (b): none in §6; the std doc names `Tried<W, M, R>`, `Caught<E, U>`, the row tags.
