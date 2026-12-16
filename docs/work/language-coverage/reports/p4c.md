---
status: done
---
PHASE p4c — done

SHIPPED:
- Sweep batches:
  - A conformance chapter's whole programs compile as one batch through `batchOf`, 16 batches. Combination programs compile at most 12 to a batch, by generation, 12 batches.
  - Each batch is dealt whole to one slice and lives for one visit of it (`batchVisitOf`), so a slice holds one batch's compile at a time.
  - Each program stays its own subject, started by its key.
  - Encodings, builds, relowerings and Definition-level checks are kept per program or Definition, so each is derived once per batch: verifier plus optimize-idempotence, ownership mutants, exact catches, skipped let-gos, structured control, numbering twin, std-reuse.
  - A batch-wide hold that fails is held again for each program alone (`heldNamingItsFile`). A failure no program shows alone fails every program of the batch, naming the batch.
- `batchOf` exposes `compiled(key, prepare?)`.
- Skips carry their reason and show as skipped tests:
  - crash-every-await skips a run that reaches no `ista` code, read from the compiled program. It still runs each skipped program once to show it reads nothing back.
  - Read-backs alternate between two shuffled builds per Definition, which the contract allows.
  - The per-batch guard is "holds each check of something in each batch", counting skips. Every chapter keeps every mode; all of them pass.
- Sampling, one unit (`test/conformance/harness/sample.ts`): a quarter of each group by name hash, one file at least.
  - The formatter round trip formats each batch's sample. A scrambled layout that formats back to the original text now counts as held.
  - The editor corpus sweeps serve each chapter's sample plus its imports, as a temp project kept for the whole test file (`sharedTempProject`).
  - The order, revisions and reuse sweeps edit each chapter's sample (`sampledEditedTexts`).
- Checker fix (7b385309d, cherry-picked to the task branch as 10c0667f9, later reshaped):
  - Substitution through nested aliases was exponential: `question-budget.ista` took minutes and hung quick ch08.
  - Fix: one explicit `Substituting` application per call substitutes each type once.
- QA's soundness check now lives in the crash check itself.

DEVIATED (all approved by mifu):
- Editor corpus sampling, and order/revisions/reuse sampling. These were outside P4c's written scope (#100894, #101002).
- Crash predicate: "reaches `ista` code" replaces "await, spawn, commit point". Only `ista` code commits; QA found a park-only predicate unsound.
- Ownership mutants and golden traces stay per-file tests, but read the batch's Definition. Mutants now run once per batch Definition, not per file. Per-file compiles would have cost more than the batch.

PLAN IMPACT:
- New sweep checks derive from `compiledOf` / `reloweredOf` / `definitionCheck` and must not hold a batch object.
- Editor tests over the corpus use `corpus` from `corpus-client.test-kit.ts`.
- P4e (editor sweeps) starts from the sampled corpus and the 61 failures filed for P4d.

DEFERRED: none.

DEBT FILED (debts.md, all P4d, all reproduced at p4c's base):
- lookup.sweep; resolved-call.sweep (3 modules);
- revisions on `question-budget.ista` (reproduced on HEAD; it never finishes at base);
- parser reuse.sweep; corpus-isolation (13 modules); fmt-corpus (4696 vs 4683 diagnostics);
- references.test.ts; the editor corpus sweeps (61 assertions, masked by timeouts at base);
- rename.sweep's empty `/computed/` part; the ch13 conformance-suites compile;
- literal-field random seed; futures-live real-clock race;
- binder `visibility.test.ts` (quick tier, old).

MEASURED (back to back, under the heavy lock):
- Before: a snapshot of 16dd7ffa4, the task head p4c branched from, with P4a, P4b and the substitution fix.
- After: p4c HEAD. Same slow files, run as groups.

  slow-tier user CPU (s)   before   after
  sweep (6 slices)           2245    1231   (e12fb689d; 1380 under a 2 GB heap cap on 6ffa3e0da)
  editor (92 files)          5304    1788   (before: 1 worker OOM, 20 hook timeouts)
  checker (16 files)         1641     938
  combinations (4 files)      175     179
  rest (26 files)             701     689
  total                     10066    4825   (−52%)

  per mode, sweep test-seconds (single-threaded per test ≈ CPU), before → after (e12fb689d)
  crashEveryAwait    590 → 110      formatting   503 → 210 (394 → 109 programs)
  golden             394 → 182      optimizing   348 → 229
  numbering          274 → 101      ownership    237 → 146
  stdReuse           172 →  54      folding      136 →  69
  realTime            82 →  59      acceptedLowers 66 → 85 (unchanged code, noise)
  copyEveryWrite      19 →  19 (now with commit audits)   exactCatches 15 → 7
  skippedLetGos       10 →   5      structuredControl 5 → 1
  total             2851 → 1279

  compiles per mode (393 programs: 282 conformance, 108 combination, 3 alone; after: 28 batches + 3 alone)
  program compile (golden and every check that reads it)    393 → 31
  numbering twin compile                                     393 → 31
  folding / std-reuse / unoptimized lowering                 393 → 31 each
  verifier + optimize-idempotence, Definition-level checks   393 Definitions → 31
  formatting: scrambled compile per program                  393 → ≤109, plus 109 originals alone
  crash read-back builds: one per read-back (contexts alone: 899) → 2 per Definition (62)

- Peak heap: the whole sweep passes with every worker capped at 2 GB (`--max-old-space-size=2048`, 6ffa3e0da). Uncapped, 47-program batches ran a worker out of its 4 GB heap.
- Every test that passed before still passes: sweep 6053/6053 (336 now skipped: sampled out or reaching no `ista` code; 0 failing), checker 0, combinations 0, rest 0.
  - Editor: literal-field failed once on a random draw. The same seed fails at base, so it is filed.
  - Sampling removed tests from the editor, order, revisions and reuse sweeps; none passing before fails now.

QA (vamira, final, verbatim):
I re-examined `e12fb689d` and recorded `herd verdict p4c approve`.

The commit keeps each batch's compile for one visit of the batch, so a slice holds one batch's compile at a time. It also splits each combinations generation into batches of twelve programs. Each batch tallies its own checks, so the per-batch guard still covers every chunk, and a batch is still dealt whole to one slice.

I ran slices 1 and 6, filtered to `crashEveryAwait`, `optimizing` and `holds each check`: 309 tests passed. I also ran the quick `test/conformance/harness` and `test/sweep` files (47 passed). Typecheck is clean.

I did not run the full slow tier or measure CPU or heap use, so the claim that no worker outgrows its heap is untested.

(QA's first round, verbatim verdict: "VERDICT: fail". Findings: the park-only crash predicate skipped 4 programs that read back; chapter 02 lost crash mode; the per-batch guard couldn't see skips. All fixed in 43e6fd74b and 11fc6d42f. After 6ffa3e0da QA recorded approve on p4c.)

REVIEW (neteza, final, verbatim):
p4c recheck of 6ffa3e0da: APPROVE. Nits 1 and 2 are fixed. A batched subject with no batch visit now throws (unreachable), so the leak cannot come back silently. The test is now `batched in subject`, so it no longer lists the kinds by hand. The empty-batch guard is gone. The two flakes are filed in debts.md with a seed that reproduces one and a remedy for the other. Nit 3 (measure peak heap per worker in the p4c report) is still open for the report. Verdict recorded.

(Review rounds: changes on b233cec46, which had 5 must-fix items: global substitution cache, temp-dir lifetime, batch failure attribution, guard vs skips, audits. Changes on 43e6fd74b: batch-only failures were hidden; the QA list couldn't go red. Approve on 11fc6d42f, e12fb689d and 6ffa3e0da. Nit 3 is answered above under peak heap. Its suggestion on 11fc6d42f, dropping the crash skip, was kept as is: the plan asks for the predicate with its reason, and holding 1 for a run that never commits would overstate what crash mode checked.)

RISK:
- Batches share one Definition. A program-wide rule leaking between cases (debts: transients) would show as a batch-only failure, now reported on every program of the batch.
- Sampling: a chapter's unsampled files get no editor, formatting or edit-sweep coverage in slow. The quick tier still runs every file in base mode.
- `combinedPerBatch = 12` is sized to the 2 GB headroom measured. Much larger generated programs could need a smaller batch.
