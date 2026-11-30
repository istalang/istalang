---
description: evidence on how a call ends in the compiler and runtime (onExit/Deferred release, disposing(), the stop path, the return epilogue, panics) for the exit-outcomes design
owner: tech-lead
status: active
applies_to: src/compiler/lowering, src/codegen, src/runtime/run, src/stdlib/lifetimes, docs/spec/16-lifetimes-and-disposal
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [exit-outcomes, lifetimes, disposal, research]
---

# How a call ends: internals evidence (main `7ce1fc668`)

Repros ran against a fresh `dist` (`/tmp/exit-outcomes/{order,cancel,panic,livepanic,durablepanic,owncall}.ista`).

## 1. `onExit` / `Deferred` release

**No compiler special case.** `src/stdlib/lifetimes/lifetimes.ista:35-40`: `Deferred` is a shared
struct holding `_run`; `onExit` builds it; `dispose` calls `_run`. `onExit`/`Deferred` appear in no
`.ts` file except a comment about marks. A cell's declared `dispose` runs through `releasedBy`
(`runtime/run/holders/disposal.ts`) → `Run.#disposal().runDispose` (`run/run.ts:161`).

**Who releases.** The checker's flow builder decides every release (`checker/rules/flow/build/`);
lowering maps a `release` operation to `code.letGo` (`lowering/flow/operations.ts:72`).

| Exit | What releases | Evidence |
|---|---|---|
| nested block end | `Scopes.inScope` emits `release` | `build/builder/scopes.ts:49-55`, `build/index.ts:175-181` |
| `break`/`continue` | `Scopes.exit`: each scope left, innermost first, then `goto` | `scopes.ts:92-111` |
| `return` | no release ops; `end({kind:'return'})` | `statements.ts:156-159` |
| `?` | builds `Err`/`none`, then `end({kind:'return'})` | `expressions/propagation.ts:15-36` |
| function tail | `functionBlock` has no scope of its own; `finished` ends with `return` | `build/index.ts:183`, `flow-builder.ts:179-182` |
| disposal at an await | stop landing | `code-writer.ts:373-377` |

**The return epilogue.** Every `return` exit goes through `exitWriters.return`
(`lowering/flow/exits.ts:46-58`) → `CodeWriter.return` (`lowering/functions/code-writer.ts:348-353`):
the value moves into the single `#result` register and jumps to `#epilogue`. `finish`
(`code-writer.ts:359-378`) writes once each: the return exit
`return {value: #result, releasing: every owning register except #result}`, and the stop exit
`letGo(every owning register + #result)`, then `stopped`. Codegen's `return`
(`codegen/instructions.ts:301-313`): `letGo(counted releasing); unshareTransient…; return v;`, and in
a frame entry first `if (frame.stopping) { letGo(…, v if counted); return STOPPED; }`.

**Order.** The value is in `#result` before any local is let go; Deferreds run inside that `letGo`,
before the JS `return`. For an async call, `Executions.resume` (`executions.ts:139-147`) then lets go
of `given` and transients, then settles the future. A Deferred cannot see the return value
(`#result` is a register, not a flow variable); it sees captured variables as they stand at release.
`order.ista`: `["tail value","cleanup","--","return value","inner cleanup","cleanup","--","cleanup","--","iter cleanup 0","nested 1","iter cleanup 1","after loop","--","cleanup sees returned 7"]`.
A `return` from a nested block releases inner and outer locals in one batch, newest first
(`Lifetimes.#collect`, `holders/lifetimes.ts:322-333`).

## 2. `worker.disposing()`, end to end

- **Binder.** `LocalBinder.useBeforeMember` (`binder/module/local-binder.ts:233-248`): a name before
  `.` naming an enclosing function that `holdsOwnCall` binds to the hidden `ownCallEntity`
  (`binder/entities/variables.ts:103-112`, owner `{kind:'OwnCall'}`). `holdsOwnCall` = the function
  awaits and isn't `main` (`binder/module/own-calls.ts:20-22`); otherwise 4016/4017 or
  `transientReads` (`own-calls.ts:29-40`). A parameter default and a sync function both gave 4016.
- **Checker.** `declareOwnCall` (`checker/constructs/closures/own-calls.ts:22-30`) declares it at each
  function's entry typed `wellKnown.call` = prelude `_Call`. Nested functions capture it like any
  variable. Only specific rule: warning 5802 `awaitInCleanup`.
- **Prelude.** `prelude.ista:754-756`: `extern shared struct _Call`,
  `extern K fn disposing<K in Persistence>(self: _Call) -> Future<Unit, K>`; `prelude.ista:568-569`
  `extern fn _disposingWins(call: _Call) -> Bool`.
- **Lowering/IR/codegen.** `declareOwnCall` (`lowering/functions/frame-variables.ts:209-226`) gives
  non-simple entries a borrowed register filled by `currentCall` (also per wait,
  `lowering/flow/waits/prelude.ts:51`); IR `currentCall {dst}` (`definition/instructions/calls.ts:44-45`);
  codegen `frame.execution` in async code, `currentExecution()` in simple code
  (`codegen/instructions.ts:323-324`).
- **Runtime per-call state** (`runtime/run/objects/execution.ts`): `frame`
  `{function, parkedAt, registers, closure, decision, execution, stopping}`, `future`, `ended`,
  `parked`, `disposing?` (lazy), `given`, `awaiting`, `transients`, `decidedDisposing`,
  `endsWithDisposal`. Snapshot keeps `disposing`, not `stopping` (`snapshot/format.ts:55-72`,
  `restore.ts:256`). Sync calls have no per-call record (plain JS functions, `codegen/entry.ts:96-107`);
  outside any execution, `Executions.asCall` gives a throwaway `Execution` (`executions.ts:158-168`).
- **Native.** `stdlib/prelude/weak-natives.ts:27-28` maps `disposing` on `_Call` to `ctx.weak.watch`,
  which tests `instanceof Execution` (`runtime/run/capabilities.ts:102-105`) to pick
  `executions.disposingOf` vs `run.disposedOf`.
- **Cost of another `_Call` method:** one prelude `extern fn`, one native keyed by
  `knownTypeKey(wellKnown.call)`, one capability member (or a run primitive like `_disposingWins`),
  any new `Execution` field plus snapshot rows if it persists. No binder/checker/lowering change.
  Async functions only, never `main` or a parameter default.

## 3. Cancellation (a call disposed at an await)

1. The future's last holder lets go → `releasedByFuture` (`disposal.ts:93-108`): the future's
   `cancels`, `callApart(waiting.disposed)`, `seams.stop(execution)`.
2. `Executions.stop` (`executions.ts:203-229`) sets `frame.stopping = true`; settles `disposing` if
   asked for (with `#disposingNow`); resumes a parked call on its `disposing()` case if decided,
   else resumes it with `STOP` → stop landing: `letGo` everything incl. `#result`, `stopped`.
3. In a cleanup case, the next `park` goes to the stop landing; a `return` takes its stopping branch.
4. `Executions.resume` marks it ended, lets go of `given`/transients, settles nothing.

`cancel.ista`: the `disposing()` case runs before the Deferreds; a computed tail value is discarded.
One writer of "ending by disposal" (`Executions.stop`); readers: codegen `park`/`return`,
`disposingOf`. Two exits: the IR stop landing and the codegen-only stopping branch of `return`.
`stopAll` (`executions.ts:231-236`, from `Run.finish`) stops calls at finish and termination.

## 4. Where returns converge

Per code entry, `CodeWriter` ("One way out", `code-writer.ts:7-11`): tail, `return`, `?` and a
mock's `rebound` move into `#result` and jump to `#epilogue`; the value is known there before
`releasing`. Each lambda/local function has its own epilogue; stopping has `#stopEpilogue`.
Exceptions: inline flows (`lowering/flow/flow-end.ts` `givenInline`) and the codegen stopping branch.
The flow IR has no single convergence block (`flow-ir.ts:244-248`).

## 5. Panics

`codegen/entry.ts:50-81` wraps entries in `try … catch (e) { unwound(e, counted); throw e; }`;
`Lifetimes.unwound` lets go only inside `disposingPastPanics` (termination). `PanicGuard.guarded`
(`run/executions/panic-guard.ts:28-44`) ends a durable instance as panicked. No cleanup ran in
`livepanic.ista`/`durablepanic.ista`. Termination does run cleanup on the last commit:
`DurableWorld.terminate` (`host/durable-world.ts:388-394`) → `disposingPastPanics(() => run.finish([]))`;
`runtime.isolate` terminates at once (child cleanups ran in `panic.ista`, seeing pre-panic state).

## 6. Spec sentences

§16 (`16-lifetimes-and-disposal/00-lifetimes-and-disposal.md`): :22 block release, :27 own future,
:48-53 disposal properties, :60 async call future row, :66 `Deferred` row, :68, :84 graceful
disposal, :97-101 cleanup rules, :103, :105 `onExit` ("runs on normal exit or disposal at an await.
A panic skips cleanup"), :107-117 the `reserveAndShip` flag example. Elsewhere: §7.1:28, §6.1:28,
§6.5 (:13 "deferred as Go's `defer`", :20, :67, :81, :84), §12 :43, :67, :69, §14:17, §15.2:16,
§15.4:33, §17.1:21, §19 prelude/modules, cheat sheet :177-179. Not found: any sentence on computing
the return value vs releasing, or on cleanup reading how a call ended.

## Byproduct: seams

1. `weak.watch` serves both `WeakRef.disposed()` and `_Call.disposing()` by `instanceof`.
2. Two stopping exits (IR stop landing; codegen-only `frame.stopping` branch in `return`).
3. Stopping state over four fields (`frame.stopping`, `#disposingNow`, `decidedDisposing`, `STOP`).
4. Releases placed in three homes (flow `release`, `CodeWriter` epilogues, `givenInline`).
5. Spec gap: §16:105 omits that termination runs cleanup (§12:69, §17.1:21).
6. `Executions.asCall` throwaway handles: any new per-call state must define its meaning there.
