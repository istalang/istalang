---
description: phase plan for std try/catch (F7) — checker inference, the std functions, and removing worker.disposing(); read before forking or reviewing an exit-outcomes phase
owner: tech-lead
status: active
applies_to: src/compiler/checker, src/stdlib, src/compiler/binder, src/runtime/run, docs/spec
last_verified: 2026-12-01
last_updated: 2026-12-01
tags: [exit-outcomes, try-catch, plan, F7]
---

# Plan: `try`/`catch` (F7)

Design: `design.md`. Evidence: `research-raw/` (plan review 1: `review-plan-1.md`).

**Process.** Four phases: 1 ∥ (2 → 3 → 4), each a cold `expert` in its own worktree off integration
branch `exit-outcomes`, rebasing and fast-forwarding it; each gets its own cold reviewer and QA; the
tech-lead runs `npm run verify` per phase, then the integration step, then a cold merge review of the
whole branch before `main`. Why parallel: the row-tag encoding resolves with today's overload
ranking (report-rows), so phases 2–3 need nothing of phase 1 but "a block ending in bare `Ok(…)`
infers", which only the integration step exercises. Phase 3 uses phase 2's annotations, phase 4
uses phase 3's async `try`. Spec §12 is shared: phase 1 owns its `?`
paragraph (exits, the `pass` example); phase 3 owns its opening (replacing "There is no
`try`/`catch`") and adds the `try`/`catch` section after the `?` paragraph.

## Phase 1 — unguided result inference (checker)

Scope, one commit each in order: G2 (`?` exits join an inferred result), A1 (head-shaped agreement
for unguided bodies), A2 (a bare variant resolves when exactly one enum the module names has it,
option (i), including function values per open decision 1); spec §12 `?` paragraph, §5.3 (drop the
contradicting sentence). Detail: `report-inference.md` §2, `report-unguided.md`.

Acceptance (TS checker tests and corpus rows):
- `fn pass(x: Int?): x?` infers `Int?`; `{ Ok(parse(s)? + 1) }` as a const lambda, a `runAny<T>`
  argument, a local fn and a top-level fn without `->` infers `Result<Int, String>`.
- `return e()` + `Result.Ok(1)` infers `Result<Int, String>`; `Result.Ok(1)` alone stays
  `Result<Int, Error>`; `const x = Ok(1)` is `Result<Int>`; a body mixing `find(s)?` and
  `parse(s)?` infers `Result<Int, String>?`.
- 5404/5405/5437 still point at the `?`; with a user enum having an `Ok` variant in scope, a bare
  `Ok` with no expected enum is still 5107 naming both.
- Property (fast-check): over generated bodies of `Ok(x)`/`Result.Ok(x)` tails, `return Err(e)`
  and `parse(s)?`/`e()` exits, all sharing one error type, the unguided inferred result equals the
  result under a `Result<T, E>` call guide.

## Phase 2 — diagnostic hints and `@MustUse` (checker, prelude)

Scope (design.md "Diagnostic hints"), structural first: fold `@Warn` into the seam with no output
change. Then: a type `match` with no matching case reduces to `Never` (§4.6; 5170 and its corpus
rows go); the alias spelling survives reduction to `Never`; 5001 and 5002 attach their involved
types; annotations on traits, type aliases and enums; `@OnEmpty`, `@OnUnmet` (5101), `@MustUse`
(5025, `Result` moved onto it); template check with one new code; spec §4.6, §5.5, §16 must-use
list, §19; `docs/reuse/diagnostics.md`. Detail: `report-diagnostics.md`.

Acceptance:
- `@Warn` uses report exactly as before.
- `type Strings<T> = match T: case String: T` gives `Strings<Int | String>` = `String` and
  `Strings<Int>` = `Never`, with no error at the alias use.
- A value passed where a hinted alias instance reduced to `Never` is expected reports 5001 with the
  rendered `@OnEmpty` text, and the default message as a related location at the alias; a call no
  overload takes because an argument's type holds such an instance reports 5002 with it; an
  unhinted `Never` (`Result<Int, Never>`) keeps the default text.
- `@OnUnmet` (5101) on a trait and `@MustUse` (5025) on a struct and an enum render likewise; a bare
  `Result` statement is still 5025 and `_ = r` still accepted; a bare future still can't be
  `_ =`-discarded; an unknown placeholder is an error at the annotation.

## Phase 3 — std `try`/`catch`

Scope: structural first — B233 (lowering crash) and B234 (5131 on `infer K`), each red→green;
then prelude `Cancelled`, `RowOf<W>`, `try`, `catch`, `Tried<W, M, R>`, `Caught<E, U>`, one
`op_call` per row (design.md table), async rows over `onExit` + a flag, work with no row (decisions 3–5); spec §12 opening + `try`/`catch` section, §19 prelude listing, cheat sheet;
`docs/reuse/stdlib-and-natives.md`. Tests use bodies ending in a call (`try { parse(s) }`); bare
`Ok(…)` bodies wait for the integration step.

Acceptance:
- Check-level (TS test or corpus check rows): each row's exact `e` type and `T | U`; a `Result?`
  work and an infallible work each give 5002 at the call with `RowOf`'s `@OnEmpty` text; a bare `try { … }` gives 5025 with `Tried`'s `@MustUse` text; generic work (decision 5's default) gives today's
  5002 over the whole call plus 5100 at `catch`, pinned as is (F41);
  a handler with an `await` is a compile error.
- The final `RowOf` has one case per row, uses `infer K` (B234 fixed) and no `case _`.
- Runtime (`.ista` suite): each row's value on success and handler result on failure; `?` in the
  block reaches `catch`; a successful block never calls the handler; async: disposing the try call
  at its await calls the handler once with `Cancelled`, after the work block's own `onExit`s, and a
  work that finished first doesn't — also under `spawnCrashingEveryAwait`.

## Integration (tech-lead, after 1 and 3 merge)

Add `try { Ok(parse(s)? + 1) } catch fn(e): …` (and its async form) to phase 3's suites for every
`Result` row; acceptance: they pass, and `npm run verify` is green.

## Phase 4 — remove `worker.disposing()`

Two commits. (1) Behaviour: rewrite every use with `try`/`catch` — report-disposing §1 plus
`runtime/host/instance-ends.test.ts`, `proposal-13-transients-refusals.test.ts` (another transient
future), `navigation/rename.test.ts`, the `calls.ts` banner — and re-baseline outcomes (only the
accepted order changes); delete `losingDisposingWatch` and the two invalid/defaults corpus files.
(2) Structure: delete every unit report-disposing §2 lists; outcomes must not change. Spec §16
graceful disposal around `try` (including decision 5's `onExit` + flag pattern for generic code), §15.2:16, §15.4:33, §6.1:66, cheat sheet; `docs/arch/architecture.md`
own-call paragraph, `arch/runtime.md`, `arch/definition.md`, `reuse/modules-and-names.md`, diagrams.

Acceptance: after (1), every rewritten program keeps its outcome but for the order; after (2), no
`disposing` member, own-call binding, 4016/4017/5802 code or disposing snapshot field remains, and
no outcome differs from (1).

## Decisions (human, 2026-12-01/02)

1. Bare-variant function values (`xs.map(Ok)`) follow A2's one rule.
2. A2's cost accepted: a module adding or importing an enum with an `Ok`/`Err`/`Next`/`Done`
   variant qualifies bare uses that compiled before.
3. A bare `try { … }` with no `catch` is reported through a general `@MustUse` annotation, in this
   feature; prelude `Result`/`Future` move onto it if that removes compiler special cases.
4. Infallible work is a compile error. Its wording comes from a general, Rust-`diagnostic`-style
   mechanism that lets a declaration customise the diagnostics it causes — generic from day one
   (`research-raw/report-diagnostics.md`).
5. Generic work: the limit is accepted (F41); §16 documents the `onExit` + flag pattern. No typed-`e`
   dispatch, no multi-catch: one handler matches on `e`.
6. Hint vocabulary: one prelude struct per situation (`@OnEmpty`, `@OnUnmet`, `@MustUse`, `@Warn`),
   mapped by one typed table; `@Warn` folds into the seam; an unknown placeholder is an error;
   placements extend per kind (traits, aliases, enums). No hint for overload sets (F41) now.
7. A type `match` with no matching case is `Never` (TypeScript), not an error; `@OnEmpty` names the
   alias at the diagnostic where a value meets it.

Out of scope: `finally`; a panic handler (`wrap(f, p)`); option (a)'s ranking rule (root of
B227/Q140 stays filed).
