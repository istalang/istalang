---
description: Raw test-coverage map of spec chapters 14-19 (persistence, concurrency, lifetimes, programs and host, testing, std library), per feature, with gaps and risky untested combinations
status: active
last_updated: 2026-12-15
---

# Coverage map: spec chapters 14-19

Method: read every section of `docs/spec/14..19`, then grep the test tree (`src/**/*.test.ts`,
`test/**`, every `*.test.ista`, `test/corpus/**` headers `# outcome:` / `# panic:` / `# error:`,
`test/golden/scenarios/*.json`, `test/regressions`, `test/golden/amended`). No tests were run.
"not found" means searched (keywords, codes, spec headings) and nothing asserted it.

## Legend

- **Level**: `chk-` checker reject with code, `chk+` checker accept, `run` compile+run with asserted
  outcome (corpus `# outcome:` program, regressions, `.test.ista` suite), `host` host scenario / host
  API test (deploy, wake, restart, retry, terminate, inspect, store read-back), `cli` CLI e2e,
  `prop` property-based (fast-check), `sweep` whole-corpus check.
- **Gap**: `none` / `thin` (happy path only, single case, or only via spec example / incidental) /
  `missing`.
- Paths: `c/` = `test/corpus/`, `s/` = `test/suites/`, `std/` = `src/stdlib/`, `sc/` =
  `test/golden/scenarios/`, `rg/` = `test/regressions/`, `am/` = `test/golden/amended/`,
  `rt/` = `src/runtime/`.

## Cross-cutting infrastructure that gives incidental coverage

- **crash-every-await sweep** (`test/sweep/checks/crash-every-await.ts`): every golden program
  subject re-runs each ista segment after reading the instance back from its snapshot into a
  shuffled second build, with holder-count audits. This is the only broad snapshot round-trip.
  It only exercises values that are live at an `await` inside ista code. Corpus programs with an
  `await` inside ista code, by folder: concurrency 13, holders 12, weak-side 8, values 7,
  contexts 6, awaitables 5, combined 5, arguments 3, run 3, trait-objects 3, closures 2,
  callbacks 2, lifetimes 2, unions 2, packs/variants/trailing-lambdas 1 each, and **0** for
  generics (20 programs), collections (27), patterns (11), computed (11), anonymous-structs (8),
  boundary (4), numbers, operators, text. So snapshot × those value kinds is mostly untested.
- **real-time sweep** (`test/sweep/checks/real-time.ts`): each program run as `ista run` runs it.
- **Spec examples**: only one ch14-19 example is a golden program
  (`17.1 Program structure #2`, outcome 42). Several ch14-19 examples are listed in
  `src/compiler/checker/check.test.ts` `uncheckedExamples` as NOT checking clean (unresolved names
  4000, 5103...): 14 #1, 15.3 #1, 16 #1/#2/#4/#5, 17.1 #1, 17.2 #1, 18 #1. Spec examples are
  thin evidence for these chapters. §18's suite runs against §20.1 (`test/spec-suites/purchase.test.ista`
  via `src/cli/commands/test.test.ts` "runs spec §18...").
- **Value-on-disk property** (`src/definition/values/on-disk.test.ts`, `prop`): Definition constant
  values only, not runtime heap objects (frames, closures, slots, resolvers, futures).
- **Lifetimes soups** (`test/lifetimes-soups.sweep.test.ts`, `prop`): random soups of writes,
  closures, async calls, inboxes, awaitables: accepted ones pass ownership verification and run;
  `test/cyclic-programs/index.ts` (42 cases) must be rejected as a cycle (any cycle code).

---

## 14. Persistence (`14-persistence/00-persistence.md`)

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 14.1 | `await` only inside `async fn` (5022) | c/concurrency/invalid-select.ista, c/closures/invalid-closures.ista, check.test.ts | chk- | none |
| 14.2 | Await waits in its code's kind; live code waits in memory, never commits | rt/host/contexts.test.ts "commits to the store while the live run waits in memory"; await.test.ts "waits in its Mode"; 5608 kinds.test.ts | host, chk- | thin |
| 14.3 | Every `await` in ista code commits, even on a resolved future | c/concurrency/scheduling.ista, c/run/commit.ista, sweep crash-every-await | run, sweep | none |
| 14.4 | Async callee's first await doesn't end a segment; caller's next await commits both | not found as a dedicated test (only eager-panic: c/holders/live-eager-panic.ista, instance-ends.test.ts "before its first await ends its instance") | run | missing |
| 14.5 | `await runtime.commit()` commits without waiting | c/run/commit.ista, c/combined/persistence.ista, many suites | run | none |
| 14.6 | Frames are data: await at any depth persisted and resumed | c/run/delays.ista (2 depths), sc/restart.json (restart then wake), contexts.test.ts "stopped mid-invocation, resumes at the next open", run.test.ts "resumes a context killed while it waits" | run, host, cli | thin (depth 2 only; no deep-chain restart) |
| 14.7 | Call nesting >= 1000 within a segment | c/run/recursion.ista (500500) | run | none |
| 14.8 | Deeper nesting panics with exact message | am/recursion-limit.ista, c/contexts/constant-reads-itself.ista | run | none |
| 14.9 | Atomic segment: crash or panic discards the segment | sc/spawn-panic, sc/retry, rt/host/instances/commits.test.ts "a panicked segment lets out its end alone: no spawn, no log record", sweep crash-every-await | host, sweep | none |
| 14.10 | Disposal points only at `await` (disposing a running execution stops at an await) | c/weak-side/graceful.ista, disposal-wins.ista, lifetimes.ista ("stopped at the await") | run | thin (no test of disposing a call that is mid-segment, i.e. self-release then runs on) |
| 14.11 | Determinism: `now()` = segment start in ista; same on re-run | sc/retry (retry uses first start time); c/concurrency/timer-order.ista (live reads clock) | host | thin (no test that two `now()` in one ista segment agree while the clock advances, nor crash-rerun sees same now) |
| 14.12 | Determinism: `random` re-run draws same | std/random/random.test.ista "a segment that runs again draws the same values"; rt/program.test.ts | run | none |
| 14.13 | Reachability: unreachable shared structs / closure envs vanish from snapshot | count-audit inside crash-every-await sweep only | sweep | missing (no assertion on snapshot contents / size) |
| 14.14 | Disposable disposed at last holder release, not at snapshot | c/holders/*, "Deterministic" in §16 | run | none |
| 14.15 | Sharing survives a commit (COW after resume as before) | rt/host/instances/snapshot/sharing.test.ts (2 tests), c/values/references-await.ista | host | thin (one shape: shared node; not maps, closures' envs, nested arrays) |
| 14.16 | Persisted values nest <= 256; deeper panics at commit, instance stays at last commit | c/values/panic-too-deep.ista; rt/host/boundary/starts.test.ts | run | thin (only via a held local; not "as the outcome", not "instance stays at last commit" asserted) |
| 14.17 | Extern effects aren't transactional; re-run calls them again | sc/crash-every-await (host calls), sc/retry | host | thin |
| 14.18 | Slot operations exactly-once across re-runs | s/callbacks "...with every segment re-run", s/disposal "...with every segment re-run", std/testing/re-runs.test.ista helper used by std suites | run | none |
| 14.19 | `runtime.delegate`: job queued at commit; discarded segment queues none | std/runtime/delegate.test.ts "runs the job once after the commit", "runs it once when the context crashes at every await", "none withdrawn or discarded" | host | none |
| 14.20 | delegate: runs again after restart until result commits (at-least-once) | delegate.test.ts "runs a job again at the next open when its result never committed", "runs a job delegated after a restart once" | host | none |
| 14.21 | delegate: letting go of future withdraws; running job cancelled; select loser stops | delegate.test.ts "never runs a job whose future was dropped or lost a select", "cancels a running job when its future loses an await select", "cancels the jobs a runtime runs when it is disposed" | host | none |
| 14.22 | delegate: R needs codecs; job must be sendable (5644/5101) | delegate.test.ts "refuses a job that is not sendable, or a result without codecs" | chk- | none |
| 14.23 | delegate: a job that panics panics the live code serving it, rerun later | run.test.ts "reports a spawned instance that panics while the runtime serves its jobs"; job-serving.test.ts | cli, host | thin |
| 14.24 | Versioning: definition snapshotted per instance, runs its version for life | deploy.test.ts (written once / read once), contexts.test.ts "answers a call from another program with an Err", run.test.ts store resume "each on the program it started with" | host | thin (no test with two versions of one program both live: old instance keeps running old code while new main starts) |
| 14.25 | Nothing memory-referring is sendable; sendable fn goes only to same program | 5644/5101 tests (c/concurrency/invalid-sendable.ista, invalid-spawn.ista) | chk- | none |
| 14.26 | "Runtime may skip a no-op write" | n/a (unobservable) | - | n/a |

Risky untested combinations (ch14):
- Snapshot read-back × value kinds with zero mid-segment coverage: generic instantiations
  (dictionary/witness tables in frames), Map with non-string keys, anonymous structs, variants with
  rest fields, unions/literal unions, Json, Decimal/Regex/Time/Zone/DateTime values, Ranges, trait
  objects (only 3 programs), function values of every closure kind (`inert fn`, sendable lambdas,
  partially applied function values), transient cells. A property "commit+read-back then continue ==
  continue" over generated values of each kind is absent.
- Snapshot × references (`&` lends held across an await): only c/values/references-await.ista.
- Snapshot × Shared/COW for Map and nested Array after resume (only one sharing shape tested).
- Determinism × crash-every-await × `now()`: no test that a re-run segment sees the same `now()`.
- Persisted-depth limit × outcome / × spawned-instance argument copy / × delegate result JSON.
- delegate × generics (generic R codecs), delegate × `select` with timers inside crash-every-await.
- Async-callee "first await doesn't commit" × panic in the second segment (what gets rolled back).
- Versioning: two deployed versions at once; context call from a different version (only Err asserted).

## 15.1 Slots (`15-concurrency/01-slots.md`)

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 15.1.1 | `Slot.create<T>()` empty; put/take/read semantics | c/concurrency/slots.ista, c/combined/slot-queue-order.ista | run | none |
| 15.1.2 | One queue for all ops, longest waiter first; competing takes atomic | c/combined/slot-queue-order.ista, s/waits | run | none |
| 15.1.3 | Serving: reads before first take see value; take empties; next waiting put refills | c/concurrency/slots.ista, read-beats-take.ista | run | none |
| 15.1.4 | Completes at once when it can, inside the caller's segment | c/concurrency/slots.ista | run | none |
| 15.1.5 | Awaiting a resolved op still commits; runs after earlier-readied executions | c/concurrency/scheduling.ista | run | none |
| 15.1.6 | Runtime wakes waiters of a persisted, suspended instance | sc/timer.json (wake), instance-ends.test.ts "wakes the waiting parent on a fresh runtime" | host | thin (no slot-specific host wake; a slot is filled only inside one instance) |
| 15.1.7 | Slot persisted with the instance (queue, waiting ops) across restart | sweep crash-every-await over slot programs | sweep | thin (no restart-with-queued-puts/reads host test) |
| 15.1.8 | Slot is a non-sendable handle | prelude declares `extern shared struct`; c/concurrency/invalid-spawn.ista (inbox captured) | chk- | thin (no Slot-specific negative) |
| 15.1.9 | Waiting put's value held by its put alone | s/waits "a waiting put's value is held by its put alone" | run | none |

## 15.2 Futures and resolvers (`15-concurrency/02-futures-and-resolvers.md`)

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 15.2.1 | Future is read-only, resolves once, stays resolved, awaited many times | c/concurrency/futures.ista | run | none |
| 15.2.2 | Producers: user put, runtime (async return, timers, disposal), host (live future) | futures.ista, timer-order.ista, death-signal.ista, sc/host-future, host-resolvers.test.ts | run, host | none |
| 15.2.3 | `onAwait` with a resolver per case; user awaitables | s/awaitables (all), await.test.ts (chk-/chk+), c/awaitables/* | run, chk | none |
| 15.2.4 | Several futures register one resolver; first decides; later does nothing | c/awaitables/several-futures.ista, registration-order.ista | run | none |
| 15.2.5 | Resolved-before-wait tie-break: first case, lowest Resolver.at position, earliest registered | s/waits "futures.first takes nothing from a later future once an earlier one had resolved", c/concurrency/futures.ista (lowest position), registration-order.ista | run | none |
| 15.2.6 | Resolving together: order of the event (reads in queue order, timers in set order, disposal watches) | s/waits "slot reads served together...", "timers due at one instant...", "cases waiting on one disposal watch..." | run | none |
| 15.2.7 | Unregistered wait resolver let go of unresolved panics | s/awaitables "a wait's resolver let go of unresolved, never registered, panics", rg/dropped-after-decision.ista | run | none |
| 15.2.8 | Awaitable keeps work alive by registering its resolver (or Resolver.at) | c/awaitables/cold-call-registered.ista, cold-positions.ista | run | none |
| 15.2.9 | `Resolver.at(done, pos)` semantics; cancelled once done decided | s/awaitables "a Resolver.at made for a resolver no longer pending is cancelled at once" | run | none |
| 15.2.10 | Callbacks `Resolver.of`: run after the resolver's code waits; own segment in persistent instance | s/callbacks (9 tests incl. "across commits", "with every segment re-run") | run | none |
| 15.2.11 | Callback-composed awaitable may lose a select to a later case (not safe to lose) | not found as a dedicated test | - | missing |
| 15.2.12 | `onCancel` runs once, cases listed in spec (other case decided, waiter moved on, Resolver.at decided, let go of, future disposed), right after waiter; at once if already cancelled; never once decided | s/awaitables "onCancel runs once another case decides", "an onCancel runs at once when given to a resolver cancelled already", c/awaitables/on-cancel-after-resolve.ista, c/callbacks/future-disposed.ista, one-future-disposed.ista, rg/cancel-order.ista | run | none |
| 15.2.13 | Resolver committed with the waiting frame; discarded segment decided nothing | s/callbacks "...with every segment re-run" | run | thin |
| 15.2.14 | Live-code resolvers live in memory | host-resolvers.test.ts | host | none |
| 15.2.15 | "Resolving a future costs what waits on that future" (perf) | not found | - | missing (no perf/complexity test) |

## 15.3 Inboxes (`15-concurrency/03-inboxes.md`)

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 15.3.1 | `Inbox.create`, send/receive FIFO | c/concurrency/inbox.ista, std/inbox/inbox.test.ista | run | none |
| 15.3.2 | `pending()` oldest first, no receive; excludes retracted | std/inbox "inbox › pending" (2 tests) | run | none |
| 15.3.3 | Commit order across segments; program order within one | c/concurrency/inbox.ista | run | none |
| 15.3.4 | Each message to one receiver, longest waiter first | inbox.ista, std/inbox "receivers" | run | none |
| 15.3.5 | Unbounded, `send` never waits, returns Unit | inbox.ista | run | thin |
| 15.3.6 | Receive is a take: losing a select consumes nothing | c/holders/select-losers.ista, std/inbox "each get the next message once awaited again after losing a select" | run | none |
| 15.3.7 | Durable messages live until received or inbox disposed | c/weak-side/holder-keeps-nothing.ista (unread deleted) | run | none |
| 15.3.8 | Revertible: retracted when holder released while unread; holder doesn't keep inbox | c/weak-side/retraction.ista, holder-keeps-nothing.ista, std/inbox "leaves out a retracted message", "retracting a queued message keeps the others in order" | run | none |
| 15.3.9 | Received revertible is final | c/weak-side/retraction.ista (`b`) | run | none |
| 15.3.10 | Revertible holder must be kept (5025) | c/weak-side/invalid-revertible.ista | chk- | none |
| 15.3.11 | `Revertible.holding(sent)` over a host's disposable revertible send | rt/host/boundary/host-resources.test.ts "is retracted by its host once the Revertible holding it is released"; run-host.test.ts "runs spec §20.3" | host, cli | thin |
| 15.3.12 | Slot/inbox disposed with last holder together with values | c/holders/slot-round.ista, c/combined/holders-through-containers.ista | run | none |
| 15.3.13 | Death signal: WeakRef + `disposed()` | c/weak-side/death-signal.ista, s/disposal | run | none |
| 15.3.14 | Order: dispose, delete unread, then resolve `disposed()`; racer never gets message after signal | holder-keeps-nothing.ista (signal after) | run | thin (the "never a message after the signal" race not asserted) |
| 15.3.15 | Every watcher notified (many `disposed()` futures) | s/waits "cases waiting on one disposal watch" (several cases, one wait) | run | thin (several executions each watching: not found) |
| 15.3.16 | `disposed()` on WeakRef of future / slot / revertible holder | slot: c/holders/slot-round.ista; future: s/functions (WeakRef(future)); holder: not found | run | thin |
| 15.3.17 | Host-provided queues: watching resolves only if host disposes | not found | - | missing |
| 15.3.18 | Weak refs not sendable (5101) | c/weak-side/invalid-revertible.ista | chk- | none |

## 15.4 select (`15-concurrency/04-select.md`)

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 15.4.1 | `await select` is an expression; winning body's value | c/concurrency/select.ista | run | none |
| 15.4.2 | Cases are awaitables (receive, async call, delay, future var, custom onAwait) | select.ista, s/awaitables "an awaitable races in a select" | run | none |
| 15.4.3 | Case not an awaitable (5600) | c/concurrency/invalid-select.ista | chk- | none |
| 15.4.4 | `as name` binding | select.ista | run | none |
| 15.4.5 | Sequential evaluation; a case expression containing `await` suspends before later cases are evaluated | not found (no `case <expr with await>` anywhere in tests) | - | missing |
| 15.4.6 | First to resolve wins; resolved-before: first case; same event: event order regardless of case place | s/waits "futures.first in a select loses to a later case whose future settles ahead...", c/concurrency/select.ista | run | none |
| 15.4.7 | Resolver.of-deciding case may lose to a later-arriving case | not found | - | missing |
| 15.4.8 | Each case holds what its expression creates | c/holders/select-losers.ista, c/holders/exits.ista | run | none |
| 15.4.9 | Losers cancelled before anything runs; holdings released when waiter resumes before winner body | rg/cancel-order.ista, rg/select-late-loser.ista, am/select-loser-release.ista, s/waits "a losing case's revertible message is retracted when the winner resumes" | run | none |
| 15.4.10 | Losing take: value arriving right after winner stays in slot | s/waits "a select's losing slot keeps a value put right after the winner's", c/concurrency/read-beats-take.ista | run | none |
| 15.4.11 | Losing async call aborted; losing revertible retracted | c/concurrency/losers-released.ista, c/holders/exits.ista | run | none |
| 15.4.12 | Future from an outer variable survives losing, slot op passed over until awaited again | s/waits "a slot operation a losing case awaited is passed over...", "a widened take a select lost on...", c/holders/select-losers.ista | run | none |
| 15.4.13 | Winner's holdings move to enclosing block | rg/decided-wait-holding.ista | run | thin |
| 15.4.14 | Case bodies agree on one type (5005) | c/concurrency/invalid-select.ista, select.ista | chk-, run | none |
| 15.4.15 | Case without `as` discards; must-use value needs `as` (5025) | invalid-select.ista | chk- | none |
| 15.4.16 | Future reuse across loop iterations (deadline once) | select.ista ("races again on every pass"), select-losers.ista | run | none |
| 15.4.17 | Non-blocking select needs `else` (5601); awaited select has no else (5602) | invalid-select.ista | chk- | none |
| 15.4.18 | Non-blocking select in a non-async fn; leaves unresolved slot op in queue | s/waits `peek` (ista fn), "a select that does not wait leaves a held take in its slot queue", std/inbox "polled in a non-blocking select keep their place" | run | none |
| 15.4.19 | Non-blocking select with only `else` | s/functions "a select with only an else runs its else body" | run | none |
| 15.4.20 | `return` / `break` from a case body | select.ista ("a case body may leave its function"), c/holders/exits.ista | run | thin (break out of enclosing loop from a case: spec example only) |

Risky untested combinations (ch15):
- select × case expression containing `await` (sequential evaluation, suspension between cases,
  then losers of cases evaluated before the suspension) — wholly untested.
- select × panic inside a case expression or case body (what happens to already-evaluated cases'
  holdings; whether losers' disposals run before the panic freezes the instance).
- select × `try`/`catch` (a disposed call blocked in a select inside `try`): only plain awaits tested.
- select inside a `Resolver.of` callback / inside `onAwait` of a custom awaitable: one test
  (s/awaitables "may run a select of its own in onAwait").
- select × generics (case types decided by a type parameter; a generic awaitable `Mode`).
- select × crash-every-await with a winner decided by a timer and a losing revertible (re-run must
  retract once).
- Inbox × host restart with queued revertible + durable messages; inbox order after read-back.
- Resolver.of callback panics (who panics, and is the callback's segment discarded).
- `futures.first` with duplicated futures in the list / same future in two cases.

## 16. Lifetimes and disposal (`16-lifetimes-and-disposal/00-lifetimes-and-disposal.md`)

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 16.1 | Disposable only for shared struct / extern type; plain struct dispose is error (5700) | c/holders/invalid-dispose.ista | chk- | none |
| 16.2 | `dispose` signature: one param, returns unit, not async (5701); getter (5712) | invalid-dispose.ista, getters.test.ts | chk- | thin (async `dispose` specifically: not found) |
| 16.3 | `dispose` found beside its type (5703) | invalid-dispose.ista | chk- | none |
| 16.4 | `self` can't escape `dispose` (5702); passing to extern / @Keeps ok | invalid-dispose.ista, disposal.test.ts "may be the receiver of an extern method" | chk- , chk+ | thin (capture in lambda, copy into var each: one case each?) |
| 16.5 | Code never calls `dispose` / names it except as mock target | c/testing/helpers.test.ista (5952 contexts), mocks.test.ts dispose mocks | chk-, run | thin (no negative "calling dispose directly" outside tests found) |
| 16.6 | Every heap value counted; write in place only with one holder, copies otherwise | rt/run/copy-guarantee.test.ts, rt/run/holders/lifetimes/*.test.ts, c/values/copies.ista, nested-copies.ista | run | none |
| 16.7 | Constants pinned: `let p = ORIGIN; p.x = 1` copies | c/holders/pinned-constant.ista | run | none |
| 16.8 | JSON an instance wrote a value as is held for good | not found as such | - | missing |
| 16.9 | Holders: variables, fields, elements, captures, slot values | c/holders/born-held.ista, removed-disposables.ista, function-holdings.ista, slot-round.ista | run | none |
| 16.10 | Block end releases; disposed when last holder gone | c/holders/lifetimes.ista, block-tail.ista, hold-scopes.ista | run | none |
| 16.11 | Inert variable released at last use; disposable-reaching held to block end | c/holders/lease-to-block-end.ista, lowering last-use tests | run | none |
| 16.12 | Move at last use (same/enclosing block var, result, own next value, `mut` param assigned back) | src/compiler/lowering/flow/last-use*.test.ts | unit | thin (runtime-observable variants not found) |
| 16.13 | Temporaries released at statement end; header temporaries before the body | c/holders/bindings.ista, function-holdings.ista, s/holders | run | none |
| 16.14 | Pending take/read/put holds its slot; queue holds nothing | c/holders/slot-round.ista (indirect) | run | thin |
| 16.15 | Async execution held via its future; running call releasing its own future runs on, stopped at next await | not found as a dedicated test | - | missing |
| 16.16 | Transient cells held by outermost call; future where a transient may reach is error | src/compiler/proposal-13-transients*.test.ts ("refuses a cycle a recursion closes behind the value a transient holds"), c/closures/transients.ista | chk-, run | thin |
| 16.17 | Resolver holdings (case resolvers from the wait down; callbacks from futures up; callback doesn't keep its future) | s/callbacks, c/callbacks/*, c/awaitables/* | run | none |
| 16.18 | Cold awaitable mapping a self-started future via Resolver.of lets it go and panics as dropped | rg/dropped-after-decision.ista (close) | run | thin |
| 16.19 | Readied callback holds its values until it runs; ended instance runs none, lets go | sc/callback-holdings, rg/run-end-disposal.ista | host, run | none |
| 16.20 | WeakRef / disposed() hold nothing | c/weak-side/live-weak-refs.ista, weak-refs.ista, slot-round.ista | run | none |
| 16.21 | Must-use: future, @MustUse, disposable, union with must-use member, nested holders (5025) | c/holders/invalid-held.ista, c/unions/invalid-uses.ista, explicit-ownership.test.ts, patterns.test.ts | chk- | none |
| 16.22 | `_ = e` discards; discarding a disposable (incl. variant payload, optional future, T: Disposable) is error | invalid-held.ista, explicit-ownership.test.ts | chk- | thin (optional future, variant payload individually: not all found) |
| 16.23 | Shape-named field counts as stored | not found | - | missing |
| 16.24 | Wildcards in destructuring (`..._`) follow the rule; param/loop/testing patterns may ignore | invalid-held.ista ("explicit discard ... in a destructuring") | chk- | thin (`..._` and loop/param pattern allowance not found) |
| 16.25 | Opaque discards (closures, unconstrained T, Holder) release at runtime | std/lifetimes "discarding an opaque last owner cancels its captured future" | run | thin |
| 16.26 | `drop x` rules: what can't be dropped (5705), use after drop (5704), non-variable (5713) | c/holders/invalid-drop.ista, dropped.test.ts, explicit-ownership.test.ts, proposal-25b-parameter-words.test.ts, proposal-13-transients-refusals.test.ts | chk- | none |
| 16.27 | `drop` at runtime disposes at once | c/holders/lifetimes.ista ("dropped"), s/holders | run | none |
| 16.28 | Disposal deterministic, synchronous | c/holders/* | run | none |
| 16.29 | Ordered: reverse creation order; holder before what it holds; dispose never sees disposed value | c/holders/dispose.ista, dispose-body-locals.ista, dispose-not-preempted.ista, deref-in-round.ista, s/disposal "the current round finishes before..." | run | none |
| 16.30 | Atomic: disposal effects commit with segment; a crash-discarded disposal cancels nothing | sweep crash-every-await (logs once); s/disposal re-run tests | sweep, run | thin (host-visible onCancel not re-fired on crash: not found) |
| 16.31 | Within one instance: disposables not sendable | 5644/5101 in invalid-sendable / invalid-spawn / invalid-revertible | chk- | none |
| 16.32 | Cycle rule: write closing cycle (5720) | c/holders/invalid-cycle.ista, invalid-resolver-cycle.ista, invalid-holder-cycles.ista, c/lifetimes/invalid-writes.ista, invalid-after-await.ista, lifetimes.test.ts | chk- | none |
| 16.33 | Cycle via call (5721) | c/lifetimes/invalid-callbacks.ista, invalid-holder-cycles.ista, invalid-own-resolver.ista | chk- | none |
| 16.34 | Cycle via escaping closure (5722) | lifetimes.test.ts "15:closure" | chk- | thin (one test) |
| 16.35 | Cycle via witness (5723), instance (5724), separation (5725) | witnesses.test.ts only asserts "some finding" (`not.toEqual([])`), commute.test.ts asserts counts; no test asserts these codes | chk- | thin (codes never asserted) |
| 16.36 | Accepted non-cycles: WeakRef parent pointers, inert cycles, inert listener capturing its handle | c/lifetimes/channels.ista, structures.ista, fanout.ista, lifetimes-soups | chk+, run, prop | none |
| 16.37 | Disposing table: async call future (stop, onExit, try handler gets Cancelled) | c/weak-side/graceful.ista, live-cleanup.ista, c/combined/scope-teardown.ista | run | none |
| 16.38 | Disposing a job's future withdraws the job | delegate.test.ts | host | none |
| 16.39 | Disposing a pending take/read/timer drops/cancels | s/waits "a losing cold take held only by its resolver leaves the slot's value", timers via select losers | run | thin (timer cancellation observed only indirectly) |
| 16.40 | Disposing a host live future: onCancel tells host once; later resolve no-op | host-resolvers.test.ts "tells the host once when its future is disposed unresolved" | host | none |
| 16.41 | Disposing Slot/Inbox kills values in it | slot-round.ista, holder-keeps-nothing.ista | run | none |
| 16.42 | Disposing Revertible retracts; Deferred calls fn | retraction.ista, defer.ista | run | none |
| 16.43 | `disposed()` resolves after every disposal kind | death-signal, slot-round; not for timer/job/live-future/Deferred | run | thin |
| 16.44 | Resolver one-shot: second resolve panics; tryResolve | s/awaitables "a resolver resolved twice panics", "tryResolve says whether it took the value", host-resolvers.test.ts | run, host | none |
| 16.45 | Dropped resolver panics the wait "naming who dropped it" | host-resolvers.test.ts "panics its run, naming the extern" | host | thin (user-code naming not asserted) |
| 16.46 | WeakRef: deref none after release; one weak ref per value (==) also after disposal; disposed() already-resolved if passed | weak-refs.ista, live-weak-refs.ista, s/disposal "a disposed() watch awaited again..." | run | thin (== after disposal not asserted) |
| 16.47 | Disposing early via `Shared` set to none | c/holders/lifetimes.ista ("unsubscribed"), c/lifetimes/fanout.ista | run | none |
| 16.48 | Copy out of Shared keeps it alive | c/holders/function-holdings.ista ("A copy out of a Shared survives") | run | none |
| 16.49 | Graceful disposal via `try`: handler gets Cancelled; runs in round after | graceful.ista, rg/cleanup-lets-go.ista | run | none |
| 16.50 | Disposal wins over a decided wait | c/weak-side/disposal-wins.ista, rg/live-disposal-wins.ista, s/awaitables | run | none |
| 16.51 | Cleanup handler can't await | std/_attempts/_attempts.test.ts "refuses a handler that awaits" | chk- | none |
| 16.52 | Root call / returned calls never disposed; spawned instance's awaited call disposed only on terminate | instance-ends.test.ts "disposes the call its outcome awaits as it is terminated", "disposes its root..." | host | none |
| 16.53 | Instance finishing disposes a disposable outcome | instance-ends.test.ts | host | none |
| 16.54 | Generic `try` fits no row; generic cleanup with onExit + flag | c/weak-side/generic-cleanup.ista | run | thin (the negative "try over T fits no row" diagnostic not located) |
| 16.55 | `holder()`, `hold e()`, `hold start {}`; mark inferred; reverse order on release | std/lifetimes/lifetimes.test.ista (5 tests), c/holders/hold-scopes.ista, process-all.ista | run | none |
| 16.56 | Holder self-cycle errors | c/holders/invalid-holder-cycles.ista | chk- | none |
| 16.57 | `onExit` returns Deferred; must be kept (5025); reads captured var at cleanup time | c/holders/defer.ista, invalid-defer.ista | run, chk- | none |
| 16.58 | onExit callback must give Unit and can't await | not found as negative | - | missing |
| 16.59 | Panic skips cleanup | c/holders/live-eager-panic.ista | run | thin (ista instance panic skipping onExit then terminate running it: partly terminate scenario) |
| 16.60 | processAll example | c/holders/process-all.ista | run | none |
| 16.61 | No escape rule: futures/slots/inboxes may be returned/stored | c/combined/holders-through-containers.ista, c/lifetimes/channels.ista | run | none |

Risky untested combinations (ch16):
- Lifetimes × generics: disposal order and must-use for `T` instantiated to a disposable at run time
  (c/generics/invalid-disposal-expansion.ista is a checker test only; no runtime test that a generic
  container of disposables disposes in reverse order and once).
- Disposal × snapshot: a disposable held only across a commit then released in the next segment,
  under crash-every-await, for each disposable kind (Deferred, Revertible, host type, job future).
  s/disposal has 2 re-run tests only.
- Disposal × panic: panic inside `dispose` (only context-constants.test.ts and host-resources.test.ts
  "even after another disposal panics"); panic inside a `try` handler during disposal; panic inside
  an `onCancel` in ista code (host case only).
- Disposal × trait objects / closures with unknown captures released by `_ =` at runtime (one test).
- Disposal × map key holding a disposable (WeakMap only), × Map value overwrite under COW sharing.
- drop × loops × async (drop then await then reassign in the next pass).
- Cycle codes 5723/5724/5725 never asserted by code; a regression swapping kinds goes unseen.
- Transient cells × async calls disposed mid-way (cell release when the last nested call ends).

## 17.1 Program structure (`17-programs-and-the-host/01-program-structure.md`)

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 17.1.1 | Exactly one `live async fn main()` in entry | src/cli/commands/run.test.ts ("declares no 'live async fn main()'") | cli | thin (wrong signature, e.g. params or not live, not found) |
| 17.1.2 | Manifest `programs` maps names; default `/pkg/main` | src/cli/commands/programs.test.ts | cli | none |
| 17.1.3 | Program name has no `/`, not `.ista` | packages/manifest tests (toolchain checks) | unit | thin |
| 17.1.4 | Host starts only live/simple code | rt/run/executions/executions.test.ts "a live run refuses to start ista code", sc/start-by-key | host | none |
| 17.1.5 | `main` returning disposes what it holds | rg/run-end-disposal.ista, contexts.test.ts | run, host | none |
| 17.1.6 | `spawn` forms: top-level, method, generic instance, sendable value, short form, `spawn(f)` | c/concurrency/spawn.ista, spawn-outcomes.ista, s/instances, c/packs/spawns.ista, c/arguments/spawns.ista | run | none |
| 17.1.7 | Captures copied (isolation both ways) | c/concurrency/spawn-isolation.ista, s/instances | run | none |
| 17.1.8 | Non-sendable capture / shared `let` / call among short-form args rejected (5644/5647/2140) | c/concurrency/invalid-spawn.ista, invalid-sendable.ista | chk- | none |
| 17.1.9 | Live / unmarked code can't spawn | generic kind tests (5606/5607) only | chk- | thin (no spawn-specific negative) |
| 17.1.10 | Instance may be unused; holding it doesn't hold the instance | spawn.ista (`_ = spawn`) | run | thin |
| 17.1.11 | Spawn effects commit with segment; named `<parent>/<n>`; not twice on re-run | sc/spawn-crash-rerun, sc/spawn-panic, std/runtime "id is ... a spawned one's after its parent's" | host, run | none |
| 17.1.12 | `crashEveryAwait` inherited by spawned instances | not found | - | missing |
| 17.1.13 | `result()`: Ok outcome / Err panic code "panic" / terminated-after-panic; first end only; retry changes nothing | sc/instance-ends, instance-ends.test.ts, std/prelude "prelude › instances", s/instances "a wait on an instance that ended before the wait began" | host, run | thin (retry-after-resolved-wait not asserted) |
| 17.1.14 | `result()` needs T sendable; Instance not Encodable (5101) | c/concurrency/invalid-instances.ista | chk- | none |
| 17.1.15 | Instance sendable, compares by identity | c/concurrency/instances.ista, std/prelude "an instance's handle compares by identity" | run | none |
| 17.1.16 | `runtime.isolate`: panic → Err, terminates instance at once | c/concurrency/isolate.ista, std/runtime, instance-ends.test.ts "is terminated at once when isolated and it panics" | run, host | none |
| 17.1.17 | `Runtime.open(hostStore())` resumes stored work | contexts.test.ts, open-runtimes.test.ts, run.test.ts "resumes a context killed..." | host, cli | none |
| 17.1.18 | Earliest open runtime serves; later takes over when earlier disposed; other version waits | not found (only "stops its work once its Runtime is disposed, until the next Runtime.open resumes it") | - | missing |
| 17.1.19 | Runtime is live and disposable | c/contexts/runtime-disposable.ista, contexts.test.ts | run, host | none |
| 17.1.20 | `rt.call(key) f`: new invocation each call; concurrent | c/contexts/call-invocations.ista, call-answers.ista | run | none |
| 17.1.21 | Context made with live run's options (crashEveryAwait) when absent | sc/crash-every-await | host | thin |
| 17.1.22 | Key with `/` panics | contexts.test.ts (message asserted) | host | none |
| 17.1.23 | `Call<R>` Ok / Err on panic / already panicked or ended | c/contexts/call-panics.ista | run | thin (call into an already-ended/panicked context not found) |
| 17.1.24 | Releasing a `Call` cancels nothing | contexts.test.ts "starts an invocation when its Call is let go of unawaited" | host | none |
| 17.1.25 | Call args/result sendable (5610/5644/5101) | c/contexts/invalid-call-sendable.ista | chk- | none |
| 17.1.26 | Invocation started by an earlier process runs to its end on resume, answer reaching nobody | contexts.test.ts "stopped mid-invocation, resumes at the next open" | host | none |
| 17.1.27 | `runtime.run(key)` opens, calls, panics with context's panic | spec 17.1 #2 golden, nearly every corpus program | run | none |

## 17.2 Extern declarations (`17-programs-and-the-host/02-extern-declarations.md`)

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 17.2.1 | Extern fn / constant / struct forms | parser declarations.test.ts, sc/extern-constant, run-host.test.ts | parse, host | none |
| 17.2.2 | Params Encodable, results/constants Decodable; `&` refused; handles refused (5101/5901) | c/boundary/invalid-externs.ista, invalid-shared-structs.ista | chk- | none |
| 17.2.3 | Disposable host type crosses to its own host despite non-sendable, inside arrays/optionals | sc/host-codecs, host-resources.test.ts | host | none |
| 17.2.4 | Extern constant provided by host, outside snapshots, read once, kept across restart | sc/extern-constant | host | none |
| 17.2.5 | Extern constant of wrong type panics reader | sc/extern-constant-type | host | none |
| 17.2.6 | Function types never cross | c/concurrency/invalid-sendable.ista, invalid-json.ista | chk- | none |
| 17.2.7 | Extern can't be reassigned | not found | - | missing |
| 17.2.8 | Checked at deploy: same name different type refused, nothing stored | rt/host/boundary/extern-signatures.test.ts | host | none |
| 17.2.9 | Extern struct values vs handles (shared/sendable/live); sendability per word | c/boundary/invalid-externs.ista, sendability.test.ts | chk | thin (extern live struct crossing negative not located) |
| 17.2.10 | Type params invariant unless gives/takes; handles always invariant | variance.test.ts, c/trait-objects/variance*.ista | chk | thin (extern-handle invariance with gives: not located) |
| 17.2.11 | Extern struct body: associated types only; field error (2060) | parser declarations.test.ts | parse- | none |
| 17.2.12 | Disposable host type must be extern shared/live (5910); no extern constant holds one (5911) | c/boundary/invalid-resources.ista | chk- | none |
| 17.2.13 | Marks: host externs unmarked or live; ista/mark-generic error (5913); data rule (live data needs `live`) | host-boundary.test.ts (3 tests) | chk-, chk+ | thin (generic-over-mark extern negative found only via "naming a mark that is no type") |
| 17.2.14 | Ista reaches live extern only through a job | kinds tests (5606/5607) | chk- | thin |
| 17.2.15 | `extern live async fn` gives a live future the host resolves; onCancel; dropped resolver panics naming extern; promise | sc/host-future, host-resolvers.test.ts (11 tests), run-host.test.ts | host, cli | none |

## 17.3 Host interface (`17-programs-and-the-host/03-host-interface.md`)

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 17.3.1 | Start live/simple code by key with JSON args; refused misfit JSON / unknown key | sc/start-by-key, rt/host/boundary/starts.test.ts, rt/program.test.ts | host | none |
| 17.3.2 | Start a top-level constant holding a sendable lambda | not found | - | missing |
| 17.3.3 | Startable functions: not generic, by-value params readable from JSON | build.test.ts "writes nothing for a --start naming no function a host may start" | cli | thin |
| 17.3.4 | Inspect: state, waits by waypoint or location, panic message+trace | sc/spawn-inspect, sc/timer, sc/terminate | host | none |
| 17.3.5 | Wake watchers of `result()`; end read from last commit | instance-ends.test.ts "wakes the waiting parent on a fresh runtime" | host | none |
| 17.3.6 | Retry from last snapshot at original start time | sc/retry, job-serving.test.ts | host | none |
| 17.3.7 | Terminate: disposes what it holds, stays terminated | sc/terminate, host-resources.test.ts, context-constants.test.ts | host | none |
| 17.3.8 | Learn spawned instances on advance | scenario `spawned` fields (sc/spawn-*) | host | none |
| 17.3.9 | Logs delivered per committed segment, in order; lost if host crashes before taking | sc/crash-every-await, commits.test.ts | host | thin (loss-on-crash not testable; ordering across segments thin) |
| 17.3.10 | Extern keys: path, name, param types; Optional alias; fn type with kind; overloads distinct; generic shares one | test/golden/extern-keys.test.ts + extern-keys.txt | host | thin (only std keys; user overload/generic key spelling not found) |
| 17.3.11 | JS ints are bigint both ways; `undefined` = null / missing field; nothing-return gives Unit/none | sc/host-future ("int arrives as a bigint"), run-host.test.ts | host, cli | thin (undefined→missing field inside object not found) |
| 17.3.12 | Misfit extern result / promise JSON panics the caller; misfit start fails host call | run-host.test.ts "panics the instance on a host result of the wrong type", "panics the live code waiting on a promise whose JSON doesn't fit", sc/start-by-key | cli, host | none |
| 17.3.13 | `ista run [entry]`: entry resolution, nearest manifest, program names | programs.test.ts | cli | none |
| 17.3.14 | Prints outcome JSON; panic message+trace | run.test.ts | cli | none |
| 17.3.15 | Unheard instance panic → stderr, exit failure; isolated one fails nothing | run.test.ts "reports a spawned instance that panics on the error stream and exits 1"; isolate.ista via real-time sweep | cli, sweep | thin (isolated-not-failing at CLI level only via sweep) |
| 17.3.16 | Logs to stderr as JSON lines | run.test.ts "writes each committed log record to the error stream" | cli | none |
| 17.3.17 | `--store` resume; prints run name | run.test.ts "resumes a context killed while it waits" | cli | thin (printed name not located) |
| 17.3.18 | `--host` module: keyed externs, promise resolves/rejects, unimplemented refused | run-host.test.ts, run-host-process.test.ts | cli | none |
| 17.3.19 | Stuck run reports where it waits and fails | run.test.ts "reports where a context waits...", run-host-process.test.ts "exits 1, saying where main waits" | cli | none |
| 17.3.20 | `ista build --out`, `--start` filtering, `--release` empty traces | build.test.ts (9 tests) | cli | none |
| 17.3.21 | Host never calls program functions; three forms only | design invariant | - | n/a |

## 17.4 Values at the boundary (`17-programs-and-the-host/04-values-at-the-boundary.md`)

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 17.4.1 | Inbound JSON validated; mismatch fails host call | sc/start-by-key, run-host.test.ts | host | none |
| 17.4.2 | `json.parse<T>` / `stringify` use the same codecs | c/boundary/json-read.ista, json-write.ista, std/json/json-union.test.ts | run | none |
| 17.4.3 | Declared codecs: `encodeText`/`decodeText` one-liners; `$.path` in Err | json-read.ista (paths), std/decimal "crosses as JSON as its text", std/time Zone | run | none |
| 17.4.4 | Codec declared beside the type wins over caller module's | sc/host-codecs | host | none |
| 17.4.5 | Derived codecs for struct/enum/tuple/host type/literal unions | json-write.ista, json-read.ista, c/unions/json*.ista, c/anonymous-structs/traits-json.ista | run | none |
| 17.4.6 | One declared codec → other not derived (5101) | c/boundary/invalid-json.ista, json-forms.test.ts | chk- | none |
| 17.4.7 | Derived codec cycles (B133) | c/boundary/invalid-codec-cycles.ista, json-forms.test.ts | chk- | none |
| 17.4.8 | Stable references: same object when kept, at every depth, new when rebuilt/changed, frozen | rt/host/boundary/host-identity.test.ts (14 tests) | host | none |
| 17.4.9 | Codecs pure: toJson runs at most once per unchanged value; in tests every call | host-identity.test.ts "its codec running once", std/json "calls supplied codec once", std/testing "sees every call of the codec it replaces" | host, run | none |
| 17.4.10 | Mapping table rows (struct, @JsonName, @JsonSkip, Array, tuple, Map keys via toString, Int, @JsonBigInt, Float NaN→null, Bool/String, T?, literals, enum `_type`, text types, Json, Unit, extern type) | json-write.ista + json-read.ista cover most; run.test.ts float null | run | thin (Unit→null, literal-union read failure, tuple length mismatch only once, Map with non-String key read back) |
| 17.4.11 | Keys sorted in UTF-16 order | json-write.ista ("keys sorted as strings") | run | thin (no non-ASCII/surrogate key ordering case) |
| 17.4.12 | Unknown fields ignored; explicit null checked; missing key initializer once in declaration order; no-init optional → none | json-read.ista, std/json "runs only omitted initializers, once in declaration order", decoder-defaults.test.ts | run, unit | none |
| 17.4.13 | Variant rest field as array in JSON | not found | - | missing |
| 17.4.14 | Skipped field needs initializer or Default (5905) | c/boundary/invalid-annotations.ista | chk- | none |
| 17.4.15 | Non-crossing types error (fn, handle, non-literal union, non-Stringable map key) | invalid-json.ista, json-forms.test.ts "says which unions cross" | chk- | none |
| 17.4.16 | Enum variant field keyed `_type` (or @JsonName `_type`) is error | invalid-json.ista | chk- | thin (@JsonName `_type` variant not separately found) |
| 17.4.17 | `json.parse` refuses duplicate object keys | not found | - | missing |
| 17.4.18 | Generated-property: Json literal == parse of its text | json-union.test.ts property | prop | none |

Risky untested combinations (ch17):
- Boundary × generics: a generic extern taking `T: Encodable` instantiated with derived codecs of
  generic structs (sc/codec-queue covers one); generic struct with @JsonSkip / defaults.
- Boundary × unions of literals inside Map values / optional of literal union read failures.
- Boundary × disposable host types inside a struct field that is replaced (identity + dispose once).
- Boundary × snapshot: stable-reference identity is per instance; after restart a fresh object
  (spec says identity doesn't hold across restarts) — not asserted.
- Spawn × generics × captured function values of each sendability (only s/instances, c/packs/spawns).
- Contexts × crash-every-await × delegate inside a context call (only delegate.test.ts single shapes).
- Runtime takeover (two runtimes open on one store) — untested, a classic concurrency bug source.
- Spawned child of a crashEveryAwait parent (option inheritance) — untested.

## 18. Testing (`18-testing/00-testing.md`)

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 18.1 | Only a test module imports `testing` (4015) | c/testing/invalid-imports.ista, bind.test.ts | chk- | none |
| 18.2 | Only a test module imports a test module | src/cli/commands/test.test.ts "refuses a non-test module that imports a test module" | cli | thin (no checker-level negative with code) |
| 18.3 | Test module sees private `_` declarations of imported package modules | bind.test.ts "lets a test module name the private declarations..." | chk+ | none |
| 18.4 | `@Suite` signature (5950) and suite body effects (5951) | c/testing/invalid-suites.test.ista, getters.test.ts | chk- | none |
| 18.5 | Each test in a fresh context named `test`, suite re-called, title-at-position check | run-tests.test.ts "fails a test whose suite lists other tests in its instance than it listed before", "reports a suite that panics while listing" | host | none |
| 18.6 | `test`/`group`/`skip`/`only`, plain or async body, setup env | std/testing "testing › tests", run-tests.test.ts | run, host | none |
| 18.7 | skip beats only at any level; only selects; filter narrows | run-tests.test.ts "skips a test skip marks...", "runs only the focused tests...", test.test.ts "--filter" | host, cli | none |
| 18.8 | Setups: around functions; teardown awaits; holdings released on failure; `setups` up to six, first outermost | std/testing "testing › setups" | run | thin (release-on-failure not found) |
| 18.9 | `mock` replaces own/std/host fns while held; released restores | mocks.test.ts, std/testing "testing › mock" | host, run | none |
| 18.10 | Mock target rules: variant/lambda refused (5952), defaults must be filled (5954), dispose may be named | c/testing/helpers.test.ista, mocks.test.ts | chk-, host | none |
| 18.11 | Overloaded target picked by expected type | not found | - | missing |
| 18.12 | Explicit type args on `mock<...A, R, M>` | mocks.test.ts "replace a generic function named with its type arguments" (target's type args) | host | thin |
| 18.13 | Replacement fits target (proposal 25B rule 5): may do no more to args; writes only allowed handles | not found (no negative test) | - | missing |
| 18.14 | Mock records clones; fakes keep clones | not found explicitly (mocks.test.ts records calls) | - | thin |
| 18.15 | Mocking twice: newer wins while held; release restores previous | mocks.test.ts "are released with their holder, the newest reaching calls" | host | thin |
| 18.16 | Mocks across instances: replacement runs in holder instance; args copied; must be sendable else panic; future followed | mocks.test.ts "replace ... in every instance it spawns or they spawn", "answer a spawned instance with a native replacement", "drop an answer whose caller let go of its future" | host | thin (non-sendable arg panic not found) |
| 18.17 | `spawn charge(order)` reaches mock; `spawn(f)` / `isolate(f)` isn't a call of f | mocks.test.ts "reach a spawned short form" | host | thin (`spawn(f)` not-a-call side not found) |
| 18.18 | `calls()` tuple typing incl. one-param and zero-param | mocks.test.ts "record each call as a tuple" | host | thin |
| 18.19 | FakeClock: stands still, advance fills deadlines earliest-first/ties in set order, reached deadline immediate, negative panics | std/testing "testing › FakeClock" (5 tests) | run | none |
| 18.20 | `handle<T>()` unique opaque; non-extern T error (5953) | run-tests.test.ts "handles equal no other", helpers.test.ista | host, chk- | none |
| 18.21 | FakeQueue open/send/receive/post/pending/sendRevertible | std/testing "testing › FakeQueue" (3 tests), spec-suites/purchase | run | thin (`pending`/`post` only via purchase suite) |
| 18.22 | Test runs no job: waiting on a job fails naming where; withdrawn job fine | run-tests.test.ts "fails on a job it delegates", "passes a test whose job loses a select" | host | none |
| 18.23 | idle / reaches / waitingAt / state | run-tests.test.ts "are watched through idle, reaches, waitingAt, state and result" | host | thin (one test for four members) |
| 18.24 | `spawnCrashingEveryAwait` | run-tests.test.ts, re-runs.test.ts, std/testing/re-runs.test.ista users | host, run | none |
| 18.25 | `@Waypoint` on awaiting statement; misplaced (5908) | sc/timer, c/boundary/invalid-annotations.ista | host, chk- | none |
| 18.26 | assert / assertEq (JSON message) / expectPanic (both directions) | std/testing "testing › assertions" | run | none |
| 18.27 | Panic in spawned instance fails test unless someone waits on result() | run-tests.test.ts "fail the test at once when one panics", "fail no test with a panic some instance waits for" | host | none |
| 18.28 | Copies' causes: test build clone copies at once; uncaused copy panics | rt/testing/copy-causes.test.ts, rt/run/holders/lifetimes/copy-causes.test.ts, sweep copy-every-write | host, sweep | none |
| 18.29 | Runner: compiles all test modules into one program; runs nothing on errors | test.test.ts "fails when no test is found, or when a module has errors" | cli | none |
| 18.30 | Random seed from full title; real time unless mocked | not found as an assertion | - | missing |
| 18.31 | Unmocked extern panics; unmocked host dispose does nothing | run-tests.test.ts "fails on an extern no mock replaces...", "a host type does nothing unless a mock replaces it" | host | none |
| 18.32 | Stuck test fails naming waits; `--timeout` default 5000 | run-tests.test.ts "on waiting forever, and on waiting past its timeout", test.test.ts (`--timeout` usage errors) | host, cli | thin (default value not asserted) |
| 18.33 | Output format ✓ ✗ - lines, failure message, trace, logs, count line | test.test.ts "follows a failure with the log records..." | cli | none |
| 18.34 | Exit codes 0 / 1 (errors, failure, no test) / 2 (unreadable path, bad options) | test.test.ts | cli | thin (unreadable path → 2 not located) |
| 18.35 | Instances still waiting when test returns are dropped | not found | - | missing |

Risky untested combinations (ch18):
- mock × generics (mock of a generic function at one instantiation only; is another instantiation
  untouched?) — one test.
- mock × async target × select loser (one test) × crash-every-await (re-runs.test.ts "takes a mock's
  answer again").
- mock × codecs × stable references (mocking `toJson` disables caching: one test).
- Setup teardown × failing test × held disposables (release-on-failure).
- `only` inside `skip` inside `group` with `--filter` (combinatorial matrix partly covered).

## 19.1 Prelude (`19-standard-library/01-prelude.md`)

| # | Feature family | Where tested | Level | Gap |
|---|---|---|---|---|
| 19.1.1 | Array/Map variance (`gives T`, keys invariant) | c/run/variance.ista, variance.test.ts | run, chk | none |
| 19.1.2 | Slot, WeakRef, Future, Resolver externs (put/take/read, deref, disposed, resolve/tryResolve/of/at/onCancel) | see §15/§16 rows | run | none |
| 19.1.3 | Persistence / Live / Ista marks, Fn<Args,Result,Kind,Send> | fn-spellings.test.ts, fn-orders.test.ts, marks.test.ts, data-kinds.test.ts | chk | none |
| 19.1.4 | `Awaitable` trait user implementation | s/awaitables, await.test.ts | run, chk | none |
| 19.1.5 | `Instance<T>` + `result()` | §17.1 rows | run, host | none |
| 19.1.6 | `Shared<T>` | many corpus | run | none |
| 19.1.7 | `clone` O(1) sharing + copy on later write | copy-causes tests, s/aliasing | run, host | none |
| 19.1.8 | Optional statics, Result, Step, Error, try/catch/Cancelled | std/_attempts (suite + ts), c/patterns/results.ista | run | none |
| 19.1.9 | Built-in traits incl. Disposable, Stringable, Parsable for primitives | c/boundary/text-forms.ista, std/math/text-forms.test.ts (prop) | run, prop | none |
| 19.1.10 | Annotations Warn/OnEmpty/OnUnmet/MustUse/Waypoint | warn.test.ts, hints.test.ts, invalid-held.ista | chk | none |
| 19.1.11 | Re-exported primitive overloads (`xs.map(length)`), `op_add(1,2)` == `1 + 2` | std/prelude "an operator's function, passed as a value, computes as the operator does" | run | thin |

## 19.2 Standard modules (`19-standard-library/02-standard-modules.md`), family level

| Module | Where tested | Level | Gap |
|---|---|---|---|
| `time` (Time/Duration arith+order, ISO text, Zone, DateTime, inZone, Time.of DST, format) | std/time/time.test.ista (16), std/time/iso.test.ts (prop), c/boundary/text-forms.ista, json-write.ista | run, prop | thin for `delay` mark-generic in ista vs live (timer-order live only; plenty of ista delays incidental), `t + d`/`d + d` overflow none needed |
| `math` (div/floorDiv/mod, abs, floor/ceil/round modes, sqrt, min/max/clamp, Rounding) | std/math/math.test.ista (14), math-oracle.test.ts (prop) | run, prop | none |
| `decimal` | std/decimal/decimal.test.ista (22), decimal-oracle.test.ts (prop), c/numbers/decimal-outcome.ista, invalid-decimal-floats.ista | run, prop, chk- | none |
| `strings` | std/strings/strings.test.ista (21), linearity.sweep.test.ts | run, sweep | none |
| `json` (traits, parse/stringify, Json union, encode/decode, has, annotations) | std/json (2), json-union.test.ts (prop), c/boundary/json-*.ista, c/unions/json*.ista | run, prop | thin: duplicate-key refusal missing; `json.encode`/`decode<T>` direct calls thin |
| `_endings` (internal) | indirectly through spawn/isolate/call results | run | thin (fine) |
| `lifetimes` (Holds/Keeps annotations std-only, holder/hold/start/onExit) | std/lifetimes (5), c/boundary/invalid-generic-annotations.ista (5750/5751), externs.test.ts (5752-5754), c/holders/* | run, chk- | none |
| `regex` | std/regex/regex.test.ista (~25), split.test.ts (prop), scanner regex.test.ts, desugaring/regex.test.ts | run, prop | none |
| `crypto` | std/crypto/crypto.test.ista (9) | run | none |
| `random` | std/random/random.test.ista (9), natives.test.ts (prop), rt/program.test.ts | run, prop | thin: "spawned instance's seed drawn from parent's" not asserted |
| `log` | std/log/log.test.ista (2), run.test.ts, scenarios | run, cli | thin: record's instance and segment start time fields not asserted; discarded segment logs nothing (commits.test.ts) |
| `runtime` (id, version, commit, isolate, delegate, hostStore, Runtime.open, call, run) | std/runtime (3), delegate.test.ts, contexts.test.ts, c/contexts/* | run, host | none |
| `inbox` | §15.3 rows | run | none |
| `collections` (WeakMap) | std/collections (8) | run | thin: `includes`/`in` alias not found in suite |
| `futures` (first, all, allSettled, race, any, quorum, timeout, retry; kind-generic; losers not disposed) | std/futures/futures.test.ista (8 suites, run+re-run), futures.test.ts ("futures over two kinds is an inference error"), s/waits, s/callbacks | run, chk- | thin: `futures.*` in live code (futures.test.ts has a describe "futures in live code" with no it titles captured — verify); retry with async attempt + backoff doubling asserted? |
| `rpc` | std/rpc/rpc.test.ista (5) | run | thin: async handler, handler panic, rpc across crash-every-await not found |
| `fanout` | std/fanout/fanout.test.ista (5) incl. sendRevertible | run | thin: subscription doesn't keep bus alive only via "ends once the bus is disposed" |
| `testing` | §18 rows | - | - |
| `package` (manifest schema, Source, Lock) | src/packages/*.test.ts, src/cli/commands/packages/*.test.ts, programs.test.ts | unit, cli | none |
| Standard function aliases (@AliasFor: Array any/all, contains, Map containsKey/includes, futures some/every) | function-aliases.test.ts (5916/5917), std/prelude ("containsKey"), std/strings ("contains"), std/futures (`every`, `some`) | run, chk- | thin: Array `any`/`all` aliases, WeakMap `includes` not found |

## 19.3 Built-in types (`19-standard-library/03-built-in-types.md`)

| # | Feature | Where tested | Level | Gap |
|---|---|---|---|---|
| 19.3.1 | String: code points, negative index, `s[i]` panic vs `at` none, graphemes | c/collections/strings.ista, std/strings, positions.test.ts (prop) | run, prop | none |
| 19.3.2 | Array methods (JS names), sort stable, reverse in place, negative index, slice warns | std/prelude "prelude › arrays" (~20), c/collections/arrays.ista, panic-index.ista, appending.test.ts / iteration.test.ts (prop) | run, prop | none |
| 19.3.3 | Map: `==` keys, NaN key never found, `m[k]` panics, get/has/delete/keys/values/entries, insertion order, groupBy, order-insensitive `==` | c/collections/maps.ista, panic-key.ista, map-key-copies.ista, std/prelude "prelude › maps" | run | thin (NaN key unfindable: not found) |
| 19.3.4 | Range: struct form, Open/Exclusive/Inclusive, JSON, retained bounds | std/prelude "prelude › ranges", ranges.test.ts (prop), c/collections/ranges.ista, steps.ista | run, prop | none |
| 19.3.5 | Iteration/membership rules, open start panics, step zero panics | c/collections/panic-open-range.ista, panic-zero-step.ista, std/prelude "break out of a forward range with no end" | run | none |
| 19.3.6 | `Default` for Array/Map/Optional | c/collections/default.ista, default-witness.test.ts | run, chk | none |
| 19.3.7 | Methods on primitives (`2.toString()`) | std/math "each function is also a method once imported by name", std/strings | run | none |
| 19.3.8 | `op_index` / `op_setIndex` | c/collections/elements.ista, element-references.ista | run | none |

---

## Diagnostic codes in scope with no negative test asserting the code

From `src/compiler/checker/diagnostics/{concurrency,lifetimes,boundary,copies}.ts` plus 5022/5023/
5025/5029/4015, cross-checked against corpus `# error:` headers and `*.test.ts` references:

- **5611 unmarkedWaits** (an unmarked fn waiting): reported in `checker/constructs/expressions/control/await.ts`, never referenced by a test. Missing.
- **5723 cycleWitness, 5724 cycleInstance, 5725 cycleSeparation**: reachable (witnesses.test.ts,
  separation.test.ts, cyclic-programs) but no test asserts the code or kind (`findingsIn` asserts
  only `write`, `call`, one `closure`). Thin.
- **5722 cycleEscaping**: one assertion (lifetimes.test.ts "15:closure"). Thin.
- **5234 cloneCausesCopy, 5235 copyCausedByClone**: only referenced by one test file each (hint-level). Thin.
- Codes with only a corpus negative and no unit test, fine but single-case: 5600, 5601, 5602
  (invalid-select.ista), 5700/5701/5702/5703 (invalid-dispose.ista), 5910/5911
  (invalid-resources.ista), 5950/5952/5953 (testing corpus), 5904/5906/5907/5908 (invalid-annotations.ista).
- Rules with no dedicated code found and no negative test: extern reassignment (§17.2 "Constant
  binding"), onExit callback non-Unit/async (§16), mock replacement-fit (§18), overloaded mock
  target by expected type (§18), live/unmarked `spawn` (covered only by generic kind codes).

## Totals

Features enumerated: 14: 26, 15.1: 9, 15.2: 15, 15.3: 18, 15.4: 20, 16: 61, 17.1: 27, 17.2: 15,
17.3: 21, 17.4: 18, 18: 35, 19.1: 11, 19.2: 19 families, 19.3: 8 → **303** rows
(4 n/a).

| Chapter | Rows | none | thin | missing |
|---|---|---|---|---|
| 14 | 26 | 14 | 9 | 2 (+1 n/a) |
| 15.1-15.4 | 62 | 46 | 11 | 5 |
| 16 | 61 | 38 | 19 | 4 |
| 17.1-17.4 | 81 | 54 | 20 | 6 (+1 n/a) |
| 18 | 35 | 19 | 12 | 4 |
| 19 | 38 | 26 | 11 | 0 (+1 n/a; sub-items missing listed in rows) |
| **Total** | **303** | **197** | **82** | **21** (+3 n/a) |

(Counts are by row; a "thin" family row in §19.2 can hide a missing sub-item, e.g. json duplicate keys.)
