---
description: decisions the lead made on the human's behalf during autopilot of context-params — review these
owner: context-params lead
status: active
applies_to: istalang
last_verified: 2026-12-20
last_updated: 2026-12-20
tags: [decisions, context-params]
---

# Autopilot decisions

## Pre-existing biome `noExcessiveLinesPerFunction` in `transients.ts`

- **Question:** the function on main is 51 lines (limit 50) and unrelated to this task. Leave it or fix it?
- **Decided:** fix it in this task with a one-line structural commit before the merge review.
- **Why:** verify has to be green to merge, the fix is trivial, and a debt never carries over.
- **Alternatives:** a todo.md item for the human (rejected: it would leave main's lint red).
- **Shows in:** debts.md line 1, plus a refactor commit on the task branch.
