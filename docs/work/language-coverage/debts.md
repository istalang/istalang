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
- [ ] `test/conformance/uncovered-codes.ts`: the `// 06-functions` group holds ten codes whose rules other chapters state (5126 §4.1, 5127 §8.3, 5128 §4.6, 5136 §4.6, 5137 §8.2, 5140 §4.2, 5141 §8.2, 5142 §8.1, 5380 §8.1, 5381 §8.1), against the contract's "a code belongs to the chapter whose section states its rule". p3b could not edit other groups; the lead moves them into their groups at merge, so p3a/p3d see them in their own lists (p3b review).
