---
description: implementation research for proposal 20 (trailing lambdas) — current mechanism, touch points, size, dependencies and risks of deferred calls as lambdas, the block form, named tuples and function-type parameter names; read before planning or implementing any of them
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-11-20
tags: [proposal-20, trailing-lambdas, named-tuples, research]
---

# Trailing lambdas — implementation research

Probed against `main` at `4d93595d` while deferred calls were proposal 6's Rule 12. The full
reports: `../familiar-forms/research-raw/lifetimes.md` (deferred calls, with proposal 6's lifetimes
and `op_call`) and `../familiar-forms/research-raw/plan-review.md` (findings 4 and 9: names and
identity, the migration). Sizes are new + changed lines including tests. Paths are under `src/`.

## Sizes

| Part | ~LOC | Dominated by |
|---|---|---|
| deferred calls as lambdas, block form | 300 + 450 tests | desugar rewrite 271 → ~90; parser starts; `if x {` message; tests rewritten |
| named tuples | 700 | tuple items with names through the type model, printing, `t.x`, joins, the mismatch warning |
| parameter names, trailing-lambda scope | 800 | short form with a mark parameter, scope from the expected type, the hiding error, std callbacks |
| migration | 400 | `spawn`/`retry`/`delegate` sites, `const` copies, the sendable message, snapshot tests |

## Mechanism today

- **Deferred calls** are desugared in the checker (`checker/desugaring/deferred-calls.ts`) to
  `Call.given` plus a lambda over hoisted constants. Lambdas already share captured `let`s through
  cells, and durable `retry` runs with them. A deferred lambda doesn't become async on `await`
  (5022). `&` is refused in a deferred call (5643) but allowed in a lambda. `ReturnScope`
  (`closures/returns.ts`) already refuses `return` and `?` in bodies that aren't functions.
- **`{` after a camelCase name** makes `if ready {` and `[a b]` read as deferred blocks; the
  `wording` table for the missing-comma message is reusable.
- **Function types** carry no parameter names (`Fn<Args, …>`, `Args` a tuple), and the short form
  can't take a mark parameter, so the std writes `Fn<(T,), U, M>`. Std `Fn<…>` shapes: 18 taking
  one parameter, 3 comparers, 1 `reduce`, 18 taking none, 5 taking a pack.
- **Type identity:** two types are one when their keys are equal
  (`checker/types/identity/type-keys.ts`); 58 files compare types so, and 17 call `tupleType`. A
  type's spelled key (`spelledKey`) carries how it was written, aliases included: item names belong
  there, never in the key.
- **Lambda parameters** wait for their expected type when untyped (§6.4); a trailing lambda's scope
  comes from the same place.

## Dependencies

- **Proposal 6's lifetimes** (Rule 18) gain their block forms here, `hold onExit { … }` and
  `start { await … }`, with no code of their own.
- **Proposal 6's `?` on optionals** (Rule 11): the refusal of a `?` that would return inside a
  deferred call must count an optional's `?`.
- **Proposal 6's `op_` names** touch the same std files (every callback signature here); land after
  them to avoid rebasing over ~390 renamed sites.
- **Proposal 12:** keys stay positions; a named rest is one parameter of a function's type.
- **Proposal 19:** `t.q` narrows where `t.0` does.

## Risks

- `spawn` with a `let` gives "Expected sendable ista async fn() -> Never, found inert …", with no
  hint to copy into a `const`; reword it.
- Every `let` a deferred call reads becomes a cell, changing frame layout in durable functions: no
  correctness problem, but snapshot tests change.
- A cache keyed by type identity could return the first-seen names for a differently named tuple.
- Usages to migrate: 73 `spawn` deferred calls in `.ista` (+ TS-embedded tests), `retry` and
  `delegate` ones.
