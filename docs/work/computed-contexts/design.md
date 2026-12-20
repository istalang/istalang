---
description: final shape of hosted-app's kit once states/computeds are phased by context params (Setup vs Reading) and Bind is replaced by Editable/Reactive — read before changing uikit/kit or its generated components
owner: computed-contexts lead
status: active
applies_to: examples/hosted-app, compiler (lambda context rule)
last_verified: 2026-12-20
last_updated: 2026-12-20
tags: [hosted-app, computed, context-params]
---

# Computed contexts: design

Evidence: `research/kit-reads.md`. Language: spec §6.1 (context parameters), §6.4.

## Rule
- A state, query or computed is **made** only in a view's setup.
- A state or computed is **read** only inside a reading: a computed's evaluation, a drawing, input
  routing, a handler, or the instance's own loop.
- Both are compile errors, not panics. One context name, `view`, has a different type in each
  phase; the nearest provider shadows (§6.1), and any other type is 5554.

## Language: one lambda rule (B915)
A `fn(…): …` lambda takes its context clause from its expected function type, as a block lambda
`f { … }` already does. Where the expected type has none, it still reads what encloses it lexically.
The spec states the rule in §6.1/§6.4 once, for both forms.

## Context shapes
- `computed.ista` (the graph's own reads need it, and state.ista imports computed.ista):
  - `struct _View`, renamed from today's transient value: its graph, its tick and its current reader.
  - `shape Reading { view: _Reading }`, where `_Reading` is either a tracked view (`_View`) or
    `Untracked`.
  - An untracked read starts its own outermost view for each read, so it holds no graph: a handler
    awaiting across a remount reads the new mount's graph.
- `state.ista`: `shape Setup { view: Scope }`.
- User code writes `using Setup` or `using Reading` only. The structs behind them stay kit-private.
- showcase's `onboarding.ista` renames its own `Setup` type.

## Values a component takes (replaces `Bind`, `bind()`, `shows()`)
- `type Editable<T> = State<T> | Field<T>`: read and written. An input's value prop takes it.
- `type Reactive<T> = T | Computed<T> | Editable<T>`: readable, with no claim on writing. Every
  other prop takes it.
- Edits are decided by a prop's declared type, never by the value it holds at runtime: only a prop
  typed `Editable<T>` routes an edit. A `Reactive` prop's `handle` refuses an edit whatever it
  holds, so a State passed to `when(shown:)` or a label can't be edited from the client.
- Steps: `current: Reactive<V>`, which is only shown. `revisit: Editable<V>?` (formerly
  `Reactive<Bool>`) is the state a press on a done step sets; leaving it out means no revisiting.
  So `steps(_stages, stage, revisit: stage)`.
- `state.field("x") -> Field<S["x"]>`: the state's key and a path, checked against the struct's
  keys. It makes no computed, so it is legal anywhere.
- `drawn` reads any `Reactive`. An `Editable` prop's `handle` routes an edit by key and path.

## Signatures
- Making: `state`, `query` and `computed` take `using Setup`.
  `computed<T>(esc eval: inert fn() using Reading -> T) using Setup -> Computed<T>`.
- Reading:
  - `op_call(State)`, `op_call(Computed)`, `Source.read`, `Computed.read` and `valueOf` take
    `using Reading`.
  - `State._read` stays as the kit's fast read, with no decode, and takes `using Reading`.
- Refresh: a computed's refresh runs `eval` under a Reading whose reader is the node, and
  `bringUpToDate` passes the Reading explicitly. The pull algorithm is unchanged; only where its
  view lives moves.
- The drawing and routing chain carries `using Reading` end to end:
  - the trait requirements `Encoded.toJson`, `Drawn.drawn`, `Prop.handle` and `Component.handle`;
  - `encodeComponent` and `handleComponent`;
  - `codegen/generate.ts`'s emitted `toJson`/`handle`, with the generated modules regenerated;
  - the hand-written components (`when.ista`, `text-input` and the others).
- Actions and handlers:
  - `Action.act` is `inert fn() using Reading -> Act<E>`.
  - `runs(esc handler: inert ista async fn() using Reading -> Unit)`.
  - The instance runs a handler under the untracked Reading.
  - App handlers are written as inline `runs { … }` blocks. A handler used in more than one place
    stays a named function with `using Reading`.
- Closures that kit helpers read take the clause in their type: `echo(esc value: inert fn() using
  Reading -> T)`.

## Mount (kit/mount.ista)
- `_mounted` runs `Using{view: scope} { view(props) }` and keeps the returned root, with no
  `Shared`.
- `drawing()` and `input()` each run under one tracked Reading and return their result directly.
  So a drawing is one view, with one tick.
- The view-instance loop (`toAsk`, `answer`, `answered`, `edit`, `next`) runs each step under a
  Reading the kit makes.

## Removed
- `_scoped`, `_Op`, `_here`, the `setting` flag and both guard panics.
- `_track`'s transient.
- `Bind`, `bind()` and `shows()`.
- The unused `Graph.computed(eval, initial)`.

## Decided
- One name with two types.
- (2a) No computed is made inside a computed. Two sites hoist one: review.ista's `_decideButton`
  computed and events.test's `responds(computed {…})`.
- Handlers read under an untracked Reading.
- Noise: about 40 named views and setup helpers write `using Setup`. Children lambdas need nothing:
  they take `view` lexically.
- Rejected:
  - inferring clauses for private functions: a compiler feature to save about 8 characters per
    view;
  - (2b) computeds inside computeds, which would have saved only the two hoists.
- Filed, out of scope: B913 (FormBuilder's duplicate graph) and B914 (`toAsk` asks hidden
  queries).
