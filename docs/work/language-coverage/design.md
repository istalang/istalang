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
Research behind every choice: `research/` (one raw report per question).

## 1. The conformance tree — one home for language-level tests

`test/conformance/<chapter>/<section>/…`, folder names copied from `docs/spec/` (`11-control-flow-and-patterns/02-match/`).
A rule's tests sit under the section that states it. Every language-level test lives here:
`test/corpus/` programs and `test/suites/*.test.ista` move in (P1a), TS language tests move in per
chapter (P3), and both old homes stop receiving language tests. `test/AGENTS.md` and
`docs/reuse/testing.md` say so (P1a).

A language-level test asserts what a program means: accepted or rejected with which code, what it
evaluates to. A test of a compiler unit's own API (a checker function, a lowering table, the LSP)
stays beside that unit as `*.test.ts`.

Three file kinds, distinguished by name:

| File | Holds | Asserts |
|---|---|---|
| `<rule>.test.ista` | `/std/testing` suites, many tests | each test passes; the file checks clean |
| `<rule>.ista` with `#~` markers | programs that must be rejected, many errors per file | exactly the marked diagnostics |
| `<rule>.ista` with `#@ outcome:`/`#@ panic:` | one whole program (a panic ending the run, the run's end, a live `main`) | the run's outcome |

A whole-program file is the exception, used only where a suite cannot state the rule.

### Inline markers

```ista
fn main():
  _ = f(a: 1, 2)   #~ 2050 `2`
  _ = g(
    true)
#~^^ 5101 `g`
```

- `#~ <code> \`<span text>\`` on a code line: a diagnostic of that code whose span starts on this
  line and whose span text (its first line, if it spans several) is `<span text>`.
- Own-line `#~^`, `#~^^`, …: the same, for 1, 2, … lines above. `#~v` for the line below.
- Every diagnostic must be marked; an unmarked one fails the file. A marker without a match fails.
- Span text, not a column, so formatting and inserted lines leave markers valid.
- Errors in one file are independent: each sits in its own declaration so one cannot cascade into another.

### Header directives

First comment lines, `#@ <key>: <value>`:

- `spec: §11.2` (several allowed): the rules the file covers, when it covers more than its folder.
- `from: rust tests/ui/…` / `ts conformance/…` / `go test/…`: the peer test it ports.
- `known-bug: B<id>`: the file shows a filed bug (§5).
- `outcome: <json>` / `panic: <message>`: whole-program files.
- `modes: -<mode> (<reason>)`: opts out of a run mode (§3), with its reason.

### Bless

A command (`npm run bless -- <paths>`) rewrites markers and `outcome` from what the toolchain
reports. Blessing is for moving and re-spelling. An expectation is written from the spec first and
blessed only when the report matches what the spec says (§6).

## 2. The runner

One vitest file per chapter (`test/conformance/<chapter>.test.ts`, slices if a chapter runs long)
registers one `it` per test, named by path and test title. Batched:

- All `.test.ista` files of a chapter compile as **one** test program (`compileTests`), emitted
  once, every test run in a fresh world (`runTests`).
- All reject files of a chapter compile as **one** program, one module per file; each file's
  diagnostics are read per module and matched against its markers.
- Whole-program files run as one program with one start per file, where they can share one.
- If a batch fails to build, the runner falls back to building each file alone, so the failure
  names its file.

Cost targets, as the chapter's average: ≤ 10 ms per run test, ≤ 2 ms per reject file.

Coverage ratchets, both checked by tests in the runner:

- **Codes:** every code in every diagnostic catalog (`test/diagnostic-catalogs.ts`) has at least
  one marker, except codes listed in `test/conformance/uncovered-codes.ts`, each with its reason.
  P3 empties that list for its chapters; what stays has a reason.
- **Sections:** every spec section file has a conformance folder with at least one test, except
  those listed in `test/conformance/uncovered-sections.ts`, each with its reason (e.g. no
  testable rule).

## 3. Run modes — every case under every applicable mode

Base mode runs in `quick`. The others run in `slow`, as checks of the existing corpus sweep
(`test/sweep/checks.ts`) pointed at the conformance tree, not as a second sweep:

| Mode | Applies to | Asserts |
|---|---|---|
| base | all | as written |
| optimized ≡ unoptimized | run files | same results |
| crash-and-resume at every `await` | run files | same results (`spawnCrashingEveryAwait`'s rule) |
| formatter round trip | all | format is idempotent and preserves diagnostics/results |
| checks ⇒ lowers | run files, and reject files with their marked declarations removed | lowering never fails on a program the checker accepts |

## 4. The combination engine (`test/conformance/combinations/`)

Bugs escape at feature combinations (`research/bug-history.md`). Combinations are generated, never
enumerated by hand. Three generators, each a TS module producing `.ista` text that goes through the
runner's batching. Deterministic for a seed: a fixed small budget in `quick`, the full space in `slow`.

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

A failing expectation that the spec backs is a bug. Do not fix it in this task. Instead:

- File a tracker row (`docs/work/tracker.md`, next `B` id).
- Mark the test: `#@ known-bug: B<id>` for a file, or `knownBug("B<id>", test(…))` (a
  `/std/testing` helper) for one test in a suite.
- A known-bug test passes while the bug shows and fails once it no longer does ("fixed: remove the
  known-bug mark"), so fixes are noticed.
- A crash (internal error) found by a generator becomes a known-bug conformance file too.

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

Speed fixes:

- **Lazy std check:** the test kits stop checking the whole std per worker; std answers are
  computed as programs ask for them. Std correctness stays covered by `test:std` and the sweep.
  One std-check mode for every kit.
- **Optimized std reuse:** the optimizer's result for a kept std entry is cached in the
  kept-entries numbering and reused across programs. A property asserts that renumbering commutes
  with optimizing.
- **dist built only for the tests that need it:** the build-before-tests setup is scoped to the
  dist-dependent tests (CLI, exports, built-program kits, examples, benchmarks), or skipped when
  `dist/` is newer than every source. The CLI end-to-end test still runs current code.
- **Compiler sweeps move to slow:** `order-*`, `revisions-*`, `lookup`, `flow`, `reuse`, and
  whole-corpus files of similar cost.
- **One run helper:** one batched way to compile and run snippets from TS
  (compile many, start each by key), replacing the seven `_main`-wrapper helpers and the
  hand-written wrapper template. Same for diagnostics: one `codesOf`.

Target: `npm test` wall time ≤ 50% of the baseline the lead measures before P1b, on an idle
machine, while running strictly more language tests.
