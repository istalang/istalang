---
name: examiners-fork-pana
description: type-consumers phases — both review and QA are forks of the plan reviewer session (tc-plan-pana), not fresh agents
metadata:
  type: feedback
---

For type-consumers phases, every examiner — reviewer and QA alike — is a fork of tc-plan-pana (the plan reviewer), each given its own brief.

**Why:** the human wants examiners to start from the session that already knows the plan; said "for qa too, fork from the same base pana session" (2026-11-22).

**How to apply:** implementer briefs say "fork tc-plan-pana for review and for QA"; don't spawn `--agent qa` fresh. Related: [[reuse-examiners]].
