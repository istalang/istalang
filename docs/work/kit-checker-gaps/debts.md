---
description: debts kit-checker-gaps made or found, each paid before the task is done — read before closing a phase or the task
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-17
last_updated: 2026-12-17
tags: [debts, kit-checker-gaps]
---
# Debts

- [ ] (p1e) A take a mock's replacement gives back (a mocked `receive` returning an inbox's future,
  `testing.FakeQueue`) counts as taken (`_taken`, through `_followed`) from the moment
  `remote-calls.ts` follows it, not from when the caller's code awaits the follower, so such a
  receive losing a `select` still consumes its message. The fix makes the follower a taker only
  while the caller's own waiter on it may decide: the answer's standing must read the caller's
  follower, across instances (an arrival), which the cross-instance follower protocol doesn't carry
  yet.
- [ ] (p1e review) B550's `handedTo` is a diagnostic string carried in runtime state: a string
  constant emitted at every await site and persisted in every pending case resolution
  (`_Decides.Case`), only to name an `onAwait` in a panic that rarely fires. Question for the lead:
  keep it, or name the site through what the Definition already knows (a per-wait-site table
  lowering writes), so snapshots and emitted code carry no message text.
- [ ] (p1e, old) `checker/rules/flow/build/builder/flow-builder.ts` stands over the 400-line cap
  (429 lines on main; p1e's `operations()` makes it 434): split along its capabilities (values and
  temporaries, blocks and exits, views) before it grows again.
