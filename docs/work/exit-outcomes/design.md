---
description: design options for letting cleanup see how its call ended (returned value incl. Err, disposed) — Go defer/recover analog; read before implementing F7 or touching onExit/disposing()
owner: tech-lead
status: active
applies_to: src/stdlib/lifetimes, src/stdlib/prelude, src/runtime/run, docs/spec/16-lifetimes-and-disposal
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [exit-outcomes, lifetimes, disposal, design, F7]
---

# Exit outcomes (F7)

Evidence: `research-raw/report-internals.md` (how a call ends here), `research-raw/report-peers.md`
(peer languages).

## What a call can end with

- **Returned a value** — tail, `return` or `?`; an `Err` or `none` is just the value. All three meet
  in one result register before any local is released, so every cleanup can see it.
- **Disposed** — its future let go while it waited at an `await`, or its instance terminated.
  One writer today: `Executions.stop`.
- **Panicked** — out of scope: the instance freezes and no cleanup runs (§12), by design.

## Option A: a query on the call, Go's `recover` shape

`onExit` stays the `defer`. The function's own name, which already gives the call (`worker.disposing()`,
§16), gains `ended()`:

```ista
enum Ended<T>:            # prelude
    Returned(value: T)
    Disposed

ista async fn reserveAndShip(item: Item) -> Result<Receipt>:
    const reservation = reserve(item)
    const cleanup = onExit {
        if reserveAndShip.ended() is not Returned(Ok(_)):    # Err or Disposed
            release(reservation)
    }
    const receipt = (await ship(item))?
    Ok(receipt)
```

- `f.ended() -> Ended<R>?`, `R` the function's result: `none` while the call still runs (a block's
  cleanup inside a loop sees `none`), as Go's `recover()` returns nil when not panicking.
- Nothing about `Result`, `?` or cancellation is special-cased: `Err` is a `Returned` value.
- Cleanup can't change the result (Zig, D, Swift, C#, ZIO, Cats agree; only Go allows it).
- Cost: `_Call` becomes `_Call<R>` (the checker's one `declareOwnCall`); the return epilogue records
  the result on the call before releasing; `ended()` derives `Disposed` from the existing stopping
  state; one prelude extern + native. No binder, flow or lowering rule change.
- Open: async functions only (as `disposing()` today; sync calls have no per-call record and can't
  be disposed), or every function (a per-call record for sync functions that name `f.ended()`).

## Option B: a combinator, Cats' `guaranteeCase` shape

`guarded(body) { how -> … }`: superseded by the human's `try`/`catch` shape below.

## Chosen (2026-12-01): `try { … } catch fn(e): { … }`, a std function

Human's decisions:
1. Written `try { work } catch fn(e): expr` or `catch fn(e): { … }`; no parser change (a lambda body
   on following lines is out).
2. The whole expression gives the union of the work's value and the handler's result: `T | U`.
3. What reaches the handler: `T?` work → nothing (`None`/Unit), the value is the present `T`;
   `Result<T, E>` → `E`, the value is `T`; async work (a future) → cancellation or its error, so
   `Future<Result<T, E>>` gives `e: E | Canceled`.
4. `finally` may follow later; not in scope now.
5. Panics stay out (a later `wrap(f, panicHandler)` is a separate topic).

Mechanism (prototyped 2026-12-01, runs today): `try { … }` returns a callable struct; `catch fn(e): …`
is §6.5's short trailing form, so the struct's `op_call` receives `{ catch(fn(e): …) }`; `catch`
returns a value holding the handler; `op_call` runs the work and calls the handler on the failure.
`?` in the block returns from its lambda, so an early `Err` lands in `catch`.

Gaps the prototype hit (generic, not `try`-specific):
- Overloaded `try` (one for `Result`, one for `T?`) with a lambda argument fails to infer (5100);
  each overload alone infers.
- A lambda whose tail is `Ok(x)` and whose `?` exits give `Err(e)` doesn't infer its error type:
  §12 infers a result from returns and the tail only (5107/5100).
- Async work: cancellation detected via the async `op_call`'s own `disposing()`; its fallback is
  discarded (nobody receives it). Unprototyped.

## Rejected

- Outcome passed to `onExit`'s lambda (ZIO/Cats value shape on a statement): `Deferred` is block-scoped
  and disposed with no argument; tying it to the function's result is the use-case-specific compiler
  link this design avoids.
- `onCancel`/`compensate` (earlier F7 options): each answers one case; A answers all of them.
