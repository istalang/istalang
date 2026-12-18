---
description: kit-checker-gaps design, Crash-mode re-runs (P2g, `runtime/run`, `runtime/host/instances`, `runtime/testing`) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Crash-mode re-runs (P2g, `runtime/run`, `runtime/host/instances`, `runtime/testing`)

One contract (§14, §18): a segment run again from its snapshot takes what arrived as its first run
did. Nothing the run needs after a wait lives outside what a snapshot writes or derives, or outside
the segment's arrivals. What a segment does to others is not undone: its run again makes its calls
again, a host's extern's and a mock's alike (§14, §18 "as a host's extern is called"; decided by
the lead, 2026-12-18), so `crashEveryAwait` changes an outcome only where a test counts such calls.
Each item is root-cause first; the phase states for each which state was lost and which side of
the contract now carries it.
- **R1 · B301.** `settleTogether` meets an entry whose `listeners` is undefined
  (`executions/settling.ts`): a `Cell`. A run's asks of the world (an end watch) outlived the run:
  one made by a discarded segment was handed on by id to the run read back in its stead, and on to
  later ones, where the segment run again had given that id to another object. Carried now by the
  arrivals: a replaced run hands on only turns on objects its successor read back, and a run read
  back in the same world takes over its predecessor's asks instead of asking again; one read back
  fresh asks again (`EndWatches.askAgain`).
- **R2 · B805.** A mock replacement's answers to calls from other instances are not among the
  holder's arrivals, so a re-run of the test's segment finds none. Target: a call from another
  instance is an input of the holder's segment (`World.callIn`), and a future it answers with is
  answered as a call into the holder is (an invocation, which a read-back keeps by its future's
  id), followed by a future of the caller's that a read-back caller takes over. The p1e debt (a
  remote follower counts as a taker from follow time; the follower protocol must carry the caller's
  interest) rides the same protocol and is paid here: the caller tells the holder whether its code
  waits on the follower (`_taken`), as an effect of its committed segment.
- **R3 · B803.** A context that panicked answers a later call after a re-run with the call's value
  instead of `Err` (§17.1). Its panicked state must be in what a re-run restores (snapshot) or
  derived from it.
- `context-after-panic.ista` drops its `#@ modes: -crashEveryAwait` opt-out, and
  `functions.test.ista` and `re-runs.test.ista` theirs, their one case counting a crashing caller's
  calls of a mock set apart with the opt-out (`started-mocked.test.ista`,
  `disposed-at-await.test.ista`); `mocks-across-instances.test.ista` and
  `spawn-options.test.ista`, most of whose cases count such calls, keep it, its reason now §14's
  call made again. The B301 and B805 repros' crashing runs give each such call twice.
