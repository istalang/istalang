---
description: bugs found while examining a todo-backlog phase that lie outside that phase's issues — read before closing the task or planning its follow-up
status: active
applies_to: todo-backlog
last_verified: 2026-12-25
last_updated: 2026-12-25
tags: [todo-backlog, debts]
---

# todo-backlog: debts

| # | Found in | Debt |
|---|---|---|
| 1 | P7 QA | One snapshot text the runtime can't parse stops a host as H2's order did. `Host.resume()`, `frozen()` and `versions()` (`src/hosting/host.ts`, `#standing`) catch only a `Refusal`; `Runtime.inspect` throws a `FormatError` ("Not a istalang-snapshot text: it isn't JSON.") for a store row that isn't a snapshot, or is one of another format version, so the shop's server exits before listening and the others never start. Repro: `store.writeSnapshots(new Map([['broken', 'not a snapshot']]))`, then `new Host({ programs, store }).resume()` throws. H2 names only an order no build can take over, so it is left here. |
