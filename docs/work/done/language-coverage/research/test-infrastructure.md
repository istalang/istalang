---
description: raw research on how language-level tests are written today, what each mechanism pays per case, measured costs, where the suite's time goes, and how new coverage tests can be cheap by construction — read before designing the language-coverage test harness or speeding up the existing suite
owner: tech-lead
status: active
applies_to: istalang
last_updated: 2026-12-15
tags: [testing, performance, vitest, language-coverage, research]
---

# Test infrastructure: mechanisms, costs, opportunities (raw findings)

Measured on 2026-12-15 in this worktree (`test/language-coverage` at `f29312e31`), 12 cores, Node
24.9.0, vitest 5.0.5. The machine was shared with other agents: load averages ranged 8–54 during the
measurements, so every absolute number is inflated and noisy; ratios measured side by side are the
reliable part. Scratch scripts used for the stage timings are listed at the end (they live in the
session scratchpad, not the repo). Nothing in the repo was changed except this file; A/B
experiments ran on a copy of the repo in the scratchpad (node_modules symlinked).

## 0. The suite's shape (vitest.config.ts)

- Two projects. `quick` (`npm test`): every `*.test.ts` except `src/editor/**`, sweeps outside
  `src/compiler`, and FormBuilder schema type tests; **`isolate: false`**, so the files a worker runs
  share one module graph and every module-level cache (std trees, std check, compiled programs).
  `slow`: editor tests and non-compiler sweeps, **isolated** (vitest default), benchmarks excluded.
- Workers: vitest default `maxWorkers = availableParallelism() - 1` = **11** here
  (`node_modules/vitest/dist/chunks/index.*.js` `getDefaultMaxWorkers`); pool is the default (forks).
  No file uses `describe.concurrent`/`it.concurrent` (1 hit in the whole repo), so cases inside a
  file run sequentially.
- `globalSetup: scripts/build-before-tests.ts` runs `npm run build` (tsdown + `tsc -p
  tsconfig.declarations.json`) before **every** vitest invocation, even a one-file run.
- Limits: `testTimeout` 20 s, `slowTestTimeout` 120 s (`test/timeouts.ts`); `test/limit-reporter.ts`
  warns (never fails) when a test or a suite's hooks pass 1/3 of the limit.
- `.ista` imports become text through `scripts/ista-text-plugin.ts` (same as the build).
- `fsModuleCache` (vitest 5, default on) already caches transforms across runs, under
  `node_modules/.vitest-cache`.
- Profiling: `npm run profile:suite` (CPU profile per test file, `scripts/profile/suite-profile.*`)
  and `profile:analyze`. `docs/work/perf/README.md` lists the profilers; no recorded whole-suite
  profile or suite wall-clock exists in `docs/` (searched `docs/work/**`, `docs/arch`, git log). The
  history of suite-speed work: `b5884b44f perf(test): quick runs unisolated and the checker sweeps run
  in slices`, `1aa58f12b perf(lowering): the std's entries lowered once per process`, `d8171ca05
  test(binder): parse the prelude once per test file`, `a4c1d6eff perf(run): a program compiled once
  for all its runs`.

### Counts

| What | Count |
|---|---|
| `*.test.ts` files (git) | 681 (47 of them `*.sweep.test.ts`, slices included) |
| `*.test-kit.ts` | 73 |
| `it(`/`test(` call sites in `*.test.ts` | ~4,119; plus 777 `it.each`/`test.each` |
| `fc.assert` (fast-check) | 322 in 172 files; `numRuns` mostly 3–60, some 300–500 |
| `.test.ista` modules | 36 (62 `@Suite`s, ~405 `test(` calls: std 252, `test/suites` 88, FormBuilder 55, spec-suites 9, corpus 1) |
| corpus programs `test/corpus/**` | 371 `.ista` files: 249 run programs (`# outcome:`/`# panic:`), 120 invalid (`# error: code at l:c`, 632 expected-error lines), `names/` 2, 12,772 lines |
| regressions / amended | 10 / 2 programs |
| spec + guide fenced examples | 118 (module 70, statements 29, fragment 15, elided 4); 5 module examples declare `main` (golden subjects) |
| goldens | 7 groups (`corpus`, `regressions`, `amended`, `spec-examples`, `form-builder`, `suites`, `scenarios` — 15 scenarios) |
| corpus sweep | ~306 subjects × 13 checks (`test/sweep/checks.ts`) in 6 slices |

## 1. Every way a language-level test is written today

### 1.1 TS tests that compile and **run** a snippet (the `_main` harness family)

The canonical chain (all in-memory, no disk):

```
mainGives(result, body, decls)            src/stdlib/prelude/prelude.test-kit.ts
  → mainOutcome: wraps body in
      import * as runtime from '/std/runtime'
      live async fn main() -> R: await runtime.run(runtime.id()) _main()
      ista async fn _main() -> R: <body>
  → compiledEncoded(text)                  src/compiler/compile.test-kit.ts  (memo by text, per worker)
      → mainDefinition → stdProgramOf({main}) (bind.test-kit.ts; std trees reused from a per-worker base)
      → checkedAfterStd(program)           (checker takes over from a std-only program checked WHOLE once per worker)
      → compiledDefinition → compileProgram (compile.ts: diagnose every module → lower → optimize)
      → validEncoded: requireValid (verifiers) + encodeDefinition (bytes + hash)
  → startToEnd(testRuntime(), encoded)     src/runtime/runtime.test-kit.ts
      → createRuntime (manual clock, recording store, fixed seed)
      → deploy: requireDefinitionEnvelope, runTablesOf, compiledInProcess (emitProgram → new Function), store write
      → start 'test' (live run) → Ended {kind, outcome JSON text}
  → decodeJson(outcome) | the Ended state
```

Pipeline stages a case pays: parse(main only) + bind + check(main, plus the std bodies it needs
read for lifetimes when not taken over) + diagnose all modules + lower (std entries taken over by
key, `lowering/tables/std/`) + optimize (all ~95 entries of even a trivial program, see §4.4) +
validate + encode + emit JS + `new Function` + run on the host runtime.

Assertion: `expect(await mainGives('Int', '...')).toEqual(<decoded JSON>)`, or
`toMatchObject({kind: 'panicked', message})` on the Ended state.

Helpers in this family (all compile one program per case unless noted):

| Helper | File | Notes |
|---|---|---|
| `mainGives`, `mainOutcome` | `src/stdlib/prelude/prelude.test-kit.ts` | the canonical one; 365 call sites / 60 files (`mainOutcome` used only through wrappers) |
| `runMain` | `test/written-types.test-kit.ts` | = `mainOutcome` with declarations as an array; 248 / 48 files |
| `joinedCalls` | `test/written-types.test-kit.ts` | batches several calls into one String template in one `runMain` (manual batching), 7 files |
| `compiledEncoded` + `startToEnd(testRuntime(), …)` written inline | many | `startToEnd(testRuntime(), compiledEncoded(` appears 44× in 26 files; `compiledEncoded` 183 / 62 files; `startToEnd` 179 / 51 files |
| `outcome` | `src/compiler/checker/numeric-constants.test-kit.ts` | returns raw Ended |
| `gives`, `givesImporting` | `src/compiler/checker/constructs/narrowing/narrowing.test-kit.ts` | `gives` = `mainGives('String', …)`; `givesImporting` re-implements the decode |
| `definitionOf(result, body, decls)` | `src/compiler/lowering/tables/folding/folding.test-kit.ts` | re-writes the `_main` template by hand, returns the Definition |
| `definitionOf(...lines)` | `test/written-types.test-kit.ts` | same name, different shape: `compiledDefinition(stdProgramOf(...))` with NO `checkedAfterStd`, no validation, no memo |
| `encodedDespiteCycles` | `compile.test-kit.ts` | 1 user file; runs programs static lifetimes rejects |
| local `outcome`/`outcomeOf`/`ran`/`run` | 12+ test files (`fitting-order.test.ts`, `variants.test.ts`, `trait-objects.test.ts`, `relate.test.ts`, `joint.test.ts`, `literal-arguments.test.ts`, `variant-calls.test.ts`, `lent-calls.test.ts`, `copy-causes.test.ts`, `re-runs.test.ts`, …) | each rebuilds `state.kind === 'finished' ? decodeJson(String(state.outcome)) : state` (16 copies of that idiom in 16 files) |
| `builtProgram`, `endedAs` | `src/live/built-program.test-kit.ts` | the `ista build` path (bundled module from dist), used by live/bench tests |

The hand-written `runtime.run(runtime.id())` harness line appears **164 times in 72 test/kit
files**.

Batch-by-start-key precedent: `src/stdlib/futures/futures.test.ts` compiles **one** program with a
`live async fn` per scenario and starts each with `deploy(text).start('live', {function:
'/pkg/main.<name>()'})` (also `src/cli/commands/build.test.ts`). Only 2 files do this.

### 1.2 TS tests that **check** a snippet and assert diagnostics

```
reported(text, others?)                    src/compiler/checker/check.test-kit.ts
  → reportedAt('main.ista', files) → stdProgramOf → checkedAfterStd → diagnosedAt (compile.ts diagnose)
  → reportedIn(source, diagnostics)        src/foundation/diagnostics/diagnostic.test-kit.ts
  → { codes: number[], spanTexts: string[] }
```

Stages: parse + bind + check of `main.ista` (+ every module's diagnose; std modules skip the
checker) — no lowering, no run. Assertions: `toEqual({codes, spanTexts})`, or codes only.

Variants (same work, different shapes):

| Helper | File | Shape |
|---|---|---|
| `reported`, `reportedAt` | `check.test-kit.ts` | `{codes, spanTexts}`; 759 / 144 files (`reported(`), `reportedAt` 24 / 7 |
| `reportedCodes` | `check.test-kit.ts` | sorted unique codes; 25 / 8 |
| `reportedErrorCodes`, `reportedProblems`, `relatedReported` | `check.test-kit.ts` | 1 user file each |
| `codesOf(...lines)` | `test/written-types.test-kit.ts` | `reported(lines.join('\n')).codes` |
| `codesOf(...source)` | `src/compiler/checker/rules/kinds/kinds.test-kit.ts` | `reported(lines(...source)).codes` (same, other join) |
| `codesOf(...lines)` | `src/compiler/checker/constructs/declarations/conditions/conditions.test-kit.ts` | again |
| `codes`, `codesButUnassigned` | `narrowing.test-kit.ts` | again, plus a filter |
| `reportedMessages` | `kinds.test-kit.ts` | codes + messages; **no `checkedAfterStd`** |
| `worded` | `src/compiler/checker/rules/annotations/hints/hints.test-kit.ts` | code, span text, message, related |
| local `codesOf`/`codes`/`errorCodes` | 16 test files (`proposal-8-behaviour`, `proposal-23-behaviour`, `proposal-20-behaviour`, `proposal-13-transients-refusals`, `witness-kinds`, `parameter-bounds`, `alias-arguments`, `never-traits`, `getter-requirements`, `unowned-witnesses`, `adl`, `specificity`, `variant-scope`, `quick-fixes`, …) | again |
| inline `reported(...).codes` | 163 sites / 66 files | again |
| `resolveWrittenTypes`, `compareWrittenTypes`, `spelledTypeOf` | `test/written-types.test-kit.ts` | type probes: `fn _probe(p0: T0, …)` checked with a fresh `checkProgram` (lazy), **then the same text checked again** through `reported(source)` (a second program, `checkedAfterStd`); `compareWrittenTypes` adds a third check (`codesOf` of forward/backward assignments) |
| `unexplainedErrorTypes`, `reportedAskedBackwards`, `checkedApart` | `check.test-kit.ts` | totality / order properties |
| `checkedMain`, `answersAt` | `src/compiler/checker/lookup/lookup.test-kit.ts` | fresh `checkProgram` (lazy) |
| `subjectFlow`, `checkedSubject` | `src/compiler/checker/rules/flow/build/flow.test-kit.ts` | fresh `checkProgram` |
| `inFunction(body, kind?)` | `check.test-kit.ts` | statements into `fn subject(c, n, s)`; `narrowing.test-kit.ts` `fn(params, result, ...body)` and `mainGives` body-indenting are two more "put statements in a function" wrappers |

`checkedAfterStd` (compile.test-kit.ts) is used by `reported*`, `worded`, `mainDefinition`,
`editedProgramOf`, `encodedDespiteCycles`; **not** by `resolveWrittenTypes`, `testDefinitionOf`,
`reportedMessages`, `definitionOf` (written-types), `checkedMain`, `subjectFlow`, `programAt`
(language-service kit), the corpus invalid-program test in `src/compiler/compile.test.ts`, the
golden pipeline, or the CLI. Its banner warns "Call it before anything else checks `program`, as a
program keeps its first checker" — a footgun for kits that mix both.

### 1.3 `.test.ista` suites

- Written in Istalang with `/std/testing` (`@Suite{"title"} fn s() -> Array<Test>: [test("…",
  fn(): assertEq(a, b)), group(…), skip(…), only(…)]`, mocks, fake clock/queue).
- **CLI path** `ista test [paths]` (`src/cli/commands/test.ts` `testModules`): `loadProject` from
  disk → `compileTests` (all test modules of the run in **one** program, `compile.ts`) →
  `encodeDefinition` → `runTests` (`src/runtime/testing/run-tests.ts`): code emitted **once**
  (`compiledInProcess`), every test in a fresh world, seed from its title, real clock (unless the
  test mocks time). Output: one line per test; exit code.
- **In-memory path** `reportsOf(source)` / `testDefinitionOf` / `reportsOfDefinition` / `outcomesOf`
  / `testModule(body)` (`src/runtime/testing/testing.test-kit.ts`): `stdProgramOf({'main.test.ista'})`
  → `compileTests` (lazy std check, no `checkedAfterStd`) → `runTests` on a manual clock that jumps
  to each wait. Asserted as `['title › test: passed', 'x: failed: message']` strings. 45 call sites
  in 6 files (`run-tests.test.ts` 19, `mocks.test.ts` 15).
- Where `.test.ista` suites actually run:
  - `npm run test:std` (`node dist/cli/main.js test src/stdlib`, part of `verify`): **279 tests in
    14.5 s wall** (19.3 s user) from a cold process; `src/stdlib/math` alone 14 tests in 2.0 s;
    `test/suites` 88 tests in 6.0 s.
  - the corpus sweep's `suites` subjects (`test/golden/subjects.ts` `suiteSubjects`: each std module
    with tests, FormBuilder, `test/suites`, `test/spec-suites/purchase.test.ista` written beside spec
    §20.1's code in a temp project) through `runSuite` → `testModules` (the CLI's function,
    in-process) — by the `golden` check, and again by the `optimizing` check (`suiteAlike`).
  - **`npm test` (quick) runs none of them.** The std suites run ≥3× per `verify` (test:std,
    sweep golden, sweep optimizing).

### 1.4 Corpus `.ista` files (`test/corpus/`, `test/corpus/programs.ts`)

- First line states the result: `# outcome: <json>` / `# panic: <message>` (run programs), or one
  `# error: <code> at <line>:<col>` per expected error (invalid programs).
- Invalid programs: `src/compiler/compile.test.ts` "the corpus" (`it.each(invalidPrograms)`,
  `errorsAsStated(diagnosedAt(stdProgramOf({[name]: text}), name))`, lazy std check) — in quick;
  and `test/corpus-isolation.sweep.test.ts` (slow).
- Run programs: their outcomes are asserted **only** by the corpus sweep (`test/sweep`, slow
  project), `golden` check (`expect(shown).toEqual(stated)` + golden JSON for frames/logs/host
  calls). Other quick tests read the corpus texts for totality, order, completion, cut names,
  formatting — never their outcomes. So **`npm test` never checks a corpus program's outcome.**
- Also read by: `order.sweep.ts` (quick), `check-totality.test.ts`, `lookup.sweep.test.ts`,
  `flow.sweep.test.ts`, editor completion tests, formatter `formattableInputs`, `boundCorpus`.

### 1.5 Goldens (`test/golden/`)

`golden.md`; `subjects.ts` builds every subject; `pipeline/index.ts` is the one seam:
`compiledAt(directory, path, text)` = **`loadProject`** (disk-style project, std modules loaded
afresh — no `previous`, so the std is re-parsed per subject) → `compileProgram`; `observeCompiled`
→ `shownByRun`: `compiledInProcess` + `startLive(keyedTablesOf(encodeDefinition(definition)), …)`
(`runtime/program.ts`, the live start, not the host `deploy` path the kits use), manual clock from 0,
seed 32 zero bytes, recording host externs (`freshHost` does `vi.resetModules()` per run).
Observation = ending (outcome / panic+frame / unsettled), log lines, host-call lines
(`test/golden/observation.ts`). Scenarios (`scenario-run.ts`) drive the host API step by step.
`GOLDEN=update` records instead of checking.

### 1.6 The corpus sweep (`test/sweep/`, `*.sweep.ts` slices)

- `sweep.ts` `sweepSlice(import.meta.url)`; 6 slices `slice-<n>.sweep.test.ts` (test/slices.ts deals
  subjects round-robin by file name). Each subject: `describe` with `beforeAll(visitOf)`, then one
  `it` per check with `slowTestTimeout`; derived data (`compiledOf`, `encodedOf`, `observedOf` in
  `swept.ts`) memoized on the visit object so it dies with the subject.
- 13 checks (`checks.ts`): `golden`, `crashEveryAwait` (read back from snapshot at every await),
  `copyEveryWrite`, `realTime` (re-deploys on the real clock and random seed: waits real time),
  `formatting` (format then recompile/run alike), `numbering` (compile numbering backwards),
  `ownership` (verifier refuses mutants), `skippedLetGos`, `exactCatches`, `structuredControl`,
  `stdReuse` (lower fresh vs with kept std entries), `folding`, `optimizing` (unoptimized alike;
  suites too). A program subject is compiled ~6 ways and run ~6+ times.
- Other sweeps: compiler `order-1..4`, `revisions-1..4`, `lookup`, `flow`, `parser/incremental/reuse`
  (these are in **quick**, since only sweeps outside `src/compiler` are slow); editor LSP sweeps
  (completion-corpus ×10, rename ×3, definition, references, hover, signature-help ×2, inlay hints,
  semantic tokens, outline ×2, formatting, diagnostics); `live/release-forms`, `strings/linearity`,
  `test/algebra-oracle`, `test/corpus-isolation`, `test/fmt-corpus`, `test/lifetimes-soups`.

### 1.7 Spec-example tests (`test/corpus/spec-examples.ts`)

`specExamples` (all fenced `ista` examples of `docs/spec/**` and `docs/guide.md`, with form
`module|statements|fragment` and `elided`), `specCode(section)` (code by heading),
`cleanModuleExamples` (`src/compiler/parser/clean-examples.test-kit.ts`). Used by scanner/parser/tree
tests (parse clean, losslessness), `check.test.ts` (examples check clean), `check-totality.test.ts`,
`flow.sweep.test.ts`, formatter round trips, `run-host.test.ts` (spec §20 programs through the CLI),
the golden `spec-examples` group (module examples declaring `main` that check alone), and
`test/spec-suites/purchase.test.ista` (a hand-written suite run against §20.1's code). Rule: never
copy spec code into tests (`docs/reuse/testing.md`).

### 1.8 fast-check properties

322 `fc.assert` in 172 files. Shared arbitraries: `soupOf` (`test/soup.ts`), `brokenText`
(`test/broken.ts`), `tokenSoup`, `operatorTree`, `valueArbitrary`, `generatedFieldsArbitrary`
(`test/computed/computed.test-kit.ts`), `passingArbitrary`, `aliasingProgram`/`caseSteps`
(`src/runtime/run/aliasing.test-kit.ts`), `editSequences`. About 30 files run a **whole compile +
run per sample** (`test/computed/*` comprehensions/key-properties/associated-properties/…,
`test/unions/absorption|normalization|instantiation`, `src/stdlib/*-oracle`, `iteration`, `iso`,
`aliasing`, `struct-layout`, `proposal-20-*`), e.g. `test/computed/comprehensions.test.ts` 20 runs ×
2 programs each. No global `fc.configureGlobal`.

### 1.9 Diagnostic-expectation styles (summary)

1. corpus header `# error: code at line:col` → `errorsAsStated` (compile.test.ts, corpus-isolation sweep).
2. `reported` → `{codes, spanTexts}`.
3. codes only: 4 exported `codesOf`/`codes` + 16 local + 163 inline `.codes`.
4. `worded` (hints) → code/at/message/related; `reportedMessages` → codes+messages.
5. LSP: `checked`/`projectProgram` (`src/editor/lsp/diagnostics.test-kit.ts`, "as `ista check` reports").
6. CLI output text (`src/cli/commands/check|run|test.test.ts`, via `ista()` in-process).
7. `.test.ista` modules with `# error` headers (`test/corpus/testing/invalid-suites.test.ista`).

### 1.10 Outcome-expectation styles (summary)

1. corpus `# outcome:` / `# panic:` header (slow sweep only).
2. decoded JSON from `mainGives`/`runMain`/local `outcomeOf`.
3. raw `Ended` (`startToEnd`) with `toMatchObject`.
4. `TestReport` strings (`outcomesOf`).
5. `assertEq` inside `.test.ista` (pass/fail).
6. golden JSON (`Observation`: ending, logs, host calls).
7. CLI stdout (`ista run`).

## 2. Which mechanism is most common for language features

- By volume of cases: **check-and-assert-codes** in TS (`reported`/`codesOf` and copies: ~1,800+
  call sites across ~200 files), mostly under `src/compiler/checker/**` (254 test files),
  `test/unions` (32), `test/computed` (29), `src/compiler/proposal-*.test.ts` (9).
- Runtime behaviour of language features: the **`_main` harness in TS** (`mainGives`/`runMain`/
  `compiledEncoded`+`startToEnd`: ~800 call sites in ~120 files) dominates; `.test.ista` suites
  (~405 tests) are mostly std-library behaviour, plus `test/suites` (88, runtime rules by area).
- Whole-program language semantics: the 249 corpus run programs + 120 invalid ones, checked only
  in the slow sweep (outcomes) and quick `compile.test.ts` (invalid headers).

## 3. Cost model (measured)

### 3.1 Fixed per-invocation overhead

| What | Measured |
|---|---|
| `npm run build` (globalSetup, every vitest invocation) | 1.2–1.5 s wall alone; a trivial 1-test file: **1.7–2.4 s with the build vs 0.50 s without** (copy of the config without `globalSetup`, 3 runs each) |
| importing the compiler from source in Node (no vitest) | ~0.8 s (`node --import scripts/ista-text-hook.ts`) |
| vitest transform + import of the graph | 30–40% of a small check file's Duration on a fresh process (1,358 source modules, 178,616 lines under `src/`) |

### 3.2 Std costs (once per worker in quick, once per file in slow/isolated)

| What | Measured |
|---|---|
| parse every std module (`stdProgramOf` base, `reusedBase`) | 160–180 ms cold; a program reusing it: 4 ms |
| `loadProject` (golden/sweep/CLI path) re-parsing the std per program | **57 ms** per program warm vs 4.2 ms through `stdProgramOf` (35 corpus programs) |
| `checkedAfterStd`'s first call: `checkedWhole` (every std module checked) | **2.9–3.6 s** (several runs; cold JIT included) |
| first run case of a fresh process **without** `checkedAfterStd` (lazy checker) | **0.63 s** total vs 3.36 s with it (same program, `lazy.ts`) |
| first check-only case without / with | **143 ms vs 2,967 ms** (`checkonly.ts`) |

### 3.3 Warm per-case costs (`stages.ts`, `lazy.ts`, `checkonly.ts`)

Trivial run case (`_main` with an array, a `for`, a closure), warm, `checkedAfterStd` mode, mean of
10–30 cases (ms):

| load | checker made | diagnose | lower | optimize | validate | encode | runtime | deploy+start | total |
|---|---|---|---|---|---|---|---|---|---|
| 4.0 | 3.1 | 30.9 | 24.0 | **38.5** | 6.5 | 4.0 | 0.0 | 11.7 | **≈123** |

Same without `checkedAfterStd` (lazy): diagnose 59.4, lower 35.2, optimize 53.1, total **≈186 ms**
(std bodies re-checked per program for what this one needs). Deploy split: `runTablesOf` 0.1,
`emitProgram` 6.7–6.9, `new Function` 0.8 ms; a trivial program emits 58 KB of JS and has **95
function entries** (the std it reaches).

| Mechanism | Warm per case | Cold (first case of a fresh process) |
|---|---|---|
| check-only `reported()` (afterStd) | 2.3–3.1 ms (small snippets; real checker test files measure 3–20 ms per `it`) | ~3.0–3.6 s |
| check-only, lazy | 4.6 ms | 0.14 s |
| `mainGives`-style run (afterStd) | 115–170 ms (real files: 115–220 ms per `it`) | ~3.4–4.7 s |
| run, lazy | ~186 ms | ~0.63 s |
| `reportsOf` one tiny `.test.ista` module (2 tests), lazy | compile 56–62 ms + run 14–16 ms | 211 ms compile |
| `ista test` from dist, std (279 tests) | ~52 ms/test incl. everything | 14.5 s wall for all |
| golden pipeline per corpus subject | loadProject 57 + compile 210 ms (real corpus programs, lazy) + runs | — |

Observed per-`it` times in real files (vitest verbose, single-file runs): `proposal-5-behaviour.test.ts`
first case 3,916 ms then 115–218 ms per run case, 0–4 ms per check case; `any-variance.test.ts`
first 4,737 ms then 140–350 ms; `data-kinds.test.ts` first 3,648 ms then 3–97 ms.

### 3.4 Batching (measured, `batch.ts`, `batch2.ts`)

| Shape | Per case |
|---|---|
| N run cases as N programs (`mainGives`) | 137–304 ms (load-dependent) |
| the same N cases as **one program**, `live async fn caseN()` each, started by key on one deployed program | **N=10: 38 ms, N=100: 15 ms** (one compile 1.3 s + deploy 39 ms + 100 starts ≈ 1.5 ms each) |
| N check cases as N programs (`reported`) | 3.98 ms |
| the same N as **one program of N modules** (`diagnosedAt` per module) | **1.25 ms**, identical codes |
| N `.test.ista` tests in one suite module (in-memory `reportsOf`) | compile 410 ms once + **1.5 ms per test run** (≈5.6 ms/test all-in at N=100) |

### 3.5 Isolation and the std check, A/B on a repo copy

`LAZY_STD=1` patched `checkedAfterStd` to `return checkProgram(program)` (no whole-std check):

| Run | afterStd (today) | lazy |
|---|---|---|
| `data-kinds.test.ts` alone (23 tests, check-only) | 8.5 s / 6.6 s | **3.4 s / 4.2 s** |
| `spellings.test.ts` alone (62 tests, check-only) | 6.8 s / 19.0 s (outlier) | **2.7 s / 3.8 s** |
| `proposal-5-behaviour.test.ts` alone (30, mostly run) | 10.5 s / 10.1 s | **7.5 s / 6.8 s** |
| `any-variance.test.ts` alone (16, run) | 8.7 s / 9.0 s | **6.0 s / 6.4 s** |
| 10 mixed files, default workers (user CPU) | 108 s / 115 s | **61 s / 61 s** |
| 6 check-heavy files, 1 worker, `isolate: false` | 8.2 s | **5.4 s** |
| 6 check-heavy files, 1 worker, `isolate: true` | **28.4 s** (≈4.7 s/file) | 9.2 s |
| 10 run-heavy files (286 tests), 1 worker | 31.0 / 31.9 s | 32.3 / 31.7 s (a wash) |

All tests passed in both modes (two baseline failures appeared once at load 35, unrelated to the
switch). Reading: the whole-std check costs ~3 s per worker or per isolated file and pays back only
after ~40–45 run cases (~60 ms saved each) or ~2,000 check cases (~1.5 ms each) in the same worker.
For a full `quick` run (≈52 files per worker) it is roughly neutral; for every single-file or
few-file run an agent does, and for isolated files, lazy is 1.5–3× faster.

### 3.6 Where the suite's time goes (recorded file durations)

Source: vitest's results cache `/Users/arash/Projects/istalang/node_modules/.vite/vitest/da39a3ee5e6b4b0d3255bfef95601890afd80709/results.json`
(shared by every worktree of this repo; each entry is the last run of that file, under whatever load,
some from my own runs today). Filtered to files that exist in this tree.

- `quick`: 576 files, **sum 3,448 s** (≈5+ min wall on 11 workers if balanced), median 0.35 s,
  218 files >1 s, 78 >10 s, 34 >20 s; **top 10 files = 35%, top 30 = 62%**.
- `slow`: 101 files, **sum 2,728 s**, median 4.4 s; top 10 = 53%, top 30 = 90%.

quick by area: `src/compiler/checker` non-sweep 244 files 1,096 s; **`src/compiler/checker` sweeps
10 files 905 s (26% of quick)**; `test/examples.test.ts` 183 s; `test/computed` 159 s; `src/cli/commands`
154 s; `test/unions` 118 s; `src/live/bench-programs.test.ts` 87 s; lowering 85 s; runtime/run 85 s;
runtime/host 71 s.

Slowest quick files: `test/examples.test.ts` 183.5 s (FormBuilder: `ista check`, `ista test`, live
runs, generator via Node, `tsc` typecheck spawned), `check-totality.test.ts` 152 s, `revisions.test.ts`
140 s, `order-4` 132 s, `revisions-2` 107 s, `revisions-4` 106 s, `order-2` 102 s, `order-1` 102 s,
`revisions-1` 97 s, `order-3` 90 s, `revisions-3` 89 s, `bench-programs.test.ts` 87 s, `cut-names.test.ts`
78 s, `check.test.ts` 77 s, `pattern-edits.test.ts` 74 s, `lookup.sweep` 53 s, FormBuilder
`sample.test.ts` 48.5 s, `supplier-folding` 46 s, `accepted-aliases` 45 s, `resolved-call` 44 s,
`condition-rewrites` 35 s, `package-manager` 31 s, `flow.sweep` 28 s, `release-size` 28 s,
`test/computed/comprehensions` 28 s.

Slowest slow files: `rename-1..3.sweep` 187–209 s each, corpus sweep slices 80–149 s each (643 s
total), `completion-corpus-1..10` 52–117 s each, `definition.sweep` 116 s, `references.sweep` 105 s,
`hover.sweep` 91 s; editor LSP sweeps 1,786 s together.

Older evidence: flaky-debt QA notes record whole-corpus properties at 400–1,070 s for 20,000 runs
(`docs/work/done/flaky-debt/p5b-qa.md`), the completion sweep at 544 s for 3,861 tests
(`p3-review.md`), `std:prelude` alone 48 s in one completion test (`plan-review-flaky-sazi.md`).

## 4. Opportunities (feasibility judged against the code)

### 4.1 Batch many cases into one program — the biggest lever for new coverage tests

- **Runs:** one module holding every case of a feature as `live async fn case_<name>() -> T: await
  runtime.run(runtime.id()) _case_<name>()` (or ista functions behind one generic starter), compiled
  once per file, deployed once, each case a `start(name, {function: '/pkg/main.case_<name>()'})`.
  Measured 15–38 ms/case vs 120–300 ms. Precedent: `src/stdlib/futures/futures.test.ts`. Starts
  are isolated runs (fresh instance), so cases don't share state; panics are per start.
  Costs/risks: one case that fails to compile fails the batch → fall back to per-case compile on
  `compileProgram` failure to name the culprit (diagnostics already carry spans; mapping a span back
  to its case is a line-range lookup). Names must not clash: generate per-case prefixes or put each
  case in its own module and import them (`import * as c17 from './c17'`).
- **Diagnostics:** one program whose root imports N case modules; read `diagnosedAt(program,
  'cN')` per case. Measured 1.25 ms vs 3.98 ms per case, identical codes. Cases stay independent
  because each is its own module (cross-module effects are limited to what a module exports). The
  existing `reportedAt(key, files)` already supports it.
- **`.test.ista` suites:** N tests in one suite: 5.6 ms/test all-in; the most natural format for
  language coverage written in Istalang (preferred by the project: "Prefer .ista impl", memory "ista
  over bytes"), and the CLI already compiles all test modules of a run into one program. Gap: a
  `.test.ista` suite cannot assert compile errors (the whole program must check clean), so
  diagnostic cases need the corpus `# error:` header form or a TS table.

### 4.2 Make the std check lazy, or make it accumulate

`checkedAfterStd` checks the whole std (~3 s) once per worker/isolated file. Option A: drop
`checkedWhole` (lazy checker per program) — measured 1.5–3× faster single-file runs, ~45% less CPU
over 10 mixed files, neutral for a run-heavy worker. Option B (keeps the full-suite gain too): take
over from the **previous test program's checker** (an editor's chain), so std answers accumulate
lazily; `ProgramChecker` lets go of `previous.previous` on construction
(`wiring/program/program-checker.ts` `CheckerOptions.previous`), so entries asked two programs back
are lost unless re-asked — needs checking whether replay cost per program stays low. Also unify:
today half the kits use it and half don't (§1.2), and its "first checker wins" rule is a footgun.

### 4.3 Stop rebuilding dist for every vitest invocation

`scripts/build-before-tests.ts` costs 1.2–1.9 s per invocation; a one-file check run is ~0.5 s
without it. Only tests that run `dist` need it (`src/cli/cli.test-kit.ts` `builtCli`, `test/exports.test.ts`,
`test/built-modules.test-kit.ts` users, `src/live/built-program.test-kit.ts`, `server-command.test.ts`,
`examples.test.ts`, benchmarks). Feasible: a third project (or the existing ones' file lists) for
dist-dependent tests with the globalSetup scoped to it, or skip when `dist/` is newer than every
`src/` file (an mtime walk), keeping "the CLI's end-to-end test always runs the current code".

### 4.4 Reuse optimized std entries across programs

`optimize` (`src/compiler/optimizer/index.ts`) memoizes by `(definition.types array, CodeFunction)`.
Kept std entries are renumbered per program, so **0 of 95 entry objects** are shared between two
trivial programs and every program re-optimizes the ~90 std entries: 34–38 ms per run case, the
single largest stage (~30%). The optimizer is "per entry and pure: depends on it and the types
alone", so caching the optimized form of a kept std entry in the kept-entries cache's own numbering
(`lowering/tables/std/kept-entries.ts`) and renumbering on take-over is feasible; it must hold the
commute law (optimize∘renumber = renumber∘optimize) as a property, and the `stdReuse` sweep check
already compares fresh vs kept lowering byte for byte. Helps every multi-program process (tests,
LSP, sweeps).

### 4.5 Smaller per-case items

- Golden/sweep `compiledAt` uses `loadProject` without `previous`: ~53 ms extra per subject (std
  re-parse), ≈16 CPU-s per sweep over ~306 subjects; pass a base program as `previous`.
- `deploy` emits JS for each new runtime (`createRuntime` keeps `byHash` per runtime;
  `compiledInProcess` isn't memoized by Definition): ~8 ms per start when a test makes a
  `testRuntime()` per scenario (futures.test.ts). Memo `compiledInProcess` on the Definition.
- `resolveWrittenTypes` checks every probe source twice (fresh `checkProgram` + `reported(source)`),
  `compareWrittenTypes` three times; cheap (ms) but pure waste across 142 call sites.
- `compiledPrograms`/`mainDefinitions` maps in compile.test-kit.ts are module-level and never
  cleared; with `isolate: false` they live for a worker's whole run (heap grows with every distinct
  program; a past commit recorded a sweep running out of heap under a full run, `19308e4d0`).

### 4.6 Suite partitioning

- 26% of `npm test` is compiler sweeps (`order-*`, `revisions-*`, `lookup`, `flow`, `reuse`: 905 s)
  plus whole-corpus files (`check-totality` 152 s, `revisions.test` 140 s, `cut-names` 78 s,
  `check.test` 77 s, `pattern-edits` 74 s) and `test/examples.test.ts` (183 s, spawns tsc/ista).
  An agent iterating on language features doesn't need them every run: a tier below `quick`
  (language unit tests only) or moving all `*.sweep.test.ts` to `slow` would cut `npm test` by a
  third or more. Conversely, corpus run outcomes and `.test.ista` suites never run in quick (§1.3,
  §1.4) — a batched, cheap runner for them would move real coverage into the fast tier.
- vitest `--shard` exists; with 11 workers already, sharding helps only across machines/agents.
- Within-file concurrency is unused but the work is CPU-bound in one thread; no gain expected.

### 4.7 JS eval per case

`emitProgram` 6.7 ms + `new Function` 0.8 ms per program (58 KB for a trivial program): ~6% of a
warm run case. Batching (§4.1) removes it per case; not worth optimizing alone.

## 5. Quality byproduct: double standards, duplication, dead helpers

1. **Seven-plus ways to run a snippet's `main`** (§1.1): `mainGives`, `mainOutcome`, `runMain`,
   narrowing `gives`/`givesImporting`, numeric-constants `outcome`, folding `definitionOf`, 12+
   local `outcome`/`outcomeOf`/`ran`, and 44 inline `startToEnd(testRuntime(), compiledEncoded(…))`;
   the `_main` template is hand-written 164 times in 72 files; the decode idiom 16 times.
2. **`codesOf` defined 4× in kits** (`written-types`, `kinds`, `conditions`, narrowing `codes`) and
   **16× locally**, plus 163 inline `reported(…).codes`; `reportedCodes` is a fifth shape.
3. **Two `definitionOf`s** with different signatures and different std-check/validation/memo
   behaviour (`test/written-types.test-kit.ts` vs `folding.test-kit.ts`).
4. **Two std-check regimes**: `checkedAfterStd` vs fresh `checkProgram`, chosen per kit without a
   rule (§1.2); `reportedMessages` and `reported` in the same kinds kit differ.
5. **Two project loaders for one program text**: kits use `stdProgramOf` (std trees reused), the
   golden pipeline and CLI use `loadProject` (re-parsed).
6. **Two run paths**: kits run through the host `deploy` + `start` (`runtime.test-kit.ts`), goldens
   through `startLive` (`test/golden/pipeline/index.ts`); observations differ (`Ended` vs
   `Observation` vs `TestReport` strings vs decoded JSON).
7. **Three "statements into a function" wrappers**: `inFunction` (check kit), narrowing `fn(...)`,
   `mainGives` indenting.
8. **std suites run ≥3× per verify** (`test:std`, sweep `golden`, sweep `optimizing`).
9. Single-file helpers in shared kits (`reportedErrorCodes`, `reportedProblems`, `relatedReported`,
   `testDefinitionOf` outside its kit, `encodedDespiteCycles`, `mainOutcome` outside prelude kit):
   each has exactly one consumer file. No dead exported helper found: `knip` runs in `verify` and
   covers test-kit exports; spot-checked 19 helpers, all used.

## 6. Scratch scripts (session scratchpad, not in the repo)

Run with `node --import ./scripts/ista-text-hook.ts <script>` from the worktree root; they import
the sources directly.

- `stages.ts`: per-stage timing of the `mainGives` chain, deploy split, check-only, `reportsOf`.
- `lazy.ts [lazy|afterStd]`: per-stage timing with and without `checkedAfterStd`, split diagnose
  main/std, lower, optimize, validate, encode, deploy+start.
- `checkonly.ts [lazy|afterStd]`: check-only cases both ways.
- `golden.ts`: `loadProject` vs `stdProgramOf` and `compileProgram` on corpus programs.
- `batch.ts N`: N run cases as N programs vs one program started by key.
- `batch2.ts N`: N check cases as N programs vs one program of N modules; N `.test.ista` tests in one suite.
- `opt.ts`: optimizer memo hits across programs.
- repo copy with `LAZY_STD` switch in `src/compiler/compile.test-kit.ts` and
  `vitest.nobuild.config.ts` (no globalSetup) for the A/B runs.
