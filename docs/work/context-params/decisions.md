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

## Pre-existing: a wrapped function value doesn't hand a `mut` parameter over

- **Question:** P2a's QA found that `wrappingEntry` copies on a callee's write to a `mut` parameter, under the holder test mode. The bug predates P1. Should this task fix it?
- **Decided:** yes. An `expert` fixes it on the task branch after P2b merges, before the merge review.
- **Why:** this task reworks the wrap (the context conversion goes through it), and debts don't carry over.
- **Alternatives:**
  - a todo.md item (rejected: the wrap is ours now);
  - folding it into P2b (rejected: off P2b's scope, and it would mix with its review).
- **Shows in:** debts.md line 2, plus a fix commit on the task branch.
