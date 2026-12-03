---
description: design of std try/catch (F7) — how work's failure (an Err, a none, a cancellation) reaches a handler, the inference it needs, and why it replaces worker.disposing(); read before implementing or reviewing exit-outcomes
owner: tech-lead
status: archived
applies_to: src/compiler/checker, src/stdlib/prelude, src/stdlib/lifetimes, src/compiler/binder, src/runtime/run, docs/spec
last_verified: 2026-12-01
last_updated: 2026-12-03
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

- **Row tag** (`research-raw/report-rows.md`, attempt 1): `try<W, M>(work: Fn<(), W, M>)` returns
  `Tried<W, M, RowOf<W>>`, where `RowOf<W>` is a prelude type `match` over the concrete `W` giving
  one literal tag per row (`"result"`, `"optional"`, `"futureResult"`, `"futureOptional"`,
  `"future"`). Each row is one `op_call` whose `self` names its tag, so exactly one applies and
  overload specificity never compares handlers (two rows on `Tried<Result<T,E>>`/`Tried<T?>` give
  5003: a `Result` also fits `T?`). `RowOf` is the row's one home.
- `catch<E, U>(handler: Fn<(E,), U>)` returns `Caught<E, U>`, the value holding the handler.
- **Work with no row is an error, by one rule:** `RowOf` has no case for it, so (§4.6 below) it
  reduces to `Never`, no `op_call` takes `Tried<W, M, Never>`, and the call reports 5002 with
  `RowOf`'s `@OnEmpty` text — the only error: a call no overload takes reports no inference failure
  of its lambda arguments (`catch`'s handler would otherwise add a 5100). That covers work typed `Result<T, E>?` (§12: "a union with explicit
  `Result` and `None` alternatives requires `match`"; e.g. a body mixing optional and `Result`
  exits, or `try { cache.get(k) }` over a `Map<K, Result<…>>`) and infallible work (`try { 5 }`).
  The final `RowOf` has one case per row (using `infer K` once B234 is fixed) and no `case _`.
- **Generic work:** a `W` whose outer shape depends on a type parameter (`Future<T, K>`, `T?` in a
  generic body) leaves `RowOf<W>` undecided, so no row applies (5002); `Result<T, E>` work resolves.
  See open decision 5.
- `Cancelled` is a prelude type (spec spelling, "cancelled").
- A future row is async: `await try { … } catch …`. Its `op_call` is plain Istalang over `onExit`
  and a flag (report-disposing "Verdict"): if the try call is disposed at its await, its `Deferred`
  calls the handler with `Cancelled`, and the handler's value is discarded (nobody receives it).
- The handler is an ordinary closure (it may update variables declared before the `try`), but its
  type is sync, so it can't await.
- Panics never reach it (§12: the instance freezes, no cleanup runs). `finally` may come later.
- Two compiler bugs the encoding meets: B233 (lowering crash on a phantom type parameter given a
  type `match` without `case _`) and B234 (5131 on `infer K` at `Future`'s `K in Persistence`;
  without the fix each future case is written once per persistence).

## Inference the work block needs (checker)

1. **`?` exits join an inferred result** (G2): each `?` adds a producer, `Result<Never, E>` for an
   `Err` exit and `None` for a `none` exit, beside the tail and `return`s; 5404/5405/5437 stay at
   the `?` span. §12's `fn pass(x: Int?): x?` then infers `Int?`.
2. **Unguided result inference** (option A): a lambda or function with no declared result gets one
   open result variable every producer bounds before defaults apply, and a bare variant whose
   enum is unambiguous resolves there, so `try { Ok(parse(s)? + 1) }` infers
   `Result<Int, String>`. Sized in `report-unguided.md`.

## Diagnostic hints and `@MustUse` (generic, `research-raw/report-diagnostics.md`)

- **A type `match` with no matching case is `Never`** (TypeScript's conditional types; Scala 3
  reports a stuck match instead). It flows on, and the error lands where a value meets it; with
  union distribution and `Never` vanishing from unions (§4.6), filter-style type functions need no
  `case _: Never`. 5170 goes.
- **Hints:** a prelude annotation struct per situation, mapped by one typed table to its trigger and
  places. `@OnEmpty{message}` (type alias): a diagnostic whose involved types contain an instance of
  the alias that reduced to `Never` shows the alias's text. The instance is found through the alias
  spelling types already carry (`DeclaredAliasUse`, `types/type/alias-uses.ts`); a `Never` no hinted
  alias produced (`Result<T, Never>`) never triggers. **Invariant (the cost of decision 7):**
  `Never` now means both "empty" and "no case matched", told apart only by that spelling, so every
  path that rebuilds a type (substitution into `Tried`'s arguments, a 5002 argument list, an
  instantiation reducing a generic body's use) must keep it, or the hint silently disappears;
  `alias-uses.ts`'s banner states it. `@OnUnmet{message, note}` (trait, 5101;
  available, no std use yet), `@MustUse{message}` (type, 5025), `@Warn{message}` (function, 5915).
- **Seam:** report sites attach what a diagnostic is about — its involved types (5001's expected and
  found, 5002's argument types; more sites later) or a subject declaration (5101, 5025, 5915). One
  entry at the checker's single exit (`diagnosticsIn`) renders the hint; code, span, severity and
  `arguments` stay, and the compiler's own message becomes a related location at the hinted
  declaration. Reading hints at exit time avoids annotation cycles and records them as incremental
  inputs. `@Warn` folds into it.
- **Templates:** `{Param}` names a type parameter of the hinted declaration (`{Self}` on a trait),
  `{{` escapes; an unknown placeholder is a compile error at the annotation. Hints never change what
  compiles; only `@MustUse` is semantic.
- **`@MustUse`:** a type declared with it must be used (5025); `Result` moves onto it (its special
  case in `must-use.ts` goes); `Future` stays must-use as a disposable (`_ =` remains an error).
- **F7 use:**
  ```ista
  @OnEmpty{"try needs work that can fail: a Result, an optional, or a future of one; this work gives {W}"}
  type RowOf<W> = match (W,): …

  @MustUse{"'try { … }' runs nothing without a handler: add 'catch fn(e): …'"}
  struct Tried<W, M in Mark, R> { … }
  ```

## Replacing `worker.disposing()`

With `try`'s async rows, graceful cleanup is a `catch` on `Cancelled`; every one of the 45 uses
but a mechanism test is expressible (report-disposing §1). So `disposing()` goes with the own-call
rule (4016, 4017), `declareOwnCall`, warning 5802, the disposing-wins prelude code and natives, the
runtime's disposing fields and their snapshot rows (report-disposing §2 lists every unit and what
stays: `_Call`, `currentCall`, `stop`/`STOP`).

**Accepted change:** on cancellation the handler runs after the work block's own cleanups (today a
`disposing()` case runs before the function's). Cleanup that must come first goes outside the block.

**As built (phase 4), it narrowed further:** the handler runs in the round after the drop, so after
the dropping block's older values too (scope-teardown: the handler after `defer2`/`defer1`); and a
disposed call can no longer run body code after its cleanup — a `disposing()` case could fall
through and keep going (graceful's trailing `pass`), or await inside cleanup (cleanup-lets-go's
"waiting", now "working"). Cleanup is the handler alone, sync.

## Rejected

- A query on the call, `f.ended()` (Go `recover` shape): needs a typed per-call result and, for sync
  functions, a per-call record.
- `guarded(work) { how -> … }` (Cats `guaranteeCase`): superseded by the human's `try`/`catch`.
- `onCancel` / `compensate`: each answers one case.
- Overloading `try` per kind, rows on `op_call` without a tag, or one `try` over a union
  `Result<T, E> | T?`: wrong overload, 5003, or an imprecise `e` (report-inference §1, report-rows).
- A lambda body on the lines after `catch fn(e):`: works for a trailing lambda but not inside
  brackets; `{ … }` suffices.
