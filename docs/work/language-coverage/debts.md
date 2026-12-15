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
- [ ] (reviewer, p3g) `uncovered-codes.ts` was seeded by catalog block, not by the chapter stating each rule (binder 40xx all under `// 13`: 4001, 4011–4014, 4019–4021, 4025 belong to ch 02/04/05/07/11), and the stale check makes covering a code delete a line in another phase's group. Contracts promise line-disjoint groups. Lead: regroup the seed by rule chapter, and state who removes a code that a moved case covers outside its own chapter.
- [ ] (reviewer, p3g) `spec-questions.md` didn't exist at fork. p3g created it with front-matter, and every P3 phase that files a question will create it too (add/add conflict at merge). Lead: expect the conflict, or seed the file on the task branch.
- [ ] One event-log helper for conformance programs. `fn note(log: Shared<Array<String>>, text: String)` (plus `newLog`) is hand-copied into 25+ `.ista` files of the tree (ch07, ch15, ch16; p3e's `04-select/select-cases.test.ista` adds one more), since a conformance file can't import a shared module. Give `/std/testing` a recorder, or let the tree share one helper module, then replace the copies. Lead decides; P5 or a follow-up. (p3e review)
- [ ] `src/compiler/proposal-8-behaviour.test.ts` spells the `live main` that runs an `ista _main` (`runtime.run(runtime.id()) _main()`) as a string literal 4 times. Make it one helper when P5 moves the TS run helpers onto the batched primitive. (p3e review)
