---
description: bugs found while examining a todo-backlog phase that lie outside that phase's issues — read before closing the task or planning its follow-up
status: active
applies_to: todo-backlog
last_verified: 2026-12-25
last_updated: 2026-12-25
tags: [todo-backlog, debts]
---

# todo-backlog: debts

- [x] P7 QA: one store row the runtime can't parse (not a snapshot, or one of another format version) stopped `Host.resume()`, `frozen()` and `versions()`, which caught only a `Refusal`. Paid in P7: `#standing` takes a `FormatError` as it takes a refusal (`src/hosting/host.ts`, host.test.ts "tells of a row that is no snapshot").
