---
name: session-autonomy
description: when the user says "don't wait on me" for a session, decide everything yourself and run a watchdog for hung agents/tests
metadata:
  type: feedback
---

When the user says "don't wait on me in any case" (flaky-debt session, 2026-11-30), make every decision yourself, spec ones included, and record them in the work folder's decisions file instead of asking.

**Why:** the user wants the run to finish unattended; asking stalls six parallel partitions.

**How to apply:** session-scoped only; also schedule a recurring watchdog (CronCreate, ~20 min) that checks hcom agents and kills hung vitest/node runs.
