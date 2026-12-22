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
- **P4** measures inference's cost after P3 is released.
- **P5** (compiler) and **P6** (examples) run in parallel in their own worktrees: disjoint files
  except showcase's handler clause, which only P5 removes. Reviewer and qa on each.
- A merge review closes the task, because no single phase review sees every phase.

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

## P4 · Inference performance
- After P3 merges and is released to main. Baseline: `056bdf775` (main before P1); head: the task
  branch after P3.
- Measure checking time and memory, baseline vs head, on: `examples/hosted-app` (uikit and each app
  package), the std, the conformance corpus, and the editor's incremental re-check after a callee
  body edit and after a caller body edit in hosted-app.
- Profile the head; name each hotspot that inference adds (the provisional pass, the second body
  check, the `closedSets` solve, incremental invalidation) with its share of time.
- Fix those that are inference's own and cheap to fix (e.g. the reuse of the provisional pass
  missing cases it could take); report the rest with numbers and a proposed fix.
- **Acceptance:**
  - `docs/work/inferred-contexts/research/performance.md` holds the before/after table, the
    profile's hotspots and each fix's measured effect;
  - every inference-caused slowdown over 10% on any measured target is either fixed or listed
    with its cause and a proposed fix for the human to decide;
  - no behaviour change: the quick tier passes.

## P5 · Value-only local functions infer like lambdas
- A named local function never called directly (outside its own body) infers its own context, as a
  module function does, instead of passing its needs up to its encloser. Where it is passed, the
  Fitting rule applies (the expected clause gives every field it needs). It captures no encloser
  provider. One also called directly keeps P2's inference. Spec §6.1 states the rule.
- A lambda checked against a union with a function member (`T | fn() using C -> T`) in a generic
  call takes the member's clause, as it takes its inertness.
- Showcase's `submit` (and any other local handler) drops its `using`.
- **Acceptance:**
  - conformance cases: a value-only local function infers its own clause and fits where passed;
    one both passed and called directly infers into its encloser as before; one passed where its
    body needs a field the expected clause lacks errors at the pass site, naming it and the field;
  - a grep for `using` under `examples/hosted-app` finds no local handler clause;
  - all existing tests pass.

## P6 · ReactiveScope, View alias, FormBuilder on /std/reactives
- `/std/reactives`' `Scope` becomes `ReactiveScope` (hover shows it).
- One kit alias for the view function type (`sendable fn(P) using ViewSetup -> Node<E>` and its
  no-props form) replaces its 11 spellings.
- FormBuilder's own graph (`form-builder/computed`) is deleted; FormBuilder uses `/std/reactives`.
  A difference it needs (e.g. its transient read) is raised to the lead before building around it.
- **Acceptance:**
  - no `Scope` type remains in `/std/reactives` or hosted-app; hover tests name `ReactiveScope`;
  - the view type is spelled once;
  - `examples/FormBuilder/form-builder/computed` is gone, FormBuilder's tests and check pass;
  - all existing tests pass.

## P7 · One context rule for functions and lambdas
Answers the merge review (r23). The human's rule: a function's inferred context is decided from its
body alone; an expected type, however it comes (passed, assigned, returned, a union's fn member),
is an upper bound, never a source.
- Every local `fn` writing no clause infers its own context from its body, as a module function
  does; a call of it by its name is a direct call, an edge, and `(f)()` is `f()` for every
  function's name, `(P.make)()` too (`(x.f)()` calls the field's value). P5's
  called/not-called split and the encloser-provider capture are removed; a `Using{}` around a local
  declaration provides nothing to it. Where it meets an expected type, a needed field the type lacks
  is an error there (5560). A lambda is unchanged: it takes what its expected type gives and reads
  the rest from around it. Spec §6.1, design.md and architecture.md state the rule.
- Review fixes: the two new `npm run cohesion` hits (context-records.ts, expected.ts) fixed by moves;
  `research/5230-through-closures/` keeps a cleaned verdict (and the patch only if B918 starts from
  it); docs/reuse's thunk rule matches `/std/reactives`; the reviewer's tracker entries committed;
  source banners and tracker entries citing `docs/work/inferred-contexts/` point at
  `docs/work/done/inferred-contexts/`.
- **Acceptance:**
  - conformance: r23's three cases (a handler with a helper compiles without clauses; extracting a
    helper doesn't change what is read; adding a direct call doesn't change a passed function's
    result) and `(handler)()`; a local fn whose body needs a field its expected type lacks errors at
    that site naming the field; a lambda needing less than its expected clause fits;
  - `npm run cohesion` reports no hit this branch adds;
  - no `using` clause remains in examples where the body alone decides it;
  - all existing tests pass.
