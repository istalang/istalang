---
description: Result, ? propagation, Error traces, bugs versus expected failures, panic; read before changing error handling or panics
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-09
last_updated: 2026-12-18
tags: [language, spec]
---

# 12. Errors and panics

A function that can fail returns a `Result`, from the prelude; `?` passes its failure on, and `try`/`catch` (below) handles it where it happens:

```ista fragment
enum Result<T, E = Error>:
    Ok(value: T)
    Err(error: E)

struct Error:
    message: String
    code: String
    trace: String = _trace()   # the frames where the Error is built
```

```ista statements
ista async fn pay(req: PurchaseRequest) -> Result<String>:
    const receipt = chargeCard(req.id, req.amount)?    # returns early on Err
    Ok(receipt)

match await pay(req):
    case Ok(receipt):
        ...
    case Err(error):
        ...
```

**Postfix propagation.** `expr?` evaluates `expr` once. Its static type selects the operation.

- On a `Result`, it yields the `Ok` payload or returns the `Err` from the enclosing function or lambda. The function must return a `Result`, or an optional of one, whose error type the payload converts into (§4.2). For example, a function returning `Result<T, NotFound | Timeout>` can propagate a `Result<U, NotFound>`.
- On an optional, it yields the present value (§10.4) or returns `none` from the enclosing function or lambda. Its result type must admit `None` in every instantiation. For `any(Sendable)`, a boxed `none` is absent and a boxed `Result` is present. A union with explicit `Result` and `None` alternatives requires `match`.
- On a value whose type provably never holds `none` and is no `Result`, it yields the value and is warned of (5406), as `??` is (§10.4).
- The tail, the ordinary returns and each `?` exit determine an inferred result, agreeing as any producers of one value do (§10.1): an `Err` exit produces `Result<Never, E>`, a `none` exit `None`. For example, `fn pass(x: Int?): x?` infers `Int?`. A body with both `none` and `Err` exits infers an optional `Result`, which its callers `match`. Each `?` checks its early exit against the result, declared or inferred, and a mismatch is reported at the `?`. A plain lambda that forwards a future (§6.4) returns that future, so its body cannot propagate a bare `Err` or `none`. A `?` in a parameter default has no enclosing function to return from.

**`try`/`catch`.** The prelude's `try` runs a work block and `catch` gives the handler of its failure; both are ordinary functions, not keywords (§2.2). `try { work }` takes §6.5's short trailing form: `catch fn(e): h` is `{ catch(fn(e): h) }`. The expression gives the work's value, or the handler's result: `T | U`.

```ista statements
const n = try { parse(s) } catch fn(e): e.length()                  # e: String
const m = try { find(s) } catch { 0 }                                # e: None
const r = await try { await ship(item) } catch fn(e): release(item)  # e: ShipError | Cancelled
```

| Work gives | Value | `e` |
|---|---|---|
| `Result<T, E>` | `T` | `E` |
| `T?` | `T` | `None` |
| `Future<Result<T, E>, K>` | `T` | `E \| Cancelled` |
| `Future<T?, K>` | `T` | `None \| Cancelled` |
| `Future<T, K>`, any other `T` | `T` | `Cancelled` |

- **`?` in the work** returns from its block (§6.5), so an early `Err` or `none` reaches the handler.
- **A future's rows are async**, awaited as `await try { … } catch …`. When the try call is disposed at its await (§16), the handler is called with `Cancelled`, after the work's own `onExit` cleanups, and its result reaches nobody; a work that finished first never calls it. Cleanup that must run before the work's goes outside the block.
- **The handler is an ordinary closure**: it may change variables declared before the `try`. It is sync, so it can't `await`. The try call's mark joins the work's and the handler's: a simple work takes a handler of either kind, which makes the call of that kind, and an `ista` work with a `live` handler is an error, no code being of both (§9.1). Panics never reach it.
- **A work fitting no row is a compile error** (5002, worded by `RowOf`'s hint, §5.5): one that can't fail (`try { 5 }`), and one whose type holds both a `Result` and `none`, `Result<T, E>?`, which needs `match`. So is a work whose outer form a type parameter decides (`T?`, `Future<T, K>` in a generic body); a `Result<T, E>` work resolves.
- **A `try` with no `catch` runs nothing** and must be used (5025, §16).
- They are declared as `struct Cancelled`, `try<W, M: Persistence>(work: Fn<(), W, M>) -> Tried<W, M, RowOf<W>>` and `catch<E, U, M: Persistence>(handler: Fn<(E,), U, M>) -> Caught<E, U, M>`, with one `op_call` per row taking `Tried` and a block giving `Caught`; `RowOf<W>`, a type `match` over the work's type, picks the row. The prelude re-exports `try`, `catch` and `Cancelled` alone (§19.1), so a program's own `op_call`s never meet the rows'.

To translate between an absent value and an error, handle the alternatives explicitly.

```ista
fn required(n: Int?) -> Result<Int, String>:
    match n:
        case none: Err("missing")
        case value: Ok(value)

fn maybe(r: Result<Int, String>) -> Int?:
    match r:
        case Err(_): none
        case Ok(value): value
```

- **Traces.** An `Error` literal may leave out `trace`, whose default (§5.2) is the frames where the `Error` is built, innermost first, one line each: `at function (module:line:column)`, the function qualified by its module's path (§17.3), as `at /pkg/purchase.approve (/pkg/purchase:12:5)`. After a wait, an async call's frames since it resumed are followed by the calls awaiting it, each where it waits: the call waiting on its future, by an `await` or a `select`, then the one waiting on that call's, through one nothing waits on, as a call whose future is only kept. A `trace` written in the literal, or carried over by a spread as in `Error{...error, message: "retry failed"}`, is kept. A program built for release (§17.3) keeps no function names or source locations, so there every trace the runtime makes, a panic's too, is empty.
- **Results must be used** (§16). A `Result` is also handled with `match` or `?`, or its value taken with `!`, which panics on an `Err` with the error written as text (§10.4). An `Error` is `Stringable`, written as its message.
- **Results are data.** A `Result` of sendable types is sendable, so a service can reply with one into a `replyTo` inbox.
- **Bugs panic; expected failures return `Result`.** Network, parsing and business failures return `Result`. Programming errors such as an out-of-range index, a zero divisor in `div`, `floorDiv`, `%` or `mod` or a missing map key panic. The safe variants return optionals: `xs.at(i)` returns `T?`, and `m.get(k)` returns `V?`.

**Panic.** `panic(message: String) -> Never` stops the instance at once:

- **Nothing is committed.** The current segment is discarded, so the instance stays at its last snapshot. Effects of `extern fn` calls already made in that segment remain (§14).
- **The instance is frozen,** marked as panicked. Nothing it holds is disposed and no `onExit` cleanup runs: its revertible messages stay in their inboxes, and the instances it spawned keep running.
- **A live run ends,** since nothing retries one (§17.3): what it still awaits of its host is cancelled, so a value on its way is refused, and the host values it still holds are released, the newest first, each by its type's `dispose` (§17.2), one that panics stopping none of the others. Nothing else of it is disposed and no `onExit` cleanup runs. So a connection that a panicking job held is given back, though the process goes on. This is a live run's alone: a persistent instance stays frozen, holding what it holds.
- **The panic is recorded** with its message and the trace of the frames it happened in, in the format of `Error`'s `trace`. `ista run` prints both and exits with a non-zero code.
- **An operator decides what happens next.** Through the host, an operator can inspect the instance, retry it from its last snapshot, or terminate it. Terminating disposes everything it holds (§16), and the terminated instance keeps the panic's message and trace. An instance `runtime.isolate` started needs no operator: its panic terminates it at once (§17.1).
- **A result from the host that doesn't match its declared type** panics the instance at the `extern fn` call, since it's a bug in the host (§17.4).
