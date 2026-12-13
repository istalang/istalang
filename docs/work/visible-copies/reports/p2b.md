---
status: done
---
PHASE p2b (reopen) — done
SHIPPED:
- Every "→ p2b reopen" debt is paid (debts.md).
- `isUnknown` is `isOpaque(type) || type.kind === 'any'`.
- One callback mechanism at both grains (`analysis/calls/callbacks/`).
  - A body's call of a function input, a function parameter or a witness of its own type parameter, records the invocation.
  - Callers run what they passed: once before the callee's effects and once after them. A summary's effects only add what may hold, so the state after all of them covers every state a callback may see.
  - The callee runs what it passes as unseen code that reaches only that, with no separation. An argument of the callee's own, relating to none of its inputs, is invisible to every caller: there the call runs as an unknown value call does, the function value included, relying on separation.
  - `withProducer`, `directCall`, `suppliesInvocation`, `observesHeap` and the policy flags `substitutesCallbacks`, `separates` and `keepsByWords` are gone.
- Witnesses are substituted at both grains. Only the witnesses a callee runs no invocation of are still checked by types (`witness-checks.ts`): a getter meeting a trait's field, or a witness handed to unseen code.
- Parameter words bind only where nodes are values: `nodesAreValues(grain)` (type-facts/reach.ts), the one fact every by-grain reading now asks (facts, reach, paths, clone summaries, unseen code, captures). A word promises a value isn't kept, never that the handles it reaches aren't.
- A known function value that holds nothing tracked binds on its own channel (`Bound.known`), so substitution runs it.
- A callee's effect writing a function value into a captured `let` makes the variable reach what it captured (`placeReaches`).
DEVIATED:     Approved during the reopen: option 1 (the callee still runs its arguments as unseen code), and the words split, which keeps one fact of the grain rather than removing the difference (decisions.md).
PLAN IMPACT:
- Summaries carry `invocations` at both grains.
- The handles grain's findings for callbacks are now found where the callback is passed, as `call`. `separation` remains for unseen code and for a callee's own values.
- contracts.md K8 should say that `summaryAt` and the callers substitute at both grains.
DEFERRED:     none
DEBT FILED:   none
VERDICT CHANGES (tests updated, each judged):
- Same cycle, found at the call that passes the callback (`separation` → `call`):
  - separation.test.ts: the relayed read, and the stale-fact cases (a later callback, a local after the call, a part handed on, a generic callback);
  - the write and separation of another holder type;
  - value-changes "known function value" (`7:separation` → `7:call`).
- Same cycle, found at the caller instead of inside the callee: producer-call "a write the callee makes before running the producer" (`6:write` in the callee → `10:call`).
- Precision gained, no cycle exists:
  - `install(target, fn(): child)` across iterations: the child is never the target;
  - recursive `twice` with two callbacks sending on one log: no handle links them.
- Unchanged:
  - the field-held callback (code nobody sees): 2 separations;
  - `try`, witnesses, and the weak-capture producer.
TIMING (load ~80, under the shared lock, task branch vs here, three rounds each):
- Std check: 3536 / 3604 / 3302 ms vs 2878 / 3075 ms.
- Whole-corpus diagnose: 8260 / 6643 / 11349 ms vs 9302 / 7120 / 7439 ms.
- No change visible above the noise. Producer re-analysis is gone; the second substitution pass runs only for summaries with invocations.
QA:           pending recheck
REVIEW:       pending recheck
RISK:
- The second pass re-applies substituted callbacks' summaries, which nest with callback depth.
- A callee passing its own fresh values to a callback leans on separation, which is as conservative as before.
