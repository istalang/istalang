# inferred-contexts

A function that writes no `using` clause takes the context its body needs, as `__caller` is taken
today (`design.md`). Evidence: `research/checker-contexts.md`.

## Process
Four phases, with a reviewer and qa on each and a merge review at the end:
- **P1** is structural: a holder for every function and one `__caller` rule. It comes first,
  because P2 builds on it, and keeping behaviour separate from structure keeps both diffs
  readable.
- **P2** is the inference itself, the task's risk.
- **P3** (editor) and **P4** (hosted-app) both depend only on P2 and share no files, so they run
  in parallel.
- The merge review is required, because no single phase review sees P3 and P4 together.

## P1 · One context holder, one caller rule
- Every named function gets a binder `__context` holder, as lambdas have. Frames and provisions
  bind it.
- The checker decides whether a function takes `__caller`. The parser's `readsCaller` scan and the
  syntactic `bindsCaller` uses are removed.
- 5552 is reported by the checker.
- Behaviour is unchanged.
- **Acceptance:**
  - every existing conformance, unit and golden test passes unchanged;
  - `readsCaller` and `bindsCaller` are gone;
  - a sweep test (`reuse.sweep`) shows that an edit adding or removing a `__caller` read beside a
    written clause re-checks correctly.

## P2 · Inferred clauses
- Implements design.md § Rule and § Shape in the compiler: open own frames, deferred provisions
  for calls to inferred callees, `closedSets` solving, conflicts, 5552 on boundaries, and the
  "write a clause" error for a cyclic type need.
- `__caller` becomes one inferred field.
- `'context parameters'` gets `equal` and a stand-in.
- Spec §6.1 is updated.
- **Acceptance:** new conformance cases in `06-functions/01-function-declarations/` cover:
  - direct inference;
  - inference through two calls;
  - mutual recursion;
  - an exported function;
  - a `Using` that cuts a need;
  - a lambda clause that cuts a need;
  - a conflict, with both calls named;
  - 5552 on `main`;
  - a value needed inside its own cycle;
  - a written clause winning;
  - a `__caller` that stays local.

  All existing tests pass.

## P3 · Editor shows contexts
- Hover and signature help print a function's context, inferred or written.
- **Acceptance:** language-service tests show hover on a function that writes no clause but calls
  a context function, and on one with a written shape clause.

## P4 · hosted-app on inferred contexts
- `Setup` becomes `StateSetup` and `Reading` becomes `StateReader`.
- User code drops its `using` clauses. Kit contracts keep theirs.
- **Acceptance:**
  - `hosted-app:test`, `hosted-app:check` and the slow TS tests pass;
  - `phases.test.ts` asserts the same errors with the new names;
  - no `using` is left in `ista/**` app code, and none in kit-internal helpers whose clause
    inference gives.
