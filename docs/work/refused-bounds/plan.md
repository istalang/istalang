---
description: refused-bounds plan — Q247 (destination kept in inference) then Q246 (every callee/receiver joins its call)
status: active
last_updated: 2026-12-16
---
# refused-bounds

Process: P1 (task worktree) and P2 (own worktree) in parallel, then P3 on both; each phase with a reviewer and QA; a merge review, then `herd task done`. Why: P1 (bounds, agreement) and P2 (variable ownership, settle-now) touch disjoint mechanisms, meeting only in deletions vs additions in `constraint-scope.ts` / `body-scopes.ts`; P3 (joining) needs P1's destination reading and P2's settle-now. Parallel phases run targeted tests only; heavy runs go through `herd queue`. P1 merges first: its `constraint-scope.ts` / `body-scopes.ts` edits are pure deletions P2 rebases over.

Design: `design.md`. Research: `research/`.

## P1 · Converting upper bounds

Scope: design.md § Converting upper bounds; spec §8.1 and §10.1 sentences; architecture.md's inference paragraph and docs/reuse updated.

Criteria:
- Every case in `invalid-every-instantiation-witnesses.ista` and `every-instantiation-witnesses.test.ista` gives what it gives on main.
- `takeAA([[Stat, Bad, Respond<Did>]], Did.Done)` and `Grid{rows: [[Stat, Bad, Respond<Did>]]}` give one 5101 at `Bad`, none at `Respond` (conformance, §8.1).
- `takeC(if c: Stat{…} else: Bad{…}, Did.Done)` gives the misfit at `Bad` (5101/5001), no 5005; three branches with a valid `Respond<Did>` give one error, at `Bad` (conformance, §10.1).
- `takes([Good{…}, Bad{…}], 1)` into `Array<Good>` (apart items) gives what it gives on main.
- `destine`, `destined`, `destinedArguments`, `destineArguments`, `#memberAt` and a joining literal's kept `expected` no longer exist; `joining-literals.ts` and `open-agreement.ts` both call `agreementTarget` and hold no target rule of their own.
- A failed probe leaves no converting bound (unit test on the system: after a rolled-back match and after a rejected candidate, the variable's `converting` is empty).

## P2 · One owner per variable, one settle-now

Scope: design.md § One owner per variable, one settle-now; architecture.md's scopes/locals text. Structural commits first (optional-chain guard, one callee read), then ownership and settle-now. Candidate systems (`choose(..., {scope})` → `commitTo`) stay isolated by copy: they are probes, not owners. Exit condition: if one owner can't be reached without changing candidate isolation or `includeLocals` / `shareWith` for locals declared inside a scope, stop and raise.

Criteria:
- `outer(g(&xs, "s"), xs[0].length())` and `outer(g2(&xs, fn(): "s"), xs[0].length())` check clean (5300 on main); `outer(g(&xs, none), xs[0] + 1)` checks clean or reports as its split-statement form does (conformance, §7.1).
- `apply(xs[0], fn x: 0)` then `xs.push(none)` gives what the non-lambda form gives.
- `let xs = []; xs.push(1); xs.push(none); const k = xs[0] + 1` reports `'+' isn't defined for Int? and Int`.
- One conflicting use of a local gives one code whatever the callee's shape (`j2(&xs, none)` and `j3`'s `self` form, settle-now-ownership.md §1); if the owner rule doesn't settle it, raised, not filed silently.
- `b?.inner().get()` checks clean (new conformance case); `calledBy`'s `default:` and `checkValueCall`'s default-parameter read are gone.
- No system holds a copy of a variable another owns (unit test: a local's variable read while a scope is open has one owner; settling it now is seen by the scope's following matches).
- One `settledNow` and one retry-after-settling rule; `fixVariable`'s "fix, then read fixed" has one caller pattern; the rest of the quick suite gives what main gives.

## P3 · Every callee, receiver and link target joins its call

Scope: design.md § Joining (P3), including Q248; spec §6.2, §7.1, §8.1; architecture.md. The member-parameter fix lands first, as its own commit.

Criteria:
- `await op_call(try { await lengthLater("") }, fn(): catch fn e: 0)` checks (5380 on main); `clashes.test.ts` passes.
- `bag().put([])`, `bag()([1])`, `Bag{label: "x"}.chain([]).put([1])`, `bag().label` and `make()[0]` check as their plain forms do (`put(bag(), [])`), for `fn bag<T>() -> Bag<T>`.
- `same(xs, ys).includes(none)`, `self.map(f).flat()`, `.map(fn n: …).join(",")`, `logged(area)(2, 5)`, `mkDefault()()` and every `try {…} catch fn e: …` form check as on main; `mkNoDefault()()` gives main's diagnostics only.
- `h?.p.m()` and `b?.inner().get()` check as on main.
- `joinsItsCall` is gone; a field or getter found only after settling now is found.
