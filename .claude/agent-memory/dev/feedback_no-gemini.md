---
name: no-gemini
description: no Gemini/agy reviewer — plan and code reviews use Claude reviewers only
metadata:
  type: feedback
---

Never spawn a Gemini (`agy`/antigravity) reviewer; second reviewers, when wanted, are Claude.

**Why:** the user dropped it on 2026-11-30 after Gemini access kept failing with 403.

**How to apply:** plan reviews and merge reviews go to cold Claude `reviewer` agents only.
