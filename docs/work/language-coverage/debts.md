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
- [ ] Let a `.test.ista` carry `#~` markers and still run (harness/tree.ts `kindOf` makes a marked suite `checked`, never run). Today a suite whose cases draw warnings splits into `<rule>-cases.ista` + a suite importing every case by name (p3f: 14 such pairs, import lists of 30+ names, preludes copied into the rule's reject file too). One kind "suite with markers" deletes the split. Owner: lead (harness is P1a's); found by p3f review.
