---
description: main, spawn, instances, isolating calls, contexts and runtimes; read before changing how programs and instances start
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-12-25
tags: [language, spec]
---

# 17.1 Program structure

A program has at most one `live async fn main()` in its entry module. It takes nothing, or the program's arguments alone, by value and written `Array<String>`: `live async fn main(args: Array<String>)`. A host gives them as it gives a start its arguments, and `ista run` from its command line (§17.3). Running a program whole (`ista run`, a build of every start) starts its `main`, so it needs one; a build of the starts a host names (`ista build --start`, §17.3) doesn't, since a host that only starts functions by name never runs the program whole. A package may hold several programs: its manifest's `programs` (§13.2) maps each name to a `Program`, its entry module and its hosts, and the program `main` is `/pkg/main` unless the manifest maps it elsewhere. A program's name holds no `/` and doesn't end in `.ista`. A host starts only live or simple code (§9.1), as a live run, which runs in memory, never commits and ends with its process. Persistent work runs in contexts, which `main` calls through a runtime it opens (below), or which a host activates one at a time, calling ista code into them as live code would (§17.3). The host starts `main`, where the program has one, when it runs a version. When `main` returns, everything it holds is disposed (§16).

**spawn.** `spawn` is a prelude function, `ista fn spawn<R>(f: sendable ista async fn() -> R) -> Instance<R>`, that starts `f` as a new, independent workflow instance with its own snapshot, then continues immediately. Given a trailing lambda (§6.5), `spawn purchase(req)` or `spawn { … }`, it copies what the lambda captures into the new instance, which makes the call `purchase(req)`; a plain function fits too (§6.4), so `purchase` may be async or not, and `spawn(f)` starts a function value `f` itself. The new instance awaits the future `f` gives and ends with its value, its outcome, `R`, which the host can see. Its `Instance<R>` may be left unused, and holding it doesn't hold the new instance, which stays independent. It doesn't wait, so an `ista fn` may spawn too; `spawn` being ista, live and unmarked code can't (§9.1). What `f` captures is copied into the new instance, so it must be sendable (§7.4). The new instance runs until it finishes by itself, on the version it started with. Concurrency inside an instance needs no `spawn`: an async call that isn't awaited right away already runs alongside its caller.

- **What can be spawned.** Any lambda capturing only sendable values: a call of a top-level function, async or not, a method or static function, an instance of a generic one, an extern, a function a condition requires, or a value of a sendable function type, whose captures are copied with the lambda's. A captured value that isn't sendable is a compile error.
- **Effects commit with the segment.** The new instance exists once the segment that spawned it commits; a segment that is discarded spawned nothing. Each spawned instance is named after its parent and a count of the parent's spawns, `<parent>/<n>`, and is written before the parent's commit, so a segment that re-runs finds it already there and doesn't spawn it twice.
- **Options are inherited.** An instance spawned by one that runs with `crashEveryAwait` (§18) runs with it too.
- **Waiting for an instance.** `inst.result()` resolves with the instance's first end: `Ok` of its outcome when it finishes, or `Err(Error{message, code: "panic", trace})` with its panic when it panics, or was terminated after one. The outcome is copied out of the instance's last commit, so `T` must be sendable. A retry after the panic changes nothing for a wait already resolved. `Instance<T>` is sendable and compares by identity, so it may be passed to another instance; it isn't `Encodable`, so it never crosses to the host.
- **Isolating a call.** `runtime.isolate(f)` spawns `f` and waits for its `result()`, so a panic in `f` becomes an `Err` instead of freezing the caller. Its panic also terminates that instance at once, disposing what it holds (§16), so it needs no operator.

```ista fragment
from '/std/runtime' import * as runtime
live async fn main(): await runtime.run(runtime.id()) _main()
ista async fn _main():
    while true:
        const req: PurchaseRequest = await runtime.delegate purchaseRequests.receive()
        spawn purchase(req)
```

**Contexts.** Ista code runs in contexts: instances in the host's store, each named by its key. Live code reaches them through a runtime, from the `runtime` module:

- **Opening a runtime.** `Runtime.open(runtime.hostStore())`, a `live async fn`, opens a runtime over the host's store, `ista run`'s `--store` (memory without it) or a test's own, and resumes the work persisted there: every context and instance that hasn't ended runs on from its last commit. It serves their jobs too (§14), each instance's by calls into it: the earliest runtime still open serves every instance running its program, and one opened later takes them over once those before it are disposed; an instance on another version waits for a run of its own. A `Runtime` is live and disposable: disposing it stops that work, which the next open resumes, and the work runs only while the live code that opened it does. A host serves a store either this way or by activating its contexts (§17.3), never both at once.
- **Calling into a context.** `rt.call(key) f(args)`, or `rt.call(key) { … }`, runs its trailing lambda, an ista function, in the context named `key`, made with the options the live run started with (`crashEveryAwait`, §18) when the store has none by that key. A key holds no `/`, which only a spawned instance's name does (`<parent>/<n>`), so no key names one: a call with one panics. Every call starts a new invocation, alongside any already running there, and gives a `Call<R>`, a live awaitable (§19.1): awaiting it gives `Ok` of what `f` gave, or `Err(Error{message, code: "panic", trace})` once the context panics, or when it had panicked or ended already. Releasing a `Call` cancels nothing. What crosses, what its trailing lambda captures (§6.5) and the result, must be sendable (§7.4). The context commits at every `await`, as any instance does, while the live code waiting on it waits in memory; an invocation an earlier process started runs to its end once resumed, its answer reaching nobody.
- **Running in a context.** `runtime.run(key) f(args)` opens a runtime and calls `f` in the context named `key`, giving what `f` gave, or panicking with the context's panic, its message and trace. The usual `main` runs its program this way, in the context named after the live run (`runtime.id()`):

```ista
from '/std/runtime' import * as runtime
live async fn main() -> Int: await runtime.run(runtime.id()) _main()
ista async fn _main() -> Int:
    await runtime.commit()
    42
```

- **Running once in a context.** `runtime.once(key) f(args)` runs as `runtime.run` does, but its context starts `f` only the first time: a later `once` with that key, a program started again included, starts nothing and gives what the work the first one began gives. What `f` gives is kept in the context as JSON, so its type needs its codecs (§17.4). It is how a `main` begins work that outlives its process.
