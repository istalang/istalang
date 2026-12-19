---
description: plan for context parameters (proposal 24 without removing transients), with `__caller` rebased on them — process, three phases and their acceptance; read before forking or examining a context-params phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-20
last_updated: 2026-12-20
tags: [plan, proposal-24, context, caller]
---

# Context parameters: plan

Spec: `docs/proposals/24-context-parameters.md`, except that `transient let` stays and nothing is
ported (no computed module). The final state is `design.md`. The research is in `research/`.

## Process

**P1 (merged) and P2a, then P2b, run in sequence in the task's worktree. P2c runs in parallel
with P2a in a worktree of its own and shares no code surface with it: P2c is a struct-declaration
rule, and every call-binding rule stays in P2a or P2b. A merge review closes the task.** *Why:* P2c (fields spread
from a type parameter) is a general struct rule in its own
area, and it only needs to exist before P2b. P2a and P2b share one subsystem and build on each
other. Revised 2026-12-20 by the human: a packed shape clause, named entries, and the `Using`
provider.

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

Scope: `design.md` § One hidden parameter and § `__caller`:
- the packed `__context`, and the one layout unit;
- the fill helper, for declared and value calls, by name with projection;
- shape-implication fitting and the wrap;
- `passingsMet` and `valueSlotsOf`.

This phase has no surface syntax, and `__caller` is its only user, so its old machinery is
deleted. §6.1's caller text is restated over context, including the dropped hand-on by name.
`docs/reuse` and `docs/arch/architecture.md` gain the new units and the one-way rule that
"implicit arguments are filled only by the fill helper".

Acceptance:
- Every existing `__caller` and caller-key test passes, except the hand-on by name, which is gone
  (its test removed).
- New tests:
  - A value call inside a function that reads `__caller` reads `none`.
  - `[1].map(readsDirectly)` reads `none`.
- `src/` shows no `namedOnly` and no `default` binding for `__caller`.

Examiners: reviewer, then QA.

## P2c · Fields spread from a type parameter

Scope: `design.md` § Providing, the first rule only: `struct X<S: {}> { ...S }`, with its literal
inferring `S`, and its reads, patterns and copies. The inference "named items give an open struct
`S`" is one unit, listed in `docs/reuse` for proposal 12's R4n. Spec: §5.2.

Acceptance: these are conformance tests under §5.2.
- `X{a: 1, b: "s"}` has type `X<{a: Int, b: String}>`.
- `x.a` reads.
- An update copy keeps `S`.
- A missing or unknown field is an error.
- `X<S>` with `S` not a struct is an error.

Examiners: reviewer, then QA.

## P2b · Context parameters, the surface

Scope: `design.md` § The clause is a shape and § Providing:
- syntax (`using` followed by an inline or named shape), the formatter and the VS Code grammar;
- clauses on function types, lambdas and local `fn`s, and type text, `writtenFunctionType`;
- the diagnostics;
- the third clause form, `using S`, and `as c` on every clause form;
- a struct spread `...s` at a call filling `__context`, including a value call (an exception to
  §6.4's "no spread but a pack's"). First, the rest-kind decision (`signatures.ts`,
  `nested-functions.ts`, `value-calls.ts`) moves into one place;
- the prelude's `Using` and its `op_call`;
- spec §6.1, §6.3, §6.4 and §19;
- the reuse lines.

Acceptance: each item below is a conformance test under its spec section.
- `Using{g: x} { f() }` reaches `f`'s `g`.
- The nearest provider wins by name.
- `using Ctx as c` binds `c` and leaves `g` unbound; `c.g` reads.
- `body(...s)` fills `body`'s context, and `...s` with a missing required field is an error.
- The nearest `g` shadows an outer `g`, and a wrong type is an error.
- A missing optional field gives `none`. A missing required one is a compile error naming it.
- A function needing `{g}` fits `fn() using{g, x}`.
- A value typed `fn() -> T` fits `fn() using{g: G} -> T`.
- `using{a: A, b: B}` is the same type as `using{b: B, a: A}`.
- Two overloads that differ only in the clause clash.
- A written clause on a start or an extern is an error.
- A context value survives an `await` and a commit.
- `ista fmt` round-trips every form.

Examiners: reviewer, then QA.
