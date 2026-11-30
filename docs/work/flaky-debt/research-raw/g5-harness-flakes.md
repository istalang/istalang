---
description: G5 research (B215, B179, B93, B34, B24/B121) — what each test-harness flake really is, reproduced, and the fix at the level that owns it; read before planning or fixing these rows or any wall-clock, GC-timing or bench-precondition test
owner: tech-lead
status: active
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky-debt, testing, timing, gc, benchmarks, rename, binder]
---

# G5: test-harness flakes and broken test tools

Verdict per row, then evidence, then the plan. Probes ran from `/tmp/g5` (a scratch vitest config importing the repo's kits); nothing under `src/` or `test/` was edited.

| Row | Real cause | Owner of the fix | Size |
|---|---|---|---|
| B215 | wall-clock ratio of one run each, fixed deploy cost inside the timed window | `src/stdlib/strings/linearity.sweep.test.ts` | small |
| B179 | one forced `gc()` where a transient strong holder may still exist; not reproduced | shared GC kit + `revision-lifetimes.test.ts` | small |
| B93 | obsolete: the test was deleted with the old runtime (81fe5cb94, 2026-11-16) | tracker only | none |
| B34 | **not a rename or harness bug**: a binder/checker module-isolation leak; still on main | `compiler/binder/link` + checker's bare-variant resolution | medium |
| B24 = B121 | duplicates: the bench feeds elided spec examples to its clean-parse precondition | `src/compiler/parser/parse.bench.ts` | tiny |
| new | two more benches rotted the same way (`int-loop`, `form-builder`); benches never run in verify | bench files + a verify smoke of benches | small |

## B215: linearity sweep compares wall-clock ratios

**Mechanism.** Each operation runs once at n = 4000 and once at 40 000; the test asserts `large.time / small.time < 15` on `performance.now()`. Three weaknesses compound:

1. *Wall clock.* Time descheduled by other processes counts. Under load the large run (tens of ms) absorbs a scheduler stall.
2. *One sample each.* No minimum or median; one stall decides.
3. *Fixed cost inside the window.* `startToEnd(testRuntime(), text)` deploys (codegen and module load) inside the timed span. An empty program costs ~4 ms against a small run of 8–15 ms, which both dilutes the ratio (a quadratic cheap op can slip under 15: `lastIndexOf`, `padStart` measure ~1.0–1.5) and adds noise. The banner's "it runs once to compile, then is timed" doesn't describe the code: nothing is warmed.

**Reproduced** with 24 busy loops on 12 cores (`yes > /dev/null`):

| measure | idle (max over ops) | loaded (max over ops, 2 runs) |
|---|---|---|
| single wall ratio (today's test) | 5.7 | **35.2** (replaceAll), 24.4 / 13.9 (join) |
| single CPU ratio (`process.cpuUsage`) | 4.4 | 5.9 |
| min-of-5 interleaved, wall, deploy excluded | 12.0 | **65.5** |
| min-of-5 interleaved, CPU, deploy excluded | 11.5 | 12.7 |

Excluding deploy shows the real growth: `decimal` ~11.5, `join` ~9, `format` ~8.5 for 10× the text. That's linear (or n log n for decimal's BigInt), but 11.5 against a bound of 15 leaves no margin once the dilution is removed.

**Fix (one file, ~25 lines changed).**
- Deploy once outside the window: `const program = testRuntime().runtime.deploy(text)`, then time `program.start(...)` only. Note: one deployed program may be started more than once only if `start` with a fresh instance name per sample is allowed; otherwise deploy per sample but still outside the window.
- Measure CPU time, `process.cpuUsage()` (user + system), not wall time. Vitest's default `forks` pool gives each worker its own process, so the figure is that worker's. Node ≥ 22.18 has it (`process.threadCpuUsage` is newer than the engines floor, so don't use it).
- Take the minimum of k = 5 samples per size, interleaving small and large so a load burst hits both. Load only ever adds time, so the minimum is the right estimator.
- Bound at 30, the geometric mean of linear (10) and quadratic (100): 2.4× margin over the worst loaded figure (12.7), 3.3× under quadratic.
- Fix the banner to say what is timed and why the bound is 30.
- Cost: about 5× today's run time for the file (~6 s now, so ~15–20 s, still slow tier).

**Rejected.** Counting operations: codegen emits plain JS with no step counter, and the quadratic classes this guards (code-point offset scans per `_find`, copy-on-write copies inside loops) live in natives and heap operations a cost model wouldn't see without instrumenting the runtime. The CPU-time oracle stays black-box. Forced gc between samples: CPU-time minimum already absorbs GC noise.

**Red-first.** Not reproducible on demand without load. Run the current test under 24 busy loops (fails about 1 run in 2 for `join` or `replaceAll`), then the new one under the same load (passes), plus a mutation check: make `_find` scan from 0 (quadratic) and confirm it fails.

**Shared helper?** No: this is the only ratio-timing test. The scan covered `performance.now`, `Date.now()`, `hrtime`, `gc`, `WeakRef`, `FinalizationRegistry` in `*.test.ts`, `*.sweep.ts` and `test/`. `algebra.test.ts` "a large union" guards quadratic merging by the test timeout alone (minutes vs seconds), which is robust. `proposal-13-transients.test.ts` counts calls (the model to follow where it applies). Keep the helpers local and named (`cpuTimeOf`, `fastestOf`) until a second consumer exists.

## B179: revision-lifetimes asserts a release after one `gc()`

**Test.** It builds revision 0, keeps `new WeakRef(checkProgram(rev0))`, checks three more revisions each from the one before, yields one `setImmediate` (to clear WeakRef's keep-during-job set), calls `gc()` once, and expects `deref()` to be undefined.

**Not reproduced**: 0 of 12 runs failed alone under 24 busy loops. The one recorded failure was in a parallel `quick` run (unisolated workers sharing one heap).

**Mechanism.** No retention path is order-dependent: `checkers` is a memo keyed by the program, and nothing in `compiler/` defers work (no `setImmediate`, `queueMicrotask` or FinalizationRegistry). A module-level cache keeping checker 0 would fail alone too. What remains is a transient strong holder at the moment of the single collection. The likely one under load: a concurrent optimizing-compile job (Maglev or TurboFan) still in flight holds handles to a closure whose context reaches the checker until the main thread finalizes the job. One collection is a sample, not a proof.

**Fix.** Collect until released, with a bound, as `host-resolvers.test.ts` already does (`collectWhile`: up to N rounds of `gc()` plus one `setImmediate`). This is Node core's own `gcUntil` pattern. A real leak still fails, since `deref()` stays defined after every round.
- One shared kit, `test/garbage.ts`: `collectGarbage` (today's `setFlagsFromString('--expose_gc')` plus `runInNewContext('gc')`, copied in both files) and `collectWhile(going, times)` moved from `host-resolvers.test.ts`.
- `revision-lifetimes.test.ts`: `await collectWhile(() => first.deref() !== undefined, 20)`, then assert.
- `host-resolvers.test.ts`: import both from the kit, drop its copies.
- Add the line to `docs/reuse/testing.md`.
- Size: ~30 lines moved, ~5 changed.

**Red-first.** The flake doesn't reproduce on demand. Instead, prove the oracle still catches a leak: temporarily keep checker 0 in a module-level array and confirm the new loop goes red. Run the test 20× in a loaded `quick` run before and after.

**Alternative rejected.** `--expose-gc` via vitest `execArgv`: the runtime flag already works, and the problem is collecting once, not collecting at all.

## B93: shared-values property generates self-panicking programs

**Obsolete.** `src/runtime/lifetimes/shared-values.test.ts` was deleted by 81fe5cb94 (2026-11-16, "one run over compiled code"), with the old scheduler (`Resident`, `advance`, `freezeValuesIn`). Nothing replaced it. No current test asserts "instances restored from one snapshot end alike" as a property; `snapshot/read-back.test.ts` resumes one snapshot.

**Plan.** Close B93 as obsolete. If a successor property is wanted (a separate decision, not flake work), its oracle is "every restored run ends as the straight run does, whatever the ending". Restore equivalence is the claim; success isn't. That keeps the generator unconstrained instead of filtering out panicking programs.

## B34: rename sweep "spills" a rename of `Some`

**Reproduced at its commit** (worktree at 1a949234b, seed -420107366, path "24"). Renaming `Opt.Some` in `generics/default-typed-fields.ista` gives exactly the row's four problems. But no "no longer denotes it" problem appears: **the rename's edits never touched `invalid-matching.ista`**. That module's *diagnostics* changed because a declaration in an unrelated module was renamed.

**Still on main.** `unions/invalid-matching.ista` line 32, `case Some{value}` against `Int?`, with neither import nor enum in scope:
- checked alone (as the corpus runner checks it): `4000 'Some' is not declared` (its header expects this);
- checked inside the corpus project: `5433 A variant is taken apart by its call pattern…`, because two other corpus modules declare a variant `Some`.

So a module's diagnostics depend on modules it neither imports nor reaches by type. Today's sweep passes only by accident: `variants/patterns.ista` now declares a second `Some`, so renaming one leaves the other to feed the leak. A probe ran today's `renamingProblems` over every renamable PascalCase name whose spelling another corpus module also writes (651 names, `Some` included): 0 problems. The seed no longer reaches this case, and nothing else does either.

**Mechanism.** `Linker` (`src/compiler/binder/link/index.ts`) indexes every module's variants into one program-wide `#variantsByName`. In `#resolveFree`, `isVariant = variants !== undefined && this.variantsNamed(name.text).length > 0` makes a free PascalCase name a bare-variant candidate set whenever *any* module of the program declares a variant so named. `candidatesOf` returns that program-wide set to the checker, which then judges the pattern against a variant of an unrelated enum (5433 or 5422) instead of reporting the name undeclared. This is punning: "a variant so named exists in the program" stands in for "the expected type offers a variant so named" (§5.3: bare names resolve through the expected enum type, which needn't be imported).

**Fix (medium, binder + checker).** A bare name's candidates come from the expected type only:
- The binder keeps a free PascalCase name that misses scope as `VariantsEntity` regardless of what other modules declare. No program-wide existence check.
- The checker resolves it against the expected type's enum, or its union's enum members. With no such variant it reports the undeclared name (4000, or one checker diagnostic in the binder's wording).
- `#variantsByName` then serves only callers that legitimately want program-wide lists (`visibleAt` for completion should also be re-checked: it lists every program variant as visible at any offset, which is the same leak in the editor, cf. B64's bare-variant completion failures).
- Files: `binder/link/index.ts` (`#resolveFree`, `candidatesOf`, `visibleAt`), `checker/constructs/expressions/structs/variants.ts`, `checker/types/fitting/expected.ts`, `checker/constructs/patterns/...` wherever `candidatesOf` meets a pattern, plus `checker/wiring/program/program-inputs.ts`. Diagnostics change only in multi-module programs, where a bare name has no expected enum.

**Red-first tests.**
1. Unit (binder or checker): a two-module program, B declaring `enum E { Some(value: Int) }`, A matching `case Some{value}` on an `Int?`. A's diagnostics equal those of A checked alone. Fails today (5433 vs 4000).
2. The property that owns the class, as a corpus-sweep row (`test/sweep/checks.ts`) or a check beside `corpusProgram`: every corpus module diagnosed inside the corpus project reports what it reports as its own program (its header). The corpus project is loaded for the LSP sweeps anyway; today this property would fail on `invalid-matching.ista`. It turns the rename sweep's accidental catch into a direct one.

**Tracker.** Reword B34: binder resolves bare variants program-wide; not a rename or harness bug. The rename sweep is correct and needs no change.

## B24 and B121: parse.bench precondition fails on '…'

**Duplicates.** Same defect seen twice (2026-10-30 with 624 diagnostics, 2026-11-17 with 441; today 390). **Reproduced**: `npx vitest bench --run src/compiler/parser/parse.bench.ts` fails its `diagnostics toEqual []`.

**Mechanism.** The bench joins every `form === 'module'` spec example. Three are `elided` (`…`, 1001 and 2012), and four more not marked elided use `...` as a placeholder (2001 "Expected an expression, found '...'", in 06-functions/01 and /03, 08-generics-and-traits/02, 13-modules-and-packages/01). `elided` only knows `…`; spec-examples.ts's banner says only parsing tells a `...` placeholder from a spread.

| selection | examples | diagnostics |
|---|---|---|
| `form === 'module'` (today) | 66 | 26 per unit (1001 ×8, 2001 ×16, 2012 ×2) |
| `&& !elided` (check.test.ts, flow.sweep's filter) | 63 | 8 (2001) |
| each example parses clean | 59 | 0 |

**Fix the filter, not the spec** (elisions are legitimate there). Select the module examples that parse clean one by one, as `formattableInputs` does, then keep the precondition on the joined text, which can still catch concatenation breaking. About 3 lines. A bench-local `parseText` is the third copy of that two-liner (parse.test.ts, format.test-kit.ts); `parseText` in format.test-kit.ts is the indexed one, so import it or hoist it to `parse.test-kit.ts` and have the formatter's kit use it too.

**Quality note.** `example.form === 'module' && !example.elided` is written in check.test.ts and flow.sweep.test.ts, and it isn't "complete": it lets the four `...` examples through, which those tests then tolerate. One exported selector in a test kit, "module examples that parse clean", would serve all three plus the bench.

## New: every bench's precondition rots unseen

While checking for siblings: `npm run bench` today also fails `src/live/int-loop.bench.ts` (`Refusal: The program has no 'main.mix(Int)'`, the key spelled before the /pkg path change 5d59330b1, 2026-11-28) and `src/live/form-builder.bench.ts` (`expect(form).toBeDefined()`, a start key `supplier.gen.supplierForm…` spelled the old way). `edit.bench.ts` and `format.bench.ts` pass. All four parse-bench and live-bench failures share one cause: benches are kept out of `verify` by design, so their correctness preconditions never run.

**Fix.**
- Spell the two keys the way the program now gives them (derive from `definition.starts` or the function's declared name rather than a hand-written string).
- Make `verify` run each bench once. Vitest 5 has `benchmark.provider` (experimental), a module whose `run(group)` executes each registered benchmark; a one-iteration provider selected by an env var in `vitest.config.ts` (e.g. `npm run bench:smoke`, chained into `verify`) runs every precondition plus one call in a few seconds, without timing anything. If the experimental API is judged too unstable, fall back to `vitest bench --run` with the same env var shrinking each file's `run({ time })`.
- Size: small. File it as its own row (it is the root of B24 and B121 recurring).

## Quality flags passed on the way

- `linearity.sweep.test.ts` banner claims a warm-up run that the code doesn't do.
- Duplicate `--expose_gc` plus `runInNewContext('gc')` in two tests (fixed by the kit above).
- The `form === 'module' && !elided` selector is repeated and inaccurate (above).
- Hand-spelled function and start keys in benches (`'main.mix(Int)'`, `'supplier.gen.supplierForm'`) duplicate key spelling that `definition.starts` already owns.
- `Linker.visibleAt` lists every program variant as visible in every module (same leak as B34, editor side).
