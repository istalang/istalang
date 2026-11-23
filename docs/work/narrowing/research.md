---
description: implementation research for proposal 19 (narrowing) — current mechanism, touch points, size, dependencies and risks of `is not`, narrowing and variant facts; read before planning or implementing narrowing
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-11-23
tags: [proposal-19, narrowing, research]
---

# Narrowing — implementation research

Probed against `main` at `4d93595d` while narrowing was proposal 6's Rules 1 and 10. The research
agent's full brief and report is `research-raw/narrowing.md` (it also covers `?` on optionals,
which stays proposal 6's). Sizes are new + changed lines including tests. Paths are under `src/`.

## Sizes

| Part | ~LOC | Dominated by |
|---|---|---|
| `is not`, narrowing | 1100 | a fact store by region (none exists), narrowed reads in the flow builder |
| variant facts | 400 | a variant kind of field read, an enum variant's remaining type |
| decisions since | 150 | `??`/`?.`/`x?` warnings, the `else:` hint, `t.0` narrowing, proposal 12's text |

## Mechanism at the original baseline

`is` regions are the binder's (`binder/module/flow.ts`); the checker has no narrowing
(`decided-conditions.ts`: "Nothing narrows"); a name's type is per entity (`access/names.ts`
`variableType`). The flow IR is built after checking (`rules/flow/solve.ts`), so regions must be
derived from the tree: at a read, walk its ancestors over test results recorded on each `Is` node.
Derive them, not a push/pop stack: postponed lambdas are checked after their branch.
`decidedValue` already composes `not`/`and`/`or`; share its shape. A narrowed `T?` read needs a
`member` step in the flow builder (`readAlong`): lowering isn't free. Hover is free; member
completion needs a per-receiver variant fact.

## Dependencies

- **Variant facts read narrowing's fact store,** so `is not` and narrowing come first.
- **Proposal 6's literal types** (Rules 3 and 20) edit the same name reads (`access/names.ts`, the
  flow builder's `named`): a merge overlap, not an order. Both trigger the "always true" warning;
  whichever lands second keeps one message.
- **Proposal 6's `?` on optionals** (Rule 11) makes `x?` on a non-optional an error; narrowing
  turns it into the warning `??` gets.
- **Proposal 20's named tuples:** `t.q` narrows where `t.0` does, once both exist.
- **Proposal 12** changes its early-exit sentence with this proposal.

## Risks

- Narrowing turns today's `x ?? 0` after `if x is None: return` into the new warning, and a later
  `case None` into warning 5422; the corpus will show where.
- Region derivation must stay a pure function of the tree, so the language service's partial
  re-checks see the same facts.


## Baseline probes

A second investigation on local `main` at `b0b5024d0` checked the earlier research against the shipped algebra and pattern walk. The observations below are from the compiler, and model the proposed narrowing with existing explicit types where needed. Four independent reviewers requested changes before implementation. Their unresolved findings are consolidated in the [WIP design](design.md#open-questions). The [plan](plan.md) draws on both investigations.

| Probe | Observation |
| --- | --- |
| `fn choose<T>(x: T, y: T) -> T: x ?? y` | Error 5406. Changing the first parameter to `T?` compiles. |
| P19’s string-valued `if/elif` example | Errors 5001 and 5006. An explicit `else` compiles. A one-arm test on the singleton type `"a"` gives both the always-true warning 5421 and the result-typing errors. |
| `fn f(x: Int) -> Int: x!` | Error 5406 and warning 5411. The proposal needs an explicit decision on both. |
| `let y = x` then `y = none` inside `if x != none` | Compiles for `x: Int?` today. |
| Two `pick` overloads accepting `Int?` and `Int`, returning different strings | Executing with 7 returned `"optional/int"` for the current `if x != none: return pick(x)` followed by the equivalent `match` path calling `pick` on its bound remainder. P19 would expose the same narrower type at the first call. |
| A parameter explicitly typed `Int - 0`, copied to `let i = n` | Assigning `i - 1` back to `i` gives 5001. An explicit `let i: Int = n` compiles. Pushing zero into an inferred array of that same parameter also gives 5001. These probes model the proposed narrowed type using shipped syntax. |
| Guarded `if x != none: return accept(x!)` with `x: Int?` | Compiles today with warning 5411. The plain-`Int` probe above shows why a new rule is needed if this should stay a warning after narrowing. |
