---
name: dry-cohesion-first
description: DRY and cohesion are the top code-quality priority; debt must not be created, and any a phase creates is fixed in that same phase — a later cleanup phase is the last resort
metadata:
  type: feedback
---

DRY and cohesion by feature are the number-one priority. A phase must not create code-quality debt
(duplication, two shapes for one concept, one concern scattered across places); whatever its examiners
find in its own diff, it fixes before it lands. Deferring to a later phase is the last resort, for debt
that predates the phase or that its scope can't reach — never the planned workflow.

**Why:** the user, 2026-11-21, during proposal 21. A cleanup phase was approved for debt already filed
across phases, then the user corrected the lesson: debt is fixed in the phase that made it, and a later
phase is the exception.

**How to apply:** every implementer brief and examiner round treats a DRY/cohesion finding in the
phase's own diff as blocking, not as filed debt. Only file what the phase didn't create or can't
reach, and say why. When reporting, call out smeared complexity and propose consolidating it now.
2026-11-28 (packages K3) the user repeated it: "make sure to not defer any debt made, everything
must be paid where they are created" — even when the fix lands in a file another in-flight phase
owns; the other phase rebases. Never file a phase's own debt in the tracker.
Related: [[simplicity-first]], [[defer-fixes]], [[coordination]].
2026-12-13 (visible-copies, autopilot) broken again: I filed each phase's review findings into debts.md
and merged, so the task neared its end with ~12 open debts. The user: "each phase is supposed to pay the
debts it creates! not accumulate debts until the task is finished in a shitty state". Autopilot is no
exception: a phase with an open debt of its own does not merge; a debt already merged reopens its phase
(`herd phase reopen`). "Debt: X" in an autopilot decision is the same violation.
