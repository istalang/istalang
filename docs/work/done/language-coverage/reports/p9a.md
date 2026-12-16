---
status: done
---
PHASE p9a — done

SHIPPED:
- **Both projects run unisolated** (vitest.config.ts): slow now reuses a worker's module graph across files as quick already did; the banner states the rule.
- **Kit cleanups bound to the file running** (`test/teardowns.ts`, `test/teardowns-setup.ts`): `whenTestDone` / `whenFileDone` queues, drained by a setup file vitest runs before every file. The project, server and built-program kits use them; their old top-level hooks bound to the first file of a worker alone, so unisolated slow leaked language servers (the OOM) and deleted the shared corpus under later files. `test/teardowns.test.ts` bans top-level hooks in shared modules and shows each queue draining (red without the setup file).
- **The editor corpus is the run's** (`test/corpus-setup.ts`, slow globalSetup): written once per run with `writtenProject`, provided as `corpusDirectory`, removed in its teardown. A fork worker is SIGTERM'd past its exit listeners, so no worker-lifetime cleanup exists.
- **Quick's long poles cut at their cause:**
  - `compile.test.ts` diagnosed-alone: each chapter's sample as one batch, cases loaded and asked in reverse (104 s → 27 s).
  - `accepted-aliases.test.ts`: 20 draws, each a batch of up to 30 generated programs; the accepted ones lower as a batch of their own (78 s → 14 s). `parameterTypesOf` (check.test-kit) takes a module key.
  - `whitespace.test.ts`: deepest nodes indexed once per input instead of a search per gap (62 s → 8 s).
- **cut-names debt paid:** a stable `sampleOf` sample of the 10,067 cuts (one in 32, ~315) as one batch (35–70 s → 13 s).

MEASURED (same base, heavy lock, per project as `npm test` runs it; CPU = user time of the run):

| | before | after |
|---|---|---|
| quick wall | 180.8 s | 160.8 s (−11%) |
| quick CPU | 1179 s | 1082 s (−8%) |
| slow wall | 1106 s | 856 s (−23%) |
| slow CPU | 6505 s | 5544 s (−15%) |

The after numbers are the shuffled per-project runs (seed 4242), every test passing. An earlier after-run of slow under other worktrees' load took 1162 s wall / 5789 s CPU. Before: quick 1 failed file (FormBuilder, no dist), slow 5 failed files (P8c's and P8a's, since merged).

ORDER: quick and slow each pass shuffled on their own (seed 4242: 475 + 145 files), where workers carry state across files; a whole-run shuffle (620 files, 34,775 tests) passed too, but interleaves the projects, so vitest gives most files a fresh worker there (a worker serves one project), which makes it a weak order test. Unshuffled, the sequencer keeps each project's files together, so verify reuses workers.

HEAP: per worker it levels off at 2.4–2.9 GB (slow) and up to 2.7 GB (quick) whether a worker ran 6 files or 22, under V8's 4.2 GB default; no ceiling is set.

DEVIATED:     P9a widened (mifu, decisions.md): quick already ran unisolated, so P9a cut quick's long poles too. Running against `dist` was not done: transform is 1–2% of a run.
PLAN IMPACT:  Kits clean up through `test/teardowns.ts`; state every file shares and something must remove belongs to a globalSetup (run lifetime). Quick is now throughput-bound (≈1,600 s of work over 11 workers), not pole-bound: further wall time comes from total work. The next per-program corpus loops (e.g. constraint-scope's "records never keep a variable" over every corpus program, one program each) are the same pattern batching cut.
DEFERRED:     none
DEBT FILED:   none open; paid: cut-names unseeded draws (line 78), slow-tier heap ceiling (line 79, reviewer-filed).
QA:           VERDICT: pass

I recorded `herd verdict p9a approve`.

VIOLATIONS
none.

I ran these checks and added no tests:
- **Quick tier:** `--project quick --sequence.shuffle.files --sequence.seed=12345` gave 475 files and 10497 tests passed. This was a full run in a shuffled file order.
- **Slow tier, unisolated:** `--project slow --sequence.shuffle.files --sequence.seed=777` gave 24264 tests passed and 3 failed on timeouts, plus 2 more files whose `beforeAll` hooks timed out. Load average was 40–60 on 12 cores.
  - The 3 timeouts were in `check-totality.sweep.test.ts`, `references.sweep.test.ts` and `slice-1.sweep.test.ts` ("suites examples/FormBuilder" › optimizing, 167 s).
  - The 2 hook timeouts were in `sample.slow.test.ts` and `fmt-corpus.sweep.test.ts`.
  - I reran the first four files together, and all passed. `slice-1` was not rerun.
  - I ran check-totality and references twice, once unisolated and once with `--isolate`. Unisolated took 23 s and 15.8 s. Isolated took 21.8 s and 15.4 s. So the timeouts came from load, not from unisolation.
- **Teardown rule:** `test/teardowns.test.ts` passed, and I found no top-level hook in a shared module.
- **`accepted-aliases` batches:** a temporary count showed non-vacuous batches, up to 10 of 28 programs accepted. I restored the file afterwards.

E2E TESTS ADDED
None. The quick suite already covers the behaviour through `test/teardowns.test.ts` and the batched long-pole tests.

UNCOVERED
- **Before/after numbers:** the criterion wants quick wall time and slow summed CPU, measured before and after on one base under the heavy lock, with the numbers in the report. `docs/work/language-coverage/reports/p9a.md` doesn't exist yet, so I couldn't check it. Load was too high for me to measure meaningfully.
- **Untracked files:** `p9a-measure-setup.ts` and `p9a-measure.config.ts` sit untracked in the worktree root. Remove them before merge, or move them out of the repo.
- **Slow-tier headroom:** under heavy load the slow tier hit its 120 s limits, and check-totality took 81 s of 120 s even in the 4-file rerun. Unisolation is not the cause, but the headroom is thin.

ROOT CAUSES
None.
QA recheck:   (r80 zafila) of the commits since eeb6735, through d13436a3c (task branch with p9b merged in): "zafila (r80) recorded approve on p9a."
REVIEW:       (r79 zumabo) recheck of a7f2c6aca: APPROVE. corpus-setup.ts now sits under test/; depcruise src is clean; config, kit banner and reuse line point at the new path. The heap debt stays open until the per-worker heap measurement settles it. As always, check this yourself.
              First round (changes required): whenWorkerDone never ran (fork SIGTERM) → corpus moved to a globalSetup; local parameterTypesOf → kit's generalized; 8 GB ceiling filed as debt; Q1 reversal confound (comment states it, order sweep cited); Q2 queue-drain tests added. Second round: corpus-setup.ts in src broke depcruise → moved under test/.
MERGE:        p9b's shared corpus workspace builds on `corpus.directory`, now the run's (test/corpus-setup.ts); editor-corpus slices 1–2 and hover.test pass in one worker (2074 tests).
RISK:         Slow-tier 120 s limits are thin under heavy concurrent load (QA saw 5 timeouts at load 40–60; none in the lock-held runs). The measurement files QA saw are removed.
