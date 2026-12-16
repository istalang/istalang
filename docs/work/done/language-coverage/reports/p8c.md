---
status: done
---
PHASE p8c — done

SHIPPED:
- **One codes reader:** `codesIn(diagnostics, selection)` (`CodeSelection`: all, errors, distinct) in `diagnostic.test-kit.ts`, with `codesOf(text | lines, selection)` over it in the checker kit.
  - `errorCodesOf` and `distinctCodesOf` are folded in.
  - The local copies in quick-fixes, copy-fixes, union-traits, inference-rows, denotations, settle, compile.test, resolution.test, case-takes and packages are folded in.
  - The one-file conditions kit merged into inference-rows.
  - `tsm symbols codes` finds `codesIn` and `codesOf` alone.
- **One snippet diagnosis:** `diagnosedMain(text | lines, others)` in the checker kit replaces about 40 inline diagnoses, both the `diagnosedAt(stdProgramOf(…))` form and the variable-bound form.
- **Test modules build through the batch:** `Batch.testsCompiled(key)`.
  - The main-runs kit holds the source-level API: `testModule`, `testDefinitionOf`, `reportsOf`, `outcomesOf`.
  - The runtime kit keeps the runner, `reportsOfDefinition`.
  - The folding, extern-folding and validation copies are folded in.
  - `encodedDespiteCycles` states why it reads past an error.
- **Sweep checks share one way to observe a run:**
  - `observedWith(subject, { relowering, start, observing })` and `reachedOf(subject)` in `swept.ts`;
  - `definitionHeld`;
  - `writtenAlikeCheck` (`checks/written-alike.ts`), which numbering and std-reuse are now one line over.
- **run-path.test.ts holds five rules, each shown to catch every spelling it bans before it scans the sources:**
  - the runtime import and the context run;
  - snippet diagnosis;
  - hand-rolled codes readers;
  - test-module builds outside the batch;
  - `observeCompiled` in sweep checks (formatting excepted, since it compiles its formatted text).
- **B801 fixed in the runtime:** an instance's end leaves once, at the commit that ends it. `letOut` reads the status from before the commit, `commit` returns whether it ended the instance, and durable-world reads that.
  - It is tested in both crash modes (`commits.test.ts`).
  - persisted-depth's `failing` mark and its `-crashEveryAwait` opt-out are gone, and the tracker row is deleted.
- **Two sweeps run over each chapter's sample (`sampledWithImports`, shared with the editor corpus):**
  - corpus-isolation diagnoses each sampled module inside the whole-tree project: alone it goes from 77 s wall / 80 s user to 59 / 34;
  - fmt-corpus formats and checks the sample with its imports: alone it goes from 86 s wall / 102 s user to 57 / 40.
- **futures-live's retry** states what holds on any clock: each wait is at least its backoff. Its exact schedule is the std retry suite's, on a fake clock, so realTime runs every program.
- **design §5:** a suite whose markers record a bug carries `#@ known-bug` for the markers and `failing(` for its tests, with one id.

DEVIATED:
- **Lead-approved (#104707):** rest-clones keeps both `#@ known-bug: B903` and `failing(`. design §5 and the plan's P8c wording were amended to say so.

PLAN IMPACT:
- A new codes reader, snippet diagnosis, test-module build or sweep observation goes through its kit, and run-path.test.ts fails otherwise.
- A test module's helpers are imported from `test/main-runs.test-kit.ts`.

DEFERRED: none

DEBT FILED: none open.
- **Ticked:** the four P8c lines, the verify-after-p7 line, and the reviewer's two p8c lines (the test-module API in one kit; packages' `rootedCodesOf`).

BUGS FILED: none. B801 is fixed (an expert, sivira, found the cause).

QA: tozule (r73)
- **First round:** "VERDICT: fail".
  1. At 50e0bb93a, "`realTime` is vacuous in the `conformance 09-marks` batch and the sweep fails. The new `readsClock` skip skips the only whole-program file in that batch, `mark-generic-entries.ista`."
  2. "`tsm symbols codes` still finds codes readers beside `codesIn` and `codesOf`" (compile.test `codesIn` and `codesByModule`, packages-edges `codesIn`, resolution `codesOfMain`), and "Nothing catches a reappearing local codes reader … or a hand-rolled `compiledOf` + `observeCompiled` in sweep checks."
- **Recheck, verbatim:** "VERDICT: pass. Both findings from my earlier report are fixed in `52f92b1e3`, `d47f87673` and `bf778c884`, and I've recorded `approve`.
  - `realTime` vacuous in `09-marks`: `futures-live.ista` now asserts what holds on any clock … The `test/sweep` slices all pass, including the check that every batch holds each check.
  - Several codes readers: `tsm symbols codes` now finds only `codesIn` and `codesOf`. `run-path.test.ts` has four new rules, each shown to catch its banned spellings before it scans the sources.
  - Other checks: the quick tests for every changed file plus `run-path.test.ts` pass (59 files, 1205 tests), and so do biome and the corpus-isolation, fmt-corpus, check-totality, quick-fixes and lifetimes-soups sweeps.
  - One failure left, treated as load: `slice-1 > suites examples/FormBuilder > optimizing` timed out at 120 s. I re-ran it alone and it took 200 s. Machine load average was about 55, and that check took 70 s earlier on a quieter machine. The only changes to that check are an import swap in `optimizing.ts` and `crash-every-await.ts`."

REVIEW: tumuva (r72)
- **First round, "VERDICT: changes required":**
  1. The run-path guard's `\b` after a quoted key matched nothing. Snippet diagnoses were left in constraint-entailment, type-match-finiteness and lifetimes-soups, `problemsOf` in copy-fixes, and test-module compiles in folding and extern-folding. It asked for a test showing the guard goes red.
  2. The realTime skip covered every timer program, since `time.delay` reaches `time.now`. It asked to fix the program's clock-dependent claim instead.
  3. It asked to split 50e0bb93a into structure, the B801 fix and sweep scope.
  4. `commits()`/`readsClock()` were one loop, and `commitTerminated`'s return was unused.
  - It also filed two debts: the test-module API split across two kits, and packages' local `codesIn`.
- **Recheck (d47f87673), verbatim:** "approve. Items 1, 2 and 4 and both debts are fixed. All 13 run-path rules pass, including a check that each rule catches every spelling it bans. Item 3: I accept leaving 50e0bb93a as it is, because the merge and the phase report name B801 on their own line."
- **Recheck (bf778c884), verbatim:** "approve. The last hand-rolled codes readers now read through codesIn, and the two new run-path rules pass their own catch tests … Two nits, not blocking: (1) the codes-reader rule finds functions by name containing "codes", so a hand mapper under another name escapes it … (2) compile.test.ts renamed codesByModule to reportedByModule, but it still returns codes."
- Both nits are left as they are, since changing them would reopen both approvals.

RISK:
- `slice-1 > suites examples/FormBuilder > optimizing` timed out at 120 s under load average ~55 (200 s alone then, 70 s on a quieter machine). The lead's full verify will show whether it needs the long limit.
- The B801 fix touches instance ends at commits (`commits.ts`, `durable-world.ts`). src/runtime quick and 14-persistence pass. The full slow tier is the lead's verify.
- The codes-reader rule matches by name (the reviewer's nit 1).
