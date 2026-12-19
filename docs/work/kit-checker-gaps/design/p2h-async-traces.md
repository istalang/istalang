---
description: kit-checker-gaps design, Async traces (P2h, `runtime/run/compiled/traces.ts`, `codegen/program-debug.ts`, §12) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Async traces (P2h, `runtime/run/compiled/traces.ts`, `codegen/program-debug.ts`, §12)

- **H1 · Qp3g-1 + F35 (D4).** A trace after a wait lists the whole await chain: the frames since
  the segment resumed, then each frame awaiting the one before, through the frame awaiting the
  outermost, panics included. A `select` waiting on a case's future continues the chain as an
  `await` does (lead, 2026-12-18: stopping there needed an IR flag read by traces alone); a future
  nothing awaits (a `start`ed call kept) ends it at its own frame. §12 states it.
- **H2 · where the chain comes from (root-cause first).** Not a caller link written on every live
  async call (F35's hot-path cost): the awaiter is known where a frame parks on a future, off the
  hot path. The phase first checks whether the run already holds it (a future's `waiting`, the
  execution parked on it, its park label → line through the debug information); else the park
  records the awaiting execution beside its label. Either way the chain is read at trace time only,
  and a re-run segment rebuilds it from restored frames, so traces match under `crashEveryAwait`
  (checked against P2g's contract: nothing the run needs after a wait lives outside the snapshot).
  Before building, the phase states whether its choice changes the snapshot body (plan.md § Seams).
  **Built:** the prelude's `_awaiting` takes the awaited future itself (it took a closure capturing
  it), so `Execution.awaiting` holds the futures a call waits on; `Executions.awaitChain` walks
  from the outermost running call to the parked call awaiting its future, and on, at trace time
  (a panic escaping every call, a live run's, records the call it escaped first). The snapshot
  body's shape is unchanged: `awaiting` was and is an array of persisted values, now the futures,
  whose identities the snapshot keeps.
- **H3.** A release build has no debug information, so its traces stay empty (§12); the chain is
  never walked there.
- **H4 · p1e debt (`handedTo`).** The dropped-resolver panic names no `onAwait`: its trace stands
  where the resolver was let go (the drop site; a prelude `dispose`, only the runtime's to call, is
  machinery as a private function is, so no trace shows it), which names who dropped
  it (§16), so no string sits in runtime state, snapshots or emitted code (lead, 2026-12-18). A
  per-wait-site table was rejected: a program-wide one needs its own renumbering when std entries
  are reused (std-reuse.ts), and a per-function one a merge rule when instances fold.
- **H5 · B268 (root-cause first).** A host stack exhausted inside a runtime helper is a panic only
  where the Definition says one may happen (`definition/instructions/effects.ts` `mayPanic`). The
  phase lists which helpers can exhaust the stack (recursion over a value's depth, or calling
  compiled code) and picks one of: (a) those instructions say `mayPanic: true`; (b) one depth guard
  at compiled calls keeps the headroom helpers need, so the recursion panic is raised at a `call`
  (what `run/compiled/traces.ts` already assumes). (b) is preferred if the helpers' recursion is
  bounded; a deep value built in a test shows the chosen form.
  **Chosen (lead, 2026-12-18): neither; the limit is stated.** Runtime walks over values use
  explicit stacks, so helper recursion is bounded, and a catch's clears are read only by a
  termination unwinding past panics: only a non-call line of the innermost frame of a recursion at
  the host's limit can leak, and only then. (a) puts nearly every owning register in every catch
  (nearly every line calls a helper); (b) is a counter with try/finally per entry, still trailing
  the host's real limit. `mayPanic`'s banner and §14 state it; a recursion building a value at each
  call panics at the innermost call, kept by a termination (`traces.test.ts`).
- Cases: `traces.test.ista`'s async case expects `asyncCalling` and the test runner's frames; a
  panic after a wait shows its awaiters; an un-awaited `start` ends at its own frame.
