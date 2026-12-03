---
description: evidence on whether a std try/catch whose async handler sees Cancelled can replace worker.disposing() (§16 graceful disposal), and what removing disposing() and the own-call rule deletes
owner: tech-lead
status: active
applies_to: src/compiler/binder, src/compiler/checker, src/compiler/lowering, src/stdlib/prelude, src/runtime/run, docs/spec/16-lifetimes-and-disposal
last_verified: 2026-12-01
last_updated: 2026-12-01
tags: [exit-outcomes, disposal, disposing, try-catch, research]
---

# Can `try`/`catch` with `Cancelled` replace `disposing()`? (main `381a379b9`)

Scratch programs (`test/zz-try{1..5}.ista`, `test/zz-durable.test.ista`) ran on the current `dist`,
then were deleted.

## Verdict

Yes. The std `try` needs no way to notice its own disposal: it is plain `.ista` over `onExit` and a
flag, so nothing uses `disposing()`, the own-call rule, `_disposingWins` or the disposing future, and
all of them go. This form passed every case below with the same observable results as a `select`
on `guard.disposing()` — live and ista code, termination, and a durable instance crashing at every
await:

    ista async fn guard(work: ista async fn() -> T, handler: ista fn(Cancelled) -> T) -> T:
      let finished = false
      const cancel = onExit(fn(): if not finished: _ = handler(Cancelled))
      const v = await work()
      finished = true
      v

Disposal stops the try call at its await (`Executions.stop` → `STOP` → stop landing → `letGo` of
every register, newest first); the stop landing runs the `Deferred` — §16's existing rule that
`onExit` "runs on normal exit or disposal at an await".

## Measured behaviour (try vs `disposing()`)

| Aspect | `worker.disposing()` today | `await try { work } catch` | Evidence |
|---|---|---|---|
| Which call | the worker's own call, at any await of its body, also from nested fns/closures | the try call: worker disposed while awaiting the try, try losing a `select`/`first`, or its future dropped; a disposal at an await outside the try never reaches the handler | zz-try1/4 |
| Order vs the work's cleanups | disposing case first, then the function's Deferreds | **the work lambda's own Deferreds first**, then the handler, then the enclosing function's: `["work cleanup","handler sees 7","worker cleanup"]` (same with a select-based guard: losers released first, §15.4:33) | zz-try1, zz-try4 |
| State the cleanup sees | the body's locals at the await | variables declared before the try, by reference (`handler sees 7`); the work lambda's locals are out of scope | zz-try1 |
| Code after the cleanup | the case body falls through (`graceful.ista` logs `pass`, stops at the next `select`) | the worker never resumes; nothing after `await try` runs; the handler's result is discarded | zz-try1/4 |
| "Disposing case wins" over a decided wait | `_disposingOverrides` | same outcome with no override: the work is stopped with `STOP`; a try already readied by a returned work still runs its handler (`["work returns 3","dropping racing","handler ran though the work returned"]`), the work's value disposed | zz-try2/3/4 |
| Same segment | resumes at once inside the disposal | the handler runs inside the stop landing's `letGo`, inside the disposal | zz-try4 |
| Cleanup can't wait | warning 5802 (a held future gets none) | a type error: a `Deferred` callback is `Fn<(), Unit>`; a sync handler type makes it hold everywhere | prelude/lifetimes |
| Loop returning on disposal | `case f.disposing(): …; return v` | the loop sits in the work; the handler does the case's work | zz-durable |
| Persistence | `Execution.disposing` persisted (snapshot `format.ts:67`, `write.ts:212`, `restore.ts:262`) | the Deferred and its flag are frame registers; `spawnCrashingEveryAwait` passes, `Ok(["disposing"])` | zz-durable.test.ista |
| Termination / instance root | a root's `disposing()` never resolves; a background call's cleanup runs at termination | the same; `outcome-after-cleanup` gives `[10,20,30]` | zz-try5 |

The one real loss: the handler runs **after** the work lambda's own cleanups. Cleanup that must run
first goes outside the work lambda, in the enclosing function.

## 1. Every use

The own-call rule exists only for `.disposing()`: `_Call` has no other public member
(`prelude.ista:754-756`).

| Use | Behaviour | Expressed by `await try {…} catch fn(e): {if e is Cancelled: …}`? |
|---|---|---|
| `prelude.ista:73,309,312,321-323,430,464,467-469,568-569,754-756` | `disposing` extern, `_Call` doc, `_disposingWins`, `_disposingOverrides`/`_overrides`/`_decidable`, `_registeredOn` keeping the newest resolver | machinery, deleted (§2) |
| `weak-side/graceful.ista` | loop select `receive`/`disposing()`; logs `flushed N`, falls through to `pass` | yes, `handled` declared before the try; no `pass` after |
| `weak-side/disposing-wins.ista`, `regressions/live-disposing-wins.ista`, `awaitables` `disposedAfterDecision` | readied by a job, disposed before running: disposing wins | yes (zz-try2), through `STOP` |
| `awaitables` `cleanupCaseWins` | a case resolved inside `onAwait` still loses | yes, through `STOP` |
| `weak-side/live-cleanup.ista` | live: cleanup inside disposal, then `deferred ran` | yes, but the work's own `onExit` runs before the handler; keep that `onExit` outside the work |
| `weak-side/weak-refs.ista` | watch from nested fn and an outliving closure; a returned call's watch never resolves | not expressible and not needed (`finished = true`); the `WeakRef` half stays |
| `weak-side/own-call-defaults.ista`, `weak-side/invalid-disposing.ista` | defaults read no call; 4016/4017 | deleted with the rule; the `WeakRef(5)` 5101 line moves |
| `values/outcome-after-cleanup.ista` | background cleanup at termination can't change the outcome | yes (zz-try5) |
| `combined/scope-teardown.ista` | worker cleanup before `defer2`/`defer1`, `return` from the loop | yes |
| `concurrency/losers-released.ista`, `waits` `loserRevertibleAtResume` | a loser's revertible retracted before the case body | same outcome; rewrite the second test with any pending future |
| `waits` `losingDisposingWatch` (`TakeOrDisposed`) | an awaitable registering `disposing()` | not expressible; mechanism test, deleted |
| `callbacks` `losersDisposed` | losing calls disposed, cleanup records it | yes |
| `functions` `widenedDisposal` | widened async fn disposed as its own call, before an earlier `onExit` | yes; "own call through widening" goes |
| `disposal` `disposingWatchedInALoop` | durable, crash every await | yes (zz-durable) |
| `lifetimes.test` `watched` | a call kept by holder/closure/`start` records `cancelled` | yes |
| `regressions/cleanup-lets-go.ista` | a value a disposing case returns is disposed before older values; an `await` there stops the call | handler value discarded inside the Deferred; `await` is a type error; the work's inner lease is let go before the handler |
| `spec-suites/purchase.test.ista:6` | a comment | unrelated |

## 2. What goes, what stays

No primitive is needed. (If a handler ever must resume the try call, a prelude-private
`_disposing<K>()` over `Executions.current` + `disposingOf`, or an awaitable's `onAwait` caller
call via `_registered(_decidedBy(…))`, avoid the user-facing method but keep the machinery.)

**Deleted with the `onExit` form:**
- Binder: `binder/module/own-calls.ts`; `local-binder.ts` own-call branch, `#ownCalls`, `#ownCallOf`;
  `entities/variables.ts` `OwnCall`, `ownCallEntity`; `local-result.ts` `ownCalls`; `bindings.ts`
  `ownCallOf`; `link/index.ts` `#refuseFunctionHead`; codes 4016, 4017 (`transientReads` stays);
  `bind.test-kit.ts`/`resolution.test.ts` cases.
- Checker: `closures/own-calls.ts` (+ test), calls in `roots.ts:42`, `nested-functions.ts:118`;
  `select.ts` `watchesOwnDisposal`; `function-scope.ts` cleanup tracking, `function-frames.ts:74-76`;
  `await.ts` 5802 branch; `diagnostics/lifetimes.ts` `weakSideTemplates` (5800–5899 block empties);
  `narrowing/paths.ts` `'OwnCall'`; `program-inputs.ts:148`; `wellKnown.disposing`.
- Lowering: `frame-variables.ts` `declareOwnCall` (`declareFilled` stays).
- Prelude: `disposing`, `_disposingWins`, `_disposingOverrides`, `_overrides`, `_decidable`'s
  disjunct; possibly `_registeredOn`'s no-prune rule (unverified).
- Natives: `weak-natives.ts` `disposing`, `run-natives.ts` `_disposingWins`, `disposingWins` run
  primitive, `capabilities.ts` `watch`'s `instanceof Execution` branch.
- Runtime: `Execution.disposing`, `decidedDisposing`; `Executions` `#disposingNow`, `disposingWins`,
  `disposingOf`, `unpark`'s capture; `stop`'s `apart` block (stopping state four fields → two).
- Snapshot: `format.ts:67`, `write.ts:212`, `restore.ts:262-263` (no released instances).
- Docs: `arch/runtime.md:48,66-67,91,131`, `arch/definition.md:244`,
  `reuse/modules-and-names.md:71,84,89`, binder/checker diagrams.
- Tests: the two invalid/defaults corpus files, `losingDisposingWatch`; the rest rewritten per §1.

**Stays:** `_Call`, `wellKnown.call`, `currentCall` IR/codegen/validation, `entry-roles.ts`,
`_wait`, `_awaiting`, `_waitEnded`, `_stayRunning`, `_unpark`, `_Decides.Case.call`,
`Executions.stop`/`stopAll`/`STOP`/`frame.stopping`, `park`/`return` stopping branches,
`onExit`/`Deferred`, `asCall`.

## 3. Spec sentences that change

- §16 :50 graceful cleanup "after receiving the signal" → the try handler seeing `Cancelled`.
- §16 :60 async-call future row → stops the call where it waits, releasing its variables (its
  `onExit` cleanups and a pending `try`'s handler run).
- §16 :84-101 "Graceful disposal" rewritten around `try`/`catch`; "case wins" becomes emergent;
  "next await aborts" and "Lexical" dropped; "can't wait" becomes a type rule; "Calls nothing can
  dispose" reworded.
- §16 :105 unchanged (its omission of termination now also covers `try`).
- §15.4 :33 delete the own-`disposing()` sentence. §15.2 :16 drop `worker.disposing()`.
- §6.1 :66 delete "and the function's own call (§16) isn't its to read".
- §12 :13 "There is no `try`/`catch`." changes. Cheat sheet :179 replaced.
- Spelling: design.md writes `Canceled`; spec prose uses "cancelled", `onCancel`.
