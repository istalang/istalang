---
description: raw third-pass plan review of proposal 20 by the Antigravity reviewer (2026-11-24), verdict approve with changes; its three low findings were applied — read for the plan's final review state
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-24
last_updated: 2026-11-24
tags: [proposal-20, research-raw, plan-review]
probed_commit: a233f1502
---

# Plan Review (Pass 3): Trailing Lambdas (Proposal 20)

## Status of pass-2 findings

1. Drop `CheckedBody.coreOf` desugaring: resolved (minor stale note in the proposal's implementation notes → low 2).
2. `it` architecture (no tree parameters, binder side table, no `scope.define`, per-pass `CheckedBody` fact, one helper): resolved; `Scope.ofBody` + `Scope.block` make an inner `let it` shadow an explicit parameter `it`.
3. Narrowed §6.1 across all 7 sites: resolved.
4. Trailing marker, positional cap, `valueParameterTypes`, `written-expectations.ts:58`, short-form 5641 hint: resolved.
5. Parser and formatter contracts: resolved (one `?->` omission → low 3).
6. 400-line splits and the stale cell: resolved.

## New findings (all low)

1. **Non-circular `lambdaAccepts`:** it runs during overload selection, before the arity (and so whether a block binds `it`) is known. For `xs.each { f { it } }` with `f(cb: fn())` and `f(cb: fn(Int))`, an outer `it` is reachable. Fix: require one parameter only when the block uses `it` with no reachable outer or nearer `it`; otherwise admit any arity and let differing-arity ties report in `ambiguity`.
2. **Stale desugaring sentences** in the proposal's implementation notes 1 and 4: align with design §1.
3. **`?->`** belongs in the short-form lookahead beside `.`/`?.`/`->` (`arrowParselet(true)`, `postfix.ts:250`).

## Root causes

None remaining.

## Verdict

Approve with changes: ready to fork phases 1 and 2 after the three one-line tweaks; no fourth pass needed.
