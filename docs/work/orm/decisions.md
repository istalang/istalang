---
description: decisions made on Arash's behalf while the orm task ran on autopilot; read to review them
status: active
applies_to: orm task
last_updated: 2026-12-25
tags: [decisions, orm]
---

# Decisions made on autopilot

From 2026-12-25. Arash approved the plan and asked for autopilot to the end, with every final test passing and no merge into `main`.

## A schema takes its tables, not their `info`

- **Question:** `Schema.of([users.info, teams.info])` can't be a constant: a field of a constant is no compile-time value.
- **Decided:** `Schema.of([users, teams])`, which takes any table by a small trait. Shorter to write, and it is a constant.
- **Alternatives:** a function called at each use; letting the compiler read a constant's field, more work than it's worth here.
- **Where:** `design.md` §2, P2a.
