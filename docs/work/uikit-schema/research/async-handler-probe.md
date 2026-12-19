---
description: probe proving a view's pressed async handler can run as its own task beside the view's receive loop — read before changing view-instance or `run` actions
status: active
last_updated: 2026-12-19
---
# Async handler probe (`ista test` on `research/async-handler-probe.test.ista`)

Result: `draw n=5 (edit) | draw n=105 (handler step)`.
- A press starts the handler with `hold start { await act.run(); steps.send(()) }`; the loop `select`s over inputs and the handler's steps.
- While the handler awaits (a 20ms delay), the loop serves an edit (`n=5`): inputs are not blocked.
- The handler's later write (`n = n + 100`) is seen, and its step wakes the loop to draw.
- The handler is an `inert ista async fn` capturing a `shared struct` (as views' states are): accepted. It can't capture an `Inbox` (not inert, error 5644), so awaiting goes through kernel functions (`modal`, queries), not captured inboxes.
- Settled in P2b, by the real views (`views/show.slow.test.ts`, "draw what a handler set before it waits"): the probe only woke the loop at the handler's end; the view instance now draws before every await of an effect (`callUp`, `modal`), so a write before the await shows on its own.
- Not probed (P2b built and tested it instead): a view instance spawning a child instance in the browser executor, and the platform placing it (P2b's own risk; the host already runs spawned view instances there).
