---
description: Result, ? propagation, Error traces, bugs versus expected failures, panic; read before changing error handling or panics
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-23
last_updated: 2026-12-02
tags: [language, spec]
---

# 12. Errors and panics

There is no `try`/`catch`. A function that can fail returns a `Result`, from the prelude:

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

- **Traces.** An `Error` literal may leave out `trace`, whose default (§5.2) is the frames where the `Error` is built, innermost first, one line each: `at function (module:line:column)`, the function qualified by its module's path (§17.3), as `at /pkg/purchase.approve (/pkg/purchase:12:5)`. A `trace` written in the literal, or carried over by a spread as in `Error{...error, message: "retry failed"}`, is kept.
- **Results must be used** (§16). A `Result` is also handled with `match` or `?`.
- **Results are data.** A `Result` of sendable types is sendable, so a service can reply with one into a `replyTo` inbox.
- **Bugs panic; expected failures return `Result`.** Network, parsing and business failures return `Result`. Programming errors such as an out-of-range index, a zero divisor in `div`, `floorDiv`, `%` or `mod` or a missing map key panic. The safe variants return optionals: `xs.at(i)` returns `T?`, and `m.get(k)` returns `V?`.

**Panic.** `panic(message: String) -> Never` stops the instance at once:

- **Nothing is committed.** The current segment is discarded, so the instance stays at its last snapshot. Effects of `extern fn` calls already made in that segment remain (§14).
- **The instance is frozen,** marked as panicked. Nothing it holds is disposed and no `onExit` cleanup runs: its revertible messages stay in their inboxes, and the instances it spawned keep running.
- **The panic is recorded** with its message and the trace of the frames it happened in, in the format of `Error`'s `trace`. `ista run` prints both and exits with a non-zero code.
- **An operator decides what happens next.** Through the host, an operator can inspect the instance, retry it from its last snapshot, or terminate it. Terminating disposes everything it holds (§16), and the terminated instance keeps the panic's message and trace. An instance `runtime.isolate` started needs no operator: its panic terminates it at once (§17.1).
- **A result from the host that doesn't match its declared type** panics the instance at the `extern fn` call, since it's a bug in the host (§17.4).
