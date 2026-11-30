---
description: phase plan for proposal 20 (trailing lambdas) — process, phases, acceptance criteria and verification; read before forking or reviewing any of its phases
owner: tech-lead
status: done             # completed 2026-11-25
applies_to: istalang
last_verified: 2026-11-24
last_updated: 2026-11-24
tags: [proposal-20, trailing-lambdas, plan]
---

# Trailing lambdas — plan

Contract: `docs/proposals/done/20-trailing-lambdas.md`. Design: `design.md`. Evidence: `research.md`,
`research-raw/`.

## Process

Two phases drafted in parallel worktrees, merged to main in one step, then a merge review.
**Why:** the implementation replaces one mechanism end to end and can't be tested in halves, so it
is one phase; the spec text is drafted alongside it, but spec examples are compiled by tests, so
phase 1 rebases onto phase 2's branch, `npm run verify` runs on the combination, and main never sees
one without the other.

## Phase 1 — spec text

**Scope:** the spec, `docs/guide.md` and the cheat sheet say what the proposal says: §6.5
rewritten, every line listed in `research-raw/migration.md` §4 updated, each rule stated once with
pointers elsewhere. Headings stay (they are test keys).

**Acceptance:**
- Every proposal rule and behaviour-table row is stated in the spec; no spec line still says a
  deferred call computes its arguments now, takes any expression, or fills the first parameter
  taking nothing.
- On phase 2's branch, the spec-example tests pass.

**Verification:** reviewer yes (spec against proposal); QA no (no code; the spec-example tests run).

## Phase 2 — trailing lambdas

**Scope:** `design.md` §1–5, in attributable commits:
1. Structural, no behaviour change: split every file the work touches that is over or near 400
   lines (`lambdas.ts`, `checked-body.ts`, `syntax/expressions/index.ts`, `applicability.ts`,
   `calls.ts`, `local-binder.ts`, `binder/link/index.ts`, `flow-builder.ts`, `places.ts`); split `ReturnScope`'s flag; stop
   `written-expectations.ts` punning `hasDefault`.
2. Syntax and parser: `Call.trailing`, block lambdas, `Lambda.body: Expression | Block`, the three
   forms, heads, 2130.
3. Binder and checker: binding the trailing lambda, §6.1's narrowed parameter order across every
   site assuming it, arity, `it`, returns, call kinds, 5641/5642 hints, the sendability hint.
4. Formatter and editor.
5. Std (`retry`, `reduce` reordered), migration of code and tests, `docs/reuse` and `docs/arch` lines.

**Acceptance:**
- Every row of the proposal's behaviour table holds, each as a test.
- `g f(args)`, `g { f(args) }` and `g(fn(): f(args))` behave alike (fast-check).
- The filled parameter follows Rule 3 for every mix of positional, named, default, rest, spread
  and trailing arguments, on functions, methods, `op_call` and function values.
- Flow, lowering and the rules have no trailing-lambda code: they read the binding.
- Formatting every trailing form is stable; the corpus formats unchanged apart from migrated sites.
- `DeferredCall`, `Call.given`, the deferred-call desugaring and 5643 are gone; no file passes 400
  lines.

**Verification:** QA yes (opus); reviewer yes. Spec-example tests failing on examples phase 1
rewrites are expected on this branch alone. Then phase 1 rebases onto it and the tech-lead runs
`npm run verify` on the combination before the single merge.

## Merge review

One cold review of both phases' commits on main against the proposal.
