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

**Process.** Three phases, 1 ∥ 2 then 3, each a cold `expert` in its own worktree off integration
branch `exit-outcomes`, rebasing and fast-forwarding it; each gets its own cold reviewer and QA; the
tech-lead runs `npm run verify` per phase, then the integration step, then a cold merge review of the
whole branch before `main`. Why parallel: the row-tag encoding resolves with today's overload
ranking (report-rows), so phase 2 needs nothing of phase 1 but "a block ending in bare `Ok(…)`
infers", which only the integration step exercises. Spec §12 is shared: phase 1 owns its `?`
paragraph (exits, the `pass` example); phase 2 owns its opening (replacing "There is no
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

## Phase 2 — std `try`/`catch`

Scope: structural first — B233 (lowering crash) and B234 (5131 on `infer K`), each red→green;
then prelude `Cancelled`, `RowOf<W>`, `try`, `catch`, `Tried<W, M, R>`, `Caught<E, U>`, one
`op_call` per row (design.md table), async rows over `onExit` + a flag, work with no row (open
decisions 3–5); spec §12 opening + `try`/`catch` section, §19 prelude listing, cheat sheet;
`docs/reuse/stdlib-and-natives.md`. Tests use bodies ending in a call (`try { parse(s) }`); bare
`Ok(…)` bodies wait for the integration step.

Acceptance:
- Check-level (TS test or corpus check rows): each row's exact `e` type and `T | U`; a `Result?`
  work and an infallible work each give 5170 at the `try { … }` span; generic work (decision 5's default) gives today's
  5002 over the whole call plus 5100 at `catch`, pinned as is (F41);
  a handler with an `await` is a compile error.
- The final `RowOf` has one case per row, uses `infer K` (B234 fixed) and no `case _` (B233 fixed).
- Runtime (`.ista` suite): each row's value on success and handler result on failure; `?` in the
  block reaches `catch`; a successful block never calls the handler; async: disposing the try call
  at its await calls the handler once with `Cancelled`, after the work block's own `onExit`s, and a
  work that finished first doesn't — also under `spawnCrashingEveryAwait`.

## Integration (tech-lead, after 1 and 2 merge)

Add `try { Ok(parse(s)? + 1) } catch fn(e): …` (and its async form) to phase 2's suites for every
`Result` row; acceptance: they pass, and `npm run verify` is green.

## Phase 3 — remove `worker.disposing()`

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

## Open decisions (human; settled before forking)

1. `xs.map(Ok)`: route bare-variant function values through A2's one rule (default) or keep §5.3's error.
2. A2's cost: a module adding or importing an enum with an `Ok`/`Err`/`Next`/`Done` variant must
   qualify bare uses that compiled before. Default: accept.
3. Bare `try { … }` with no `catch`: accept it as dead code (default), or a general must-use marker
   (annotation-style, its own change extending §16) — never a fake `dispose`.
4. Rejected work: infallible work (`try { 5 }`) is an error (default) or a row with `e: Never`; and
   for `Result<T, E>?` and infallible work, 5170's generic wording ("No case of RowOf<…>
   matches its subject", naming std internals) accepted (default), or a message in the user's terms
   (a check of its own).
5. Generic work: accept that `try` needs a known outer work type and document the `onExit` + flag
   pattern in §16 for generic code (default; a rule letting a rigid `T` take the "other `T`" row is
   filed, since the tag must agree with each instantiation's), or design that rule now.

Out of scope: `finally`; a panic handler (`wrap(f, p)`); option (a)'s ranking rule (root of
B227/Q140 stays filed).
