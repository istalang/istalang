---
description: plan for the language-coverage task — process, phases and acceptance criteria; read before forking, examining or amending a language-coverage phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [plan, testing, conformance, coverage, performance]
---

# Plan: language coverage

Final state: `design.md`. Shared surfaces and file ownership: `contracts.md`. Research: `research/`.
Human decisions (2026-12-15): design decisions 1–8 and the plan-review answers A–C, all defaults.

## Process

Fifteen phases in four waves:

1. **Format, runner and speed (P1a ‖ P1b).** These come first, because every writer builds on the
   format and every later run pays for the speed.
2. **Engine and chapter coverage (P2 ‖ P3a–i).** The combination engine and the chapter coverage
   run side by side.
3. **Filling the engine (P4a, P4b).** The grids and equivalences start once the chapters covering
   the same subsystems merge, so no one researches the same code twice or files the same bug twice.
4. **One run path (P5).** Unifies the TS helpers over the tests that remain once P3 has moved the
   language-level ones out.

Partitions follow spec chapters that share a subsystem. Every phase has its own worktree.

- **Examiners.** Every phase gets a reviewer and QA.
  - P1b's QA checks the std-optimize commute property and the tier split, not timing alone.
  - In P3 and P4, QA audits spec fidelity: it samples expectations against the spec, and checks
    that moved tests lost no assertion.
- **Merge review.** Mandatory, since no fork sees every partition.
- **Heavy runs.** Phases run only the files they touch. Any heavy run (quick, full, verify, a sweep)
  goes through `lockf -k /tmp/istalang-language-coverage-heavy.lock <cmd>`. The lead runs verify
  once per merge under the same lock.
- **Bugs.** A bug a test finds is marked and filed, never fixed here (`design.md` §5).
- **Spec questions.** Questions go to `spec-questions.md` for the human (§6). No phase waits on an
  answer.
- **Middle states.** A middle state may fail tests that a later phase owns. The phase report names
  them. The task branch is green before the merge review.
- **Lead checkpoints.**
  - After P1a and P1b merge, the lead measures `design.md` §2's per-test cost targets. A miss goes
    back to the phase that owns the cause.

## P1a · Conformance format and runner

Build `design.md` §1–3:

- **The tree and its format:** the three file kinds, inline markers (with `#~?`), header
  directives, and `-u` updating as the one trigger (golden files included).
- **The batched primitive.** It generalizes `reportedAt` and `corpus-isolation`.
- **The chapter runners** through `test/slices.ts`, and the `failing` mark in `/std/testing`.
- **The two ratchets**, with their lists seeded with today's uncovered entries.
- **The run modes**, wired as sweep checks over the tree.

Moves and docs:

- Move `test/corpus/` programs, `test/suites/`, `test/regressions/` and `test/cyclic-programs/` into
  the tree by spec section, with headers converted to markers.
- Delete the old header readers.
- Repoint every consumer: sweep subjects, goldens (which keep only what the runner cannot see),
  formatter inputs, editor sweeps, order and totality checks.
- Update `architecture.md`, `AGENTS.md` and `test/AGENTS.md`.
- Write the recipe "Add a conformance test" in `docs/reuse/testing.md`.

Acceptance:

- Every moved program keeps its expectation: reject markers are counted before and after, and
  outcomes are unchanged.
- No language test remains outside the tree, except `test/spec-suites/` and the std suites.
- `errorsAsStated` and the `# error:` header parser no longer exist.
- Each of these fails:
  - a seeded wrong marker;
  - an unmarked diagnostic;
  - a `failing` test whose body passes;
  - a known-bug file whose report changes.
- A batch with one broken file names that file.
- `-u` rewrites a file's markers so that the file passes.
- Each run mode runs over the tree in slow.

## P1b · Test speed

Build `design.md` §7's speed fixes and tiers:

- the lazy std check, one mode for every kit;
- optimized std reuse, with its commute property;
- dist built only where needed;
- compiler sweeps moved to slow.

This phase consolidates no helpers; P5 does.

Acceptance:

- `npm test` CPU time (user + sys) and wall time are each ≤ 50% of the base commit's. Both are
  measured back to back under the lock, base then branch, and recorded in the report. CPU time is
  the primary measure, because the machine is shared and rarely idle.
- Every test that passed before still passes.
- The commute property holds as a fast-check property.
- No kit checks the whole std.

## P2 · Combination engine

Build `design.md` §4's engine: context templates, equivalence sets and pairwise grids, as
generators feeding the batched primitive. Seed each with enough entries to prove the shape:

- ≥ 10 contexts × ≥ 20 cases;
- ≥ 10 equivalence sets;
- one grid over all four dimensions.

Add the dense-program generator and the two differential oracles in slow.

Acceptance:

- In quick, generated tests run within the §2 per-test target.
- The slow tier runs the full space.
- A deliberately broken expectation in each generator fails with a readable, reproducible name
  (seed and case).
- Bugs found are filed and marked.

## P3a · Lexical structure, literals, types (ch 02–04)
## P3b · Declarations and functions (ch 05–06)
## P3c · References and lifetimes (ch 07, 16)
## P3d · Generics and traits (ch 08)
## P3e · Marks and concurrency (ch 09, 15)
## P3f · Expressions and control flow (ch 10–11)
## P3g · Errors and modules (ch 12–13)
## P3h · Persistence, host and testing (ch 14, 17, 18)
## P3i · Standard library (ch 19)

Each P3 phase covers its chapters to `design.md` §1, §5 and §6:

- Every rule of every section is covered:
  - **accepted:** a run test asserting the value;
  - **rejected:** a marked program per diagnostic;
  - **boundary:** the edge cases;
  - **within-chapter combinations:** those listed in `research/coverage-*.md`.
- Port the matching peer-suite areas (`research/peer-suites.md`).
- Move the language-level cases of the TS test files `contracts.md` assigns to the phase, into the
  sections they test (even outside its chapters), and delete them from their files.
- P3i writes its tests beside each std module.

Acceptance:

- Every thin or missing row of the chapter's `research/coverage-*.md` table is covered, or marked
  untestable with a reason.
- The chapter's codes and sections are gone from both ratchet lists, or listed with a reason.
- Every assigned file holds no language-level case.
- Every moved assertion is present in the tree.
- Every failure the spec backs is filed and marked, with an id from the phase's block.
- Spec questions are in `spec-questions.md`.

## P4a · Run-level combinations

Fill P2's contexts and grids to the full dimensions of `design.md` §4: every value kind, holder
position, mark and event. Target bug-history patterns 1, 3, 8 and 10: ownership timing, async ×
cancel × disposal × panic, defaults, persistence. Grow the dense-program generator to every
chapter's constructs.

Acceptance:

- Every dimension value of §4 appears in the grid.
- Every pair is covered in quick, every triple in slow.
- Every context accepts every case that fits it.
- Finds are filed and marked, with no duplicate of a P3 bug.

## P4b · Checker-level equivalences

Fill P2's equivalence sets. Cover every shorthand and its spelled-out form, every call spelling,
generic ≡ instantiated across each type form (unions, conditions, type `match`, `keyof`, mapped,
recursive), and literal × expected-type × overload. Target bug-history patterns 2, 4, 6, 7 and 9.

Acceptance:

- Every type form in the checker's type union appears in a generic ≡ instantiated set.
- Every spec-defined shorthand has an equivalence set.
- Finds are filed and marked, with no duplicate of a P3 bug.

## P4c · Slow-tier cost

The slow sweep runs every conformance file through each run mode (`test/sweep/checks.ts`), so its
cost grows with the tree. Spend each mode where it can find something (human's direction):

- crash-every-await only on programs and suites that can suspend: read from the compiled program
  (an await, a spawn or a commit point), never from a text match;
- the formatter round trip on a stable sample of each chapter's files (chosen by a hash of the path,
  so a run is reproducible), plus every file the formatter test already reads whole;
- every other mode unchanged, or narrowed by the same rule where measurement shows it is a top cost
  and can't observe a file that never runs (a reject file);
- modes that hold a program's behaviour rather than its text (optimized ≡ unoptimized, the
  verifier, crash-every-await, and any other that can) run over each chapter's batches, compiled
  once through `batchOf` and started by key, instead of compiling each file alone; modes that need
  a program of their own (ownership mutants, golden traces) keep per-file subjects, on the sample
  if measurement says so. A batch that a mode fails falls back to its files one by one, so a
  failure names its file (design §2's rule).

Working rule: iterate on one chapter and one mode at a time (`-t` and a single slice), measured with
CPU time; the whole slow tier runs twice only, once for the baseline and once for the final
numbers, each under the heavy-test lock. QA follows the same rule except for its one final run.

Acceptance:

- Slow tier CPU, measured back to back against the task branch before the phase, falls; the report
  gives each mode's CPU before and after.
- Every chapter keeps every mode on at least one file; a mode skipping a file says why in one
  predicate beside the mode, not per file.
- The batched modes compile the std's share once per chapter batch, not once per file: the report
  gives compiles per mode before and after.
- Every test that passed before still passes.

## P4d · Slow-tier failures

The P1–P3 tree (391 → 1378 conformance files) made slow-tier checks fail that the task's phases
never ran: the checker sweeps (lookup, resolved-call, revisions), corpus isolation, the formatter
corpus, the parser's incremental reuse, `visibility.test.ts` and the ch13 suite that doesn't compile
its tests (P4c's report and `debts.md` list each). Fix each one at its cause: a toolchain bug gets
a reproducing conformance file and its fix; a test file that breaks a sweep's rule is corrected. A
flaky property gets its seed and its cause found.

Acceptance:

- Each listed failure passes in its own slice, run alone under the heavy-test lock.
- Each toolchain bug fixed has a conformance file that failed before its fix.
- Its `debts.md` lines are ticked.

## P4e · Editor sweeps

Once P4c samples the corpus, the editor and LSP corpus sweeps reach their assertions and fail
over the new trees: completion 40, formatting 8, definition 4, semantic-tokens 2, signature-help
2, hover 1, references 1, rename 1, rename.sweep's stale `/computed/` filter, and
`navigation/references.test.ts` missing 36 uses through renaming imports, import lists, imported
constants in patterns and ADL (`debts.md` lists each). Fix each one at its cause in the language service, pinned by a test of its own.

Acceptance:

- Each editor sweep passes on P4c's sampled corpus, run alone under the heavy-test lock.
- Each language-service bug fixed has a test that failed before its fix.
- Its `debts.md` lines are ticked.

## P5 · One run path

Over the TS tests remaining after P3, do `design.md` §7's "one way per job":

- every snippet compile and run goes through the batched primitive;
- one `codesOf`;
- the duplicate helpers, loaders and run paths of `research/test-infrastructure.md` §5 are deleted
  or folded in.

Acceptance:

Also the harness debts that land on this run path (each `debts.md` line names it): one module id
per test module in memory and on disk; whole programs on the manual clock, with futures-live's
exact retry schedule restored; a thrown checker error falls back to files one by one; transients
cannot leak across a batch; `-u` writes one marker per line; aliasing's modes run through the
goldens' pipeline; one helper for the `live main` that runs an `ista _main`; equivalences sampled by
set in quick; one text per declared name across a generation (`shape.test.ts`); then
`slowTestTimeout` renamed `longTestTimeout`, last.

Acceptance:

- Each of those duplicates is gone, so `tsm` finds no reference to them.
- The hand-written `_main` wrapper template appears nowhere.
- Each listed debt is ticked, with a test that failed before its fix where it is a behaviour.
- Every test that passed before still passes.

## P6 · Tree upkeep

The conformance-tree debts left after P4 (each `debts.md` line names it):

- the whole-program files that exist only to carry a warning become suites with markers (p4d);
- `/std/testing` gains an unwrap-or-panic for a `Result` (`assertOk`), replacing the per-suite
  unwraps; the hand-copied `note` logs are inlined (`log->value.push`, one spelling of the log:
  `new Shared<Array<String>>{value: []}`), since most sit in whole programs, which can't import
  `/std/testing`;
- the `<rule>-cases.ista` + suite pairs become single suites with markers;
- `uncovered-codes.ts` is regrouped by the chapter whose section states each rule;
- the `case Box<infer V> and Box<Int>` refusal is filed as a tracker bug with a `known-bug`
  conformance file.

Acceptance:

- No suite declares its own event log or a `Result` unwrap.
- No whole-program file exists only to carry a warning.
- Each listed debt is ticked.
- Every test that passed before still passes.

## P7 · Last debts

The debts P4e left, and the task branch's cohesion hits (each `debts.md` line names it):

- `unmetTrait` words a nested variable's shortfall as its own, not the whole argument's;
- hover defers to another node one way, and joins `Found`s in one place;
- each editor corpus sweep states a property the language service can't meet by restating its own
  rules, so a corpus file needs no exclusion of its own;
- `npm run cohesion` and `npm run knip` pass;
- P5's leftovers: one loader for one program text, and the run-path rule enforced by a lint or
  dependency rule instead of prose;
- the two quick TS tests P4e broke (union fields, key hover), settled by the spec, and the
  `host-resolvers` flake.

Acceptance:

- `npm run cohesion`, `npm run knip` and the whole quick suite pass.
- The `unmetTrait` wording has a test that failed before its fix (conformance markers state codes, not messages).
- No editor sweep lists an exclusion that copies a service rule; each still passes on the sample.
- Each listed debt is ticked; every test that passed before still passes.

## P8a · Checker policy after review

The merge review's checker findings (`debts.md`, owner P8a): one policy for an argument or subject
built of the error type, owned in one place, with its invariant enforced or carried as a variant;
`spelledKey`'s cost measured on a deep non-repeating type and kept linear; the three over-cap files
this branch grew are split first (structural commit, then the fix).

Acceptance:

- One home decides what an error-built type means to a bound or type-condition question; no comment
  describes a rejected policy that is live elsewhere.
- A test builds a deep non-repeating type and bounds `spelledKey`'s work; the repeated-alias case
  stays linear.
- No file over 400 lines is changed; every test that passed before still passes.

## P8b · Combination engine, one vocabulary

The merge review's engine findings (owner P8b): one value shape for kinds, cases and equivalence
members; one budget table per generation kind, with `sampleOf` as the only sampler; one way to name
a run; `generated.ts` and `dense.ts` wrap `main` one way; in-memory draws run through `batchOf` (or
design §7 states the exception); the fast-check commute properties outside the engine move into
`combinations/equivalences/`.

Acceptance:

- No converter between two engine value shapes remains, and `tier === 'quick'` is written once.
- Quick combination tests stay within their current wall time; slow keeps the full space.
- Each listed debt is ticked; every test that passed before still passes.

## P8c · Test paths, one way each

The merge review's test-path findings (owner P8c): one codes reader; the remaining snippet compile
and run paths fold into `batchOf` or the main-runs kit; the sweep checks share one compile-and-observe
unit and one file-naming wrapper; a mode-dependent `failing` mark is fixed at its cause, not opted
out; a suite whose markers record a bug carries `#@ known-bug` for them beside `failing(`
for its tests, one id (design §5).

Acceptance:

- `tsm` finds one codes reader; `run-path.test.ts` (or a rule beside it) catches each folded path.
- Each listed debt is ticked; every test that passed before still passes.

## P9a · Module loading per test file

Most of a test file's time goes to importing the toolchain again, not to running its tests. Workers
reuse loaded modules where the tests allow it (vitest `isolate: false` per project, or running
against the built `dist`), and any test that leans on fresh module state is fixed at its cause.
Quick already runs unisolated, so its wall time is held by its long poles instead
(`compile.test.ts`'s per-program diagnose, `accepted-aliases.test.ts`'s corpus pass): P9a cuts them
at their cause (chapter batches, `sampleOf`), not by splitting them into more files.

Acceptance:

- Quick tier wall time and slow tier summed CPU, each measured before and after on one base under
  the heavy lock, both fall; the numbers go in the report.
- Every test that passed before still passes, in a full run and with the files in another order.

## P9b · One checked workspace for editor sweeps

Each editor provider sweep starts its own language server and checks the sampled corpus again. All
provider sweeps of a slice share one checked workspace, opened once.

Acceptance:

- No editor sweep file opens a server or workspace of its own; one shared unit does, and a rule
  beside `run-path.test.ts` (or the same) catches a new one.
- The editor sweep group's summed CPU, measured before and after on one base, falls; every editor
  sweep test that passed before still passes.
