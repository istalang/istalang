---
description: phase plan for std try/catch (F7) — checker inference, the std functions, and removing worker.disposing(); read before forking or reviewing an exit-outcomes phase
owner: tech-lead
status: active
applies_to: src/compiler/checker, src/stdlib, src/compiler/binder, src/runtime/run, docs/spec
last_verified: 2026-12-01
last_updated: 2026-12-02
tags: [exit-outcomes, try-catch, plan, F7]
---

# Plan: `try`/`catch` (F7)

Design: `design.md`. Evidence: `research-raw/` (plan review 1: `review-plan-1.md`).

**Process.** Phases: 1 ∥ (2 → 3 → 3c → 4), each a cold `expert` in its own worktree off integration
branch `exit-outcomes`, rebasing and fast-forwarding it; each gets its own cold reviewer and QA; the
tech-lead runs `npm run verify` per phase, then the integration step, then a cold merge review of the
whole branch before `main`. Why parallel: the row-tag encoding resolves with today's overload
ranking (report-rows), so phases 2–3 need nothing of phase 1 but "a block ending in bare `Ok(…)`
infers", which only the integration step exercises. Phase 3 uses phase 2's annotations, phase 4
uses phase 3's async `try`. **Shared checker contract (1 ∥ 2):** phase 2 owns
`checker/diagnostics/` and the checker's `'diagnostic'` note; it adds an optional
`involves?: readonly Type[]` (and `subject?` for declaration hints) to the note. Phase 1 needn't set
`involves` at the 5001/5107 sites it adds or moves — they carry no hint until whichever of 1 and 2 merges
second attaches them. Spec §12 is shared: phase 1 owns its `?`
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

Scope (design.md "Diagnostic hints"), one commit each, in order: (1) structural — the note's
`involves`/`subject` and the render entry at `diagnosticsIn`, with `@Warn` folded in, no output
change; (2) semantic — a type `match` with no matching case reduces to `Never` (§4.6; 5170 goes),
with each former 5170 row re-baselined; (3) hints — annotations on traits, type aliases and enums,
`@OnEmpty`, `@OnUnmet` (5101), `@MustUse` (5025, `Result` moved onto it), 5001/5002 attaching
`involves`, the alias spelling surviving every type rebuild (the invariant in design.md), template
check with one new code, and the cascade rule: a call no overload takes reports no inference failure
of its postponed lambda arguments (also clears F41's spurious 5100; that commit updates F41's
tracker row). Spec §4.6, §5.5, §16 must-use
list, §19; `docs/reuse/diagnostics.md`, `docs/arch/architecture.md` (checker diagnostics flow,
annotation placement). Detail: `report-diagnostics.md`.

Acceptance:
- `@Warn` uses report exactly as before.
- `type Strings<T> = match T: case String: T` gives `Strings<Int | String>` = `String` and
  `Strings<Int>` = `Never`, with no error at the alias use.
- Each former 5170 row (`test/computed/type-match-uses.test.ts`; corpus `computed/invalid-computed`,
  `invalid-witness-match`, `invalid-instantiated-match`, `invalid-bare-struct-match`,
  `invalid-type-match`, `variants/invalid-calls`) states its new outcome: the code and span where a
  value now meets the `Never`, or listed as now accepted. Likewise every existing row asserting a
  5100 after a 5002, which the cascade rule removes.
- A value passed where a hinted alias instance reduced to `Never` is expected reports 5001 with the
  rendered `@OnEmpty` text, and the default message as a related location at the alias; a call no
  overload takes because an argument's type holds such an instance reports 5002 with it, and no
  5100 for the call's lambda arguments; an unhinted `Never` (`Result<Int, Never>`) keeps the default
  text.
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
  work and an infallible work each give exactly one error: 5002 at the call with `RowOf`'s
  `@OnEmpty` text (no 5100 at `catch`); a bare `try { … }` gives 5025 with `Tried`'s `@MustUse` text; generic work (decision 5's default) gives one
  unhinted 5002 over the whole call (F41);
  a handler with an `await` is a compile error.
- The final `RowOf` has one case per row, uses `infer K` (B234 fixed) and no `case _`.
- Runtime (`.ista` suite): each row's value on success and handler result on failure; `?` in the
  block reaches `catch`; a successful block never calls the handler; async: disposing the try call
  at its await calls the handler once with `Cancelled`, after the work block's own `onExit`s, and a
  work that finished first doesn't — also under `spawnCrashingEveryAwait`.

## Integration (tech-lead, after 1 and 3 merge)

Add `try { Ok(parse(s)? + 1) } catch fn(e): …` (and its async form) to phase 3's suites for every
`Result` row; acceptance: they pass, and `npm run verify` is green.

## Phase 3c — lazy separation (lifetimes checker; before 4's remaining rewrites)

Scope (`research-raw/report-shared-closures.md` §5 "L", §6): (1) share-born 5721 gets its own
wording (a separation finding, not "writes one of what it is given into another"); (2) an unknown
call no longer requires its inputs' separation at the call: the pair stays pending and becomes a
`share` requirement only where a later fact relies on the relation it held before the call (a lift or
check on it, a re-read through-path, a summary projection); spec §16 unchanged unless the wording
needs it; design.md §5.5 and findings.md (`logNode` line) updated.

Acceptance: the canonical `worker` (work and handler both `log.send`), `fn two(a, b): a() + b()`
with two closures over one inbox, and §12's `catch fn(e): release(item)` check clean; `stale`, `atk`
and `relay` (report §1) stay refused; every `cyclicPrograms` case still fails; the std still checks;
the share-born 5721 names the separation.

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

8. Phase 3b leaves this feature (2026-12-03): ordered member parameters and `exact` wait for
   proposals 22 (type conditions) and 23 (marks as sets). Until then a sync `try`'s handler shares
   its work's mark (§12 says so) and `Tried` keeps `_row`.
9. 5721 for two closures sharing a disposable is fixed in the checker now (phase 3c, lazy
   separation), not worked around with `WeakRef` (2026-12-03).

Out of scope: `finally`; a panic handler (`wrap(f, p)`); option (a)'s ranking rule (root of
B227/Q140 stays filed).
