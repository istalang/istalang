---
description: final shape of hosted-app's kit once states/computeds are phased by context params (Setup vs Reading) — read before changing uikit/kit/state.ista, computed.ista, mount.ista or action.ista
owner: computed-contexts lead
status: active
applies_to: examples/hosted-app
last_verified: 2026-12-20
last_updated: 2026-12-20
tags: [hosted-app, computed, context-params]
---

# Computed contexts: design

Evidence: `research/kit-reads.md`. Language: spec §6.1, Context parameters.

## Rule
- A state, query or computed is **made** only in a view's setup.
- A state or computed is **read** only inside a reading: a computed's evaluation, a drawing, input
  routing, a handler, or the instance's own loop.
- Both are compile errors, not panics. That works through one context name, `view`, which has a
  different type in each phase. The nearest provider shadows the outer ones, and a value outside
  the field's type is error 5554.

## Context types (kit/state.ista)
- `Setup`: the mount's scope while its setup runs. It replaces `_scoped`'s transient and the
  `setting` flag.
- `Reading`: the graph, the view's tick and the current reader (`_Dependency?`). It replaces
  `_track`'s transient `_View`. There is one per outermost read, so a whole drawing is one view.
- Both names are short and are the only kit types user code may name in a clause.

## Signatures
- Making:
  - `state<T>(esc initial: T) using{view: Setup} -> State<T>`
  - `query(...) using{view: Setup}`
  - `computed<T>(esc eval: inert fn() using{view: Reading} -> T) using{view: Setup} -> Computed<T>`
  - `bind`, `shows` and `bind(field)` take `using{view: Setup}`.
- Reading:
  - `op_call(State)`, `op_call(Computed)`, `read` and `valueOf` take `using{view: Reading}`.
  - `State._read` is folded into one read path, so there is no second decode-free read unless a
    profile asks for one.
- A computed's refresh runs `eval` under `Using{view: Reading{…, reader: node}}`, and
  `bringUpToDate` passes the Reading explicitly.
- `Graph` stays the pull graph (computed.ista keeps its algorithm). Only its view moves from a
  transient into the context.
- Handlers:
  - `runs(esc handler: inert ista async fn() using{view: Reading} -> Unit)`.
  - The instance provides an untracked Reading (`reader: none`), on the mount current at each read,
    so the `_held` re-pointing still holds.
- Actions: `Action.act` is `inert fn() using{view: Reading} -> Act<E>`. It is pressed under
  `input`'s Reading, or under a handler's.
- Closures given to kit helpers that read them take the clause in their type, for example
  `echo(esc value: inert fn() using{view: Reading} -> T)`.

## Mount (kit/mount.ista)
- `_mounted` runs `Using{view: scope} { view(props) }` and keeps the returned root, so no
  `Shared` is needed.
- `drawing()` and `input()` each run under one `Using{view: scope.reading()}` and return their
  result directly.
- The view-instance loop (`toAsk`, `answer`, `answered`, `edit`, `next`) runs each step under its
  own Reading, made by the kit and never by app code.

## Decided
- Defaults accepted:
  - (1) one name, two types;
  - (2a) no computed is made inside a computed, so the binds in node computeds are hoisted into
    setup;
  - (3) handlers read under an untracked Reading.
- Out of scope, proposed as todos: FormBuilder's duplicate `computed.ista`, and `toAsk` asking
  hidden queries.
- The unused `Graph.computed(eval, initial)` is deleted.

## Open (the plan reviewer is asked to size this)
**Noise.** The human wants the strict checks with as little written context as possible.
- Clauses user code would have to write:
  - every view function and every setup helper that makes states, computeds or binds needs
    `using{view: Setup}`;
  - every named function that reads states outside a lambda needs `using{view: Reading}`.
- Lambdas given to `computed`, `runs` and `echo` take their clause from the expected type, so they
  stay clean.
- (2a) hoists every bind out of node computeds.
- Candidate remedies, to evaluate:
  - a shape alias, so a clause reads `using Setup`;
  - typing `mount`'s `view` parameter and the children lambdas so that view bodies are lambdas;
  - a language change that infers a private function's clause from the calls in its body;
  - (2b), allowing computeds inside computeds;
  - cleaner app code that needs fewer helpers.
