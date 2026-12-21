---
description: research for proposal 10's redesign — can every boundary `ista async fn` be a generated Istalang proxy (select over the current implementation and a restart signal) built on today's constructs; semantics, costs, measurements, blockers and simpler alternatives, with spec, std and runtime evidence
status: active
last_updated: 2026-12-21
---

# Proxy mechanics for upgrades

Question: can `ista async fn f` be a generated proxy

```
ista async fn f(args) -> R:
    loop:
        select:
            case await implOf_f.get()(args): return r
            case await restartOf_f.changed(): continue
```

written with today's constructs, and what breaks. Experiments ran with `node dist/cli/main.js run`
on programs in the session scratchpad (not in the repo); sources quoted below.

## Verdict

- **Expressible today: yes**, with two adjustments: the implementation is called **statically**
  (no function value in a variable), and the signal is a **never-replaced `ista const` Slot** fired
  with put-then-take. The dynamic-function / swappable-slot variant compiles alone but is refused
  as soon as any program stores a boundary call's future in an `ista const` (error 5721/5722, below).
- **Disposal of the loser is exactly P10 rule 5's Restart disposal** (stop at the await, `defer`/
  `onExit` run, `try` handler gets `Cancelled`, revertibles retract, nested calls disposed), verified.
- **It is not pure sugar:** a proxy adds a ready-queue hop, which changes which `select` case wins
  (verified), adds ~16 persisted objects (~4.2 KB) per paused boundary call (~2.6× a minimal
  paused call), and per-function signals can't express DeepContinue's "beneath stays" nor guarantee
  ancestor-first restarts.
- **It removes little runtime work:** the frame-moving loader (release tags, layout files, program
  rebinding) is still needed; the proxy only replaces "re-call on the caller's future". Something
  must still run ista code inside **every instance** at load to fire signals, and no API does that
  today.

## 1. `select` losers: stopped and disposed?

Spec §15.4 *Losers are released*: "every other case's wait is cancelled … Every other case's
holdings are released when the waiting call resumes, before its winning case runs, and, if nothing
else holds them, disposed: async calls are aborted and revertible sends are retracted."
§15.4 *Each case holds what its expression creates*: the call's future is the case's.

§16 table, `Future` of an async call: "stops the call where it waits, or at its next `await` if it
is running, releasing its variables: its `onExit` cleanups run, and a pending `try`'s handler is
called with `Cancelled`". §16 *Graceful disposal*: "Disposal wins over a decided wait." Releasing
the frame's variables releases the futures of its own pending calls, so disposal recurses
(§16 *Holders*). Runtime: docs/arch/runtime.md *Holders and disposal*: "A disposed call stops where
it waits, runs no code of its own, and its frame lets go in the round after, its `onExit` cleanups
(a pending `try`'s handler among them) running then".

Experiment (`proxy/main.ista`): `fV1` paused on a slot in a `try` with an `onExit`; `upgrade()`
fires the signal. Output: `[700,["v1 started","v1 cancelled","v1 disposed","v2 started"]]`. So yes,
this is rule 5's disposal. Caveats:

- **Only what the frame holds** is released. Work stored in an `ista const`, a `Shared` reachable
  elsewhere, or a spawned instance survives (same as P10's text "Everything they hold").
- **Delegated jobs:** a job's future disposed withdraws it (§14 *Effects through `delegate`*,
  runtime.ista `_decoded` `onExit _release`). Good.
- **Owned (`esc`/`mut`) disposable arguments**: the losing call owns them, so they are disposed
  with it; the re-call has nothing to pass. A proxy must pass by borrow or `clone`; a disposable
  can't be "called again with the same arguments" if the callee owned it. Same hole exists in P10
  rule 5 as written.
- **`&` parameters**: the old call may have written through them before restart; the re-call sees
  the mutated place, not "the same arguments".
- **Root calls:** §16 "An instance's root call … never disposed". With a proxy, the root is the
  proxy and the implementation is an ordinary child call, so a root Restart works without touching
  that rule. (P10 rule 5 as written contradicts §16 here.)

## 2. A persisted, watchable variable holding a function?

- **"Watch" / "changed()" construct: not found** in spec or std. Closest:
  - `ista const` (§7.1 *Context constants*): "holds one value per context … made the first time code
    in that context reads it … kept in the context's memory". Holds any type, `Shared<fn>` included.
    Not awaitable.
  - Slot `read()` (§15.1): "every `read` before the first `take` yields the value" → a broadcast
    to all waiting readers. This is the watch.
  - `/std/fanout` `Bus` (chain of slots, `subscribe`) — a broadcast stream; heavier.
  - Prior art inside std: `src/stdlib/runtime/runtime.ista` `_takeOver` rings out the previous job
    loop with `jobs->takenOver.put(())` then replaces the slot (`jobs->takenOver = Slot.create()`),
    and `_nextWork` races `case jobs->takenOver.read(): none`. That is exactly the restart signal.
- **Firing without replacing the slot** works: `put(())`, then a non-blocking `select: case
  s.take(): () else: ()` (§15.1: a take completes once "a `select` case (the form that doesn't wait
  included)" waits). Verified in `nested/main.ista` (all waiting readers fire, slot empty again).
- **Function value in a variable is refused in practice.** `proxy/main.ista` with
  `ista const _implOfF = new Shared<ista async fn(Int) -> Int>{…}` compiles alone, but a program
  that stores `f(i)` futures in an `ista const` gets
  `error 5721: 'push' writes … making a cycle holding Shared<Array<Future<Int, Ista>>> …`. Cause,
  §16 *Cycles*: code calling a function value "may run any function the program hands such code";
  "a value read through a WeakRef and a global (any global, not which), follows it". Even with a
  static implementation, reading the signal slot out of a `Shared` (`_restartOfF->value`) gives
  `error 5722` at the caller. Only a bare `ista const _restartF = Slot.create<Unit>()` read directly
  compiles (`v2/main.ista`). So: **the implementation must be called statically**, and the signal
  must be a fixed per-instance slot. Making every boundary future "reach any global" would break
  real programs (P9's example keeps calls in context constants).
- **Static implementation is enough.** A proxy's version hash (P10 rule 2) covers "the signatures
  of the functions it calls", not their bodies, so a body-only change leaves the proxy unchanged:
  its paused frame moves to the newest release by rule 5, and its `continue` calls the newest
  implementation by name. Under a DeepContinue ancestor it stays in its release and calls that
  release's implementation. No `implOf` variable is needed. (Requires the generated implementation
  to count as a boundary for hashing, never `Inline`, or the proxy's version changes with every body
  change.)

How an upgrade fires every waiting proxy: some code in each instance must run the put. Nothing
runs ista code in an instance on load today (see 3).

## 3. Where the per-function state lives, and how an upgrade writes it

- **Per instance.** `ista const` is per instance, spawned ones included: each `Run` owns a
  `ContextConstants` keyed "by the constant's qualified name" (`src/runtime/run/instances/
  context-constants.ts`), persisted in the snapshot's `contextConstants` (arch/runtime.md
  *Snapshots*). Holding "never crosses instances" (§16), so **per-store state: not found**.
- **Host API to write context state: not found.** §17.3 gives four forms: extern call, resolving a
  live future, starting live code, "calls an ista function into a context it activates". So the only
  route is an activation carrying a call to a generated `ista fn _upgrade()`.
  - Live code's `rt.call(key)` panics on keys with `/` (runtime.ista `call`), so spawned instances
    can't be reached from live code; `activate` documents "a context or one spawned"
    (`src/runtime/host/entries/activation.ts` header).
  - `activation.ts:91`: `if (held !== undefined && held.program.hash !== program.hash) throw new
    Refusal('otherProgram', …)`. An instance is bound to one program hash; today no newer build can
    touch it at all. Lifting that is P10's loader work regardless of proxies.
  - Firing once per instance per release needs a guard (an `ista const` holding the last release
    applied) or a runtime hook "on first resume under a new build, run entry X". The hook is a new
    runtime feature; the guard needs something to run first anyway.
- Lazy `ista const` initialisation is harmless for a fixed signal slot (a fresh empty slot means no
  proxy waits on it).

## 4. Crash and replay

- **Deterministic:** slot reads, `select` choice (§15.2 ordering rules) and the proxy loop are
  deterministic; segment inputs are recorded and replayed (arch *Segments and commits*, *Inputs*).
  A crash re-runs a segment from the last commit with the same inputs.
- **Not atomic across the stack.** "every `await` … ends one" segment (§14), and a segment "ends at
  every park" (arch). The firing segment commits the puts; each proxy's restart (dispose loser +
  call newest up to its first await) is its own segment. P10 rule 5's "in one commit, the frame and
  every frame beneath it are disposed" holds per proxy, not across nested proxies. A crash between
  segments is safe (fired slot and ready queue are persisted), just not one commit.
- Restarted bodies get a fresh segment, so "real `now()` and fresh draws" (rule 5) holds naturally.

## 5. Cost per boundary call (measured)

`direct/` vs `v2/`: one context holds 100 paused calls (impl waits on `never.read()`), `--store`:

| | instance JSON | objects | per paused call |
| --- | --- | --- | --- |
| direct | 257,736 B | 1102 (cell 502, weakRef 300, future 200, execution 100) | ~2.6 KB, 11 objects |
| proxy | 678,934 B | 2703 (cell 1403, weakRef 700, future 400, execution 200) | ~6.8 KB, 27 objects |

So **+4.2 KB and +16 objects per paused boundary frame** (an execution, its frame, the wait, two
case resolvers, the read operation in the slot's queue and their weak refs). Every paused boundary
in every stack pays it, and every commit writes it (snapshots are whole, `write.ts`). Fuel: the
`select` runs prelude Istalang (`_Wait`, `_caseResolver`, `onAwait`, `_losersCancelled`), so a
boundary call pays a full two-case wait; not measured. No prior runtime measurement exists
(docs/work/perf covers the checker only).

Commit count: none added on the way in (the proxy's first await rides the caller's segment, §14),
but each return adds a ready-queue hop.

**Observable ordering change (verified, `order/main.ista`):** `a = impl(1)` and `b = impl(2)` both
wait on one slot; `select: case a … case b`. Direct: `"a (first in queue) won"`. With `a` through
a proxy: `"b won"`. The proxy's future settles one hop after the implementation's, so the race
flips. Boundary calls stop being transparent to `select`, `futures.first` and slot queue order.

## 6. Who calls a boundary function

- **Spawns:** `spawn f(args)` captures a lambda calling `f` (§17.1) → proxy, if the proxy takes
  `f`'s name.
- **Context invocations:** `rt.call(key) f(args)` / P9 `runtime.call` run the trailing lambda →
  proxy.
- **Host starts/activations:** by key (§17.3, `runtime.keyOf`); the proxy keeps `f`'s key, so keys
  stay stable. The implementation needs a key of its own that hosts never start.
- **Function values** (`const h = f`) → proxy. A value made from the implementation can't exist in
  source (generated name).
- **Live code and `delegate`:** live code "calls nothing ista" (error 5607, seen in the experiment;
  §9.1); jobs are `sendable live async fn` → never reach a boundary.
- **Mocks** (function slots, arch *Function slots*) bind `f`'s entry = the proxy: mocking still
  works, but `calls()` sees proxy calls only.

## 7. Recursion, re-entrancy, nested proxies

`nested/main.ista`: `g` (proxy) → `gImpl` → `f` (proxy) → `fImpl` paused; both signals fired.

- G fired first: `g v1 started, f v1 started, f v1 disposed, g v1 disposed, g v2 started, f v2
  started …` — correct: the outer restart disposes the inner proxy, its select and its call.
- F fired first: `… f v1 disposed, f v2 started, f v2 disposed, g v1 disposed, g v2 started, f v2
  started …` — the inner restart ran `f v2`'s body (effects, maybe a commit at its first await)
  before the outer restart discarded it. Correct end result, wasted and observable work.
- Firing order must be ancestor-first, which a per-function signal can't guarantee: recursion
  (`f` → `g` → `f`) has no static order, and one signal restarts *every* paused frame of `f` in the
  instance, including frames beneath a DeepContinue ancestor that rule 5 says stay unwalked.
- Disposal does reach through nested selects (losers' holdings released recursively, §15.4/§16).
- Re-entrancy: a frame paused in `fImpl` v1 restarted while another `f` call started after the
  upgrade waits on the same (now empty) slot: correct, only waiters at fire time restart.
- Transients (§7.1) are per outermost call of the implementation's function; nesting through a
  proxy is still nesting. Not tested.

## 8. Blockers and simpler constructs

Blockers / mismatches:

1. Firing requires running ista code inside every instance at load (contexts and spawned). Not
   available; needs a runtime hook, i.e. a compiler/runtime change anyway.
2. Dynamic implementation variable is refused by the lifetime cycle analysis whenever boundary
   futures are kept in globals (5721/5722). Static calls only.
3. Ordering change (extra hop) is observable: not sugar.
4. Per-function signal ≠ per-frame policy: no DeepContinue subtree, no ancestor-first guarantee.
5. Owned/`&` arguments: restart can't re-pass them (also a hole in P10 rule 5).
6. Snapshot cost ~2.6× per paused boundary call, on every boundary, Restart or not.

Simpler constructs:

- **Generate the proxy only for `@OnUpgrade{Restart}` functions.** Continue/DeepContinue gain
  nothing from a proxy: their paused old body simply finishes and returns to its caller's future.
  Cost and ordering change then hit only Restart functions, by the developer's choice.
- **Per-call signal instead of per-function:** the proxy makes `const restart = Slot.create<Unit>()`
  as a local; the loader, which walks every stack anyway (rule 5) and has the layout file mapping
  registers to locals (rule 3), fills the slot of the **outermost** changed Restart frame only.
  Per-frame precision (DeepContinue respected, ancestors first, nothing beneath fired), no global,
  no cycle error, no ista hook into instances. The runtime primitive is "put into a slot found in a
  frame register", a tiny native.
- **No proxy at all:** the prelude already has a follower mechanism, `_converted`
  (`src/stdlib/prelude/prelude.ista:191`, `Follows` resolution): a future that settles when
  another does. Restart = dispose the old call's future, start the newest call, make the caller's
  future follow it. No per-call overhead at all, no ordering change for non-restarted calls; costs
  one runtime step at load.
- **Std "signal" primitive:** the put-and-take-back broadcast appears hand-rolled in
  `runtime.ista` (`takenOver` put + replace) and as `fanout`'s slot chain; a small std `Signal`
  (fire wakes current readers) would serve both and any proxy.

## By-product: duplication and design smells

- **Two broadcast mechanisms:** `runtime.ista` `_takeOver`/`_nextWork` ring-out slot vs `fanout`
  `Bus`; no shared "signal" unit (`docs/reuse/stdlib-and-natives.md` lists neither as reusable).
- **P10 rule 5 vs §16:** rule 5 restarts roots ("`Restart` on a root", rule 6), §16 says "An
  instance's root call … never disposed". One must change.
- **P10 rule 5 "in one commit"** has no mechanism: commits happen at each park; disposal plus re-call
  of nested frames spans segments unless the loader does it all in one load step.
- **P10 hashing vs generated code:** if the implementation split is generated, rule 2's "versions
  of the `Inline` functions it reaches" must exclude it, or the proxy changes with every body.
- **`runtime.version()`** doc ("fixed for its life", runtime.ista) and `activation.ts:91`'s
  one-program-per-instance refusal are the current wall P10 removes; any design touches both.
- **Generated names:** source names must be camelCase (error 4013 on `implOf_f`); generated
  declarations need a `_`-prefixed std-like name scheme (`_jobs` precedent) or hidden entries.
