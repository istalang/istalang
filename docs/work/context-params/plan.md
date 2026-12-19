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

**Three sequential phases, all in the task's worktree. P1 is structural prep. P2a is the hidden
mechanism, proven by rebasing `__caller` on it. P2b is the user-facing surface. A merge review
closes the task.** *Why:* every phase
builds on the one before it, and all of them work in one subsystem (calls and function types), so
running them in parallel would only repeat the same reading. Structural and behavioural diffs stay
apart, so each examiner reads one kind of diff.

- Tests: each phase runs only what its diff can affect, and heavy runs go through `herd queue`.
- Debts are paid in the phase that makes them.

## P1 · Prep for hidden parameters

Scope: structural only, with no behaviour change.
- Every place that enumerates all of a function type's children goes through `functionSlots`: its
  key, its rebuild (`partsTaken`), its children and its variance. `passingsMet` and `valueSlotsOf`
  learn the clause in P2a, and type text and `writtenFunctionType` in P2b.
- One parser helper and one printer helper handle the `[clause] -> R` tail of declarations,
  function types and lambdas.
- One lambda frame walker, generalized from `implicitParameterUse` (`it`).
- One predicate for "a parameter or type parameter no text declares". It replaces the scattered
  `__caller` special cases (`writtenSignatureOf`, `isImplicitParameter`, `keyless-calls`,
  `choice.ts`, `writtenTypeOf`) and hides such parameters from overloads, signature help, hover,
  type text, explicit type-argument counts (`f<Int>`), caller keys and starts' signatures.

Acceptance:
- No test changes its expectation.
- Every place that enumerates all of a function type's children (identity key, rebuild, children,
  variance) goes through `functionSlots`. Type text stays as it is, and P2b adds the clause there. There is no `'__caller'` string outside the one predicate and the parser.
- Type and caller-key text stays byte-identical (`test/golden/caller-keys`).

Examiners: reviewer only. QA is skipped because the existing lambda, formatter, overload and
`__caller` suites cover a change with no behaviour.

## P2a · Hidden context mechanism, with __caller on it

Scope: `design.md` § Context parameters (the record, the hidden pair, `contextFields`, filling at
declared and value calls, the wrap) and § `__caller`. This phase has no surface syntax. `__caller`
is its only user, so its existing machinery is deleted. §6.1's caller text is restated over
context, including the dropped hand-on by name. `docs/reuse` and `docs/arch/architecture.md` gain the
new units and the one-way rule that "implicit arguments are filled only by the fill helper".

Acceptance:
- Every existing `__caller` and caller-key test passes, except the hand-on by name, which is gone
  (its test removed). New tests:
  - a value call inside a function that reads `__caller` still reads `none` (hidden entries never provide).
- `[1].map(readsDirectly)` reads `none`.
- `src/` shows no `namedOnly` and no `default` binding for `__caller`.

Examiners: reviewer, then QA.

## P2b · Context parameters, the surface

Scope: `design.md` § Context parameters (surface, lambdas, errors) and § Providing:
- syntax, formatter and the VS Code grammar;
- clauses on function types, lambdas and local `fn`s;
- the diagnostics;
- the prelude `using`;
- spec §6.1, §6.3, §6.4 and §19;
- the reuse lines.

Acceptance: each item below is a conformance test under its spec section.
- The nearest provider wins.
- A `View` never fills a `View?`.
- A missing optional context gives `none`. A missing required one is a compile error naming the
  type.
- A function or lambda needing a subset fits a larger clause.
- A value typed `fn() -> T` fits `fn() using(V) -> T`.
- `using(A, B)` is the same type as `using(B, A)`.
- Two overloads that differ only in the clause clash.
- Two entries of one type in a clause are an error. So is a bare `T` in a declaration's clause,
  and a written clause on a start or an extern.
- A context value survives an `await` and a commit.
- `ista fmt` round-trips every form.

Examiners: reviewer, then QA.
