---
description: WIP standalone P12 implementation phases, acceptance criteria and dependencies. Read before finalizing the variadic tuple plan.
owner: compiler
status: draft
applies_to: istalang
last_verified: 2026-11-23
last_updated: 2026-11-23
tags: [proposal-12, variadic-tuples, planning]
---

# Variadic tuples plan

**Work in progress.** Resume with the [design and open questions](design.md#open-questions), [proposal 12](../../proposals/12-variadic-tuples.md), and the [earlier pack investigation](../done/proposals/f26-f3-variadic-packs.md). This is a separate milestone from narrowing. Only the stage-two pattern refinement needs rules for where test outcomes hold.

## Candidate phases

| Phase | After | Deliverable and acceptance |
| --- | --- | --- |
| R0 | Baseline | Unify field selection and declaration indexing (Q122/Q124). Named and indexed types, write permissions, lazy defaults, field order and editor origins match the baseline. |
| R1 | R0 | Fix B192 in its own behavioral change. A loop over the keys of two open records checks once per known key and handles the symbolic remainder without crashing. |
| R2 | R1 | Tuple keys, constraints and migration of existing single packs. Integer positions and their constrained types agree across projections. Migrated mocks, calls and pack corpus still run. |
| R3 | R2 | Mappings, field passes, comprehensions, type patterns and declaration-wide key equality. Tied products share keys while retaining distinct element types. |
| R4n | R0 | Named struct rests use ordinary field/default rules in calls, overloads and lowering. A spawned call evaluates a missing field default once in its callee. |
| R4p | R3, R4n | Positional tuple rests bind by equal-key runs and coexist with the named rest. Calls with a nondivisible count or ambiguous spread get the specified diagnostic. |
| R5 | R4p | Infer through mappings and relate rests per element. Mixed-future and callback examples infer their declared results. Rejected candidates leave clean inference state. |
| S0 | Baseline | Implement and exercise kind-correct `enter` in the standard library. In both kinds it holds a live bracket to `leave`, releases an abandoned bracket and detects a returned bracket that never called back. |
| S1 | S0, R5 | Replace the five `testing.setups` overloads with one declaration. Heterogeneous environments reach the body in order and teardown finishes in reverse order. |
| J1 | R5 | P12 stage two. Normalize tuple spreads into segments. Mixed single/spread runs align by segment and tied keys. Concrete results match fully expanded tuples. |
| J2 | J1, region semantics for §7 | Refine product shapes where their tests hold. The recursive `nested` example specializes finitely, element tests stay local to the value, and a growing instantiation cycle is rejected. |

First-stage delivery is S1. J1 can be developed alongside S1 and §7 delivered after first-stage acceptance. For J2, check which branch-region contract has actually landed when scheduling the phase. The [phase briefs](phases.md) cover ownership and tests. Scheduling of the shared rest-slot change, admission rules and the stdlib API remain WIP.

After finalization, fork each phase into a separate worktree, obtain cold Claude QA and reviewer approval, then run `npm run verify` before committing. Run integration QA and merge review on the whole P12 candidate, including runtime effects, editor edits and the migration of existing pack callers.
