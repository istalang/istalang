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

## What completion reads after a joined call fails (P3)

- **Question:** with targets joined, `createAndKeep<Phantom<LiveResource>>().tag` reads `tag` on `Phantom<LiveResource>` (denoted), then the call fails its conformance at settle and is recorded as the error type; completion reads the receiver's recorded error type and offers nothing, while the corpus sweep expects every denoted member offered. Diagnostics are unchanged.
- **Decided:** (a) the checker records, per member access, the receiver type its lookup ran on (re-recorded when its scope settles); completion reads that, so tools see what the checker read. Completion keeps one source per access: the lookup's type where an access recorded one, the target's type only where none was (text not checked as an access).
- **Why:** it matches what the checker actually did and gives the better editor answer (members of the declared result even when the call errs, as TypeScript does); it touches no diagnostic convention.
- **Alternatives:** (b) a failed call keeps its closed settled type as its record: changes the error-cascade convention for every failed call; (c) restrict the sweep to receivers not in error: hides the inconsistency.
- **Shows in:** P3's member-access records and completion's receiver read.

## Merge review triage

- **Question:** keriza's merge review: four must-fix items (what "standing" means in fixing; one home for "record now, write again once solved"; dead `VariableTable.isBorrowed`; completion's three receiver sources), debts Q251–Q253 filed by it, Q250 filed by P3's reviewer, two nits (`membersReadNow`'s side-effecting predicate; architecture.md's 200-word inference bullet), and two root causes (ownership as three questions under one flag; tool facts written as side effects of checking).
- **Decided:** fix all four must-fix items, pay Q251–Q253 (debt this task made), fix both nits, and name the three ownership questions apart in fixing (whose policy, who may fix now, whose solve holds it open) as finding 1's fix. Q250 stays in the tracker beside Q249, as one item: tool facts derived from the solution at read time is one refactor across every tool record, not this task's.
- **Why:** this task's debts are paid before it is done; Q250 is a new instance of Q249's pattern, and fixing it alone would leave two ways of writing tool facts (a double standard) until Q249 is done.
- **Alternatives:** filing Q251–Q253 and the nits (debt carried over); doing Q249+Q250 here (widens the task into tools records).
- **Who:** dane (P2's author) the ownership items (finding 1, Q253) and Q252; zobome (P3's) findings 2–4, Q251, the `membersReadNow` nit; the lead the architecture.md split, after both.

## Tracker id Q248 reused on main

- **Question:** this task's plan and design call link targets joining "Q248"; main meanwhile filed an unrelated Q248 (`npm run citations` missing a deleted symbol). Our Q248 never reached main.
- **Decided:** main's Q248 keeps the id; this task's docs keep their wording, read as "the link-target item the plan review filed", now done. Q246 and Q247 are removed from the tracker as done.
- **Alternatives:** renumbering main's item (not this task's to change).

## Main's cohesion violation fixed here

- **Question:** after merging main, verify failed on cohesion: `src/formatter/layout/lists.ts` has 11 exports (main's 10d0fb071), not this task's code, and it blocks this task's verify.
- **Decided:** un-export `ListEnds`, used only inside lists.ts, in one commit on this branch.
- **Why:** a one-word change that keeps main's own rule; waiting on another task would stall this one on a red main.
- **Alternatives:** a `tsm.json` exception (a reason would be invented); leaving main red.
