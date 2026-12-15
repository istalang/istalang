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
- [ ] `-u` (`test/conformance/harness/stated.ts` `withMarkers`) writes several diagnostics of one line as one marker line (`#~^ 5025 \`_\` #~^ 5607 …`), against design §1's one marker per line; it should write `#~^`, `#~^^`, … each on its own line. Found by p3i, which split them by hand.
- [ ] Whole-program conformance runs live code on a real clock while suites run on the manual clock (`test/conformance/harness/batch.ts`): two clocks for one runner. Moving `stdlib/futures/futures.test.ts` into `19-standard-library/02-standard-modules/futures-live.ista` had to weaken its retry assertion from the exact schedule `[0, 1000, 3000]` to lower bounds, shrink every wait to ms, and makes its order rest on wall-clock timers. Run whole programs on the manual clock too, then restore the exact schedule. Found by p3i's review.
- [ ] `/std/testing` has no unwrap-or-panic for a `Result`, so std suites each hand-roll one (`parsed`/`identity` in json, `parsed` in time, `d` in decimal, `finishedWith` in random, `unwrapped` in context-id.ista). One `/std/testing` function replaces them. Found by p3i's review.
- [ ] `npx vitest run --project slow test/corpus-isolation.sweep.test.ts` fails after the p3g merge for a file under `test/conformance/12-errors-and-panics/00-errors-and-panics/` (the test name is cut at `00-errors-and-pani…`; rerun with `--reporter=verbose` for the file): a module it reports unmarked or unmatched diagnostics in the whole-tree project. p3g's, found by p3i's QA; p3i's own files pass.
- [ ] The conformance tree keys a test module `<name>.test.ista` (`test/conformance/harness/tree.ts` `moduleKeyOf`, and `src/compiler/program/program.test-kit.ts`, whose in-memory loader tells a test module by its key's `.test.ista`), while a project keys it `/pkg/<name>.test`, as §17.3 spells a module's path. So the tree runs test modules under ids no project gives them: a test module's own places read `/pkg/…/x.test.ista:l:c` where `ista test` reads `/pkg/…/x.test:l:c`, and B804 (a check by a module id's `.test.ista`) passes in the tree while failing every project. Key test modules as a project does, the in-memory loader taking `isTest` from the file, not the key. Found in p3h, whose tests name places in non-test modules only (`18-testing/00-testing/program-under-test.ista`).
