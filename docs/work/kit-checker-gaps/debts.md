---
description: debts kit-checker-gaps made or found, each paid before the task is done — read before closing a phase or the task
status: active
last_updated: 2026-12-17
---
# Debts

- [ ] (p1e) A take a mock's replacement gives back (a mocked `receive` returning an inbox's future,
  `testing.FakeQueue`) is served as `remote-calls.ts` follows it, not as the caller's code awaits the
  follower, so such a receive losing a `select` still consumes its message, as every take did before
  B651's fix. The fix: run the answer's `awaited` hooks when the caller's follower future is awaited
  (a hook on the follower, which the prelude's `_awaitedBy` reaches through a native), not at follow
  time.
