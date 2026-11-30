# Brief: how peer languages let cleanup see how a scope ended (opus scout)

Why: the human wants an Istalang construct, like Go's defer/recover, that lets cleanup code see HOW
its function finished — a normal return (and its value, e.g. a Result's Err), cancellation of an
async call, a failure — without an awkward, use-case-specific compiler feature. Istalang has no
exceptions (errors are `Result` values, §12), panics freeze the instance and run no cleanup, and
async calls can be cancelled ("disposed at an await"). The project's design rule is least surprise:
prefer what comparable languages commonly do, and name the language whose behaviour is copied. You
gather the comparison the design rests on. Report facts with sources, not a recommendation.

For each language, how does scope-exit cleanup learn the outcome, and can it change the result?
Show a minimal code example each, and verify claims against official docs (cite URLs):
- Go: defer, recover(), named results modified in a defer.
- Zig: defer, errdefer (and `errdefer |err|`).
- D: scope(exit), scope(success), scope(failure).
- Swift: defer; Task cancellation (`withTaskCancellationHandler`, `Task.isCancelled`).
- Kotlin: try/finally, `use`, CancellationException in coroutines, `invokeOnCompletion { cause -> }`.
- Rust: Drop, `std::thread::panicking()`, scopeguard crate (`defer!`, `guard_on_success`,
  `guard_on_unwind`), async cancellation (drop of a future).
- Python: context managers `__exit__(exc_type, exc, tb)`, `contextlib.ExitStack`, asyncio
  CancelledError.
- JavaScript/TypeScript: explicit resource management (`using`, `Symbol.dispose`,
  `DisposableStack`, `SuppressedError`), `finally`; AbortSignal.
- C#: finally, `using`/IDisposable, CancellationToken.register.
- Trio/structured concurrency: cancel scopes, `cancel_scope.cancelled_caught`.
- Scala/ZIO or Cats Effect: `onExit(exit => ...)` with `Exit.Success/Failure/Interrupted`,
  `guaranteeCase(Outcome.Succeeded/Errored/Canceled)`, `onCancel`.
Then a table: language × {sees normal value, sees error value, sees cancellation, sees panic,
can alter result, scope (function/block)}. Note which languages model the outcome as a value
(an enum) passed to the cleanup, and which expose it through a query function.

Write the report to /Users/arash/Projects/istalang/docs/work/exit-outcomes/research-raw/report-peers.md
(front-matter: description, owner: tech-lead, status: active, last_updated: 2026-11-30, tags),
then reply with a 10-line summary.
