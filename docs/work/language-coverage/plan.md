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

Final state: `design.md`. Research: `research/`. Decisions 1–8 were approved by the human on 2026-12-15
(all defaults).

## Process

Fourteen phases in three waves. The test format, runner and speed fixes come first (P1a ‖ P1b),
because every writer builds on the format and every later run pays for the speed. Then the
combination engine (P2) and the chapter coverage (P3a–i) run side by side. The engine's grids and
equivalences are filled last (P4a ‖ P4b). Partitions follow spec chapters that share a subsystem,
so no two agents research the same code. Every phase has its own worktree.

- **Examiners.** Every phase gets a reviewer. Every phase gets QA. In P3 and P4, QA audits spec
  fidelity: it samples expectations against the spec, and checks that moved tests lost no
  assertion.
- **Merge review.** Mandatory, since no fork sees every partition.
- **Heavy runs.** Phases run only the files they touch. Any heavy run (quick, full, verify, a sweep)
  goes through `lockf -k /tmp/istalang-language-coverage-heavy.lock <cmd>`. The lead runs verify
  once per merge under the same lock.
- **Bugs.** A bug a test finds is marked known-bug and filed, never fixed here (`design.md` §5).
- **Spec questions.** Questions go to `spec-questions.md` for the human (§6). No phase waits on an
  answer.
- **Middle states.** A middle state may fail tests that a later phase owns. The phase report names
  them. The task branch is green before the merge review.

## P1a · Conformance format and runner

Build `design.md` §1–2: the tree, the three file kinds, inline markers, header directives, bless,
the batched per-chapter runner with its build-alone fallback, `knownBug` in `/std/testing`, and the
codes and sections ratchets (lists seeded with today's uncovered entries).

- Move `test/corpus/` programs (headers converted to markers) and `test/suites/*.test.ista` into
  the tree by spec section.
- Repoint every consumer (sweep subjects, goldens, formatter inputs, editor sweeps, order, totality).
- Write the recipe "Add a conformance test" in `docs/reuse/testing.md`, and update `test/AGENTS.md`.

Acceptance:

- Every moved program keeps its expectation. Count reject markers before and after; outcomes are
  unchanged.
- `test/corpus/` and `test/suites/` hold no language test.
- A seeded wrong marker fails, an unmarked diagnostic fails, a known-bug test that passes fails,
  and a batch with one broken file names that file.
- bless rewrites a file's markers so that the file passes.
- Measured per-chapter averages meet §2's targets.

## P1b · Test speed

Build `design.md` §7's speed fixes and tiers: lazy std check (one mode for every kit), optimized
std reuse with its commute property, dist built only where needed, compiler sweeps moved to slow,
one batched run helper and one `codesOf` replacing the duplicates (call sites switched, old helpers
deleted).

Acceptance:

- `npm test` wall time is ≤ 50% of the baseline in `reports/p1b-baseline.md`. Same machine, idle,
  run under the lock, before and after.
- Every test that passed before still passes.
- The commute property holds.
- The seven wrapper helpers and the hand-written wrapper template are gone.

## P2 · Combination engine

Build `design.md` §4's engine: context templates, equivalence sets and pairwise grids as
generators feeding the runner's batching. Seed each with enough entries to prove the shape:
≥ 10 contexts × ≥ 20 cases, ≥ 10 equivalence sets, one grid over all four dimensions. Add the
dense-program generator and the two differential oracles in `slow`, and route the run modes of
§3 through the sweep checks.

Acceptance:

- In quick, generated tests run within the §2 per-test target.
- The slow tier runs the full space.
- A deliberately broken expectation in each generator fails with a readable, reproducible name
  (seed and case).
- Bugs found are filed as known bugs.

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
- Move the chapter's TS language-level tests into the tree and delete the originals.

Acceptance:

- Every thin or missing row of the chapter's `research/coverage-*.md` table is covered, or marked
  untestable with a reason.
- The chapter's codes and sections are gone from both ratchet lists, or listed with a reason.
- Every moved test's assertions are present in the tree.
- Every failure the spec backs is a filed known bug.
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
- Finds are filed as known bugs.

## P4b · Checker-level equivalences

Fill P2's equivalence sets. Cover every shorthand and its spelled-out form, every call spelling,
generic ≡ instantiated across each type form (unions, conditions, type `match`, `keyof`, mapped,
recursive), and literal × expected-type × overload. Target bug-history patterns 2, 4, 6, 7 and 9.

Acceptance:

- Every type form in the checker's type union appears in a generic ≡ instantiated set.
- Every spec-defined shorthand has an equivalence set.
- Finds are filed as known bugs.
