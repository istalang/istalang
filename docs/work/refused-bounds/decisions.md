---
description: refused-bounds decisions made on the human's behalf during autopilot — review after the task
status: active
last_updated: 2026-12-17
---
# Decisions made on autopilot

## Where the out-of-scope findings go

- **Question:** B905 (false 5100 for a local declared inside `id(if …)`), Q249 (reading a written type records it for tools as a side effect), and four research findings outside the plan: head-only settling (`id(Bag{…}).put([1])`), a lambda's mark from the open expected mark (`box { l() }(1)` 5613), 5100 vs 5310 for one conflicting use, `handTo` dropping a refused bound silently.
- **Decided:** all stay or go in `docs/work/tracker.md`: B905 and Q249 as filed by P2's examiners; B906 (head-only settling), B907 (lambda mark), B908 (5100/5310 and `handTo`, to be rechecked since P2 notes refused uses on every path). None widens this task.
- **Why:** each is the same on main, so none is a regression of this task; the tracker is where the project keeps filed debt, and `todo.md` is the human's to edit.
- **Alternatives:** proposing them in `todo.md` (the human's file, not mine to edit); folding them into P3 (widens a phase already carrying Q248).
- **Shows in:** tracker.md B905, B906–B908, Q249.
