---
description: root cause and fix level for 5026 on a top-level const whose struct field default names a static through a type parameter (`= P.load`) — read before fixing that gap
status: active
last_updated: 2026-12-17
---
# 5026 on a field default `= P.load` in a top-level const

## Verdict

- **Root cause:** the compile-time walk refuses any function value that the checker resolved as a
  `requirement`. It refuses before closing that requirement at the enclosing instance
  (`src/compiler/checker/rules/computation/index.ts:166-168`). Inside a default computed at a known
  instance (`P = Home`), closing turns `P.load` into the plain `FunctionCall` for `Home.load`.
- **The spec states the refusal, and its stated reason contradicts the spec elsewhere.** §5.1
  (`docs/spec/05-declarations/01-top-level-declarations.md:26`): *"a trait's requirement named on a
  type parameter dispatches at run time, so it is no compile-time value."* But §19.2 `keyOf` and
  §17.3 `--start`/`keyOf` both treat `V.render` named in `draw<Home>` as `Home.render`, a static
  function at an instance. A top-level const has no type parameters of its own, so this clause only
  bites in field defaults, which are exactly the case where the instance is known.
- **Fix level:** `Computation.#namedFunction`, in the checker's compile-time walk. Close the named
  call with the shared `closedInside` (the same algorithm lowering and `keyOf` starts use), then
  accept it when the result is `kind: 'function'`. Keep refusing what stays open: `any`, unions,
  other functions' parameters, and a sync witness behind an async requirement. Nothing downstream
  needs to change. Lowering, `--const` export and start listing already handle a `named` code with a
  concrete `FunctionCall`. **Edit the §5.1 sentence to match.**
- **Verified by an experimental patch, now reverted:** the repro checks, builds and runs. `--const
  app` writes `"load": "/pkg/main.Home.load(Int)"` and lists `Home.load` as a start. These tests
  pass: the computation tests, and the conformance tests for §5, §6, §8 and §17.

## 1. Where 5026 is decided, and why `P.load` is refused but `_load<P>` is accepted

- Reported at `src/compiler/checker/constructs/declarations/constants/constants.ts:190-199`:
  `computeConstant(declaration.initializer, …)`; `refused` → `checkerDiagnostics.notConstant(...)`.
  Annotations share the walk and report 5909 (`src/compiler/checker/rules/annotations/value.ts:31`).
- The walk: `src/compiler/checker/rules/computation/index.ts`. Identifiers and member accesses go to
  `fieldlessForm ?? #namedFunction ?? #named` (`:95-101`). `#namedFunction` (`:161-176`):
  ```ts
  const named = this.scope.body.functionValues.get(node);
  if (named === undefined) { return undefined; }
  if (named.kind !== 'function') { return refused(node); }          // ← P.load dies here
  const { owner, checker } = this.scope;
  const enclosing = owner.kind === 'defaults' ? owner.instance : undefined;
  const { typeArguments, witnesses } = closedFunctionCall(named, closingIn(enclosing), checker);
  ```
  The banner says the same at `:8-9`: *"A requirement named as a value dispatches on a value only
  the runtime has, so it is refused."*
- **How defaults are represented at a construction site.** They are not substituted into the
  expression, and there is no compile-time thunk. A struct literal's `FieldSource` is
  `{kind:'default', call}`, where `call` is the constructor's `FunctionCall`
  (`constructors.ts:151-152`). A variant call binds `{kind:'default'}`
  (`constructors.ts:93-99`). Both go to `defaultAt` → `#default` → `#defaultValue`
  (`index.ts:179-243`). That code re-walks the default's own expression in the declaration's
  generically checked default body (`checker.defaultsOf(declaration)`), viewed through
  `checked.instantiated(substitution)`. The owner is `{kind:'defaults', instance: defaultsOwner}`,
  where `defaultsOwner = closedFunctionCall(call, closingIn(enclosing))` (`:218-234`). So the
  constructor's instance, with `P = Home` and witnesses `{P: [[Home.load]]}`, is in scope.
  (At run time, lowering computes defaults in the callee's prologue: `declareFrame`,
  `src/compiler/lowering/functions/frame-variables.ts`.)
- **Why the instantiated body still says `requirement`:** `functionValues` instantiates `asChecked`
  (`src/compiler/checker/wiring/body/facts/body-facts.ts:93-95`). Resolved calls stay as checked,
  open over `P`. By design every consumer closes them itself: lowering does through
  `closeCallWithin`/`closeCall` (`src/compiler/lowering/calls/closed-calls.ts:47-57, 148-154`).
  The walk closes only a `function`-kind call (`closedFunctionCall`). It never closes a
  `requirement`, so the `P.load` requirement on trait bound `P: Loads`
  (`surface/calls/resolved-call.ts:93-103`) is refused unclosed.
- **Why `_load<P>` works:** it resolves as `kind:'function'` (`_load`, type argument `P`, witnesses
  `{P: …}`). `closedFunctionCall` substitutes `P → Home` and re-derives the witnesses
  (`witness-closing/index.ts:116-128, 134-154`). The constant form gets `{kind:'named', call}`.
- `closedInside` (`witness-closing/index.ts:198-262`) already turns a requirement on a type
  parameter into the given witness: `givenWitness` (`:357-374`), then `closedThrough` (`:308-317`),
  then `closedGiven` (`:282-302`). It returns the witness `FunctionCall`, unless the witness is sync
  and the requirement async. In that case it returns a `members` dispatch.

## 2. How a constant's value becomes function references and start keys

- Form: `ConstantCode` `{kind:'named', call: FunctionCall}`
  (`src/compiler/checker/surface/declared/constant-form.ts:46-54`).
- Lowered value: `functionConstant` → `closureValue(tables.callIndex({kind:'function', instance:
  instanceOf(code.call), binding}))` (`src/compiler/lowering/tables/constants.ts:158-175`). This is
  a static entry index, with no dictionary or witness lookup at run time.
- Starts and `--const` export: `startTargetOf` → `{kind:'instance', instance: instanceOf(code.call)}`
  (`src/compiler/lowering/synthesized/boundary/starts.ts:131-150`). From there `exportedValue`
  (`constant-export.ts`) writes each function as its start key.
- So yes: once the walk hands over the closed `FunctionCall` for `Home.load`, it is a named
  function reference with a concrete key. The only thing needed is static witness resolution at the
  default's instance, and that is `closedInside` with `closingIn(owner.instance)`. That
  `Closing` is already built two lines above.
- Observed with the patch (`ista build main.ista --const app --interface iface.json`):
  `constants["/pkg/main.app"].value.load = "/pkg/main.Home.load(Int)"`, and `starts` lists
  `/pkg/main.Home.load(Int)` and `pageHome`. `ista run` with
  `live async fn main() -> Int: (await app.load(7)).n` prints `7`.

## 3. Same gap elsewhere (CLI experiments on main, source run)

| case | main | with patch |
|---|---|---|
| `const f = Home.load` | ok | ok |
| `const f = _load<Home>` (generic forwarder) | ok | ok |
| `const app = Page<Home>{…}`, default `= P.load` (repro) | 5026 | ok, builds and runs |
| nested: `Outer<P>{w: W<P> = W<P>{}}`, W's default `= P.load`, `const o = Outer<Home>{}` | 5026 | ok, runs (prints 9) |
| annotation `@Page<Home>{}` with default `= P.load` | 5909 | ok |
| enum `A(load: … = P.load)`, `const e: E<Home> = E.A()` | 5026 + 5606 | 5606 only (separate bug, below) |
| same struct built inside an ordinary fn (`fn mk() -> Page<Home>`) | ok | ok |
| `fn pick<P: Loads>(f: … = P.load)`, `const n = pick<Home>` | ok (the walk never evaluates a function's parameter defaults) | ok |
| sync `live fn Home.load` meeting async requirement, default `= P.load` in a const | 5026 | **still 5026** (residual) |
| `const f: live async fn(Int) -> Home = Home.load` with sync `Home.load` | ok (`converted` code) | ok |

A shared "is this a compile-time function reference" predicate exists in effect already: it is
`#namedFunction`, which constants, annotations and every nested default all go through. The fix
there covers all of them. The equivalent rule at run time already lives in the shared closer
`closedInside`, and `keyOf` starts use it with the same "refuse a dispatch" outcome
(`src/compiler/lowering/flow/key-of-starts.ts:33-46`).

## Proposed fix

`src/compiler/checker/rules/computation/index.ts`, `#namedFunction`:
```ts
const { owner, checker } = this.scope;
const enclosing = owner.kind === 'defaults' ? owner.instance : undefined;
const closed = closedInside(named, closingIn(enclosing), checker);
if (closed.kind !== 'function') { return refused(node); }
return computed({ kind: 'function', code: { kind: 'named', call: closed } });
```
- For a `function` call, `closedInside` is exactly the current `closedFunctionCall` path
  (`witness-closing/index.ts:204-207`), so this is a pure generalization.
- Inside a constant (no `defaults` owner), `closingIn(undefined)` gives no witnesses, so a
  requirement stays open and is refused. That is correct for `any`-, union- and Never-dispatches.
- Update the banner at `index.ts:6-9`. Update the `computedValues` wording only if wanted.
- Spec §5.1 (`01-top-level-declarations.md:26`): replace *"a trait's requirement named on a type
  parameter dispatches at run time, so it is no compile-time value"* with something like *"a static
  named through a type parameter, in a default the constructor's type arguments decide, is the
  function the instance's type meets it with (`P.load` at `Home` is `Home.load`); one named on an
  `any` type or a union dispatches at run time, so it is no compile-time value."*
- Tests:
  - Conformance: add a case under
    `test/conformance/05-declarations/01-top-level-declarations/` covering a constant with a
    defaulted `= P.load`, and its annotation twin.
  - Build/export: assert the start key and the `--const` value in a
    `src/compiler/checker/rules/computation/named-functions.test.ts`-style test, or in the boundary export
    tests.

## Spec rules involved

- §5.1 (`docs/spec/05-declarations/01-top-level-declarations.md:15`): *"Every supplied argument and
  each omitted field's default must be computable at compile time. A default may read earlier
  fields."*
- §5.1 (`:26`): *"A function named as a value is a top-level or static function, or a variant as its
  enum's function, with any type arguments it is given; a trait's requirement named on a type
  parameter dispatches at run time, so it is no compile-time value. … a lambda in a default can use
  the constructor's type arguments"* (this is the sentence to change).
- §17.3 (`docs/spec/17-programs-and-the-host/03-host-interface.md:32`), starts: *"Without `--start`
  or `--const`, a build's starts are … every function a top-level constant holds, anywhere in its
  value, at the instance written there"*. `--const`: *"each function in it written as its start key,
  a generic one's at the instance it is referenced at (`wrap<Int>`) … every function in it is kept as
  a start whatever `--start` names"*. `keyOf`: *"a function or static named as a value in the call
  itself, directly or through a type parameter, at the instance the calling code runs as … so
  `runtime.keyOf(V.render)` in `draw<Home>` keeps `Home.render`"*.
- §19.2 (`docs/spec/19-standard-library/02-standard-modules.md:28`): *"a static generic code names
  through a type parameter (`V.render`) gives the key of the static the instance calls"*.
- §8.2: witnesses are coherent, the same for the same types (also stated in the
  `witness-closing/index.ts` banner).

## 4. Quality notes passed on the way

1. **Spec inconsistency (surface to the user):** §5.1's reason ("dispatches at run time") contradicts
   §17.3/§19.2, where a static named through a type parameter is the instance's static. Changing
   the sentence removes a special refusal instead of adding code.
2. **Duplicated closing:** `#namedFunction` (`index.ts:169-171`) and `#defaultValue` (`:217-219`)
   both compute `enclosing = owner.kind === 'defaults' ? owner.instance : undefined;
   closingIn(enclosing)`. One `#closing` getter on `Computation` (or a `closing` on
   `ComputationScope`) would give that its single home.
3. **Two shapes of the same "close a named value" step:** the walk hand-builds
   `{ ...named, typeArguments, witnesses }` from `closedFunctionCall`, while `closedInside` already
   returns the closed `ResolvedCall`. The fix removes the hand-built shape. After it,
   `closedFunctionCall` is used in the walk only for `defaultsOwner`.
4. **Separate bug, outside constants (5606 on variant constructors):** `E.A()` whose omitted default
   is `= P.load`, or even `= _load<P>`, reports *"calls live 'Home.load'"*. This happens in a const
   and in an ordinary fn (`fn mk() -> E<Home>: E.A()`). Struct literals don't. Likely cause:
   `callsMadeWith` (`src/compiler/checker/surface/calls/call-walks.ts:44-46`) treats every witness
   of a call as called, including a variant constructor's, whose default only names the witness as
   a value. Live-mark checking then over-approximates. Track it separately.
5. **Residual edge:** a sync witness meeting an async requirement (`live fn Home.load` for
   `live async fn Self.load`). `closedGiven` turns it into a `members` dispatch, so the walk still
   refuses it. Yet `const f: live async fn(Int) -> Home = Home.load` is accepted as `converted` code.
   For full consistency, `closedGiven`'s adapter would need representing as a `converted` constant
   code over the witness. This is rare; the conservative refusal is fine for now.
