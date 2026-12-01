---
description: design of std try/catch (F7) — how work's failure (an Err, a none, a cancellation) reaches a handler, the inference it needs, and why it replaces worker.disposing(); read before implementing or reviewing exit-outcomes
owner: tech-lead
status: active
applies_to: src/compiler/checker, src/stdlib/prelude, src/stdlib/lifetimes, src/compiler/binder, src/runtime/run, docs/spec
last_verified: 2026-12-01
last_updated: 2026-12-01
tags: [exit-outcomes, try-catch, inference, disposal, F7]
---

# `try`/`catch` (F7)

Human decisions of 2026-11-30/12-01. Evidence in `research-raw/`: `report-internals.md` (how a
call ends), `report-peers.md` (peer languages), `report-inference.md` (G1/G2), `report-disposing.md`
(replacing `disposing()`), `report-unguided.md` (option A).

## Surface

```ista
const n = try { Ok(parse(s)? + 1) } catch fn(e): e.length()                # e: String
const m = try { find(s) } catch { 0 }                                       # e: None
const r = await try { await ship(item) } catch fn(e): { if e is Cancelled: release(item) }
```

- Plain std functions, no keywords (`try` and `catch` stay ordinary names, §2.2). A handler body
  is one line or `{ … }`; no parser change.
- `try { work }` gives a value whose `op_call` takes §6.5's short trailing form: `catch fn(e): h`
  is `{ catch(fn(e): h) }`, and `catch` gives a value holding the handler.
- The whole expression gives `T | U`: the work's value, or the handler's result.
- `?` in the block returns from its lambda (§6.5), so an early `Err`/`none` lands in `catch`.

## What reaches the handler

| Work gives | Value | `e` |
|---|---|---|
| `Result<T, E>` | `T` | `E` |
| `T?` | `T` | `None` |
| `Future<Result<T, E>, K>` | `T` | `E \| Cancelled` |
| `Future<T?, K>` | `T` | `None \| Cancelled` |
| `Future<T, K>` (other `T`) | `T` | `Cancelled` |

- One `try<W>(work: Fn<(), W, M>)` keeps the work's exact type in `Tried<W>`; one `op_call`
  overload per row is chosen by ordinary resolution on that concrete `W` (`try` itself is not
  overloaded: the checker chooses before reading a lambda's body, report-inference §1).
- `Cancelled` is a prelude type (spec spelling, "cancelled").
- A future row is async: `await try { … } catch …`. Its `op_call` is plain Istalang over `onExit`
  and a flag (report-disposing "Verdict"): if the try call is disposed at its await, its `Deferred`
  calls the handler with `Cancelled`; the handler's value is then discarded (nobody receives it).
- The handler can't await (its type is sync) and can't change anything but its own result.
- Panics never reach it (§12: the instance freezes, no cleanup runs). `finally` may come later.

## Inference the work block needs (checker)

1. **`?` exits join an inferred result** (G2): each `?` adds a producer, `Result<Never, E>` for an
   `Err` exit and `None` for a `none` exit, beside the tail and `return`s; 5404/5405/5437 stay at
   the `?` span. §12's `fn pass(x: Int?): x?` then infers `Int?`.
2. **Unguided result inference** (option A): a lambda or function with no declared result gets one
   open result variable every producer bounds before defaults apply, and a bare variant whose
   enum is unambiguous resolves there, so `try { Ok(parse(s)? + 1) }` infers
   `Result<Int, String>`. Sized in `report-unguided.md`.

## Replacing `worker.disposing()`

With `try`'s async rows, graceful cleanup is a `catch` on `Cancelled`; every one of the 45 uses
but a mechanism test is expressible (report-disposing §1). So `disposing()` goes with the own-call
rule (4016, 4017), `declareOwnCall`, warning 5802, the disposing-wins prelude code and natives, the
runtime's disposing fields and their snapshot rows (report-disposing §2 lists every unit and what
stays: `_Call`, `currentCall`, `stop`/`STOP`).

**Accepted change:** on cancellation the handler runs after the work block's own cleanups (today a
`disposing()` case runs before the function's). Cleanup that must come first goes outside the block.

## Rejected

- A query on the call, `f.ended()` (Go `recover` shape): needs a typed per-call result and, for sync
  functions, a per-call record.
- `guarded(work) { how -> … }` (Cats `guaranteeCase`): superseded by the human's `try`/`catch`.
- `onCancel` / `compensate`: each answers one case.
- Overloading `try` per kind, or one `try` over a union `Result<T, E> | T?`: wrong overload picked
  or the handler's `e` loses precision (report-inference §1, prototypes 2026-12-01).
- A lambda body on the lines after `catch fn(e):`: works for a trailing lambda but not inside
  brackets; `{ … }` suffices.
