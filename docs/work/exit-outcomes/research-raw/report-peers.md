---
description: how peer languages let scope-exit cleanup see how a scope ended (value, error, cancellation, panic) and whether it can change the result — facts with official sources, no recommendation
owner: tech-lead
status: active
last_updated: 2026-11-30
tags: [exit-outcomes, research, defer, cleanup, cancellation, peers]
---

# Peers: how cleanup sees a scope's outcome

Facts only, each checked against the cited official docs or source (fetched 2026-11-30).
"Value" = the outcome passed to the cleanup as an argument; "query" = cleanup calls a
function/reads a flag to learn it.

## Go: `defer`, `recover()`, named results

- `defer` runs when the surrounding **function** returns, by `return`, by falling off the end, or
  "because the corresponding goroutine is panicking". On `return`, deferred calls run "after any
  result parameters are set by that return statement but before the function returns to its
  caller"; a deferred closure "may access and modify the result parameters before they are
  returned". A deferred function's own results "are discarded".
- `recover()` is a **query**: it returns nil "when the goroutine is not panicking or recover was not
  called directly by a deferred function"; otherwise the panic value, and the panic stops: the
  function returns normally with whatever the named results hold.
- Cancellation is not a language concept: `context.Context` is cooperative; `ctx.Err()` (a query)
  returns `context.Canceled` / `DeadlineExceeded`. A goroutine is never torn down from outside.

    func load() (n int, err error) {
        defer func() {
            if p := recover(); p != nil { err = fmt.Errorf("panic: %v", p) } // panic → error
            if err != nil { n = 0; log.Print(err) }                          // sees/changes the returned error
        }()
        return parse()
    }

Sources: https://go.dev/ref/spec#Defer_statements, https://go.dev/ref/spec#Handling_panics,
https://go.dev/blog/defer-panic-and-recover, https://pkg.go.dev/context.

## Zig: `defer`, `errdefer`, `errdefer |err|`

- `defer` runs on every **block** exit; `errdefer` runs "if and only if the function returned with an
  error from the block". The outcome is the **choice of keyword**, not a value.
- `return` and `try` inside a defer are compile errors, so a defer cannot change the result.
- `errdefer |err|` existed through 0.16. **Removed in 0.17.0** (#23734); migration: split the function
  and use `inner() catch |err| …` in a wrapper. Rationale: errdefer bodies should be simple cleanup;
  capture encouraged complex use; the Zig repo had two uses.
- Cancellation (0.16 `std.Io`): `Future.cancel`/`Group.cancel` make I/O return `error.Canceled`, an
  ordinary error value, so `errdefer` runs on cancellation like on any error. Panics don't unwind.

    fn createFoo(param: i32) !Foo {
        const foo = try tryToAllocateFoo();
        errdefer deallocateFoo(foo);           // only if this function returns an error
        if (param > 1337) return error.InvalidParam;
        return foo;
    }

Sources: https://ziglang.org/documentation/master/#errdefer,
https://ziglang.org/download/0.17.0/release-notes.html, https://github.com/ziglang/zig/issues/23734,
https://ziglang.org/download/0.16.0/release-notes.html.

## D: `scope(exit)`, `scope(success)`, `scope(failure)`

- Block-scoped. `scope(exit)`: normal exit or unwinding; `scope(success)`: normal exit only;
  `scope(failure)`: exception unwinding only. Reverse lexical order. No access to the return value or
  thrown object. None may `return`, so none can change the result.

    void transfer() {
        db.begin();
        scope(failure) db.rollback();
        scope(success) db.commit();
        debit(); credit();
    }

Source: https://dlang.org/spec/statement.html#scope-guard-statement

## Swift: `defer`, Task cancellation

- `defer` runs on leaving the block by any means; may not `return`, `break` or throw. No binding for
  the return value or error; idiom is a local `var` the defer reads.
- Cancellation is cooperative: `Task.isCancelled` (query); `Task.checkCancellation()` throws
  `CancellationError`. `withTaskCancellationHandler(operation:onCancel:)` runs the handler
  immediately on cancellation (possibly concurrently); it cannot change the result.

Sources: https://docs.swift.org/swift-book/documentation/the-swift-programming-language/statements/#Defer-Statement,
https://github.com/swiftlang/swift-evolution/blob/main/proposals/0304-structured-concurrency.md

## Kotlin: `try/finally`, `use`, `CancellationException`, `invokeOnCompletion`

- `finally` sees nothing; a `return` in `finally` overrides. `use` closes whether or not it threw.
- Coroutine cancellation **is an exception** (`CancellationException`); `finally`/`use` run.
- `Job.invokeOnCompletion { cause -> }` gets the outcome **as a value**: `null` on normal completion,
  `CancellationException` when cancelled, otherwise the failure. Cannot alter the result; no success
  value.

Sources: https://kotlinlang.org/docs/cancellation-and-timeouts.html,
https://kotlinlang.org/api/kotlinx.coroutines/kotlinx-coroutines-core/kotlinx.coroutines/-job/invoke-on-completion.html

## Rust: `Drop`, `thread::panicking()`, scopeguard, future drop

- `Drop::drop` receives nothing about the outcome. `std::thread::panicking()` is a **query**.
- `scopeguard`: `guard` (always), `guard_on_success`, `guard_on_unwind`; `into_inner` defuses a guard
  (the "commit" idiom).
- Async cancellation = dropping the future: no notification beyond the destructor. Errors are
  `Result` values; no scope-exit hook sees them.

Sources: https://doc.rust-lang.org/std/thread/fn.panicking.html, https://docs.rs/scopeguard/latest/scopeguard/,
https://rust-lang.github.io/async-book/part-guide/more-async-await.html

## Python: `__exit__`, `ExitStack`, asyncio `CancelledError`

- `__exit__(exc_type, exc_value, traceback)` gets the outcome **as values** (all `None` on normal
  exit); returning true suppresses the exception; can't see or replace a `return` value.
- asyncio cancellation **is an exception** (`CancelledError`, a `BaseException`), so `__exit__` sees it.

    class Txn:
        def __exit__(self, exc_type, exc, tb):
            if exc_type is None: self.commit()
            else: self.rollback()          # error or CancelledError
            return False

Sources: https://docs.python.org/3/reference/datamodel.html#object.__exit__,
https://docs.python.org/3/library/asyncio-task.html#task-cancellation

## JavaScript/TypeScript: `using`, `Symbol.dispose`, `DisposableStack`, `AbortSignal`

- `using` disposers take **no arguments**: cannot learn normal vs throw exit. The proposal's own
  example uses a flag (`tx.succeeded = true`). `finally` sees nothing. `AbortSignal` is a query.

Sources: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/using,
https://github.com/tc39/proposal-explicit-resource-management

## C#: `finally`, `using`, `CancellationToken.Register`

- `finally`/`Dispose()` see nothing; `return` in `finally` is a compile error.
  `CancellationToken.Register(callback)` runs on cancel; `IsCancellationRequested` is a query.

Source: https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/statements/exception-handling-statements

## Trio: cancel scopes

- Cancellation **is an exception** (`trio.Cancelled`). `cancel_scope.cancelled_caught` is a query
  after the block.

Source: https://trio.readthedocs.io/en/stable/reference-core.html#cancellation-and-timeouts

## Scala: ZIO and Cats Effect

- **ZIO** `onExit(cleanup: Exit[E, A] => URIO[R1, Any])`: outcome **as a value**, `Exit.Success(a)` or
  `Exit.Failure(cause)` with `Cause` = `Fail(e)` / `Die(t)` / `Interrupt(id)`. Cleanup's value is
  discarded; it can't fail with a typed error.
- **Cats Effect** `guaranteeCase(fa)(fin: Outcome[F, E, A] => F[Unit])`: `Succeeded(fa)`,
  `Errored(e)`, `Canceled()`. Can't replace the value. `onCancel(fa, fin)` runs only on cancellation.

    io.guaranteeCase {
      case Outcome.Succeeded(_) => commit
      case Outcome.Errored(e)   => rollback
      case Outcome.Canceled()   => rollback
    }

Sources: https://zio.dev/reference/core/exit/, https://typelevel.org/cats-effect/docs/typeclasses/monadcancel

## Comparison

| Construct | Normal value | Error value | Cancellation | Panic/defect | Can alter result | Scope |
|---|---|---|---|---|---|---|
| Go `defer` | yes (named results) | yes (named `err`) | no (`ctx.Err()` query) | `recover()` query | **yes** | function |
| Zig `defer`/`errdefer` | no | keyword; `\|err\|` removed 0.17 | as `error.Canceled` | no | no | block |
| D `scope(...)` | no | keyword | n/a | keyword | no | block |
| Swift `defer` | no | no | `Task.isCancelled` query | no | no | block |
| Kotlin `finally`/`use` | no | no | as exception | n/a | `return` overrides | block |
| Kotlin `invokeOnCompletion` | no | as value | as value | (exception) | no | job |
| Rust `Drop` / scopeguard | no | no | no signal | query / `OnUnwind` | no | value / block |
| Python `__exit__` | no | as value | as value | (exception) | suppress only | `with` block |
| JS `using` / `finally` | no | no | no | n/a | throw / `return` overrides | block |
| C# `finally` / `Register` | no | no | query / callback | n/a | no | block / token |
| Trio cancel scope | no | no | query after | n/a | no | block |
| ZIO `onExit` | **`Exit.Success(a)`** | **`Fail(e)`** | **`Interrupt`** | **`Die`** | no | effect |
| Cats `guaranteeCase` | `Succeeded(fa)` | `Errored(e)` | `Canceled()` | (as `Errored`) | no | effect |

### Observations

- Outcome as a value (a sum passed to cleanup): ZIO, Cats, Python `__exit__`, Kotlin
  `invokeOnCompletion`. Only ZIO and Cats carry the success value.
- Outcome by choice of construct: Zig `errdefer`, D `scope(success|failure)`, scopeguard.
- Outcome by query: Go `recover()`, Rust `thread::panicking()`, Swift `Task.isCancelled`, Trio, JS, C#.
- Among statement-level defers, only Go lets cleanup see or change the returned value.
- Zig removed `errdefer |err|` in 0.17, pointing to an outer `catch` wrapper.
- Where cancellation is an error or exception, error-path cleanup sees it for free.
- Where panics don't unwind, no cleanup runs, as in Istalang.
