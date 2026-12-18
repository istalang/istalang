---
description: kit-checker-gaps design, Crash-mode re-runs (P2g, `runtime/run`, `runtime/host/instances`, `runtime/testing`) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Crash-mode re-runs (P2g, `runtime/run`, `runtime/host/instances`, `runtime/testing`)

One contract (§14, §18): a segment run again from its snapshot takes what arrived as its first run
did, so `crashEveryAwait` changes no outcome. Nothing the run needs after a wait lives outside what
a snapshot writes or derives, or outside the segment's arrivals. Each item is root-cause first; the
phase states for each which state was lost and which side of the contract now carries it.
- **R1 · B301.** `settleTogether` meets an entry whose `listeners` is undefined
  (`executions/settling.ts`). `restore.ts` builds every future through `new Future`, which has
  `listeners`, so the triage's "restored future has no list" is unconfirmed: the entry is likely not
  a `Future` (a value resolved through a stale id, or a mock's replacement future made outside the
  run). Fix at the producer, not by a guard in `settleTogether`.
- **R2 · B805.** A mock replacement's answers to calls from other instances are not among the
  holder's arrivals, so a re-run of the test's segment finds none. Target: they arrive as any
  cross-instance answer does (`instances/remote-calls.ts`), recorded with the segment's arrivals.
  The p1e debt (a remote follower counts as a taker from follow time; the follower protocol must
  carry the caller's interest) rides the same protocol and is paid here.
- **R3 · B803.** A context that panicked answers a later call after a re-run with the call's value
  instead of `Err` (§17.1). Its panicked state must be in what a re-run restores (snapshot) or
  derived from it.
- Each case drops its `#@ modes: -crashEveryAwait` opt-out (`functions.test.ista`,
  `mocks-across-instances.test.ista`, `re-runs.test.ista`, `spawn-options.test.ista`,
  `context-after-panic.ista`), so the sweep's crash mode runs it.
