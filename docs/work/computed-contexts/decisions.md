# Decisions made on the human's behalf (autopilot)

## Steps: shown `current`, editable `revisit` (before autopilot, unreviewed by the human)
- Question: with edits routed only by a prop's declared type, how does Steps both show a stage and let a press on a done step move it?
- Decided: `current: Reactive<V>` (shown only), `revisit: Editable<V>?` (the state a press sets; absent = no revisit). Kitchen writes `steps(_stages, stage, revisit: stage)`.
- Why: plan review found that picking editability by the runtime member made any State passed to a display prop client-editable; a static type is the only safe rule.
- Alternatives: `current: Editable<V>` with read-only callers wrapping a value in a state (review.ista's stage comes from a query: awkward); two separate components.
- Shows in: `uikit/navigation/steps/*`, `ista/kitchen/navigation.ista` (p2).

## Pre-existing debts found by the task: tracker, not paid here
- Question: two debts the phases found already fail on main (never.ista:111's missing 5101; hosted-app slow tests near their hook limits). Pay them in this task or not?
- Decided: filed in the project tracker as B916 and B917, ticked in debts.md as moved.
- Why: neither comes from this task's diff nor touches its subject (context params / the kit's phases); fixing a checker trait bug and the slow-test build time would widen scope into unrelated subsystems.
- Alternatives: an expert pays both now (scope creep, longer task); leave them unticked (blocks task done).
- Shows in: docs/work/tracker.md B916, B917.

## Task debts paid in the task
- The `Handled.Edit` empty-path pun and the provisions-vs-fit split (`isBelow` vs `fitOf`) were made or touched by this task, so an expert (gonazo) pays both before the merge review.

## Merge review: context errors name the shape
- Question: 5553/5554 for a misplaced make/read named the kit's private `_Tracking`/`Scope`. Fix in the kit or the compiler?
- Decided: compiler, generically: a clause written as a shape is named by the shape in both errors; a phases.test.ts assertion on the message.
- Why: every library phasing its API by a context hits the same wording; the kit can't hide types the checker prints.
- Alternatives: public `Tracking`/`Scope` names in the kit (leaks internals into user vocabulary).
- Also: `Field` reads through the state's handle as `s()` does, so a handler across a remount reads one mount. Steps' doubled `stage` (review's question 2) stays, per the decision above.

## `herd task done` waits on main's checkout
- Question: `task done` refuses while the main checkout holds uncommitted work (proposals 10/24/31, docs/work/stable-persistence, upgrading-persistent-work), not this task's.
- Decided: leave it untouched and retry at each watchdog tick until it is committed.
- Why: it is someone else's work in flight; stashing or committing it could lose or misattribute it.
- Alternatives: stash it around the merge (risks another session's state).
