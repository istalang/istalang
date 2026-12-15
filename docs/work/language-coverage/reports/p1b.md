---
status: done
---
PHASE p1b — done

SHIPPED:
- `npm test` (quick) builds nothing and runs only in-process tests. The slow project runs, and alone builds `dist` for:
  - `src/editor`;
  - sweeps (`*.sweep.test.ts`: every whole-corpus check, the compiler's included);
  - slow-tier work (`*.slow.test.ts`: the build run as users run it, Git repositories, whole example apps, the revisions properties).
- Splits and moves:
  - Mixed files were split, so their in-process tests stay quick: cli, run, resolved-call, instantiation.
  - A quick test asking for `dist` fails, naming the tier (`test/built-modules.test-kit.ts`, via vitest `provide`/`inject`).
  - Benchmarks are the slow project's.
- Lazy std check: `checkedAfterStd` and its whole-std check are gone; every kit checks only what a program asks of the std.
  - The quick revisions tests (`pattern-edits`, `variant-facts`) ask their own modules; `everyModule` is documented as the slow revisions properties' deliberate ask.
- Optimized entries shared across programs (`compiler/optimizer/shared-entries.ts`):
  - What it shares: an entry is optimized once per content per process. The key is the entry's code plus the types it reaches, in a canonical first-met numbering, held in a bounded LRU.
  - Effect: optimize went from ≈55–84 ms to ≈5–7 ms per warm program.
  - Tests (`shared-entries.test.ts`): a fast-check property says optimizing commutes with renumbering every table, and a second test says shared ≡ optimizing alone in both orders. A mutation making the optimizer depend on a type number fails both.
- `FirstMetNumbering` (foundation/structures) replaces the kept-entries cache's own copy and backs the optimizer cache.
- Docs: AGENTS.md, vitest.config.ts, docs/reuse (testing, structures), docs/arch (architecture.md, optimizer.md).

PRODUCTION CHANGES (outside test code):
- `compiler/optimizer/shared-entries.ts` and `index.ts`: the shared optimizer cache. A cold one-shot `ista build --release` of supplier-demo costs the same: user CPU 21.6/18.6/17.1 s on base vs 17.1/17.4/18.9 s on the branch.
- `compiler/optimizer/transformations/`: the eight transformation modules moved in (cohesion: the folder passed 10 entries).
- `compiler/lowering/functions/code/code-writer.ts`: a copy made a move at its last use kept `copy`'s `cause` field, which the `move` instruction's schema doesn't allow. It was found by the cache's first key (`z.encode`) and fixed at the writer. The tracker holds open items only, so it has no row.
- `definition/references.ts`: `tableKinds` exported.

MEASURED (`npm test`, base 41a2f8a92 exported clean vs branch, back to back under the lock; the machine was never idle):

| pair | base CPU (user+sys) | branch CPU | CPU ratio | base wall | branch wall | wall ratio | load |
|---|---|---|---|---|---|---|---|
| 1 (mine) | 2,490 s | 1,261 s | 51% | 291.6 s | 229.9 s | 79% | 38 → 27–57 |
| 2 (mine) | 2,288 s | 1,236 s | 54% | 325.6 s | 184.3 s | 57% | 11–40 → 40–47 |
| QA round 1 | 2,692 s | 1,218 s | 45% | 739 s | 394 s | 53% | shared |
| QA round 2 | 2,727 s | 1,142 s | 42% | 835 s | 233 s | 28% | shared |

All of these runs predate the fix that took `pattern-edits` out of the whole std (≈100 s of quick wall in QA's runs). One more pair of mine at load 115–181 failed on timeouts on both sides, so it is not counted. Base has 1 failure already present before this phase (`examples` › bpms-app).

DEVIATED:
- design.md §7 "optimized std reuse … cached in the kept-entries numbering": the cache is instead keyed by content, in its own canonical numbering, over every entry, std or not. Reason: folding runs after an entry is kept, so it can still change a program's copy, and a recompiled program's own entries are shared too. The rejected alternative is recorded in the module's banner. design.md §7 needs the lead's amendment.
- Moved to slow beyond the compiler sweeps, each by the same rule (whole-corpus work → `.sweep`; the build, Git, whole apps, properties over whole programs → `.slow`):
  - `revisions.test.ts`, every test a ~3 s property over edits of whole programs and std modules;
  - `cut-names`, `check-totality`, and the corpus loops of `resolved-call` and `instantiation`.
- `decimal-oracle`'s generated-cases property got the long limit (`slowTestTimeout`): each run compiles a program over the whole decimal module, which the lazy check re-checks per program (≈1.5× slower under load).

PLAN IMPACT:
- P1a: the renamed or new sweeps still read `test/corpus/` and need repointing: `cut-names.sweep`, `check-totality.sweep`, `resolved-call.sweep`, `instantiation.sweep`.
  - P1a's runner replaces the whole-corpus parts left in quick (`check.test.ts` "checking accepts", `compile.test.ts` corpus).
  - Whichever of P1a and P1b merges second resolves `vitest.config.ts` and the renames.
- Lazy std check trade-off for the lead:
  - A full quick run pays ≈6% more CPU than checking the whole std once per worker (A/B on one tree: 1,164 vs 1,094 CPU-s).
  - Single-file runs, what agents mostly do, save ≈3 s per file.
  - Taking over std answers from the previous test program would win both but couples tests in a worker, and an `observe`-ing test then gets a checker made before it asked. Rejected.
- The remaining gap to a firm ≤50% sits in per-case compiles. P1a's batched runner, the P3 moves and P5's one run path close it.

DEFERRED: none
DEBT FILED: debts.md: rename `slowTestTimeout` → `longTestTimeout` (for P5, after the moves). Tracker: Q243 (two content keys for in-memory IR values: lowering's `encodeJson` interning and the cache's `JSON.stringify`), Q244 (`lowered()` in shared-entries.test.ts is one more hand-written check→lower path, for P5). Both filed by the reviewer.

QA (duvume):
  Round 1 (fc3c32e89..08de0f03a): VERDICT: fail. Violations: 1. kit `everyModule` checked the whole std in quick (pattern-edits, variant-facts); 2. wall ≤50% missed in one of two pairs (53%; CPU 45%/42% passed); 3. decimal-oracle timed out in both branch full runs. Fixed in cac034f1d (see DEVIATED for decimal-oracle).
  Round 2 (cac034f1d): "VERDICT: pass (recorded: `herd verdict p1b approve`) — Violation 1 is fixed (cac034f1d)… pattern-edits went from about 61 s to 0.4 s… Violation 3 handled by a workaround, not found to be a cause… Violation 2 (wall time ≤ 50%) is not re-measured… The lead's checkpoint measurement will confirm."
  Final (7b87e13b1): "VERDICT: pass (recorded: `herd verdict p1b approve`). `7b87e13b1` only renames wording in comments and docs: the 120 s limit becomes the "long limit", and "slow tier" becomes "slow project". No behavior changed, and `tsc` is clean. My earlier findings are unchanged: The `everyModule` violation is fixed. Wall time was not re-measured, so the lead's checkpoint still has to confirm that criterion."
REVIEW (rodeza):
  Round 1 (fc3c32e89): VERDICT: changes required — 1 two-way numbering duplicated (kept-entries), 2 `tableKinds` redeclared, 3 optimizer reading the run projection, 4 commit hygiene (one commit mixing structure, behaviour and a lowering fix), 5 stale citation; debts Q243, Q244 filed; correctness: "Nothing found"; question on the design §7 deviation and on build cost. Fixed in 2ea5b0071, fc1079532, 89b08f081; 4 answered by per-production-change report lines instead of rewriting history.
  Round 2: "p1b re-review: APPROVE (recorded). 1/2/3/5 + arch line fixed cleanly; FirstMetNumbering in reuse index. Accepted not rewriting fc3c32e89 given herd refs + report lines per production change. Nit only: first-met.test.ts lacks the banner comment every file opens with."
  Round 3 (9c87f56e6, cac034f1d): "APPROVE (recorded). everyModule documented as slow-only, quick tests ask ownModules, banner nit fixed. Nit: "slow tier" now names two things…"
  Final (7b87e13b1): "p1b re-review (7b87e13b1): APPROVE (recorded). Wording consistent now. Optional nit: the symbol is still `slowTestTimeout`; `longTestTimeout` (one tsm rename) would finish the job." → filed in debts.md for P5.
RISK: wall time on a loaded machine; the lead's checkpoint measurement after P1a and P1b merge decides it. Tests coupled through the process-wide optimizer cache: it is content-keyed and held exact by the two properties.
