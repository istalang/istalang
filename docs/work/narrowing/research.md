---
description: implementation research for proposal 19 (narrowing) — current mechanism, touch points, size, dependencies and risks of `is not`, narrowing and variant facts; read before planning or implementing narrowing
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-11-20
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

## Mechanism today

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
