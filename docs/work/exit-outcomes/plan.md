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

Design: `design.md`. Evidence: `research-raw/`.

**Process.** Three phases, 1 ∥ 2 then 3, each a cold `expert` in its own worktree off integration
branch `exit-outcomes`, rebasing and fast-forwarding it; each gets its own cold reviewer and QA; the
tech-lead runs `npm run verify` per phase and a cold merge review of the whole branch before `main`.
Why: inference (1) and std (2) touch disjoint layers and meet only at "a block ending in bare
`Ok(…)` infers", so they run in parallel; removal (3) needs 2's async `try` to rewrite the 45 uses.

## Phase 1 — unguided result inference (checker)

Scope: G2 (`?` exits join an inferred result), A1 (head-shaped agreement for unguided bodies),
A2 (a bare variant resolves when exactly one enum the module names has it, option (i)), in that
order as separate commits; spec §12 (exits join, `pass` example flips) and §5.3 (drop the
contradicting sentence). Detail: `research-raw/report-inference.md` §2, `report-unguided.md`.

Acceptance:
- `fn pass(x: Int?): x?` infers `Int?`; `{ Ok(parse(s)? + 1) }` as a const lambda, a `runAny<T>`
  argument, a local fn and a top-level fn without `->` infers `Result<Int, String>`.
- `return e()` + `Result.Ok(1)` infers `Result<Int, String>`; `Result.Ok(1)` alone stays
  `Result<Int, Error>`; `const x = Ok(1)` is `Result<Int>`.
- 5404/5405/5437 still point at the `?`; with a user enum having an `Ok` variant in scope, a bare
  `Ok` with no expected enum is still 5107 naming both.
- Property: a body's inferred result equals its result under a `Result<T, E>` call guide.

## Phase 2 — std `try`/`catch`

Scope: prelude `Cancelled`, `try`, `catch`, `Tried<W>`, the caught handler, one `op_call` overload
per row of design.md's table; async rows over `onExit` + a flag; spec §12 (replace "There is no
`try`/`catch`"), §19 prelude listing, cheat sheet; `docs/reuse/stdlib-and-natives.md`.
Phase 1 isn't merged: tests use bodies ending in a call (`try { parse(s) }`); the bare-`Ok` cases
are added after phase 1 lands (e2e for them runs after both merge).

Acceptance (an `.ista` suite):
- Each table row: the value on success; the handler's result and exact `e` type on failure; the
  expression's type `T | U`.
- `?` inside the block reaches `catch`; a plain block without failure never calls the handler.
- Async: disposing the try call at its await calls the handler once with `Cancelled`, after the
  work block's own `onExit`s; a work that finished first doesn't (durable crash-every-await included).
- A handler with an `await` is a compile error.

## Phase 3 — remove `worker.disposing()`

Scope: every unit `research-raw/report-disposing.md` §2 lists as deleted (binder own-call rule,
4016/4017, checker own-call and 5802, lowering `declareOwnCall`, prelude/natives disposing-wins,
runtime disposing fields, snapshot rows), its 45 uses rewritten per §1 of that report, spec §16
graceful disposal around `try`, §15.2, §15.4:33, §6.1:66, cheat sheet; arch and reuse docs.

Acceptance:
- No `disposing` member, own-call binding, 4016/4017/5802 code or disposing snapshot field remains.
- Each rewritten corpus program and suite keeps its observable outcome, except the accepted order
  (handler after the work block's cleanups); `losingDisposingWatch` and the two invalid/defaults
  corpus files are deleted.

## Open decisions (human)

1. `xs.map(Ok)` (a bare variant as a function value): keep §5.3's error, or route it through A2's
   one rule. Default: one rule.
2. A2's cost: a module that adds or imports an enum with an `Ok`/`Err`/`Next`/`Done` variant must
   then qualify bare uses that compiled before. Default: accept.

Out of scope: `finally`; a panic handler (`wrap(f, p)`); tracker rows touched by none of the phases.
