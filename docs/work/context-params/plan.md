---
description: plan for context parameters (proposal 24 without removing transients), with `__caller` rebased on them — process, three phases and their acceptance; read before forking or examining a context-params phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-19
last_updated: 2026-12-19
tags: [plan, proposal-24, context, caller]
---

# Context parameters: plan

Spec: `docs/proposals/24-context-parameters.md`, except that `transient let` stays and nothing is
ported (no computed module). The final state is `design.md`. The research is in `research/`.

## Process

**Three sequential phases, all in the task's worktree: P1 is structural prep, P2 is the feature,
and P3 rebases `__caller` on the feature. A merge review closes the task.** *Why:* every phase
builds on the one before it, and all of them work in one subsystem (calls and function types), so
running them in parallel would only repeat the same reading. Structural and behavioural diffs stay
apart, so each examiner reads one kind of diff.

- Tests: each phase runs only what its diff can affect, and heavy runs go through `herd queue`.
- Debts are paid in the phase that makes them.

## P1 · Prep for hidden parameters

Scope: structural only, with no behaviour change.
- Every reader of a function type's children goes through `functionSlots`: its key, its text,
  `partsTaken`, `passingsMet`, `valueSlotsOf` and `writtenFunctionType`.
- One parser helper and one printer helper handle the `[clause] -> R` tail of declarations,
  function types and lambdas.
- One lambda frame walker, generalized from `implicitParameterUse` (`it`).
- One predicate for "a parameter or type parameter no text declares". It replaces the scattered
  `__caller` special cases (`writtenSignatureOf`, `isImplicitParameter`, `keyless-calls`,
  `choice.ts`, `writtenTypeOf`) and hides such parameters from overloads, signature help, hover
  and type text.

Acceptance:
- No test changes its expectation.
- A search finds no reader of a `FunctionType`'s `parameters` or `result` outside `functionSlots`
  and its algebra, and no `'__caller'` string outside the one predicate and the parser.

Examiners: reviewer only. QA is skipped because the existing lambda, formatter, overload and
`__caller` suites cover a change with no behaviour.

## P2 · Context parameters

Scope: `design.md` § Context parameters and § Providing:
- syntax, formatter and the VS Code grammar;
- the hidden `C` and `__context`, and `contextFields`;
- one fill helper for declared and value calls;
- lambdas taking their expected clause;
- the implicit wrap conversion;
- the diagnostics;
- the prelude `using`;
- spec §6.1, §6.3, §6.4 and §19.

Acceptance: each item below is a conformance test under its spec section.
- `using(v) { f() }` reaches `f`'s context through a call with no clause in between only when
  that call's function declares the clause. Otherwise the context is `none` or a compile error.
- The nearest provider wins.
- A `View` never fills a `View?`.
- A missing optional context gives `none`. A missing required one is a compile error naming the
  type.
- A function or lambda needing a subset fits a larger clause.
- A value typed `fn() -> T` fits `fn() using(V) -> T`.
- Two overloads that differ only in the clause clash.
- Two entries of one type in a clause are an error. So is a bare `T` in a declaration's clause,
  and a clause on a start or an extern.
- A context value survives an `await` and a commit.
- `ista fmt` round-trips every form.

Examiners: reviewer, then QA.

## P3 · __caller on context parameters

Scope: structural, with no behaviour change. `design.md` § `__caller`: a body reading `__caller`
declares a hidden `using(__caller: Caller?)`, and its direct and constrained calls provide the
caller's key. The `__caller` parameter machinery is deleted. §6.1's caller text is restated over
`using`.

Acceptance:
- Every existing `__caller` and callers'-key test passes unchanged.
- The phase's diff under `src/` removes more lines than it adds.

Examiners: reviewer and QA. QA runs because a calling convention changes.
