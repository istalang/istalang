---
name: wait-go-after-plan
description: after planning and plan review, wait for the human's explicit go before forking any implementer phase
metadata:
  type: feedback
---

Don't fork implementers once the plan reviewer approves; present the reviewed plan and wait for the human's explicit go.

**Why:** proposal 23 (2026-12-06): I forked phase 1 right after the reviewer's approval; the human stopped it ("don't begin"). plan.md needs the human's approval before execution.

**How to apply:** "plan, then spawn a reviewer" ends at the reviewed plan; implementation starts only on a separate go. Related: [[plan-review-after-approval]].
