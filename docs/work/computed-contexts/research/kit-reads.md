---
description: raw scout evidence — where hosted-app's kit makes and reads states/computeds/queries, and in which context; read before changing uikit/kit/state.ista or computed.ista
owner: computed-contexts lead
status: active
applies_to: examples/hosted-app
last_verified: 2026-12-20
last_updated: 2026-12-20
tags: [research, hosted-app, computed, context-params]
---

# Kit reads: evidence (paths relative to examples/hosted-app/)

## 1. Creation sites

**Kit internals**
- `kit/state.ista`
  - `graph.source(...)`: `:48` in `scope()`, `:54` in `next()`, `:100` in `state()`.
  - `computed {}`: `:160` in `bind()`, `:167` in `shows()`, `:177` in `bind(field)`.
  - `:199` `fn computed` → `_here()->graph.computed(eval)`.
  - `:241` `query()` returns a computed.
- `bind()`/`shows()` make a computed per call, and many calls are inside node computeds.
- `kit/computed.ista`: `Graph.source :43`, `Graph.computed :49`, and `Graph.computed(eval, initial) :54`. The last one is unused here.
- Guards:
  - `state :89-91` panics unless `setting`;
  - `query :226-228` has the same check;
  - `computed :199` only requires a scope, so it works in setup and in drawing.

**States: about 72 in apps, about 22 in tests, all in setup.** Setup includes `when`/`card` children lambdas, which run at setup. None is created inside a computed.
- kitchen: inputs 16, choices 10, feedback 4 (one inside the `askName` modal's setup), navigation 4, records 3, layout 1.
- showcase: review 4, requests-list 4, settings-view 3, onboarding 3, people 2, reason 2, overview 1.
- leave: 1 each in team, set-left, request/views, request-card.
- views-test-app: 3.
- tests: inputs.test 8, events.test 7, navigation.test 4, mount.test 2, overlays.test 1.

**Queries: 8, all in setup.** `views-test-app/app.ista:40` makes one in the helper `_doubledText`, which setup calls.

**`computed {}` per file**
- onboarding 13
- overview 9
- events.test 6
- mount.test 5
- people 4
- settings-view 4
- views-test-app 3
- inputs 2
- review 2
- views 2
- feedback 1
- shelf 1
- set-left 1
- team 1
- requests-list 1
- inputs.test 1
- navigation.test 1
- kit state.ista 6

**Where they sit**
- In setup, as a prop or a const.
- Node computeds, which return a component: feedback:55, people:106, overview:115, review:69 (the whole body), requests-list:120, team:39, views-test-app:41, mount.test:85, events.test:41,54. `component.ista:60-64` lets a `Computed<C>` act as a component.
- Made inside a computed:
  - review:80, a nested `computed{}`;
  - `.bind()` calls at review:83,86,90 and requests-list:127,132,133;
  - events.test:43-44.
- In helpers called from setup: onboarding:205,212 (`_planCard`), shelf:18 (`echo` makes `computed { value() }`), views-test-app:39-45, settings-view:175-186.

**TypeScript** never makes states, queries or computeds. It only sends `Input` and reads `Output` (`platform/web/screen.ts:21-32`).

## 2. Reads and their context

**Primitives**
- `Source.read` (`computed.ista:76`) and `Computed.read` (`:80`) go through `_track`.
- `Computed.op_call :134` has no setup guard.
- `State.op_call` (`state.ista:133-138`) panics when `setting`. Otherwise it decodes `_held->value()`, which reads the source.
- `State._read :142` reads that mount's source without decoding.
- `valueOf :206` calls a Computed, reads a State through `_read`, and returns anything else as is.

**Kit reads**
- **Drawing** (under `drawIn`): `component.ista:60-61,63-64,71,79,86`, `when.ista:21,26`.
- **Inside computeds:** `state.ista` bind/shows bodies, `:231` `valueOf(arg)` in `keyed()`, `:242` `answers.read()`.
- **Press:** `action.ista:29,37` `valueOf` inside the `act` thunks.
  - They run under `mount.input`'s `drawIn`, through `handle`.
  - They also run from appkit `handlers.ista:41` `perform`, inside a handler task with no scope.
- **The view-instance loop, with no scope:**
  - `toAsk :252-260` (each `q()` → `keyed` → `valueOf`), from `view-instance.ista:76`;
  - `answer :263`, from `:53`;
  - `answered :272`, from `next()` during a remount.
- **`_Held.set` (`:102`)** does a `source.read()`. It runs from handlers (`State.set`) and from `Scope.edit`, which `mount.ista:56` calls after `drawIn`.

**App reads**
- Inside `computed{}`: everywhere in the computeds listed above.
- Inside closures passed into a computed: `echo { name() }` and the like (`inputs`, `choices`, `navigation`, `records`, `feedback`). They are read inside `shelf.ista:18`'s computed. The parameter type is `inert fn() -> T`.

**Handlers** (`ista async fn` given to `runs`, run as an instance task)
- Reads happen at onboarding:100-112,169, review:49,60,61, requests-list:74,80, settings-view:78,87, reason:13, feedback:22.
- They run outside `_scoped`, and each read starts its own outermost `_track` view.
- Handlers made inside a computed: feedback:59, requests-list:137,140, review:80.

**Tests**
- Tests read only through `mounted.drawing()` and `input()`.
- `drawing-nodes.test:23` encodes `text(...).toJson()` with plain values, outside any scope.
- `mount.test:99-125` calls `toAsk`, `answer` and `reask` directly.

**Setup:** no app code reads a state there. `State.op_call` refuses it, but `Computed.op_call` and `valueOf(State)` don't.

## 3. Handlers

- `runs(esc handler: inert ista async fn() -> Unit)` gives `Act.Run`.
- `view-instance.ista:68-69` runs it: `tasks start { await here.act(act); here.flush() }`. `instance.ista:94-100` then does `await handler()`.
- It runs outside setUp/drawIn and outside any `_track`.
- It reads and sets states through `_held`, so after a remount it is re-pointed at the new mount.
- It can call `c()`. If that computed made computeds, `_here()` would panic; no caller does that today.
- The view draws before each `callUp` await and after the handler.
- `perform`/`confirmed` evaluate `action.act` inside a handler.

## 4. Mount lifecycle

- `mount` → `_mounted(state.scope())`; `remount` → `scope.next()`.
- `_mounted` → `scope.setUp(fn(): root->value = view(props))`, with the result smuggled out through `Shared`.
- `drawing()` → `drawIn`, encoding the root.
- `input()` → `drawIn(handle)`, then `scope.edit` or `Ok(act)`.
- `setUp` sets `setting=true` around `_scoped(Run)`; `drawIn` runs `_scoped` without setting it.
- **External callers** are only in `view-instance.ista`: `:39` mount, `:48` remount, `:53` answer, `:61` reask, `:65` input, `:74-90` flush (`toAsk`, then `drawing`, then `send`) and reask. Tests call them as well.

## 5. Where an outermost `_track` view starts

- **Drawing:** each top-level prop read starts one, so a drawing is many views.
- **Input routing.**
- **Handlers:** `op_call`, `set`, `perform`.
- **The loop:** `toAsk`, `answer`, `answered`, `next`.
- **`Scope.edit`.**

## 6. Tests and commands

- Kit tests:
  - `uikit/kit/{mount,events}.test.ista` and `drawing-nodes.test.ista` (helpers);
  - `uikit/{inputs,navigation,overlays,feedback,layout,records}/*.test.ista`.
- Each test defines a view function, then calls `mount(v, x)` and `.drawing()`/`.input()`. No test builds a Scope or Graph by hand.
- Command: `examples/package.json` `hosted-app:test` (runs `ista test` in uikit, ista/appkit, ista/showcase) and `hosted-app:check`.
- Slow TS tests: `ista/appkit/views/show.slow.test.ts`, `ista/showcase/*.slow.test.ts`, `ista/kitchen/kitchen.drawing.slow.test.ts`.
- `examples/FormBuilder/form-builder/computed/computed.test.ista` tests FormBuilder's copy.

## 7. Docs

- `README.md:34` lists what `kit/` holds.
- `istalang-wishlist.md:22-24`: "States and computeds in their scopes: P24, and a check that a state/computed is created and read only in the scope it belongs to."
- `docs/work/done/computed/design.md` covers the pull graph.
- `docs/work/done/uikit-schema/kit-design.md` §3 covers handlers.
- spec §6.1 covers context parameters.

## Oddities

1. `uikit/kit/computed.ista` duplicates `examples/FormBuilder/form-builder/computed/computed.ista`, except for `op_call`.
2. `Graph.computed(eval, initial)` is unused in hosted-app.
3. `component.ista:70-82` repeats the `drawn`/`handle` bodies for `Reactive<T>` and `Reactive<T?>` (a comment explains why).
4. The setup guard is asymmetric: `State.op_call` refuses reads in setup, while `Computed.op_call` and `valueOf(State)` don't.
5. `toAsk` asks every query registered at setup, even one under a hidden `when`. That contradicts `when.ista:36-38`.
6. A drawing is many `_track` views, one per top-level read.
7. `mount.ista` passes results out through `Shared`, because `_scoped`'s body returns Unit.
8. `_scoped` dispatches through the `_Op` enum. The name `_here` clashes conceptually with appkit's `here`.
9. `_Held.set` reads the source just to compute a write, and would record a dependency if it ran inside a computed.
10. A `bind()`/`shows()` inside a node computed makes new computeds on every evaluation.
