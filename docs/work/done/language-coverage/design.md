---
description: final state of the language-coverage task — the conformance tree, its file format and runner, run modes, the combination engine, test tiers and speed fixes; read before writing, moving or examining any language-level test in this task
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [testing, conformance, coverage, performance, combinations]
---

# Design: language coverage

What exists when the task is done. Phases build toward it; examiners judge against it.
Research behind every choice: `research/` (one raw report per question). Surfaces shared between
partitions: `contracts.md`.

## 1. The conformance tree — one home for language-level tests

`test/conformance/<chapter>/<section>/…`, folder names copied from `docs/spec/`
(`11-control-flow-and-patterns/02-match/`). A rule's tests sit under the section that states it.

**Which tests are language-level (the move rule).** A test whose only input is `.ista` text and
whose only assertion is diagnostic codes/spans, a run value or a run outcome is language-level and
lives in the tree. A test that calls a compiler unit's own API (a checker function, a lowering
table, the LSP, the host API from TS) stays beside that unit as `*.test.ts`. Exception: a std
module's tests (ch 19) stay beside the module (`src/stdlib/<name>/<name>.test.ista`, run by
`test:std`); the sections ratchet counts them. Their reject and whole-program files still go in the tree, under `19-standard-library/`.

Moved in, with nothing language-level left behind: `test/corpus/` programs, `test/suites/*.test.ista`,
`test/regressions/*.ista`, `test/cyclic-programs/` (P1a); the TS language-level tests, per chapter
(P3, owners in `contracts.md`). `test/spec-suites/` stays: it is the harness running the spec's
own example code. `architecture.md`, `AGENTS.md` ("tests sit beside their code" gains the move
rule) and `test/AGENTS.md` say so (P1a).

Three file kinds, distinguished by name:

| File | Holds | Asserts |
|---|---|---|
| `<rule>.test.ista` | `/std/testing` suites, many tests | each test passes; the file reports exactly what it marks |
| `<rule>.ista` with `#~` markers | programs that must be rejected, many errors per file | exactly the marked diagnostics |
| `<rule>.ista` with `#@ outcome:`/`#@ panic:` | one whole program (a panic ending the run, the run's end, a live `main`) | the run's outcome |

A whole-program file is the exception, used only where a suite cannot state the rule.

### Inline markers

```ista
fn main():
  _ = f(a: 1, 2)
  #~^ 2050 `2`
  _ = g(
    true)
  #~^^ 5101 `g`
```

- Markers stand on their own line: `#~^ <code> \`<span text>\``, `#~^^`, … for a diagnostic whose
  span starts 1, 2, … lines above; `#~v` for the line below. A marker never ends a code line, since
  the formatter places such a comment by line breaks it treats as meaningless (B300).
- Every error and warning (what `ista check` reports) must be marked; an unmarked one fails the
  file. Hints are not marked. A marker without a match fails.
- Span text, not a column, so formatting and inserted lines leave markers valid.
- Errors in one file are independent: each sits in its own declaration so one cannot cascade.
- `#~?^ <code> \`<span text>\`` (same placement forms): what the spec expects where a known bug
  makes the toolchain report otherwise (§5). Not matched; documentation for the fixer.

### Header directives

First comment lines, `#@ <key>: <value>`:

- `spec: §11.2` (several allowed): the rules the file covers, when it covers more than its folder.
- `from: rust tests/ui/…` / `ts conformance/…` / `go test/…`: the peer test it ports.
- `known-bug: B<id>`: the file shows a filed bug (§5).
- `outcome: <json>` / `panic: <message>`: whole-program files.
- `modes: -<mode> (<reason>)`: opts out of a run mode (§3), with its reason.

The old header format (`# error: <code> at <line>:<col>`, `# outcome:`, `# panic:`) and its readers
(`errorsAsStated`, the parser in `test/corpus/programs.ts`) are deleted, not kept beside the markers.

### Updating recorded expectations

One trigger for every recorded expectation: vitest's `-u` (`npx vitest run -u <files>`) rewrites
markers and `outcome` headers from what the toolchain reports, and golden files too (replacing
`GOLDEN=update`). Updating is for moving and re-spelling. An expectation is written from the spec
first and updated only when the report matches what the spec says (§6).

## 2. The runner

**The batched primitive** (owned by P1a, the one way TS compiles and runs many `.ista` cases;
P5 points the remaining TS helpers at it). It generalizes what exists, `reportedAt(key, files)` and
`test/corpus-isolation.sweep.test.ts`'s per-module diagnosis, rather than adding a path beside them:

```ts
batch(cases: ReadonlyMap<ModuleKey, string>): {
  diagnostics(key: ModuleKey): readonly Diagnostic[];        // per module, one checked program
  run(key: ModuleKey, entry: string): Promise<Ended>;        // compiled once, one start per call
  tests(): Promise<readonly TestReport[]>;                    // every .test.ista module, compileTests + runTests
}
```

Loader: the in-memory `stdProgramOf`. Run path: the host's `deploy` + `start` (what `runTests`
uses). A failing build falls back to building each case alone, so the failure names its case.

**Chapter runners.** One registering module (`test/conformance/runner.sweep.ts`-style, through
`test/slices.ts`) and one tiny slice file per chapter or chapter slice, never hand-copied runner
bodies. Each registers one `it` per test, named by path and test title. Per chapter: all
`.test.ista` files as one test program, all reject files as one program with one module per file,
whole-program files as one program with one start each.

**Batched ≡ alone.** `corpus-isolation` stays as the slow-tier check that a case's diagnostics and
results are the same batched and alone.

Cost targets, as the chapter's average, measured by the lead after P1a and P1b merge: ≤ 10 ms per
run test, ≤ 2 ms per reject file.

**Coverage ratchets**, both checked by tests in the runner (shapes in `contracts.md`):

- **Codes:** every error and warning code in every diagnostic catalog (`test/diagnostic-catalogs.ts`)
  has at least one marker, except codes listed in `test/conformance/uncovered-codes.ts`, each with its reason.
- **Sections:** every spec section file has a conformance folder (or, for ch 19, a std suite) with
  at least one test, except those listed in `test/conformance/uncovered-sections.ts`, each with its
  reason.

P3 empties both lists for its chapters; what stays has a reason.

## 3. Run modes — every case under every applicable mode (P1a)

Base mode runs in `quick`. The others run in `slow`, as checks of the existing corpus sweep
(`test/sweep/checks.ts`) pointed at the conformance tree, not as a second sweep:

| Mode | Applies to | Asserts |
|---|---|---|
| base | all | as written (the only asserter of `outcome`) |
| golden | whole-program files | frames, logs, host calls (only what the runner cannot see) |
| optimized ≡ unoptimized | run files | same results |
| crash-and-resume at every `await` | run files | same results (`spawnCrashingEveryAwait`'s rule) |
| formatter round trip | all | format is idempotent and preserves diagnostics/results |
| checks ⇒ lowers | run files, and reject files with their marked declarations removed | lowering never fails on a program the checker accepts |

## 4. The combination engine (`test/conformance/combinations/`)

Bugs escape at feature combinations (`research/bug-history.md`). Combinations are generated, never
enumerated by hand. Generators are TS modules producing `.ista` text that goes through the batched
primitive. Deterministic for a seed: a fixed small budget in `quick`, the full space in `slow`.

- **Context templates.** A *case* is a typed fragment with its expected value (`expr: Int = 3`). A
  *context* is a template with a hole and the constraints it puts on what goes in it: inside a
  generic function, a closure, a trailing lambda, across an `await`, in an async function, a
  `match` arm, a field default, a comprehension, another module, a persisted instance. Every case
  goes into every context it fits, and must give the same value there.
- **Equivalences** (checker and run). Pairs or sets of programs the spec says mean the same thing
  must type and evaluate the same: `x.m(a)` ≡ `m(x, a)`, shorthand ≡ its spelled-out form, generic
  ≡ hand-substituted instantiation, alias ≡ its expansion, fresh ≡ persisted then resumed.
- **Pairwise grids** (run). Dimensions: value kind (each built-in and user kind, generic, closure,
  disposable, reference) × holder position (local, field, element, map value, captured, parameter
  by word, returned) × mark × event (await, cancel, panic, dispose, crash). All pairs covered
  (all triples in `slow`), checked by the existing ownership verifier, heap check and copy oracles.
- **Dense programs** (`slow` only). A fast-check generator of programs mixing many features,
  extending the existing generators, run through the differential oracles: "checker accepts ⇒
  lowering completes" and "static ownership claims ≡ what the runtime observes". A fuzzer find
  becomes a conformance file.

## 5. Bugs the tests find

A failing expectation that the spec backs is a bug. It is not fixed in this task:

- File a tracker row (`docs/work/tracker.md`) with an id from the phase's block (`contracts.md`).
- **In a suite:** `failing("B<id>: <what>", test(…))`. `/std/testing` gains one mark variant for it
  beside `skip`/`only` (one representation, no third boolean). A failing test passes while its
  body fails and fails once the body passes ("fixed: remove the failing mark"). The name is
  semantic (vitest `test.fails`, pytest `xfail`), so users get it too.
- **In a marker file:** `#@ known-bug: B<id>`. Its `#~` markers record what the toolchain reports
  today and must match exactly, as in any marker file; `#~?` markers record what the spec expects.
  A fix changes the report, so the file fails until its markers become the spec's.
- **A suite whose markers record a bug** is a marker file too: `#@ known-bug: B<id>` covers its
  markers and `failing("B<id>: …", …)` its tests, one id for both.
- **A whole-program file:** `#@ known-bug:` with the observed `outcome`/`panic`, and the spec's in a
  `#@ spec-outcome:` line.
- A crash (internal error) found by a generator becomes a known-bug conformance file.

A follow-up task fixes them; this task's final report lists them.

## 6. Where expectations come from

- The spec (`docs/spec/`) is the only oracle. Never what the toolchain does today, never a peer
  language's verdict.
- Where the spec is silent, ambiguous or self-contradictory, write no expectation. Record the
  question in `spec-questions.md` (an example program, the readings, which you would choose) for
  the human, and move on.
- Porting from TS/Rust/Go/Kotlin (`research/peer-suites.md` maps their areas to chapters): port the
  rule, not the syntax. Find the Istalang rule it probes, write the Istalang program, take the
  expectation from our spec, and add the rejected twin and the boundary cases. Skip what has no
  Istalang analogue.
- Moving a TS language test: its assertions move intact (codes, values). Where the old assertion
  contradicts the spec, the spec wins and the case becomes a known bug.

## 7. Tiers and speed

| Tier | Command | Runs | For |
|---|---|---|---|
| quick | `npm test` | unit tests, all conformance in base mode, combinations at a small budget | every iteration |
| slow | in `test:full` | sweeps (compiler ones included), editor, examples, run modes, full combination space, dense fuzzing | the lead's verify |

Speed fixes (P1b):

- **Lazy std check:** the test kits stop checking the whole std per worker; std answers are
  computed as programs ask for them. Std correctness stays covered by `test:std` and the sweep.
  One std-check mode for every kit, which the batched primitive uses too.
- **Optimized entries shared across programs:** an entry is optimized once per content per
  process (`compiler/optimizer/shared-entries.ts`), keyed by its code and the types it reaches in a
  canonical first-met numbering, std or not. A property asserts that optimizing commutes with
  renumbering.
- **dist built only for the tests that need it:** the build-before-tests setup is scoped to the
  dist-dependent tests (CLI, exports, built-program kits, examples, benchmarks), or skipped when
  `dist/` is newer than every source. The CLI end-to-end test still runs current code.
- **Compiler sweeps move to slow:** `order-*`, `revisions-*`, `lookup`, `flow`, `reuse`, and
  whole-corpus files of similar cost.

Slow-tier cost (P4c), the slow tier spending each mode where it can find something:

- **Batched programs:** a conformance chapter's whole programs, and a combination generation's
  programs, compile as one batch (`batchOf`), dealt whole to one sweep slice; each stays a subject
  of its own, started by its key. What checks derive of a program or a Definition (an encoding, a
  build, a lowering again, a check of the Definition alone such as the verifier, ownership mutants,
  catches) is kept by that program or Definition, so derived once per batch. A batch that doesn't
  build falls back to its case alone, and a check of what the batch shares (its Definition, its
  program lowered again) failing on it holds again of each program alone, so a failure names its
  file; one no program shows alone fails every program of the batch, naming the batch.
- **Skips say why:** a check skipping a subject it can't observe returns its reason, shown as a
  skipped test: crash-every-await skips a run reaching no `ista` code (live code never commits, so
  nothing crashes), read from the compiled program. Each slice holds every check of something in
  each batch it holds, a batch whose every test of a check was skipped holding nothing, so a skip
  never empties a chapter of a mode.
- **Samples:** a quarter of a group, one at least, by name hash (`sample.ts`): the formatter round
  trip formats each batch's sample (compiled alone, against the program compiled alone), the editor
  sweeps serve each chapter's sample with what it imports as a project of its own, and the checker
  and parser edit sweeps edit each chapter's sample. Whole-tree properties of one module each are
  held by the quick tier's conformance runner over every file.
- **Read-backs** take turns over two shuffled builds of a Definition, shared by its starts.

One way per job (P5, after the moves): the TS tests that remain after P3 compile and run snippets
only through the batched primitive and read codes through one `codesOf`. The seven `_main`-wrapper
helpers, the hand-written wrapper template, the duplicate `codesOf`s and `definitionOf`s, and the
second project loader and run path the research lists (`research/test-infrastructure.md` §5) are
deleted or folded in. Two loaders stay, one per input, both compiling through `compileProgram`
and running through the goldens' `observeCompiled` with one `Prepare`: a project on disk (golden
programs and scenarios, sweep subjects read from disk, their host modules) loads as `ista` loads
it (`compiledAt`, `loadProject`); in-memory cases load through `batchOf` (`stdProgramOf`): the
tree's batches, the combination engine's modules and dense draws, snippets. Reading a
disk project into memory for `batchOf` would be a second project loader, skipping the layout and
mounts `loadProject` reads.

Target: `npm test` CPU and wall time ≤ 50% of the base commit's, measured back to back, while
running strictly more language tests.
