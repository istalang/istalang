# inferred-contexts

A function that writes no `using` clause takes the context its body needs, as `__caller` is taken
today (`design.md`). Evidence: `research/checker-contexts.md`.

## Process
Three phases in sequence, with a reviewer and qa on each:
- **P1** is structural, so P2 is built on the reading split and the one holder, never on
  improvised guards.
- **P2** is the inference itself, the task's risk.
- **P3** moves hosted-app onto it. It needs P2's behaviour.
- The editor change is a few lines through the existing `usingText`, so it is folded into P2
  rather than taking a worktree and examiners of its own.
- A merge review closes the task, because no single phase review sees all three phases.

## P1 · Two readings, one holder
- The context gets its declared and solved readings (design.md § One context, two readings). In
  P1, solved equals written, plus `__caller` as today.
- Every consumer listed there reads its assigned reading.
- `contextEntity(function | lambda)` holds every `__context`. A written clause's names bind
  through it. The parser's synthetic `__context` Parameter and `frames.ts`' node special case are
  deleted.
- `reuse.ts` no longer reads context presence from the header.
- The table gets `equal` and a stand-in.
- Behaviour is unchanged.
- **Acceptance:**
  - every existing conformance, unit and golden test passes unchanged;
  - no `__context` syntax Parameter is left;
  - a `reuse.sweep` case: an edit adding or removing a `__caller` read beside a written clause
    re-checks correctly.

## P2 · Inferred clauses
- Implements design.md: the open frames, the deferred provisions and edges, the `closedSets`
  solve, conflicts, 5552 at the first call, open-clause callees, and the cyclic "write a clause"
  error.
- `__caller` becomes an inferred field, and `readsCaller` and `bindsCaller` are deleted.
- Hover and signature help show the solved context through `usingText`.
- Spec §6.1 and `architecture.md`'s checker contract are updated.
- **Acceptance:** conformance cases in `06-functions/01-function-declarations/` cover:
  - direct inference, and inference through two calls;
  - mutual recursion;
  - an exported function;
  - a `Using` that cuts a need, and a lambda clause that cuts a need;
  - a stored lambda still needing the enclosing provider;
  - a generic callee whose need is substituted;
  - a conflict naming both calls;
  - 5552 on `main`;
  - a value needed inside its own cycle;
  - an open-clause callee needing the caller's own frame;
  - a written clause winning;
  - `__caller` staying local;
  - an impl method's inferred context against its requirement (a fit, and a 5101);
  - a spread into a function inferring an empty context, behaving as today.

  Also:
  - an incremental test: an edit to a callee's body only re-checks its callers' contexts, and an
    edit leaving the solution unchanged cuts off;
  - language-service hover tests: on a function inferring a context, and on one with a written
    shape clause;
  - all existing tests pass.

## P3 · hosted-app on inferred contexts
- First commit, structural: `Setup` becomes `ReactiveSetup` and `Reading` becomes `ReactiveRunner`;
  the kit's `computed.ista` and `state.ista` move to the std module `src/stdlib/reactives/`
  (`/std/reactives`): the graph, `State`, `Field`, `Editable`/`Reactive`, `EditTarget`, `Scope` and
  both shapes. The query side (`query`, fetching, `toAsk`, answers, and what needs `Viewer` or
  `wireKey`) stays in the kit, built on `/std/reactives`; kit importers updated.
- Second commit: every `using` that design.md § hosted-app doesn't list is removed.
- **Acceptance:**
  - `hosted-app:test`, `hosted-app:check` and the slow TS tests pass;
  - `phases.test.ts` asserts its errors with the new names;
  - `/std/reactives` exists and nothing under `examples/hosted-app` defines `Graph`, `Computed`, `State` or `Scope`;
  - a grep for `using` under `examples/hosted-app` finds only the clauses design.md lists.
