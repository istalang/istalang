---
description: research for context parameters (proposal 24, keeping `transient`) — how lowering, IR, codegen, runtime, the prelude and computed.ista would take a `using(...)` clause lowered as plain arguments; read before planning its lowering, adapter or prelude `using`
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-19
last_updated: 2026-12-19
tags: [research, context-parameters, lowering, ir, codegen, prelude]
---

# Context parameters: lowering, IR, codegen, prelude, example

Scope: proposal 24 (`docs/proposals/24-context-parameters.md`) **without** removing `transient`.
Context arguments are plain arguments; prelude `using<T, R>(value: T, body: fn() using(T) -> R) -> R`;
a plain function fitting a context function type needs an adapter. Paths are under `src/` unless
noted.

## TL;DR

- **The template already exists: `__caller`.** `parser/grammar/declarations/implicit-callers.ts` puts a
  parameter no text writes in the declaration's own field (`FunctionDeclaration.caller`), after the
  written ones, "so every phase binds, types, fills and lowers an ordinary defaulted parameter"; the
  checker appends it (`checker/constructs/declarations/functions/signatures.ts:88`,
  `const taken = declaration.caller === undefined ? parameters : [...parameters, declaration.caller]`).
  Context parameters as a declaration field appended the same way get frames, flows, captures,
  persistence and IR for free.
- **Lowering of calls needs (almost) nothing** if the checker's flow carries context arguments as
  ordinary flow arguments and the `Binding` binds them (one new `ParameterSource` kind, or a plain
  `argument`). `lowering/calls/emit-call.ts` only maps the binding onto `toEmit.arguments`.
- **Dropping arguments is NOT free in the JS backend.** A plain entry is `f(...parameters, closure)`
  (`codegen/calling-convention.ts`): an extra argument lands in the closure's slot. The adapter must
  be the existing `wrapping` conversion entry (`lowering/functions/fits/wrapping.ts`), needing ~3 small
  edits. For **resolved** and **witness** calls dropping is free: the binding simply binds no
  parameter to the extra argument.
- **Appending after explicit parameters collides with "leave out by position"**: a function value of
  a shorter type is its own entry called with fewer arguments, the rest absent (defaults, array rest,
  `__caller`). An appended context argument would land in the first left-out slot. See §3.3; options:
  place context first in the IR order, or wrap.
- **`using` cannot be plain `.ista`** under the proposal's rules (no way to pass a context explicitly).
  Smallest options in §4: a fitting `fn() using(T) -> R` → `fn(T) -> R` (same layout, no wrapper) so the
  body is `.ista`, or an `OwnEntry` kind like `clone`.
- **Persistence: nothing.** Parameters are frame registers; no format changes (Definition hash
  changes only).
- **Porting computed.ista is not straightforward beyond the module**: `_View` is private, and the
  `FormNode` trait's `seen`/`scope`/`read` and helpers like `orNone`, `toValue` in
  `examples/FormBuilder/form-builder/forms/` call thunks/reads outside any `Thunk` lambda. With an
  optional context type, a missed clause is **silently** `none` (tracking lost), not a compile error.

## 1. Call arguments: from the checker's resolved call to `call`

Pipeline:

1. Checker flow builder, `checker/rules/flow/build/expressions/calls.ts`:
   - `callFlow`: resolved call → `resolvedCall(builder, call, { site, passed: prepared(builder, node, call), into })`
     (`implicit-calls.ts` emits `{ op: 'call', call, role, arguments }`, flow IR
     `surface/flow/flow-ir.ts:191`).
   - value call → `{ op: 'callValue', callee, arguments: ordered, spreads, async }`, `ordered` from
     `argumentsInOrder(builder.body.valueCalls.get(node)?.binding)`.
   - `prepared(...)`: receiver first, then written arguments; a `&` parameter (or `&x`) passes a place
     (`enterPlace`), else `builder.expression(argument)`. Indexed by `parameterOfArgument(call.binding)`.
2. Binding, `checker/surface/calls/call-bindings.ts`: `Binding = readonly ParameterSource[]`, one per
   parameter in parameter order: `{kind:'argument', index}` | `{kind:'rest', items}` | `{kind:'default'}`.
   Argument numbers are "a method's receiver first, then the others as written".
3. Lowering, `lowering/flow/call-operations.ts` `called`: `passedArguments(writer, given)` → registers
   or places; an `onAwait` appends its resolver (`[...passed.arguments, done]` — precedent of an
   appended non-written argument); then `emitFunctionCall` or, for a requirement, `emitWitnessCallInto`.
4. `lowering/calls/emit-call.ts`:
   - `boundParameters`: `for (const [parameter, source] of call.binding.entries())` — `argument` →
     `passed(source.index)`; `rest` → array/pack; `default` → `defaultParameter` (`omitted`, or the
     caller's key constant for `__caller`, the one default a caller fills: `isCallerParameter(declared.node) ? caller?.()`).
   - `emitBoundCall`: any `omitted` → `tables.leavingOutIndex(instance)`; else by `ownEntryOf`:
     constructor/clone/primitive inline, native, or `index({kind:'instance'})`. `handedTo` hands over
     `mut`/`esc` arguments via `handsOverParameter(call, index, parametersOf)` where `parametersOf` is
     `writtenSignatureOf(declaration).parameters` (which filters `__caller`).
   - `calledValue` (value calls): arguments in binding order, `argumentPassed(code, {argument, passing: parameters[index]?.passing})`
     from the function type's `ParameterSlot`s, then `emitCall(callee: {kind:'value'})`.

**Can lowering stay unchanged?** Yes, if the checker does the work:

- Flow builder: after `prepared(...)`, push one `{ kind: 'value', value: builder.named(entity) }` (or
  the read of the captured/parameter variable) per context parameter of the callee, in clause order.
  Same for `callValue` (`ordered`).
- Binding: bind each context parameter to its appended argument. Two shapes:
  - `{kind:'argument', index: k}` with `k` past the written ones — **zero lowering change**, but every
    reader assuming an argument number has syntax (`writtenArgumentsOf(node)[index]`, editor signature
    help, `argumentsInOrder`/`passedOf`) meets a number with none. Punning risk (AGENTS.md "one
    representation per meaning").
  - `{kind:'context', index: k}` (or `{kind:'context', entity}`): one `case 'context':` beside
    `case 'argument':` in `emit-call.ts boundParameters` (exhaustive `never` switch forces it), plus
    `argumentsInOrder`. Recommended: cleaner, ~2 lines of lowering.
- `ResolvedCall` composition through requirements (`witness-closing/index.ts`) rebuilds bindings; it
  must carry the new source kind through.
- Recommendation: **context parameters as `SignatureParameter`s** (`checker/check.ts:355`) appended by
  `declaredParameters` like `__caller` (from a new `FunctionDeclaration.context` field the parser
  fills from the clause). Then `checker.parametersOf`, `DeclaredTypes.parametersOf`
  (`lowering/declared-types.ts:163`), `instanceFrame`, `builtFrame`, `parameterTypeOf` all include them
  with no change.
- `writtenSignatureOf` (`lowering/declared-types.ts:178`) filters `__caller` by name for keys, starts
  and hosts; context parameters must be filtered too (or a start refuses them). Generalize to one
  predicate (see §7).

## 2. Parameters → IR params/frame slots; closures

- Frames: `lowering/functions/frames.ts`. `instanceFrame`/`builtFrame`: `parameters:
  tables.declared.parametersOf(declaration, substitutionOf(instance))`; `nestedFrame`: `checked.parameters`
  and `checked.captures` from `lowered.body.functionOf(node)`.
- `lowering/functions/frame-variables.ts` `declareFrame`: one register per parameter (`code.borrow`, or
  `code.allocate` if `ownsParameter`), packs flattened, then captures
  (`context.variables.declare(entity.name, …)`), then `enterParameters` (defaults computed in the
  prologue where `mayBeLeftOut`), `declareVariable` **only if `parameter.node.name !== undefined`**.
- Flow side: `checker/rules/flow/build/parts.ts bindParameters`: a named parameter is
  `builder.variable(entity)`, an unnamed one `builder.temporary(node, type)`. Nested flows:
  `rules/flow/build/index.ts nestedFlow` — `builder.captured(entity, type)` per capture, then
  `bindParameters`.
- Captures: checker `contexts/body/function-frames.ts` — `FunctionFrame.capture(entity, site: Identifier)`,
  `Functions.noteUse(context, name, entity)` "capturing it where it must be"; `Capture { entity, type, site: Identifier }`
  (`surface/body/checked-function.ts:30`). Captured by-value parameters are copies ("A by-value
  parameter is immutable, so it is captured as a copy", spec §6.4).
- **So a lambda reading an enclosing function's context parameter captures it like any local, provided
  the checker calls `noteUse` with an `Identifier` and a `VariableEntity`** when it resolves a context
  argument (there is no written name at the call). For a named clause parameter, its name is the site.
- **Unnamed lambda context parameters** (`fn(): a.read()` taking `View?` from its expected type) need an
  entity to be read, captured and declared. Precedent: a block's `it`,
  `binder/entities/implicit-parameters.ts` — `BlockParameter` node (no text) and
  `implicitParameterEntity(module, block)` memoized per block with a synthesized `Identifier`. A
  context parameter of a lambda needs the same (one synthesized `BlockParameter`-like node + entity per
  clause slot), else `declareVariable` skips it and nothing can read it. `isImplicitParameter`
  (same file) should then cover it (no rename/go-to).

## 3. Function-value adaptation

### 3.1 What exists

- `lowering/functions/fits/wrapping.ts` `wrappingEntry`: "The entry a function value converted to a
  wider function type runs (§6.4, §8.1): one per pair of function types (`ConversionEntry`
  `{kind:'wrapping', from, to}`), capturing the value it wraps", marked `wrapping: true` so starts see
  through it (`runtime/run/start-keys.ts`). Built with `SynthesizedCode`, parameters `to.parameters`,
  calls the captured original with `fittedArguments`, fits the result (`fittedResult`/`resultConversion`).
- `fittedArguments`: `code.parameters.map((value, index) => { const taken = from.parameters[index]; if (… taken === undefined …) return code.passedOn(index); … })`
  — **passes on a parameter `from` doesn't take** instead of dropping it.
- Chosen by `lowering/functions/fits/layout-changes.ts` `wrappingOf(lowering, from, to)`:
  `changesLayout(...) ? index({kind:'wrapping', from, to}) : undefined`; `changesLayout` for
  `conversionParts` kind `function` is true only for a resolved-future result or a part changing
  layout. Also `wrappedClosure` in `fits/index.ts:200`.
- Checker: `checker/types/fitting/conversion-parts.ts functionParts` pairs `pairedParts(from, to)`
  (contravariant parameters, covariant result); no rule for a `from` with fewer parameters.
- Docs one-way rule (`docs/reuse/lowering-and-ir.md`): "A function converted to another function type
  is a closure of one `wrapping` conversion entry …; never an entry kind of its own for one form of it".
  **The drop-adapter must be this entry, not a new kind.**
- Witness calls, `lowering/calls/fitted-calls.ts` `emitWitnessCall`: a requirement's witness is fitted
  "as a function value fits its type (proposal 22, Rule 1)", but over the composed `Binding`, so a
  witness lacking the clause just has no parameter bound to the context argument → **dropped free**.
  Same for any resolved call.
- Marks/variance/sendability: covariant `mark`/`send` on `FunctionType` (`types/type/index.ts:236`), no
  wrapper needed for them.

### 3.2 Is dropping free in the JS backend? No.

- `codegen/calling-convention.ts`: plain entries are `f<i>(...parameters, closure)`; frame entries
  `f<i>(frame)`. `plainArityOf(entry) = entry.parameters.length`.
- `runtime/run/compiled/closure-calls.ts`: `callValue<n>` runs directly only when
  `directArities[index] === count`; else `called`: `if (arity === passed.length) run(...passed, callee)`;
  frames → `executions.start(index, passed, callee)`; else
  `run(...passed, ...Array.from({ length: arity - passed.length }), callee)`.
  With `passed.length > arity`, `Array.from({length: negative})` is `[]`, so the extra argument sits
  where the entry reads its **closure** — wrong, silently. Natives (`run(...passed)`) would ignore
  extras, but code entries don't.
- So: a wrapper is required for function values. Edits:
  1. checker `functionParts`/fitting: allow `from` lacking (a suffix of) `to`'s context slots;
  2. `changesLayout`: true when the parameter counts differ;
  3. `fittedArguments`: pass only `from.parameters.length` (drop, not `passedOn`).
  The entry's key is the (from, to) pair, already unique; equality "a converted value equals the
  value it converts" holds (spec §6.4 Equality).

### 3.3 Appending vs. leaving out by position (design issue)

- `lowering/calls/closed-calls.ts` banner: "A function named as a value is bound as its type calls it,
  by position, so its entry takes the arguments as passed, those after them absent (`leavesOut`)."
  `docs/arch/definition.md`: "a function named as a value of a shorter type is the function's own
  entry, called with fewer arguments". `__caller` relies on the same: a value call never passes it.
- With context parameters appended **after** written ones (and after `__caller`), a value of
  `fn f(x: Int, y: Int = 1) using(v: V)` at type `fn(Int) using(V)` is called `[x, ctx]` while its entry
  takes `[x, y, __caller?, v]`: `ctx` lands in `y`.
- Options:
  - **(a) IR order: context first.** The checker keeps its order (context last, receiver stays
    parameter 0), and lowering lays the entry and every call out context-first. Left-out trailing
    parameters keep working; the drop-adapter becomes "skip the first k". Cost: a permutation in
    `frameSlots`, `boundParameters`, `calledValue`, `fittedArguments`, `wrappingEntry`'s parameter list
    — several places deciding one layout (a "derive layout once" helper would be needed). Contradicts
    the proposal's wording but matches AGENTS.md "contracts carry semantics, never premature layout".
  - **(b) Keep append; wrap whenever `from` leaves parameters out and `to` has a context clause**:
    `changesLayout` true, `fittedArguments` passes `omitted` for the gap (a call with omitted goes to
    `leavingOutIndex`, so the wrapper must call by entry, not by value — more code).
  - **(c) Keep append; refuse in the checker** a function with defaults, an array rest or `__caller`
    named as a value of a context function type ("conservative and simple"). Least code; `__caller`
    makes it bite any module function reading `__caller`, though.
  Recommendation: (c) to start, or (a) if one layout helper is acceptable.

## 4. `using` in `.ista`

- Std modules: `stdlib/std-sources.ts` lists each, `std-modules.ts` attaches natives; prelude is
  `stdlib/prelude/prelude.ista` (natives `stdlib/prelude/natives.ts`, `run-natives.ts`, …).
- No native calls a function value (grep of `callValue` in `runtime/natives`, `stdlib/*.ts`: not
  found), and docs/reuse/stdlib-and-natives.md: "methods taking a function value (`map`, `filter`, …)
  are `.ista`". So `using` is `.ista` or lowering-built, never a native.
- Prelude functions whose entries lowering builds today (`lowering/tables/instances/own-entries.ts`
  `OwnEntry`): `clone` (prelude `fn clone<T>(value: T) -> T: value`, line 1236; recognized by
  `isCloneFunction` via `checker.languageFunctions(wellKnown.clone.role, wellKnown.clone.name)`; inlined
  at direct calls in `emit-call.ts` `case 'clone'`, its `.ista` body runs when used as a value);
  primitive-op externs (inline); struct/variant constructors; derived codecs; host extern wrappers.
  Synthesized entries: `wrapping`, `converting`, `dispatch`, defaults (`leavingOutIndex`).
- **Can the body be plain `.ista`?** Not under proposal rules: rule 3 fills `body()`'s context only
  from the enclosing function's/lambdas' clauses; `using` has none, and rule 1 forbids `using(x: T)`
  on a declaration; "a call never takes one inline". Options, least code first:
  1. **A fitting `fn() using(T) -> R` → `fn(T) -> R`** (the clause made explicit, same arity/layout, so
     no wrapper; `changesLayout` false). Then
     `fn using<T, R>(value: T, body: fn() using(T) -> R) -> R: { const run: fn(T) -> R = body; run(value) }`
     is plain `.ista`. Checker-only (one fitting rule); may be limited to std (`checker.isStd`) if
     explicit passing should stay impossible for users. Spec decision for the human.
  2. **Lowering-built**, an `OwnEntry` kind `'using'` (well-known name, like `clone`): its entry via
     `SynthesizedCode` — parameters `[value, body]`, `emitCall(callee: {kind:'value', register: body}, arguments: [value])`.
     ~25 lines plus the well-known entry; and inlinable at direct calls as `clone` is. What proposal
     24 proposed ("lowering generates its body, `body(value)`, as IR").
  3. Lambda-provides rule: let a function's own value parameter serve as a context candidate (e.g. a
     parameter word). New language surface; not recommended.
  Recommendation: option 1 (Ista over bytes; no new lowering kind).

## 5. Async frames and persistence

- `docs/arch/definition.md` Decisions: "a frame is `(function, parkedAt, registers)` … the snapshot's
  own shape"; Snapshot: "frames hold function indexes and the labels of the `park`s they stand at".
  Parameters are registers declared by `declareFrame`; `RunFrame` = `{ mode, parameters, captures,
  registers, instructions }` (`definition/tables/run-tables.ts frameOf`). Context parameters persist
  with no rule of their own.
- Persisted schemas: `definition/tables/types.ts` function type is `{kind, reachesDisposable,
  parameters: typeReference[], result}` — a context function type lowers to the same shape as a plain
  one with those trailing parameters (layout-identical, so this is right). Run tables format
  (`runTablesVersion = 6`) unchanged; arity is `entry.parameters.length`.
- Changes worth noting: extern keys spell function types (`definition/keys/extern-key.ts`); an extern
  taking a context function type would key as the plain one — only matters if externs may take one
  (refuse, or spell `using(...)`). Starts: `starts.ts:145` reads `writtenSignatureOf`; a start whose
  function has context parameters needs them filtered and filled (`none`) or refused; the host's
  arity check (`runtime/host/entries/starts.ts:47`) counts entry parameters.
- Test builds' `rebound` passes "every parameter's value": generic.

## 6. computed.ista port

File: `examples/FormBuilder/form-builder/computed/computed.ista` (identical copy plus `op_call` in
`examples/hosted-app/uikit/kit/computed.ista`; `examples/hosted-app/uikit/kit/state.ista` has its own
transient `current: Scope?` — both stay, since transients stay).

Today: `transient let view: _View? = none` in `_track` (line 98); `evaluate` sets
`view = _View{…reader: node}`, calls `node->refresh()`, restores `view = current` (not on panic).

Sketch with clauses (`V = _View?`):

- `type Thunk<T> = inert fn() using(_View?) -> T`.
- `_Dependency.refresh: Thunk<Bool>` already; `_computed`'s local `fn refresh() using(view: _View?) -> Bool`
  (a local `fn` declares its clause; it calls `eval()`, a value call passing the context).
- `_unchanged` (a source's refresh) fits `Thunk<Bool>` through the drop-adapter, or declares the clause.
- `read` (both overloads) `using(view: _View?)`; `_track(dep) using(outer: _View?)`;
  `const current = outer ?? _View{…}`; `evaluate`: `const kept = using(_View{graph: current.graph, tick: current.tick, reader: node}) { node->refresh() }`.
  `bringUpToDate` needs no clause (`.some(fn read: …)` lambda has none and needs none).
- `computed`, `_computed`, `source`, `set` unchanged in signature.
- Tests (`computed.test.ista`): `counted(graph, runs, esc eval: Thunk<T>)` and every
  `graph.computed(fn(): x.read() …)` lambda get the clause from `Thunk`; top-level `total.read()` gets
  `none`. No test change expected.

**Beyond the module it is not straightforward:**

- `_View` is module-private by its `_`, yet every function outside that reads a computed inside an
  evaluation must write `using(_View?)` → rename to a public `View` (proposal does).
- `forms/` (10 files import `Thunk`): `place.ista toValue` (`case Thunk<T> as f: f()`), `_drawing.ista
  orNone` (`case some: some()`), the `FormNode` trait in `model.ista` (`seen`, `scope`, `read` — reads
  `self.value.read()`) and their impls; each called from inside thunks needs the clause, trait
  requirement and witnesses included (witness dropping is free, §3.1).
- **Silent failure mode:** the context type is optional, so a function that forgets the clause
  compiles and passes `none`: the read starts its own view and the dependency is never recorded. The
  transient version needs no annotation at all. Worth a lint or a decision (e.g. warn when a
  function calls something taking `using(V?)` from inside no clause while being reachable from one —
  not cheaply checkable).
- `type Expr<T> = T | Thunk<T>` with `case Thunk<T> as f`: a runtime type test on a function type
  whose clause the test must respect (or ignore, since layouts match) — checker question.

## 7. Quality flags met on the way

- `fittedArguments` (`fits/wrapping.ts`) passes on parameters `from` doesn't take (`taken === undefined
  → passedOn`); unreachable today, wrong for a code entry if reached (extra lands in the closure slot).
- `runtime/run/compiled/closure-calls.ts called`: `passed.length > arity` silently misplaces the
  closure (`Array.from({ length: negative })` is empty); no invariant check.
- Two homes for "a parameter no text declares": `writtenSignatureOf` filters by `isCallerParameter`
  (`lowering/declared-types.ts:180`), `isImplicitParameter` (`binder/entities/implicit-parameters.ts`)
  covers `it` and `__caller`; `keyless-calls.ts`, `choice.ts` (`namedOnly: isCallerParameter(node)`),
  `signatures.ts writtenTypeOf` each special-case `__caller`. Adding context parameters is the moment
  to give them one predicate ("filled by the compiler, not written").
- Positional `leavesOut` / `__caller`-last / "context appended" are three rules about one layout
  (§3.3) with no single home deciding the IR parameter order.
- `examples/hosted-app/uikit/kit/computed.ista` duplicates the FormBuilder module (diff: only an
  added `op_call`).
- Not found: any existing adapter that drops arguments; any native calling a function value; any
  rule letting a function with fewer parameters fit a function type with more.
