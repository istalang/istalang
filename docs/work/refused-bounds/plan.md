---
description: refused-bounds plan — Q247 (destination kept in inference) then Q246 (every callee/receiver joins its call)
status: active
last_updated: 2026-12-16
---
# refused-bounds

Process: two sequential phases in the task's worktree, each with a reviewer and QA, then a merge review and `herd task done`. Why sequential: P2's joined receivers become scope members whose destination P1 moves into inference, and both edit `constraint-scope.ts` (near its 400-line cap); P1 is smaller and proves the inference-side destination P2 relies on.

Design: `design.md`. Research: `research/`.

## P1 · Converting upper bounds

Scope: design.md § Converting upper bounds; architecture.md's inference paragraph and docs/reuse updated.

Criteria:
- Every case in `invalid-every-instantiation-witnesses.ista` and `every-instantiation-witnesses.test.ista` gives what it gives on main.
- `takeAA([[Stat, Bad, Respond<Did>]], Did.Done)` and `Grid{rows: [[Stat, Bad, Respond<Did>]]}` give one 5101 at `Bad`, none at `Respond`.
- `takeC(if c: Stat{…} else: Bad{…}, Did.Done)` gives the misfit at `Bad` (5101/5001), no 5005; three branches give one error.
- `destine`, `destined`, `destinedArguments`, `destineArguments`, `#memberAt` and a joining literal's kept `expected` no longer exist.
- A probe that fails leaves no converting upper (a unit test on the system: a rejected candidate's or rolled-back match's converting upper is absent after).

## P2 · Every callee and receiver joins its call

Scope: design.md § Every callee and receiver joins its call; spec §6.2, §7.1, §8.1. Starts by root-causing the `try {…} catch` failures the research left open.

Criteria:
- `bag().put([])`, `bag()([1])` and `Bag{label: "x"}.chain([]).put([1])` check as `put(bag(), [])` does, for `fn bag<T>() -> Bag<T>`.
- `same(xs, ys).includes(none)`, `self.map(f).flat()`, `.map(fn n: …).join(",")`, `logged(area)(2, 5)`, `mkDefault()()` and the `try {…} catch fn e: …` forms check as on main; `mkNoDefault()()` gives main's diagnostics only.
- `b?.inner().get()` and `h?.p.m()` check as on main (new conformance case).
- `joinsItsCall` is gone; settling now has one implementation serving locals and scopes; a field or getter found only after settling now is found.
