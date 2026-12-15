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
- [ ] Contract gap (found in p3d review): `harness/coverage.test.ts` fails on a listed code the tree now covers, so a phase whose moved cases cover another chapter's code must delete that chapter's line in `uncovered-codes.ts` (p3d removed p3a/p3b/p3c/p3e/p3f entries), contradicting `contracts.md`'s "a phase edits only its own chapters' groups". Lead: amend the contract (the mover deletes, or stale entries are cleaned at merge).
- [ ] Format gap (found in p3d review): a suite can't carry a warning, so a run test whose program warns becomes a whole-program file with the `import * as runtime` / `live async fn main() … _main()` boilerplate (~300 files across chapters). Lead/P5: either suites accept marked warnings, or the runner supplies the live `main` so a whole program states only its body.
