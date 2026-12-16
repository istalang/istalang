---
status: done
---
PHASE p3i — done

SHIPPED:
- **Moved.** The language-level cases of P3i's four owned TS files now live in suites and the
  tree; every assertion is kept, and the properties stay in TS.
  - `futures.test.ts` is deleted. Its mixed-kinds error became `19/02/invalid-futures-kinds.ista`;
    its live scenarios became `futures-live.ista` plus three `futures-live-panic-*.ista` files.
  - `json-union.test.ts` is now `json-literals.test.ts`, holding only the property. Its cases went
    to `json.test.ista` ("the Json union") and `19/02/invalid-json-{names,imports}.ista`.
  - `iteration.test.ts` keeps its properties. Its cases went to
    `08/04-built-in-traits/iterating.test.ista` and `03/01-literals/spreads.test.ista`.
  - `ranges.test.ts`: the cursor half moved to `19/03/range-cursors.ista`, covered by the
    crash-every-await mode. The host-crossing half stays in TS, cut down to the extern and its
    encoding.
- **Covered.** Research mapped 456 ch19 rules: 343 covered, 79 thin, 29 missing. Every thin and
  missing rule got a test, except those listed with a reason in
  `research/p3i-left-uncovered.md`.
  - Suites stay beside their modules: prelude (split into `arrays`, `maps`, `ranges` and
    `prelude`), strings, time, math (plus `home-methods`), decimal, regex, crypto, random, json,
    runtime, collections, futures (plus `retry` and `losers`), rpc, fanout and lifetimes.
  - Reject and whole-program files went under `19-standard-library/{01,02,03}`, `02-standard-modules`
    being new. They cover:
    - prelude rejects;
    - array methods arrays don't have;
    - decimal operands, math and `format` rejects;
    - WeakMap, log fields and isolate rejects;
    - slice ≡ range;
    - a context's `id`.
  - Ported from peer suites: test262's sort stability (11 and 513 elements) and the boundary cases
    of `at`, `join`, `pop`, `slice`, map ordering, set and delete, and string `at`.
- **Numbers.** `test:std` passes 352 tests (279 before), plus 2 failing as marked. The ch19 slice
  holds 46 tests. Every run mode of the slow sweep passes on P3i's subjects (248 tests), as do
  `fmt-corpus` and `corpus-isolation` (416).
- **Ratchets.** `19-standard-library/02-standard-modules` is gone from the uncovered sections. ch19
  had no uncovered codes.

DEVIATED:
- **Code 4009.** I deleted `[4009, 'not covered yet (p3g)']` from p3g's group of
  `uncovered-codes.ts`. The ratchet required it once `invalid-json-imports.ista` and
  `invalid-math.ista` marked 4009, and the lead's broadcast rule covers it.
- **Live retry assertion.** `futures-live.ista` asserts lower bounds on the retry waits (at least
  the backoff, then at least twice it) instead of the exact `[0, 1000, 3000]`. A whole program's
  live code runs on a real clock in the real-time mode, and its durations shrank to milliseconds
  for that reason. The exact schedule is still asserted for the ista kind in `retry.test.ista`
  (debt filed: two clocks in one runner).

PLAN IMPACT:
- **Std suites in the sweep.** Std test modules are sweep subjects, so the slow run modes check
  them too. A whole-program file's warnings must be marked: the quick runner doesn't check this,
  but `corpus-isolation` does.
- **Shared files.** `test/golden/conformance.json` gained three entries, for the futures panics.
  `tracker.md` and `spec-questions.md` (created here, under `# p3i`) are shared with other phases.

DEFERRED: none

DEBT FILED:
- `-u` (`withMarkers`) writes several diagnostics of one line as one marker line, against
  design §1. Found by p3i.
- Two clocks in one runner weaken moved live-code assertions (reviewer).
- `/std/testing` has no `Result` unwrap, so each suite hand-rolls one (reviewer).

BUGS FILED: B850 (`json.parse` reads a duplicate key whose values are equal), B851 (a whole number
written with a fraction loses digits). Both are `failing` in `json.test.ista`.

SPEC QUESTIONS: Qp3i-1 to Qp3i-22 in `spec-questions.md`.

QA (vurifo), first round:
VERDICT: fail — two slow-tier checks that pass on the base commit fail on files this phase added.
1. design §3, formatter round trip: invalid-json-imports.ista, where `ista fmt` merges the seven
   consecutive imports into one sorted import and so reorders the 4009 diagnostics (fmt-corpus
   sweep). 2. design §1, every warning marked: array-slices.ista held 14 unmarked 5915 warnings
   (corpus-isolation sweep).

QA (vurifo), recheck of 2530c9911:
VERDICT: pass
Both violations are fixed in `2530c9911`: `invalid-json-imports.ista` uses its formatted import
form, and `array-slices.ista` marks its slice warnings. The slow `fmt-corpus` and
`corpus-isolation` sweeps now pass (416 tests), and the ch19 quick slice passes (46 tests). I
recorded `herd verdict p3i approve`.

REVIEW (vufera), first round: changes required. The must-fix: the host half of ranges.test.ts's
restore case was lost. It also filed two debts, raised nits 1–8 and asked two questions; every one
was fixed or answered in 7bc4e53a9.

REVIEW (vufera), recheck of 7bc4e53a9: approve. "Range host crossing restored in ranges.test.ts,
untestable rows recorded in p3i-left-uncovered.md, nits fixed. The two debts (two clocks, Result
unwrap) stay filed in debts.md."

REVIEW (vufera), recheck of 2530c9911: approve. "Imports merged in their formatted form, and the
slice warnings are now marked one per call. No new findings."

RISK:
- `futures-live.ista` depends on real-clock timers in the real-time mode. Its margins are 40 ms,
  and QA passed it 6 times in parallel at load average about 60.
- `spec-questions.md` and `tracker.md` will conflict with other P3 phases at merge, but only by
  appended sections.
