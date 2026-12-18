---
description: kit-checker-gaps design, Async traces (P2h, `runtime/run/compiled/traces.ts`, `codegen/program-debug.ts`, §12) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Async traces (P2h, `runtime/run/compiled/traces.ts`, `codegen/program-debug.ts`, §12)

- **H1 · Qp3g-1 + F35 (D4).** A trace after a wait lists the whole await chain: the frames since
  the segment resumed, then each frame awaiting the one before, through the frame awaiting the
  outermost, panics included. A future nobody awaits (a `start`ed call, a `select` case) ends the
  chain at its own frame. §12 states it.
- **H2 · where the chain comes from (root-cause first).** Not a caller link written on every live
  async call (F35's hot-path cost): the awaiter is known where a frame parks on a future, off the
  hot path. The phase first checks whether the run already holds it (a future's `waiting`, the
  execution parked on it, its park label → line through the debug information); else the park
  records the awaiting execution beside its label. Either way the chain is read at trace time only,
  and a re-run segment rebuilds it from restored frames, so traces match under `crashEveryAwait`
  (checked against P2g's contract: nothing the run needs after a wait lives outside the snapshot).
  Before building, the phase states whether its choice changes the snapshot body (plan.md § Seams).
- **H3.** A release build has no debug information, so its traces stay empty (§12); the chain is
  never walked there.
- **H4 · p1e debt (`handedTo`).** The dropped-resolver panic names its `onAwait` through the same
  debug information (a per-wait-site entry lowering writes), not a string constant in runtime
  state and every snapshot. Paid here, since this phase owns how a trace names a wait site.
- **H5 · B268 (root-cause first).** A host stack exhausted inside a runtime helper is a panic only
  where the Definition says one may happen (`definition/instructions/effects.ts` `mayPanic`). The
  phase lists which helpers can exhaust the stack (recursion over a value's depth, or calling
  compiled code) and picks one of: (a) those instructions say `mayPanic: true`; (b) one depth guard
  at compiled calls keeps the headroom helpers need, so the recursion panic is raised at a `call`
  (what `run/compiled/traces.ts` already assumes). (b) is preferred if the helpers' recursion is
  bounded; a deep value built in a test shows the chosen form.
- Cases: `traces.test.ista`'s async case expects `asyncCalling` and the test runner's frames; a
  panic after a wait shows its awaiters; an un-awaited `start` ends at its own frame.
