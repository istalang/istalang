---
description: decisions the lead made on the human's behalf on autopilot in language-coverage — review after the task
owner: language-coverage lead
status: active
applies_to: language-coverage
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [decisions, autopilot]
---
# Autopilot decisions

## P4b moves P2-owned combination sets
- **Question:** P4b's review asked to move `forms.ts`'s per-category sets into the P4b equivalence files, and to point the `shape.test.ts` floor at the whole equivalence generation instead of `forms.ts`. Contracts assigned those files to P2.
- **Decided:** yes.
- **Why:** P2 is merged; P4a and P4c touch neither file; one home per category serves DRY.
- **Alternatives:** keep the sets in `forms.ts` (two homes per category).
- **Shows in:** P4b's diff (`combinations/equivalences/*`, `combinations/spellings.ts`, `shape.test.ts`).

## P4c's checker fix cherry-picked to the task branch ahead of P4c's merge
- **Question:** chapter 8's quick test ran for more than 5 minutes on the task branch, because `question-budget.ista` exposed exponential substitution through nested aliases. P4c fixed the checker in 7b385309d. Should the fix wait for P4c's merge?
- **Decided:** cherry-picked it now (10c0667f9). Chapter 8 now runs in 17 s.
- **Why:** P4a and P5 need a quick tier they can run. P4c's examiners and the merge review still examine the fix.
- **Alternatives:** wait for P4c, leaving the quick tier stalled for every phase until then.
- **Shows in:** `src/compiler/checker/types/parts/substitution.ts`.

## P4c also narrows the editor corpus sweeps
- **Question:** the editor/LSP corpus sweeps open every conformance file (now 1378) in one server. They take 87 min of CPU, OOM 4 workers at 4 GB and time out 20 files. This is outside P4c's written scope (sweep modes). Take it in P4c, or file a debt?
- **Decided:** take it in P4c. Sample each chapter by a stable hash of the path (a quarter, at least one file) plus every std module, with one sampling unit shared with the formatter's sample.
- **Why:** it is the slow tier's largest cost, and it is the same rule you asked for on the formatter. A debt would leave the slow tier red.
- **Alternatives:** debt only; a separate phase (the same files as P4c, so conflicting).
- **Shows in:** P4c's diff (`src/editor/**/corpus-client.test-kit.ts`, the sampling unit).

## New phase P4d: slow-tier failures
- **Question:** P4c found slow-tier checks failing on the task branch, unrelated to its own work: lookup/resolved-call/revisions sweeps, corpus isolation, fmt-corpus, incremental reuse, `visibility.test.ts`, and a ch13 suite. Every debt must be paid before the task is done.
- **Decided:** add P4d (own worktree, parallel to P4c) to fix each one at its cause. P5 now waits for it.
- **Why:** these are fixes in checker, parser, formatter and conformance files, while P4c owns the sweep infrastructure. Splitting them keeps P4c's diff measurable, and P5 needs a green slow tier.
- **Alternatives:** have P4c fix them (mixes cost work with bug fixes); fix them at the end before `task done` (late and serial).
- **Shows in:** `plan.md § P4d`, `task.yaml`.

## The checker and parser sweeps also sample (order, revisions, reuse)
- **Question:** the revisions-1..4 (~775 s wall) and order-1..4 (~590 s) sweeps run over every tree file. Sample them like the editor, given that the sample may drop the modules where P4d's failures show?
- **Decided:** sample all three through the shared `sampleOf`. P4d pins each failure with its own test.
- **Why:** the same rule you set for the formatter. A failure stays covered by a test aimed at it, not by luck of a sweep's corpus.
- **Alternatives:** sample order only and leave revisions/reuse whole (keeps ~775 s); wait for P4d first (serializes the two).
- **Shows in:** P4c's diff (`parser/edits.test-kit.ts`, `order.sweep.ts`); P4d's pinned tests.

## 61 LSP sweep failures unmasked go to P4d
- **Decided:** the LSP sweep failures over tree files (completion 42, formatting 8, definition 4, semantic-tokens 2, signature-help 2, hover 1, references 1), unmasked once the OOM was gone, are added to P4d's scope.
- **Why:** they were hidden failures from before P4c, not P4c regressions, and P4d is the phase for those failures.
- **Shows in:** `debts.md`, P4d's report.

## Suites report what they mark, like every conformance file
- **Question:** 13 valid `.test.ista` suites carried unmarked warnings (5421, 5422/5401, 5411, 5138…), right on the constructs their tests exercise. The chapter runner checked markers only in checked modules. Should the suites be rewritten to check clean, or should suites also carry markers?
- **Decided:** one rule for every file: it reports exactly what it marks. The runner fits suites from the batch it already runs (no extra compile). The 13 suites carry markers, and design §2 now says so.
- **Why:** a rewrite would drop the runtime checks the suites exist for. One rule replaces two (no double standards).
- **Alternatives:** rewrite the suites to check clean.
- **Shows in:** P4d's diff (the chapter runner, 13 suites, `design.md §2`).

## New phase P4e: editor sweeps
- **Question:** P4d found 59 editor/LSP sweep failures over the new trees (language-service bugs), as much work as the rest of P4d. They reproduce only on P4c's sampled corpus. Keep them in P4d, or split them out?
- **Decided:** a new phase P4e that needs only P4c and starts once P4c merges, parallel to P4d. It owns those failures and rename.sweep's stale `/computed/` filter. P4d keeps the compiler, parser, formatter and harness failures. P5 waits for P4e.
- **Why:** a different subsystem (the language service) with its own reproduction (P4c's corpus). Splitting shortens the critical path and keeps each diff about one layer.
- **Alternatives:** P4d takes them after P4c merges (serial, one huge diff); file them as debts (the slow tier stays red).
- **Shows in:** `plan.md § P4e`, `task.yaml`.

## The open debts split into P5 (harness) and a new P6 (tree upkeep), both parallel to P4e
- **Question:** after P4d, 20 non-editor debts are open, and every debt must be paid before the task is done. Who pays them, and must P5 wait for P4e?
- **Decided:**
  - **P5** takes the harness and run-path debts, folded into its scope: module ids, the manual clock for whole programs, the thrown-checker fallback, transient leaks, `-u` markers, aliasing's run path, the `live main` helper, equivalence sampling, one text per declared name, and the `slowTestTimeout` rename.
  - **New P6** takes the tree debts: whole programs that only carry a warning become suites; a `/std/testing` recorder and `Result` unwrap replace the hand copies; `uncovered-codes.ts` is regrouped by chapter; the `Box<infer V> and Box<Int>` bug is filed with a known-bug file.
  - P5 and P6 need P4c and P4d, not P4e: P4e works in the language service, which neither touches.
  - Three debts were settled by the lead: spec-questions.md is seeded, the ratchet contract is amended, and suites carry markers since P4d.
- **Why:** one cohesive scope each (harness/TS vs `.ista` tree and std), all three in parallel, which shortens the critical path.
- **Alternatives:** everything in P5 (one huge mixed diff); P5 waiting for P4e (serial).
- **Shows in:** `plan.md § P5`, `§ P6`, `task.yaml`, `debts.md`.

## P6: no std recorder; `assertOk` added to `/std/testing`
- **Question:** 29 files hand-copy `note`/`newLog`, and 23 of them are whole programs, which §18 bars from importing `/std/testing`. Separately, 8 test modules hand-roll a `Result` unwrap.
- **Decided:**
  - Delete the `note` copies and inline `log->value.push(text)` (and the `Shared` literal) at each call. Nothing is added to std.
  - Add `assertOk<T>(result: Result<T>) -> T` to `/std/testing`, with a line in spec §18. It panics with the error's message, and replaces the 8 unwraps.
  - "Whole programs that exist only to carry a warning" turns out to be 3 files, and only those are converted. Value-outcome whole programs stay whole by design (design §1).
- **Why:** a recorder only suites could use would be a second way; `note` is one line. `assertOk` sits in the assert family, like Rust's `unwrap` and Go testing's `require.NoError`.
- **Alternatives:** a suites-only recorder; a shared tree helper module (a new import mechanism); naming it `unwrap`.
- **Shows in:** P6's diff, `docs/spec` §18, `stdlib/testing`.

## P6 plan text amended to the approved scope
- **Decided:** `plan.md § P6` now states the decisions above: `assertOk`, inlined logs, and acceptance "no suite declares its own event log or `Result` unwrap". It also folds the 13 `<rule>-cases.ista` + suite pairs into single suites, the same disease as the Format-gap lines.
- **Why:** QA examined the plan's original letter. Four ch17 whole programs keep an `unwrap` that defaults to `[]`, because they can't import `/std/testing`; a prelude `Result` method for them is a spec question for you.
- **Shows in:** `plan.md § P6`.

## New phase P7: the debts P4e left, plus cohesion
- **Question:** P4e left three debts: the `unmetTrait` wording, hover's two deferral mechanisms, and sweep oracles that restate service rules. `npm run cohesion` also fails on the task branch (`testedFit` misplaced, `src/foundation/structures` crowded), and verify runs it. Who pays them?
- **Decided:** a P7 fork pays all of them, in parallel with P5, since it touches checker, editor and foundation, not P5's harness.
- **Why:** every debt is paid before the task is done, and verify must pass before the merge review.
- **Alternatives:** the lead fixes them inline (protects nothing and grows the lead's context); fold them into P5 (mixes layers).
- **Shows in:** `plan.md § P7`.

## Qp6-1's debt (5 homes for unwrap-or-panic) becomes a todo proposal, not a task change
- **Decided:** the debt waits for your answer to Qp6-1 (`!` on a `Result`). That is a language change outside this task's scope, so it goes to you as a todo item in the final report, and the debt line points there.
- **Why:** a language feature is the human's call, and it isn't a test-coverage change.

## Editor sweep set-asides stay as stated "no expectation" zones
- **Question:** the completion sweep sets aside import dedup, ET-11's bare variants and `case X<T>` heads. Made two-sided, the service turns out to *offer* 213 of those names on the sample. Should completion change to withhold them, or should the set-asides stay?
- **Decided:** (a) keep them as "no expectation" zones. Each reads only syntax, binder or checker facts, never completion. Each is pinned by a scenario test of its intended behaviour. Alias ownership in references now reads the binder's origins, not navigation's own index.
- **Why:** withholding those names is a product change to completion, outside a test-coverage task, and of unclear value.
- **Alternatives:** (b) change completion to withhold them; (c) leave the debt open as a todo.
- **Shows in:** P7's diff (editor sweeps, scenario tests).

## Merge review "changes": all findings taken, in three parallel phases
- **Question:** the merge review asked for changes:
  - **3 must-fix:**
    - the checker has two contradicting error policies;
    - the combination engine has two value vocabularies;
    - quick-vs-slow budgets live in four homes.
  - **5 filed debts:**
    - 7 codes readers;
    - snippet paths outside `batchOf`;
    - equivalence properties outside the engine;
    - sweep-check repetition;
    - run-name building.
  - **A correctness question:** `spelledKey` may cost quadratic time on deep types.
  - **Nits:** over-cap files, a mode opt-out hiding a mark mismatch.

  Take them all, or ship with debts?
- **Decided:** take every finding, since every debt is paid before the task is done. Each goes to one of three parallel phases by concern: **P8a** checker, **P8b** combination engine, **P8c** test paths. The merge review then rechecks.
- **Why:**
  - the error policy is a latent false accept;
  - the engine vocabularies double every future kind;
  - you asked for maximal coverage that stays maintainable.

  The phases share no files.
- **Alternatives:** fix must-fix only and leave the rest as todo items; run one serial fix phase.
- **Shows in:** `plan.md § P8a–c`, `debts.md`.

## A suite recording a bug in both markers and tests carries both labels, with one id
- **Question:** the plan said a suite carries `failing(` alone. But `rest-clones.test.ista`'s `#~^ 5233` marker records B903's wrong warning, and without `#@ known-bug` that marker reads as correct behaviour.
- **Decided:** design §5 now says a suite whose markers record a bug carries `#@ known-bug: B<id>` for the markers and `failing("B<id>: …")` for the tests, with one id.
- **Why:** each label covers what it can label; dropping the header would teach a wrong rule.
- **Alternatives:** drop the header, so 5233 reads as correct.
- **Shows in:** `design.md §5`, P8c's diff.

## P9a/P9b added: test speed, two levers only

- Question: after the human chose levers 1 and 2 of the speed options, how to phase them.
- Decided: two parallel phases off P7: P9a module reuse across test files, P9b one shared checked
  workspace for the editor sweeps. The std disk cache stays a todo proposal; the agents' verify
  policy and draw budgets are out (human's choice).
- Why: the two touch disjoint surfaces (vitest config vs editor sweep setup) and measure
  independently.
- Alternatives: one phase (would serialize two independent measurements); waiting for P8a–c
  (they don't touch these surfaces).

## P9a also cuts quick's two long poles

- Question: P9a found quick already runs `isolate: false`; its wall time (180 s) is held by
  `compile.test.ts` (104 s) and `accepted-aliases.test.ts` (78 s), not loading. Widen P9a?
- Decided: yes; P9a cuts both poles at their cause (batching or per-chapter sampling), plan text
  amended.
- Why: the human asked for faster tests; module reuse alone can't move quick's wall clock.
- Alternatives: drop the quick criterion (leaves the biggest quick cost); split them into more
  files (more wall parallelism, same CPU).

## Rename sweep: a field renamed past a shape-matched copy

- Question: renaming `Settings.retries` in `rest-patterns.test.ista` leaves an anonymous struct
  annotation's `retries` alone, so a rest copy stops fitting (5013, 5014); the rename sweep fails when
  its draw picks that name. (a) rename shape-matched fields too, (b) refuse such a rename, (c) the
  sweep sets such renames aside, with a test pinning today's behaviour.
- Decided: (c), in P9b (it owns the rename sweep).
- Why: TypeScript doesn't follow structural matches on rename either (least surprise), and the
  earlier editor set-aside decision took the same line.
- Alternatives: (a) changes rename semantics beyond peers; (b) needs fit analysis in the editor.

## Verify skips slow when quick fails; `npm test` bails (human's call)

- `test:full` (and so `verify`) runs the quick tier, then the slow tier only if quick passed; each
  runs to the end, so one run shows all of its failures. `npm test` (agents' iteration) bails at the
  first failure. AGENTS.md says so.
