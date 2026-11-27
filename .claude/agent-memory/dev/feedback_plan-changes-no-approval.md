---
name: plan-changes-no-approval
description: tech-lead updates plan.md/phases.md/design.md mid-flight without waiting for the human, as long as only the plan changes (not the proposal/spec behaviour)
metadata:
  type: feedback
---

Change the plan docs (plan.md, phases.md, design.md: phase scope, ordering, contracts between
phases) on your own and tell the human afterwards; don't wait for approval. Proposal or spec wording
that changes behaviour still goes to the human.

**Why:** the user, 2026-11-28, packages (proposal 18): "don't wait for my approval as long as only
plan is changing". Overrides the tech-lead rule that plan.md needs re-approval.

**How to apply:** fork deviations and contract amendments → update the docs, broadcast to affected
forks, report in one line. Related: [[coordination]], [[dry-cohesion-first]].
