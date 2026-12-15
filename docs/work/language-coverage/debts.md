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
- [ ] `test/conformance/combinations/dense.sweep.test.ts` and `src/runtime/run/aliasing.test.ts` run the same three modes (counts audited with copy causes checked, copying every write, crashing at every await) on two run paths: the goldens' pipeline and `startToEnd`/`testRuntime`. P5, folding the second run path (design §7), points aliasing's at the pipeline and shares one table of modes.
