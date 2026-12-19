---
description: decisions the lead made on the human's behalf during uikit-schema's autopilot — read to review them
status: active
last_updated: 2026-12-19
---
# Decisions made on autopilot

## Action builders renamed `responds` / `calls`
- **Question:** handler effects `respond(value)` / `call(fn, arg)` clash with the action builders of the same names and parameters (ista can't overload on result type).
- **Decided:** builders are `responds(x)` / `calls(fn, arg)` (`button("Send", calls(sendRequest, request))`); handlers use `respond` / `await call`. (Approved by the lead just before autopilot; recorded here.)
- **Alternatives:** keep builders, handlers write `await perform(call(f, x))` (longer in every handler).
- **Shows in:** kit-design.md §4, every button call site.

## P2a's debts paid inside the task
- **Question:** P2a's reviewer filed Q253 (two hand-rolled observable stores) and Q254 (three optional-prop witness pairs) in tracker.md; the task's rule is that no debt outlives it.
- **Decided:** P2c pays Q253 (it owns the toast UI and touches platform/web), P2b pays Q254 (it owns kit/component.ista's neighbours). Each ticks its row.
- **Alternatives:** a cleanup phase at the end (more branch overhead); leaving them in tracker.md (breaks the rule).
- **Shows in:** P2c and P2b reports.
