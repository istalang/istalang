---
name: cheap-gates-and-stalled-qa
description: parallel forks must run cohesion/knip before ff; long property runs leave QA agents idle — watchdog nudges them
metadata:
  type: feedback
---

Implementer briefs say: before ff the integration branch, run typecheck, lint, `npm run cohesion` and knip, plus affected tests only (never whole suites when several partitions run in parallel).

**Why:** in flaky-debt (2026-11-30) three merges failed the lead's verify on cohesion or knip alone, and six parallel whole-suite runs pushed load past 130, turning tests into timeouts. QA agents running 20k-property runs in the background repeatedly went idle and never read the result, blocking their implementer.

**How to apply:** state the gates in the fork brief; when parallel, a watchdog checks for idle examiners with no vitest process running and nudges them to read their finished runs. Timeouts in a loaded verify: compare the test alone on main vs branch before calling it a regression. See [[session-autonomy]].
