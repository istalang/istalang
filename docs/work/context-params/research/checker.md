---
description: checker-side research for proposal 24's context parameters (kept beside transients) — where function types, call slots, lambda scopes, scope lookup, overload clashes and exact identity live, and which existing units to generalize rather than duplicate
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-19
last_updated: 2026-12-19
tags: [research, checker, context-parameters, calls, function-types, lambdas, proposal-24]
---

# Context parameters: checker research

Paths are under `src/compiler/checker/` unless written otherwise. "Not found" means that I searched
for it and it does not exist.

## TL;DR: the hosts to generalize

| Need | Existing unit to generalize | Why |
|---|---|---|
| Function type carries a clause | `FunctionType` (`types/type/index.ts:236`) plus `functionSlots` (`types/type/functions/function-slots.ts`) plus `formVariance` (`types/type/form-variance.ts`) | `functionSlots` is the one place that lists a function type's children: `typeChildren`, identity order, substitution order and positional variance all read it. |
| `fn() -> T` fits `fn() using(V) -> T` | the `async` conversion (`types/fitting/fit/conversions/made-async.ts`, `Conversion.kind 'async'`) and lowering's `wrappedClosure` (`lowering/functions/fits/index.ts:96,197`) | A plain function made async is the same pattern: a function fits a richer function type through an adapter closure. |
| A slot the caller doesn't write, filled at each call from the caller's side | `__caller` (§6.1): `namedOnly` slots (`resolution/choosing/choice.ts:169`, `binding/binding.ts:24,116`), `takenParametersOf` (`constructs/declarations/functions/signatures.ts:397`), lowering's `defaultParameter` (`lowering/calls/emit-call.ts:265`) | It is the only parameter today that a call fills from caller context. It is appended after the written parameters, positions never reach it, and clashes already ignore it. |
| Lambda's unnamed context entity, chosen by the checker from the expected type | block lambda `it`: `implicitParameterEntity` (`binder/entities/implicit-parameters.ts`), `BlockFrame.implicit` (`contexts/body/function-frames.ts`), `implicitParameterUse` (`constructs/closures/blocks.ts:79`) | `it` is already "an entity no text declares, its existence decided by the expected function type, found by walking `functions.frames` innermost-out". |
| "Nearest enclosing context param of type T" | `Functions.frames` plus `FunctionFrame` (`contexts/body/function-frames.ts`), `FunctionScopes.noteUse` (`constructs/closures/functions.ts:78`) | This is the lexical function chain inside one body (root declaration, lambdas, local `fn`s), with capture bookkeeping. |
| Overloads differing only in the clause are a clash | `clashes.ts:286-287`: `parameters.filter((slot) => !slot.namedOnly)` | That is the same rule `__caller` already has: "two functions apart only in it clash". |
| Exact type match | `Inference.matchExactly` (`types/inference/infer.ts:159`), `sameNormalForm` / `equivalent` | These are what `&` arguments use (§7.3). |

## 1. Function types: representation, comparison, fitting

**Representation.** `FunctionType` (`types/type/index.ts:236-253`) has these fields:

- `mark: Type`
- `send: Type`
- `parameters: readonly ParameterSlot[]`, where `ParameterSlot = { type, passing }` (`:218`)
- `pack?: PackType`
- `result: Type`

There is no field for a context clause (not found).

The only constructor is `functionType(parts)` (`types/type/functions/function-types.ts`). Its banner says: "`functionType` is the only way a function type is built, written, inferred or substituted alike". Other builders include:

- `namedFunctionType`, the type of a declared function named as a value
- `fnType`, for `Fn<Args, Result, Mark, Send>`
- `writtenFunctionType` (`types/written/resolve-type.ts:205`), for written `fn(...) -> R` syntax
- `nestedTypeOf`, a lambda's own type (`constructs/closures/nested-types.ts:67`)
- `writtenInputs` (`constructs/closures/lambdas.ts`)

Every function type is `Fn<Args, Result, Mark, Send>`: the prelude has `extern struct Fn< takes Args gives Result gives Mark … gives Send … >` (`src/stdlib/prelude/prelude.ista:599`). `form-variance.test.ts` holds the variances equal to that declaration.

**Children by role.** `functionSlots(type, read)` (`types/type/functions/function-slots.ts`) maps `parameters` (role `parameter`, or `reference` for `&`), `pack`, `result` and `qualifiers` (`mark`, `send`). `orderedSlots` gives "the same child order for identity, substitution and positional variance". Its readers are:

- `typeChildren` (`types/type/type-children.ts:37`)
- `formPositions` (`form-variance.ts:83`)
- `matchFunctionParts` (`types/fitting/fit/paired-parts.ts:234`)

**Variance.** The `formVariance` table (`form-variance.ts`) has:

| Role | Variance |
|---|---|
| `parameter` | contravariant |
| `reference` | `same` |
| `pack` | contravariant |
| `result` | covariant |
| `mark` | covariant |
| `send` | covariant |

`sameArity(first, second)` (`form-variance.ts:96`) requires an equal parameter count, the same passing kind per position, and a pack on both or neither. Without it, two function types are unrelated.

**Subtyping is the algebra's.** Two pieces decide it:

- `reducedMeet` case `'function'` (`types/algebra/index.ts:178`) uses `sameArity`, then meets the children by variance.
- `functionEmpty` (`types/algebra/emptiness/components.ts:190`) returns "yes, empty" when the arities differ, and otherwise asks `meetBelow` by `childVariances`.

**Fitting part by part.** `fitsByParts` (`types/fitting/fit/parts.ts`) uses `matchFunctionParts` with the `fixedSlots` policy (`sameArity`). Inference uses the same pairing (`patternPairs`, `inference/system/relating/equal.ts`).

**Conversions.** The `Conversion` union (`types/fitting/fit/conversions/conversion.ts`) has the kinds `numeric`, `none`, `any`, `anonymousStruct`, `async`, `tupled`, `untupled`, `base`, `parts`, `split` and `undecided`.

The `async` kind is the model to copy. `asyncFitOf(source, target)` (`made-async.ts`) builds `functionType({...source, result: futureOf(...)})` and accepts only when `rules.exact(target, made)` holds. Lowering turns it into `wrappedClosure(context, register, {from, to})` (`lowering/functions/fits/index.ts:96-99`).

**Where the clause would live.** Recommended:

1. Add `context: readonly Type[]` to `FunctionType`, in clause order, with an empty default.
2. Add a role `'context'` to `FunctionRole` and to `functionSlots` / `orderedSlots`.
3. Add `context: same` to `formVariance`. Context is filled by exact type, so invariance is the honest variance and needs no adapter for a type change.
4. Make `sameArity` compare the context count too.

After this, `typeChildren`, substitution (`partsTaken` rebuilds through `functionType`), meets and emptiness follow mostly for free.

An alternative is a fifth `Fn` slot holding a tuple (`Fn<Args, Result, Mark, Send, Context = ()>`). It keeps the "one function type is `Fn`" story and needs only one child. But it needs an invariant variance word, and it makes `fnType` and the `Fn<...>` text grow. Both shapes are viable. The list field reads more simply in `functionSlots`.

**Where "fewer context params fits more" goes.** Add a new `Conversion` kind (for example `{ kind: 'context', to: FunctionType }`), tried in `ownConvertedInto` beside `asyncFitOf`. The made type is `functionType({...source, context: target.context})`, and it is valid when every context type of `source` is found, by exact identity, in `target.context`. Then the check is `rules.exact(target, made)`.

Keep this out of the algebra. Algebra subtyping is value-set inclusion, but the change needs an adapter that drops arguments: it is a change of layout, exactly like `async`.

Lowering reuses `wrappedClosure` once it can drop or reorder trailing arguments. It already adapts `from` to `to` by type.

Open question for the spec: is `using(A, B)` the same type as `using(B, A)`? The cheapest answer is that the order is part of identity. The conversion then also accepts a reordering, and the adapter permutes. Normalizing the order in the constructor (sorting by type key) breaks positional pairing for inference when the clause holds variables (`using(T)` from `using<T, R>`).

## 2. Mechanisms that fill arguments the caller did not write

**How call slots are modeled.**

- `SignatureSlot` (`resolution/choosing/binding/call-arguments.ts:22`) extends `ArgumentSlot` with `name`, `hasDefault`, `namedOnly` and `rest`. It is built by `slotsOf` in `resolution/choosing/choice.ts:150-175`. There, `namedOnly: isCallerParameter(node)` is detected by the name `__caller`.
- `Takes = { typeParameters, parameters: SignatureSlot[] }`.
- A binder (`bindArguments`, `binding/binding.ts`) gives a `Binding = ParameterSource[]` in parameter order (`surface/calls/call-bindings.ts`). `ParameterSource` is one of `{kind:'argument', index}`, `{kind:'rest', items}` or `{kind:'default'}`.
- `Taken = { inference, binding, slots: Map<argNumber, ArgumentSlot>, waiting }` (`binding/applicability.ts:81`). `slots` is keyed by written argument number, so anything the caller didn't write never appears in `slots`.
- `filledTypes` and `fitArguments` (`resolution/applying/argument-fit.ts:34,69`) are per written argument only.

**Defaults.** `ParameterSource 'default'`. The callee computes a default in its prologue (`lowering/tables/instances/index.ts` banner): "Its entry takes every parameter, computing those a call leaves out from their defaults in its prologue". The caller passes `omitted` (`emit-call.ts:270`).

**`__caller` (§6.1): the closest precedent.**

- The parser synthesizes `fn f(__caller: Caller? = none)` (`parser/grammar/declarations/implicit-callers.ts`) and stores it on `FunctionDeclaration.caller`.
- The binder declares it (`binder/constructs/declarations.ts:90`).
- `takenParametersOf` appends it after the written parameters (`signatures.ts:397`). `writtenTypeOf` gives it `Caller?` (`signatures.ts:211`).
- Binding: `positionedSlots` cuts at the first `namedOnly` (`binding.ts:116`), so positions and trailing lambdas never reach it.
- Function values: `hasOwnType` (`constructs/expressions/access/function-values/named-functions.ts:249`) and `ownArguments` (`own-choice.ts:69`) skip it.
- Clashes: the filter at `clashes.ts:287`.
- Lowering: the binding source is `'default'`. `defaultParameter` (`lowering/calls/emit-call.ts:265`) sniffs `isCallerParameter(declared.node)` and passes the caller's key constant instead of `omitted`.

So `__caller` is filled caller-side, but the binding pretends it is a default. That is a pun (see §8).

**Implicit `self` / `&self`.** The receiver is argument 0 (`isReceiver`), written implicitly. It is still a call argument in `slots` and is not a fill from scope. It is not a host.

**Implicit calls.** `implicitCall` / `applyCall` (`resolution/applying/implicit.ts`, `applied-call.ts:100`) are calls the language makes (operators, iteration, defaults of collections). They share `chooseCall` / `completeCall` (`applied-call.ts:129,255`) with written calls. That makes them the single point where a filled-in context must also be added. Value calls (`constructs/expressions/calls/value-calls.ts`) bind separately with `takenBy` + `bindArguments` + `context.valueCalls.bind(node, binding)` (around `:300`), using `valueSlotsOf` (`:321`).

**Trait witnesses: static, never runtime arguments.**

- `surface/calls/witness-closing/index.ts` (banner): "Lowering closes every call of an instance it compiles … a call to a requirement becomes the witness the instance was given for it".
- `lowering/tables/instances/index.ts`: "An instance is a declaration with concrete type arguments and the concrete witnesses of its constraints … Two instances are one entry when their key is: the declaration and its arguments' types".

Witnesses are resolved by monomorphization. They are not a host for a runtime value lookup, but they are the reason the proposal forbids a bare `using(x: T)`.

**Best host: the `__caller` slot mechanism, generalized.**

Replace `namedOnly: boolean` with a slot kind such as `implicit: 'caller' | 'context' | undefined`, or `role: 'written' | 'caller' | 'context'`. Then:

- `positionedSlots` cuts at the first implicit slot. Context slots go after `__caller`; the proposal says "appended after the explicit ones, in clause order".
- `bindByName` must refuse a name for `'context'` ("a call never takes one inline"). It already admits one for `'caller'`.
- `clashes.ts` filters every implicit slot, which matches the spec rule for free.
- Add a new `ParameterSource` `{ kind: 'context'; from: VariableEntity }`, or `'default'` when an optional type finds nothing (see below). The checker sets it after choosing, in `completeCall` and in the value-call path, by the lookup in §4.

Do not invent a parallel "context argument list" beside `Binding`. Lowering (`boundParameters`, `emit-call.ts:224`) and flow (`rules/flow/build/expressions/calls.ts`, `argumentsInOrder`) already walk `binding` in parameter order. A `'context'` source becomes one more case there: flow reads the source entity's value with `builder.entityOf` / `builder.read`, and lowering gets it from flow. Lifetimes and borrows see it as an ordinary argument, which is the proposal's selling point.

**Optional context with no provider gets `none`.** There are two options:

- **(a) Treat it like `__caller`.** The callee's slot is `T? = none`; the binding source is `'default'`, and the callee's prologue computes `none`. This reuses the default machinery entirely. But a function value's call (`fn() using(View?)`) has no defaults (`hasOwnType` requires none), so the value-call path still needs a caller-side `none`.
- **(b) Always materialize `none` caller-side** with a constant, as `defaultParameter` does for the caller key. This is uniform for declared and value calls.

(b) is simpler overall and keeps `'default'` meaning "callee computes".

## 3. Lambdas: expected-type parameters and the body's scope

- `checkLambda(context, node, expected)` (`constructs/closures/lambdas.ts`) takes `expectedFunction(expected)` (`types/fitting/expected.ts:94`) as the shape and calls `checkLambdaAs(context, node, slots, result)`.
- `inferLambda(context, node, slots, guide)` is for a postponed lambda. It is called from `constructs/expressions/postponed.ts:224,229` (`judgeLambda`) after the scope settles its inputs.
- `ParameterSlots = Pick<FunctionType, 'parameters' | 'pack'> & Partial<Pick<FunctionType, 'mark'>>` (`constructs/closures/nested-functions.ts:255`). Adding `'context'` to the `Pick` threads the expected clause through every path (`judgeLambda` passes `{parameters, pack}` for a simple mark, so add `context` there too).
- `nestedParameters(context, nodes, slots)` (`nested-functions.ts:146`) types each written parameter from `expectedSlot`.
- `checkNested` (`nested-functions.ts:80`) builds `new FunctionScope(node, {..., block})`, then calls `functions.inside(scope, …)` and `declareParameter` for each parameter. The body's scope is that `FunctionScope` pushed on `FunctionScopes.#stack`.
- `lambdaAccepts` (`lambdas.ts`) and `blockAccepts` (`blocks.ts:61`) judge whether a lambda can be a value of an expected type while a call chooses. A lambda that writes `using(v: X)` must be refused where the expected clause lacks `X`, under the same "fewer fits more" rule.
- `writtenInputs` (lambda's written-parameter bound type) would need the written clause.
- `nestedTypeOf` / `recordedNested` (`nested-types.ts:67,140`) build the lambda's own `FunctionType`; it must carry the clause.

**Where a context parameter from the expected type is bound.**

- **Named** (`fn() using(v: View?): …`): the parser gives `Lambda` a clause of `Parameter`s. The binder declares them as it does written parameters (`binder/constructs/declarations.ts` `bindParameters`), and `checkNested` declares them with `declareParameter`.
- **Unnamed** (the common case, `fn(): a.read()`): copy the `it` precedent. `implicitParameterEntity(module, block)` memoizes a synthesized `VariableEntity` per block, with an `Identifier` at `startOf(block.span)`, and the checker decides whether it exists. Add a memoized entity per (lambda, clause index), with a span inside the lambda's reach so `noteUse` captures it correctly.
- **Frame.** Add `context: readonly { entity: VariableEntity; type: Type }[]` to `FunctionFrame` / `FunctionOwn` (`contexts/body/function-frames.ts`, `constructs/closures/function-scope.ts`), as `block: BlockFrame` was added for `it`. The root frame (`rootScope`, `function-scope.ts:41`) takes the declaration's clause.
- **Settling.** `using<T, R>(value: T, body: fn() using(T) -> R)`: the clause's types are lambda inputs just like parameter types. `judgedArguments` already matches typed arguments first and placeholders (lambdas) last (`binding/applicability.ts` banner), so `T` is bound from `value` before the lambda's body is checked. The clause must be in what `judgeLambda` waits on being settled. Today that is `shape.parameters`; check that `context.scopes.holds` / fix-in logic treats clause types like parameters.

## 4. Scope and name lookup: binder vs checker

**Binder.** `binder/module/scope.ts` holds the lexical `Scope` chain (universe → module → function → block → binding) and resolves names to entities by text. `binder/constructs/declarations.ts:66-115` binds a function or lambda: type params, parameters, `__caller`, then the body. `bindings.entityOf(module, identifier)` is what the checker reads. The binder knows nothing of types, so it cannot answer "of type T" (not found: no type-directed lookup in the binder).

**Checker.** `BodyChecker.useEntity(name)` (`wiring/body/body-checker/index.ts:385`) calls `entityOf`, or `implicitParameterUse` for `it`, and then `functions.noteUse(this, name, entity)`. Types come from `context.variables.typeOf(entity)`.

**Closures and captures.** `FunctionScopes.noteUse` (`constructs/closures/functions.ts:78`) captures `entity` in every frame on the stack whose `reach` doesn't enclose `entity.name.span`. It records `CapturedUse {entity, site: Identifier}` and marks a changeable variable to live in a cell. A captured reference is refused (`capturedReference`).

**Scope chain for the query.** `context.functions.frames` (outermost first) is exactly the lexical function chain inside one body: the root declaration, then each lambda and local `fn` around the call. `implicitParameterUse` (`blocks.ts:79`) already walks it innermost-out and records its choice with `context.recordChosen(name, implicit)`.

The context query is the same walk: for each frame from innermost out, take the first `context` entry whose type matches exactly. Then call `noteUse(context, site, entry.entity)` to capture it through the lambdas in between. The `site` is an `Identifier`; for a call, the callee's name, or the call's own span via a synthesized identifier. Record the entity in the binding's `'context'` source.

`within(frames, check)` already restores frames for constraint-scope re-checks, so a postponed call resolves against the right chain.

Generalizing `implicitParameterUse` into one "innermost frame offering X" walker, used by both `it` and contexts, is a small, real DRY win.

**Top-level boundary.** Frames end at the body's root. A call in a top-level constant's initializer or in a default value's body (`BodyOwner`) has no context frames. That matches "none found" (optional → `none`, else error). A call inside a field default or a `__caller`-style synthesized body has the same behaviour; that needs a test.

## 5. Overload resolution and "differ only in" errors

- **Choosing.** `choose` (`resolution/choosing/choice.ts`) → `takenBy` per candidate (`binding/applicability.ts:96`). Ranking (`ranking/specificity.ts`, `tie-breaking.ts`) compares `Taken.slots`, which are keyed by written argument number (`specificity.ts:83,104`). A context slot is never bound to a written argument, so it never takes part in applicability or ranking. The proposal's "clause takes no part in overload resolution" holds as long as the context slots are implicit slots (§2) and context filling happens after choosing (`completeCall`).
- **Clashes.** `constructs/declarations/functions/clashes.ts`; the diagnostic is `overloadClash` 5105 (`diagnostics/calls.ts:47`). `shapeOf` (`:282`) uses `signatureOf(...).parameters.filter((slot) => !slot.namedOnly)` with the comment "A call by position never reaches a `__caller` (§6.1), so two functions apart only in it clash." Generalizing `namedOnly` into an implicit-slot kind (§2) makes "differ only in the context clause" a clash with no new code.
- **Not found:** a dedicated "differ only in X" diagnostic. 5105 is the one generic clash report. Reuse it, or add a hint naming the clause if the reviewers want one.
- **Function values.** `namedFunctionsAccepted`, `takingCount` and `ownArguments` choose a declared function as a value by the expected shape. With a clause, the expected shape's `context` must accept the candidate's clause under the "fewer fits" rule (`hasOwnType` and `ownArguments` must treat context slots as not positional, like `namedOnly`, and move them to `FunctionType.context`). `namedFunctionType` (`function-types.ts`) must split context slots out of `parameters`.

## 6. Exact type equality

- `sameNormalForm(a, b)` (`types/identity/identity.ts:24`) is key equality. Its banner says: "A table or cache key, or lowering, reads identity so; a verdict a user sees asks set equality instead."
- `equivalent(a, b, rules)` (`types/algebra/questions.ts:108`) is set equality, returning an `Answer`.
- `Inference.matchExactly(declared, given)` (`types/inference/infer.ts:159`) is what a `&` argument and a spread's items use (§7.3), and it also binds variables. `Matching.exact` (`types/fitting/fit/index.ts:148`) is the fitting-side "fits as it is".

**For "a `View` never fills a `View?`":** compare the callee's context type, as the chosen instantiation substitutes it, against each frame's entry:

- Use `sameNormalForm`, or `mustHold(equivalent(...))` as the reported verdict, when the callee's context type is closed after instantiation.
- If a callee's clause may mention its own type parameters (`using(c: Config<T>)`), filling it should use the chosen candidate's `inference.matchExactly` before settling, so a context can bind `T`.

Whether a context may bind `T` is an open spec question. The proposal allows `Config<T>` but says nothing about inference from it. The cheapest rule is that a context's type parameters must be fixed by the explicit arguments; otherwise it is an error.

## 7. Transients (§7.1): what stays untouched

The checker never sees transients through call machinery. The surfaces are:

- **Binder.** `fencedScope` for a transient's initializer (`binder/constructs/statements.ts:35,106`, `binder/module/scope.ts` "`fenced`"); `bindings.transientsOf` (`binder/bindings.ts:145`).
- **Checker statements.** `checkTransient` (`constructs/statements/variables.ts:290`): the diagnostics `transientPlace` 5029 / `transientTarget` 5030, and `noteInCell`.
- **Flow.** `BranchTest {kind:'transient'}` (`surface/flow/flow-ir.ts:236,256`), built in `rules/flow/build/statements.ts` and read by `rules/flow/entry-values.ts`.
- **Lifetimes.** `rules/lifetimes/type-facts/transients.ts` and its callers (`analysis/calls/given.ts`, `call-graph/edges.ts`, `grain-run.ts`, …).
- **Program inputs.** `transientsOf` (`wiring/program/program-inputs.ts:153`).

None of these overlaps with function types, slots, bindings or lambda frames, so context parameters can be added beside transients with no change to them.

**Naming hazard.** "context" already names `ista const` context constants (`ContextConstantDeclaration`, `syntax/declarations/index.ts:70`; `runtime/run/instances/context-constants.ts`), as well as the many `context: BodyContext` / `CheckerContext` variables. Prefer `using`-based names in code (`UsingSlot`, `usingClause`, `FunctionType.using`) to avoid grep collisions and confusion.

## 8. Quality: duplication, missing seams, risks

1. **`__caller` is a pun on `default`.** The binding says `{kind:'default'}`, but lowering's `defaultParameter` (`lowering/calls/emit-call.ts:265`) sniffs `isCallerParameter(declared.node)` and passes a key. `namedOnly` is derived from the parameter's text (`isCallerParameter` = `name.text === '__caller'`, `syntax/declarations/functions.ts:104`). The AGENTS rule ("one representation per meaning … contracts carry semantics") says the checker should record a `{kind:'caller'}` source. Doing that refactor first, with a slot kind instead of `namedOnly`, gives context parameters a ready slot kind and source kind. This is the main "refactor and unify, then extend" step.
2. **Function-type children are listed outside `functionSlots`.** These places list parameters, pack, mark and send by hand, and each would need its own edit for a new clause:
   - `functionKeyOf` (`types/identity/type-keys/structure.ts:181`)
   - `partsTaken.function` (`types/type/type-children.ts:92`, a positional rebuild that must mirror `orderedSlots`)
   - `parametersText` / `functionPartsIn` (`types/text/type-text.ts:247-276`)
   - `sameArity` (`form-variance.ts:96`)
   - `passingsMet` (`function-types.ts`)
   - `valueSlotsOf` (`value-calls.ts:321`)
   - `writtenFunctionType` (`resolve-type.ts:205`)
   - `wordsWithin` users (`fit/parts.ts:59`, `relating/equal.ts:156`)

   Routing `functionKeyOf` and `partsTaken` through `functionSlots` / `orderedSlots` first would cut the touch points.
3. **Two binding paths.** Declared calls finish in `completeCall` (`applied-call.ts:255`); value calls bind inline in `value-calls.ts` (around `:300`). Context filling must be one function called from both, not two copies. The same goes for the flow builder's two branches in `callFlow` (`rules/flow/build/expressions/calls.ts:32-48`, `valueCalls` vs `resolved`).
4. **Witness bindings compose.** `surface/calls/witness-closing/composed-bindings.ts` maps a requirement call's binding onto the witness's. A `'context'` source must compose there: a witness with a smaller clause fits a requirement under the same "fewer fits" rule, through `declared-witness.ts`'s function-value fit (§6.4).
5. **Probes must not mutate.** A lambda may be checked once per candidate while choosing (`lambdaAccepts`, passes). `noteUse` mutates `captures` on frames. Context lookup during a probe must go through the same pass/hold machinery as other uses (`#passes.hold`, `PassTable`), never through a side table written eagerly.
6. **Capture site needs an `Identifier`.** `FunctionFrame.capture(entity, site: Identifier)` and `captures: Map<Identifier, …>` are keyed by the entity's name `Identifier`. An unnamed lambda context entity needs a synthesized `Identifier`, as `it` has. This is fine, but remember it for `isImplicitParameter` (`binder/entities/implicit-parameters.ts:72`): tools must not rename or go-to these entities.
7. **Async adapter precedent.** `asyncFitOf` and `wrappedClosure` already exist. The context conversion should be one more case of the same pair, not a new adapter mechanism. Generalize `wrappedClosure` to drop or permute trailing arguments.
8. **No missing seam for lookup.** `Functions.frames` plus `noteUse` is enough. The only gap is that `FunctionFrame` carries nothing about the clause; add one field, as `block` was added.
