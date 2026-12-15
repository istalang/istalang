---
description: debts the language-coverage task made or found, each paid before the task is done
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [debts, language-coverage]
---

# Debts

- [ ] Rename `slowTestTimeout` to `longTestTimeout` (test/timeouts.ts calls it the long limit since p1b; "slow" now names the slow project). One `tsm rename`. Left in p1b because it rewrites the test files P1a and P3 edit side by side; P5, after the moves.
- [ ] Conformance batches are one program, so a program-wide rule leaks between their cases: a checked module declaring a transient that may hold a future (`07-variables-and-references/01-variables/invalid-transients.ista`) makes every async future of the batch hold it (§16), and a case writing a future into a handle its call may reach is refused batched while accepted alone; `-u` then can't settle its markers. Found by p3c; no committed case hits it now. Batch modules declaring transients apart, or check such cases alone (`harness/batch.ts`), in P5.
