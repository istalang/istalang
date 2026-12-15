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
- [ ] `-u` (`test/conformance/harness/stated.ts` `withMarkers`) writes several diagnostics of one line as one marker line (`#~^ 5025 \`_\` #~^ 5607 …`), against design §1's one marker per line; it should write `#~^`, `#~^^`, … each on its own line. Found by p3i, which split them by hand.
- [ ] Whole-program conformance runs live code on a real clock while suites run on the manual clock (`test/conformance/harness/batch.ts`): two clocks for one runner. Moving `stdlib/futures/futures.test.ts` into `19-standard-library/02-standard-modules/futures-live.ista` had to weaken its retry assertion from the exact schedule `[0, 1000, 3000]` to lower bounds, shrink every wait to ms, and makes its order rest on wall-clock timers. Run whole programs on the manual clock too, then restore the exact schedule. Found by p3i's review.
- [ ] `/std/testing` has no unwrap-or-panic for a `Result`, so std suites each hand-roll one (`parsed`/`identity` in json, `parsed` in time, `d` in decimal, `finishedWith` in random, `unwrapped` in context-id.ista). One `/std/testing` function replaces them. Found by p3i's review.
