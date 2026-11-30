---
description: raw second-pass plan review of proposal 20 by the Antigravity reviewer (2026-11-24), verdict reject, findings folded into design.md and plan.md — read for the evidence behind the design's binding, `it` and parameter-order rules
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-24
last_updated: 2026-11-24
tags: [proposal-20, research-raw, plan-review]
probed_commit: a233f1502
---

# Plan Review (Pass 2): Trailing Lambdas (Proposal 20)

Reviewed the revised `docs/proposals/done/20-trailing-lambdas.md`, `docs/work/done/trailing-lambdas/design.md`, `docs/work/done/trailing-lambdas/plan.md`, `docs/work/done/trailing-lambdas/decisions.md`, and `docs/arch/architecture.md` against the codebase at `HEAD`.

---

## Status of Earlier Findings (1–11)

1. **Binder-declared `it` / identity / `WildcardPattern` / editor:** `partly` — Kotlin outward resolution clarified, `WildcardPattern` adopted, editor noted; **not resolved**: parser-built `Parameter(it)` + binder declaration + checker outward resolution breaks `SyntaxTree`, `LocalBinder`/`Linker`, `FlowBuilder`, `places.ts`, `assignments.ts`, and `lookup/denotations` (New Finding 2).
2. **Block-lambda asyncness at parser construction + `Select { awaits: true }`:** `resolved`.
3. **Parser (`qualifiedPath`, `g { a } { b }`, `[a b]` vs short form, `hold onExit { … }`, `appliedName`/`endsTypeArguments`/`canFollowRegex`/`onOperandLine`, infix `fn`):** `partly` — chained receivers, `g { a } { b }`, `hold onExit { … }`, and most couplings addressed; **not resolved**: `canTakeTrailing` contradicts formatter `()` elision on `f()() { … }`, `infixParselets` / `grammar-words.ts` / `lineStartRole` constraint unaddressed, short-form lookahead breaks `Repo.load(id)` / `items[0].save(x)` / `repo?.save(x)` / `Job{a}.run()` / `[a b < c]`, and head `:` check misses `if not ready { go
4. **Keep 5642 (`missingComma`) in checker:** `partly` — kept for `notFunction`, but `[a b(c)]` where `a` is a function taking no trailing lambda (`takesNoCall` 5641) still needs the missing-comma hint per Proposal §4 line 123 (New Finding 4).
5. **Phase 2 cannot pass `npm run verify` before Phase 1 merges:** `resolved` (`plan.md` now rebases Phase 1 onto Phase 2 and verifies the combination before one merge, with 5 attributable commit batches).
6. **`written-expectations.ts` punning `hasDefault: true`:** `resolved` (note also to drop the `isDeferred !== true` filter at `written-expectations.ts:58`, New Finding 4).
7. **`Lambda.body: Expression | Block` consumers:** `resolved` (`design.md` §1 covers all 5 consumers; `functionBlock` matches `FunctionDeclaration` in `flow/build/index.ts:123`).
8. **Rule 3 binding, `value-calls.ts`, overload arity diagnostics:** `partly` — pivoted to Kotlin's last-parameter rule, `applied-call.ts` `ambiguity` and `unfolded(type)` addressed; **not resolved / new regressions**: deleting `isDeferred`, positional overflow `f(1, 2) { go() }`, `valueParameterTypes` on `writtenArgumentsOf`/packs/`takesNoCall`, and 7+ sites broken by relaxing §6.1 parameter ordering (New Findings 3 & 4).
9. **Kotlin `{ x -> … }` hint:** `resolved` (dropped by human decision, `decisions.md:273`).
10. **Missed consumers (`call-kinds.ts`, `captured-sends.ts`, `call-at.ts`, `position.ts`, `surroundings.ts`, formatter, `alias-rewrites`, `precedence.test-kit.ts`):** `partly` — most addressed; **not resolved**: formatter `()` vs `canTakeTrailing` contradiction (New Finding 5), `call-at.ts:120-126` `writtenParameter` assuming rest is last (New Finding 3), and `rules/testing.ts:91` reading `site.arguments[source.index]` instead of `writtenArgumentsOf(site)[source.index]` (New Finding 1).
11. **400-line structural splits & `isDeferred`:** `partly` — 7 over/near-400 files added to `plan.md` commit 1; **not resolved**: `isDeferred` must be renamed (`isTrailing`), not removed (New Finding 4); `flow-builder.ts` (424) and `places.ts` (467) exceed 400 if edited for `it`; `20-trailing-lambdas.md:180` still says "Today: a label" (New Finding 6).

---

## New Findings (ranked most severe first)

### 1. [CRITICAL] Desugaring `Call.trailing` via `CheckedBody.coreOf` is architecturally incompatible with `isSugar`, `Call` being a `CoreExpression`, postponed constraint solving, and `flow.sweep.test.ts` — and is unnecessary

- **Evidence:**
  - `docs/work/done/trailing-lambdas/design.md` §1:
    > "**It is sugar for an argument.** The checker matches a trailing lambda as the named argument of each candidate's last parameter (the last positional argument of a function value), then records the call's core form (`CheckedBody.coreOf`, as other sugar does): an ordinary call taking an ordinary lambda with explicit parameters (`it`, `_` patterns, or none) and its async qualifier. Flow, lowering, lifetimes, kinds and the rules read the core and never see a trailing lambda."
  - `docs/arch/architecture.md:408`:
    > "**Desugared by the checker** ... a call's trailing lambda is an ordinary argument, an ordinary lambda with explicit parameters and its async qualifier. The core is checked where the sugar is written and recorded (`CheckedBody.coreOf`); flow, lowering, the rules and tools read it, and no later phase knows the sugar."
  - Code verified:
    - `src/compiler/checker/surface/checked-body.ts:73-102`: `sugarKinds` dispatches solely by `node.kind`, `CoreExpression = Exclude<Expression, Sugar>`, and `checkedChildrenOf` gates `coreOf` on `isSugar(node)`.
    - Every consumer gates `coreOf` on `isSugar(node)`: `src/compiler/checker/rules/flow/build/index.ts:138`, `src/compiler/checker/rules/computation/index.ts:73`, `src/compiler/checker/wiring/body/body-checker/index.ts:194,288`, `src/compiler/checker/wiring/body/scope-protocol.ts:121`, `src/compiler/checker/rules/flow/flow.sweep.test.ts:209`.
    - `src/compiler/checker/desugaring/index.ts:84-91`: `Desugarings.check` builds `core` **before** checking and checks `core` **instead of** `node`.
    - `src/compiler/checker/wiring/body/facts/recorded-body.ts:99-118` (`coreAt`, `throughCore`): redirects `resolved`, `valueCalls`, `candidatesAt`, `typeOf`, `expectedOf` from written node → `coreOf(node)`.
    - `src/compiler/checker/rules/flow/build/calls.ts:123` (already uses `writtenArgumentsOf(node)`), `src/compiler/checker/rules/flow/build/index.ts:118` (`bindParameters(builder, checked?.parameters ?? [])`), `src/compiler/lowering/functions/frames.ts:183-187` (reads `checked.parameters` and `awaits(node.qualifiers)`), `src/compiler/checker/rules/lifetimes/analysis/index.ts:260-265`, `src/compiler/checker/rules/kinds/data-kinds.ts:314,339`, `src/compiler/checker/rules/testing.ts:91` (reads `site.arguments[source.index]`).
- **Problems:**
  1. `Call` is a `CoreExpression`, not a `SugarKind`. Without making `Call` a sugar, NO consumer (`flow/build`, `checkedChildrenOf`, `computation`, `flow.sweep.test.ts`) ever reads `coreOf(call)`.
  2. Even if `isSugar` were special-cased for `Call` with `trailing`, `Desugarings.check` requires building `core` **before** checking — impossible here because the candidate's last parameter name (for `NamedArgument`), declaration vs function value, and callback arity (for `it` vs `_` vs `[]`) are only known **during/after** overload resolution and postponed `ConstraintScope.#judgeAll()` / `completeResolved()`.
  3. Recording a post-hoc `coreCall` / `coreLambda` in `coreOf(writtenCall)` **after** checking `writtenCall` / `writtenLambda` breaks the pipeline: `coreCall` and `coreLambda` were never checked, so `throughCore` redirects `body.resolved.get(writtenCall)` to `records.get(coreCall)` (`undefined`), and `flow/build` finds no `resolved`, `valueCalls`, `functionOf(coreLambda)`, `fitsAt`, `types`, or `chainOf`. Copying every body record onto duplicate synthetic nodes violates `clean-dev:single-source-of-truth` and breaks `flow.sweep.test.ts` (and strips the block mark needed by `data-kinds.ts:314` 
  4. **`coreOf` is completely unnecessary (`clean-dev:step-back`).** Every downstream phase ALREADY reads checker-resolved facts rather than syntax sugar: `flow/build/calls.ts:123` reads `writtenArgumentsOf(node)` + `call.binding`, `flow/build/index.ts:118` and `lowering/functions/frames.ts:183` read `CheckedFunction.parameters` (not `Lambda.parameters`), and `frames.ts:186` + `lifetimes/analysis/index.ts:262` read `awaits(node.qualifiers)` (already normalized by the parser). The sole post-check reader of `site.arguments` instead of `writtenArgumentsOf(site)` is `src/compiler/checker/rules/tes
- **Recommended fix:** Drop the `coreOf` desugaring completely: delete `checker/desugaring/deferred-calls.ts` outright, keep trailing lambdas in `architecture.md`'s **"Resolved in the checker"** tier (removing the trailing-lambda line from "Desugared by the checker"), update `writtenArgumentsOf(node)` to append `node.trailing`, and change `rules/testing.ts:91` from `site.arguments[source.index]` to `writtenArgumentsOf(site)[source.index]`.

---

### 2. [CRITICAL] Parser-built `Parameter(it)` + binder declaration + checker outward resolution breaks `SyntaxTree` invariants, `LocalBinder`/`Linker`, `FlowBuilder`, `places.ts`, `assignments.ts`, `disposal.ts`, and `lookup/denotations`

- **Evidence:**
  - `docs/work/done/trailing-lambdas/design.md` §1 & §3:
    > §1: "Its parameters are built by the parser, one owner shared by binder, checker, flow and lowering (§3, `it`)."
    > §3: "**`it`, one owner:** the parser gives every block lambda one `it` parameter node. The binder declares it; whether it is bound is decided by the expected arity in the checker, which records the block's parameters for flow and lowering from that same node (one `it`, or `_` patterns for ignored ones). Where the block binds no `it`, a use of `it` resolves outward (Kotlin), so resolution of `it` inside a block is the checker's, against the binder's outer lookup."
  - Code verified:
    - `src/compiler/syntax/tree/index.ts:19,104-115,160-201`: `fieldChildrenOf` collects EVERY object with `kind` + `span` from `Object.values(node)`; parser tests enforce extent containment and non-overlap across siblings.
    - `src/compiler/binder/module/local-binder.ts:193-203,349`: if `scope.lookup('it')` finds the block's declared `it`, `use()` never adds `it` to `#free` (so `Linker.#resolveFree` at `binder/link/index.ts:276-297` never links top-level/imported/star-imported/prelude/variant `it`), and `#qualifyLater` checks `mayQualify(scope.lookup('it'))` (`false` for `VariableEntity`, breaking `it.Member` if outer `it` is a namespace or enum).
    - Consumers reading **`checker.bindings.entityOf(module, name)` directly**, bypassing any checker-side `it` resolution:
      - `src/compiler/checker/rules/flow/build/flow-builder.ts:369-372`, `flow/build/expressions.ts:89`, `flow/build/places.ts:173`, `flow/build/statements.ts:168`
      - `src/compiler/checker/resolution/calls/places.ts:294,452`, `src/compiler/checker/constructs/statements/assignments.ts:268`
      - `src/compiler/checker/rules/disposal/disposal.ts:245`
      - `src/compiler/checker/lookup/denotations/named.ts:49` (Hover, Go-to-Definition, Rename).
- **Problems:**
  1. **Phantom AST child:** Putting a synthetic `Parameter(it)` in `Lambda.parameters` (or any field of `Lambda`) exposes it as a child in `fieldChildrenOf` / `nodesUnder` / `extentIn` / `nodesAt`, violating parser extent invariants and confusing formatter/editor tree walks.
  2. **Broken outward `it` in Flow, Places, Linker, and Editor:** Declaring `it` in every block lambda's binder scope makes `bindings.entityOf(module, ident)` resolve `it` in `xs.each { retry save(it) }` and `let it = 5; retry { it = 6; push(&it, 1) }` to `retry`'s unbound `it` parameter:
     - `FlowBuilder` (`flow/build/expressions.ts:89` → `flow-builder.ts:329-338`) sees `declaredTypeOf(retryIt) === undefined` and emits a **global variable** read, crashing lowering.
     - `places.ts:452` and `assignments.ts:268` see `retry`'s immutable `Parameter` (`immutableKind(Parameter)` → `"Cannot modify parameter 'it'"`) on `let it = 1; retry { it = 2 }` and `let it = [1]; retry { push(&it, 2) }`.
     - `LocalBinder` never marks `it` as `#free`, so `const it = 1` (imported/prelude), `fn it()`, or `import it` is never linked for `retry { it }`.
     - `denotations/named.ts:49` serves hover/definition/rename for `retry`'s unbound `it` instead of the outer `it`.
  3. **Field-loop pass hazard:** In `for _, f in ...s: f { it }`, the same `Identifier` `it` can bind to implicit `it` in one pass (1-arg callback) and outer `it` in another pass (0-arg callback), so resolution MUST be per-pass (`PassTable`), never mutated into global `Bindings` or `synthesized.ts`'s global `WeakMap`.
- **Recommended fix:**
  1. Keep `Lambda.parameters = []` for block lambdas in the syntax tree.
  2. In the **binder**, follow `Bindings.ownCallOf(module, node)` (`local-binder.ts:136,355-363`): keep a side-table `Bindings.implicitParameterOf(module, lambda): { parameter: Parameter; entity: VariableEntity }` (span = `startOf(lambda.span)` so `encloses(reach, span)` in `closures/functions.ts:81-85` computes captures automatically), and **do NOT `scope.define('it', ...)`** in block lambdas.
  3. In `LocalBinder.use`: when `name.text === 'it'` inside any enclosing block lambda, still resolve outward normally (including `#free` and `#paths`, with a flag suppressing linker's `unresolvedName` diagnostic for `it` inside block lambdas). Thus `bindings.entityOf(module, ident)` naturally holds the **outer** entity (local, module, imported, prelude, namespace, enum) or `undefined`!
  4. In the **checker**, record each `it` use that resolves to a block's implicit parameter in a per-pass `PassTable<Identifier, VariableEntity>` on `CheckedBody` (`BodyFacts.implicitEntityOf` or `BodyFacts.entityOf`, like `chosenVariantOf` at `checked-body.ts:373`). In `BodyContext.entityOf(name)`: when `name.text === 'it'` inside block lambdas (and no inner `let it` / explicit param sits between the use and the block), walk enclosing block scopes innermost-first; on the first 1-arg block, check for reachable outer `it` (outer 1-arg block or `bindings.entityOf !== undefined`) → report hiding 
  5. Route `FlowBuilder.entityOf`, `flow/build/expressions.ts:89`, `places.ts`, `assignments.ts`, `disposal.ts:245`, and `lookup/denotations/named.ts:49` through one helper (`body.entityOf(name) ?? bindings.entityOf(module, name)`). Also specify in `design.md` §3 what `xs.map { let it = 5; it }` does (inner `let it` shadows implicit `it` vs clashes).

---

### 3. [CRITICAL] Relaxing §6.1 (defaults and rest before a function-typed last parameter) breaks 7 compiler, lowering, and editor sites that assume defaults trail and rest is last

- **Evidence:**
  - `docs/proposals/done/20-trailing-lambdas.md` §3:
    > "**Parameters with defaults and a rest may come before a function-typed last parameter** (§6.1), so a callback with options stays last. Positional arguments fill parameters in order; a rest takes the remaining ones; a later parameter is given by name."
    > `fn log(level: String, ...parts: Array<String>, done: fn())`
  - `docs/work/done/trailing-lambdas/design.md` §3 mentions only: "§6.1 relaxed: parameters with defaults and a rest may precede a function-typed last parameter; positional arguments fill in order, a rest takes the remaining ones."
  - Code verified — **none** of these 7 broken seams are accounted for in `design.md`:
    1. **`src/compiler/checker/resolution/choosing/binding.ts:78-87,223-239` (`positionalCounts`, `filled`) + `explanations.ts:127-130`:**
       - For `fn retry(times: Int = 3, backoff: Duration = 1s, attempt: fn())`, `positionalCounts` gives `{ minimum: 1, maximum: 3 }`. A positional call with no trailing lambda, `retry(5)`, binds `times = 5`, leaves `attempt` missing, and `filled(..., byName = false)` returns `arityOf(slots)` → `explanations.ts:127-130` computes `count = 1`, `expected = 1` → emits **`"Expected 1 argument, found 1"`**!
       - For `fn log(level: String, ...parts: Array<String>, done: fn())` called as `log("info", "a", "b")`, `positionalCounts` gives `{ minimum: 2, maximum: Infinity }`, `bindByPosition` puts `"a", "b"` into `parts`, leaves `done` missing, and `explanations.ts:127-130` emits **`"Expected at least 2 arguments, found 3"`** instead of missing `done`!
       - Fix: when an unfilled required parameter stands *after* a default or rest parameter (so positional arguments alone cannot reach it without filling/skipping), `filled` must report `{ kind: 'missing', name: slot.name }` rather than `arityOf(slots)`, and `positionalCounts` must reflect actual positional reachability.
    2. **`src/compiler/checker/constructs/declarations/functions/clashes.ts:128-178,248-257` (`shapeOf`, `slotPairs`, `clash`) — false clashes / wrong slot alignment:**
       - `const fixed = slots.filter((slot) => slot.rest === undefined)` strips `...parts` out of the middle of `fn log(level: String, ...parts: Array<String>, done: fn())` and collapses `fixed` to `[level, done]`. `slotPairs` then pairs position 1 with **`done` (`fn()`)** instead of **`parts` (`String`)**!
       - For `fn retry(times: Int = 3, backoff: Duration = 1s, attempt: fn())`, `minimum = 1` makes `clash` test a 1-arg positional call `(Int)` against `fn retry(x: Int)`, even though `retry(1)` does not bind `attempt`!
       - Fix: `shapeOf` must record fixed parameters **before** the rest (and any trailing required callback after rest/defaults separately), never sliding a post-rest parameter into the rest's position, and test trailing/named-callback calls (`f(args) { … }`) for clashes between two overloads whose trailing callbacks can tie (e.g., `fn f(x: Int = 0, cb: fn())` vs `fn f(cb: fn())`!).
    3. **`src/compiler/checker/resolution/choosing/named-functions.ts:284-292` & `src/compiler/lowering/functions/frame-variables.ts:79-109,143-152` — pack rest before callback breaks function-value parameter order and default prologues:**
       - `valueTypeOf` (`named-functions.ts:284-292`) always moves `pack` to the end of `FunctionType`, so `fn f<...Args>(...args: Args, cb: fn())` would silently reorder parameters to `fn(fn(), ...Args)` when named as a value!
       - `declareFrame` (`frame-variables.ts:79-109`) leaves `arguments_[packPos] = undefined` until after `enterParameters` (`line 143`), leaving a hole in `values.slice(0, position)` for any later defaulted parameter!
       - Fix: in `signatures.ts` (`checkRest`), explicitly allow ONLY an **array** rest (`!isPack(declared)`) to precede a function-typed last parameter; packs must remain last.
    4. **`src/compiler/checker/constructs/declarations/functions/signatures.ts:66-95,112,251` & `parameters.ts:59-60`:**
       - `signatures.ts:81-86,112`: only the **last** function-typed parameter may lack a default after a default (`fn f(a: Int = 1, b: Int, cb: fn())` must STILL reject `b`!), and only an array rest in the **second-to-last** position before a function-typed last parameter is valid (not `fn f(...xs: Array<Int>, y: Int, cb: fn())`).
       - `parameters.ts:59-60` (`defaultsBody`): hard-codes `rest: undefined` (check if a default after an array rest, e.g., `cb: fn() = ...` referencing `parts`, needs `rest` preserved — note `signatures.ts:92` passes `node, type`, so `defaultsBody` only needs the real `rest` if a default follows a rest).
    5. **`src/compiler/checker/constructs/patterns/walk/kinds/variant-calls.ts:203,355`:**
       - `takesArgumentsInOrder` (`field-defaults.ts:136`) returns `true` for variant constructors too, so relaxing `signatures.ts` without guarding `!isFieldsFunction(declaration)` allows `enum E { Case(x: Int = 1, cb: fn()) }`, breaking `variant-calls.ts:355` (`index >= fixedGiven && !slot.hasDefault && slot.rest === undefined`). Guard `!isFieldsFunction(declaration)` in `signatures.ts` so the relaxation applies to functions only.
    6. **`src/editor/language-service/signatures/call-at.ts:120-126` (`writtenParameter`):**
       - Assumes a rest parameter is always `parameters.at(-1)`. On an unresolved call `log("info", "a", "b", ‸) { flush() }` for `fn log(level: String, ...parts: Array<String>, done: fn())`, `writtenParameter` highlights `done: fn()` at argument 2 (`"b"`) and `undefined` at argument 3 instead of `...parts`!
       - Fix: find `restIndex = parameters.findIndex(p => p.kind === 'Parameter' && p.isRest)`; if `restIndex !== -1 && position >= restIndex`, return `restIndex`.
    7. **`src/compiler/checker/constructs/declarations/functions/clashes.ts` + `binding.ts` interaction for `fn retry(times: Int = 3, backoff: Duration = 1s, attempt: fn())` named as a value (`const f = retry` / `const f: fn(fn()) = retry`):**
       - Verify and state in `design.md` §3 that `bindValue` (`binding.ts:116-129`) remains strictly positional (so `const f = retry` has type `fn(Int, Duration, fn())`, and `const g: fn(fn()) = retry` does not skip leading defaults).
- **Recommended fix:** Add a dedicated subsection in `design.md` §3 covering every one of the 7 sites above (`signatures.ts`, `parameters.ts`, `binding.ts`, `clashes.ts`, `named-functions.ts` / pack refusal, `variant-calls.ts` guard, and `call-at.ts` `writtenParameter`).

---

### 4. [HIGH] Removing `isDeferred` ("a trailing lambda is a named argument") breaks overloads with different parameter names, function values, positional overflow `f(1, 2) { go() }`, `written-expectations.ts:58`, and short-form 5641 missing-comma hints

- **Evidence:**
  - `docs/work/done/trailing-lambdas/design.md` §1 & §3:
    > §1: "`isDeferred` goes: a trailing lambda is a named argument."
    > §3: "**Binding:** no rule of its own. A candidate whose last parameter isn't function-typed (`unfolded(type)`; an optional function or a bare type parameter isn't) takes no trailing lambda (5641 reworded); otherwise the lambda is that parameter's named argument, so existing matching reports `retry(…, attempt: f) { … }` as given twice and a missing parameter as missing. ... `valueParameterTypes` types a function value's trailing lambda by its last parameter, after the same check."
  - Code verified:
    - `src/compiler/checker/resolution/choosing/binding.ts:45-49,90-110,138-191`
    - `src/compiler/checker/constructs/closures/value-calls.ts:62-82,168-190`
    - `src/compiler/checker/resolution/calls/resolve/explanations.ts:134-135,176-179`
    - `src/compiler/checker/resolution/calls/resolve/written-expectations.ts:55-61`
    - `src/compiler/checker/constructs/expressions/calls.ts:111`
- **Problems:**
  1. **`isTrailing` (renamed from `isDeferred`) is still required on `BoundArgument` / `CallArgument`.** Overloaded candidates have different last-parameter names (`fn run(x: Int, onDone: fn())` vs `fn run(x: String, callback: fn())`), and function values have **no parameter names** (`name: undefined`, `value-calls.ts:178`, and `value-calls.ts:168-176` rejects any `name !== undefined` with `valueCallArgument`!). Only `bindArguments` itself can see each candidate's `slots.at(-1)`, reject a non-function-typed (or rest!) last slot with `{ kind: 'takesNoCall' }`, and bind the trailing argument to 
  2. **Positional overflow on a trailing-lambda call (`fn f(x: Int, cb: fn())` called as `f(1, 2) { go() }`):** If `bindByPosition` runs across all `slots` (`fixed = 2`), positional `2` binds `cb` and then the trailing lambda fails with `{ kind: 'twice', name: 'cb' }` (`"Argument 'cb' was already passed"`) instead of an arity/too-many-positional-arguments error (and on a function value `f: fn(Int, fn())`, `slot.name` is `undefined`, so `{ kind: 'twice', name: undefined }` breaks `BindingFailure`'s `name: string`!). When `isTrailing` is present and there is no preceding rest parameter, `bindByP
  3. **`valueParameterTypes` (`value-calls.ts:62-82` + `calls.ts:111`):** `calls.ts:111` passes `node.arguments` (omitting `node.trailing`). Updating it to pass `writtenArgumentsOf(node)` MUST also check: when `node.trailing !== undefined`, `callee.pack === undefined` AND `unfolded(parameters.at(-1)?.type).kind === 'function'` — otherwise `f(1) { 2 }` on `f: fn(Int, Int)` types the lambda against `Int`, records `errorType`, and suppresses 5641 `takesNoCall` at `value-calls.ts:165`!
  4. **`written-expectations.ts:58`:** Currently skips `isDeferred === true` (`const expects = isDeferred !== true && expected !== undefined`). With trailing lambdas, that skip must be removed so incomplete calls with a trailing lambda still record the trailing lambda's expected type (for completion of `it` / members inside the block).
  5. **Short-form missing comma on a function taking no trailing lambda (`[a b(c)]` where `fn a(x: Int)`):** Proposal §4 line 123 says "`[a b(c)]` reads as a deferred call; where `a` takes no lambda, the error points at the comma likely missing after it." `design.md` §3 only mentions 5642 for non-function callees (`notFunction`). Augment `takesNoCall` (5641) when `node.trailing?.blockMark === 'short'` so `[a b(c)]` suggests the missing comma there too.
- **Recommended fix:** Rename `isDeferred` → `isTrailing` (`clean-dev:e`), bind trailing in `bindArguments` (explicitly checking `last.rest === undefined && last.type !== undefined && unfolded(last.type).kind === 'function'`, capping positional count at `slots.length - 1` when no rest precedes), fix `valueParameterTypes`, drop the `isDeferred` skip in `written-expectations.ts:58`, and add the short-form missing-comma wording on 5641.

---

### 5. [HIGH] Parser & formatter contracts contain a direct `canTakeTrailing` contradiction (`f()() { … }`), omit `infixParselets`/`grammar-words.ts`/`lineStartRole` couplings, break static/indexed/optional short-form callees, and miss compound condition heads

- **Evidence:**
  - `docs/work/done/trailing-lambdas/design.md` §2 & §4:
    > §2: "a `{` on its line (`onOperandLine`, never `atPostfix`) after a `canTakeTrailing` left: an `Identifier` or `MemberAccess` (optional or not, any target) whose name is camelCase, a `TypeApplication` of one, or any `Call`. ... A `{` after a call that already has a trailing lambda calls its result."
    > §2: "**Declared form:** an infix `fn` (with its modifiers, `async fn`, `live fn`) after a `canTakeTrailing` left on its line parses `parseLambda` as the trailing lambda, at postfix level"
    > §2: "**Short form:** after a `canTakeTrailing` left, a camelCase name or path followed on its line by `(`, `{`, `fn` or type arguments starts the operand; nothing else does"
    > §2: "**Heads** (`if`, `elif`, `while`, `for`, `match`) pass their condition to the `:` check; a missing `:` after a condition ending in a trailing lambda gets the targeted message."
    > §4: "`()` is dropped only where the call isn't optional, has no arguments, and its callee is a `canTakeTrailing` head (never `f?.()`, `f()()`, `arr[0]()` or a PascalCase callee)."
  - Code verified:
    - `src/compiler/parser/grammar/expressions/expression.ts:149-167,203-213,264-283` (`infixParselets satisfies StartParselets<InfixWord, InfixParselet>`, `lineStartRole`)
    - `src/compiler/syntax/tokens/grammar-words.ts:122-125` (`infixWords`)
    - `src/compiler/parser/grammar/expressions/branches.ts:45-65` (`parseMatch` calls `parser.expect(':')` directly, not `parseHeaderBody`)
    - `src/compiler/parser/grammar/expressions/deferred-calls.test.ts:39` (`spawn Job{a}.run()`)
    - `docs/proposals/done/20-trailing-lambdas.md:104-108` (`repo?.save(x)`, indexes in receiver `items[0].save(x)`)
- **Problems:**
  1. **Direct contradiction between §2 and §4 on `f()() { … }`:** §2 defines `canTakeTrailing` to include **`or any Call`**. In `f()() { … }`, the outer call's `callee` IS `f()` (a `Call`), so `canTakeTrailing(node.callee)` is **true**! Dropping `()` rewrites `f()() { … }` into `f() { … }`, silently changing `(f())({ … })` into `f({ … })`! Split into:
     - `isCamelHead(expr)`: camelCase `Identifier`, `MemberAccess` (any target, optional or not) with camelCase `member`, or `TypeApplication` of one.
     - `canTakeTrailing(left)`: `isCamelHead(left) || left.kind === 'Call'` (attaching to `left` if `left.trailing === undefined`, else creating a new `Call` with `callee: left` for all three trailing forms).
     - Formatter drops `()` iff `!node.isOptional && node.arguments.length === 0 && (isCamelHead(node.callee) || (node.callee.kind === 'Call' && node.callee.trailing !== undefined))` (so `(g { a })() { b }` → `g { a } { b }`, while `f()() { b }`, `f?.() { b }`, `arr[0]() { b }`, `Handler() { b }` keep `()`).
  2. **`infixParselets` type constraint (`StartParselets<InfixWord, InfixParselet>`) and `lineStartRole`:** Adding `fn` / `async` to `infixParselets` fails typecheck unless added to `infixWords` (`grammar-words.ts:123`), which would make editor completion offer `fn`/`async` after *every* expression (`1 + 2 ‸`)! Furthermore, `live` and `ista` are `identifier` tokens (`expression.ts:113-114`), sharing the `identifier` slot with short form. Dispatching trailing `fn` (checking `onOperandLine` + `fn` or `headAhead(parser)?.keyword === 'fn'`) inside `extend()` — right beside `parseTypeApplication` (
  3. **Short-form lookahead breaks static calls, optional/indexed receivers, and `<` comparisons:** Checking only "a camelCase name or path followed on its line by `(`, `{`, `fn` or type arguments" rejects:
     - **Static method calls** (`retry Repo.load(id)`, `spawn Worker.start(req)` — first segment is PascalCase, last segment is camelCase!),
     - **Optional/arrow/indexed/struct receivers** allowed by Proposal §4 lines 104–108 (`retry repo?.save(x)`, `retry items[0].save(x)`, `spawn handle->run()`, `spawn Job{a}.run()` from `deferred-calls.test.ts:39`),
     - **And mis-triggers on `[a b < c]`** unless `<` checks real type arguments (`tryTypeArguments` / `endsTypeArguments`), not a bare `<` token!
     - Fix: define the short-form trigger via `parser.speculate` parsing a non-call postfix chain (identifiers, `.`/`?.`/`->`/`?->` members, `[…]` indexes, PascalCase struct literals) ending in `(`, `{`, `fn`, or valid `<…>` followed by `(`, `{`, `fn` on the same line, with the final called segment camelCase (or static `Type.method`).
  4. **Compound condition heads and `parseMatch`:** Checking `condition.kind === 'Call' && condition.trailing !== undefined` misses `if not ready { go() }` (`Unary`), `if a and ready { go() }` (`Binary`), `if await ready { go() }` (`Await`), and `if x == f { go() }` (`Binary`). Walk the rightmost expression (`rightmostOf(expr)` through `Unary`/`Binary`/`Await`/`Is`/`Range`) to check if the condition ends in a trailing lambda, and wire `parseMatch` (`branches.ts:62`, which calls `parser.expect(':')` directly) as well as `parseHeaderBody`.

---

### 6. [LOW] Minor hygiene and doc leftovers

- **400-line files if edited for `it`:** `src/compiler/checker/rules/flow/build/flow-builder.ts` (424 lines) and `src/compiler/checker/resolution/calls/places.ts` (467 lines) already exceed 400 lines. Include them in `plan.md` commit 1's structural splits if New Finding 2 edits them.
- **Stale behaviour-table cell:** `docs/proposals/done/20-trailing-lambdas.md:180` (`retry:` then an indented block) still says "Today: a label" — `src/compiler/parser/grammar/statements/loops.ts:44-48` already emits error 2130 (`misplacedLabel`).

---

## Root Causes / Design-Level Concerns

1. **Forcing a checker-resolved construct into `desugaring/coreOf` (`clean-dev:step-back`, `clean-dev:no-double-standards`).**
   `CheckedBody.coreOf` is a **pre-check** AST rewrite mechanism (`Desugarings.check` builds the core before checking and checks the core instead of the written node). Trying to reuse it **post-check** for `Call.trailing` collides with `isSugar`, `throughCore`, `ConstraintScope` postponement, and `flow.sweep.test.ts` — when flow and lowering ALREADY consume `writtenArgumentsOf`, `ResolvedCall.binding`, `CheckedFunction.parameters`, and `awaits(node.qualifiers)` with zero desugaring needed.

2. **Splitting name resolution between `Bindings` and `CheckedBody` without aligning every `bindings.entityOf` reader (`clean-dev:single-source-of-truth`).**
   Keeping `it` declared in the binder's scope while letting the checker resolve `it` outward creates two conflicting answers to "what does this `Identifier` refer to?" — breaking `LocalBinder.#free` linking, `FlowBuilder`, `places.ts`, `assignments.ts`, `disposal.ts`, and `lookup/denotations`. Never define `it` in the binder's scope; let the binder own the outer lookup + implicit `Parameter` side-table (`ownCallOf` pattern), and let a per-pass `CheckedBody` fact override `entityOf` for uses bound to implicit `it`, consumed through one helper everywhere downstream.

3. **Under-scoping the ripple of relaxing a language-wide invariant (§6.1 parameter ordering) (`clean-dev:b.3`, `clean-dev:stable-dependencies`).**
   "Defaults trail and rest is last" was an invariant relied on by `signatures.ts`, `parameters.ts`, `binding.ts` (`positionalCounts`/`filled`), `clashes.ts` (`shapeOf`/`slotPairs`), `named-functions.ts` (`valueTypeOf`), `frame-variables.ts` (`declareFrame`), `variant-calls.ts`, and `editor/signatures/call-at.ts` (`writtenParameter`). Changing §6.1 without sweeping every caller of `hasDefault` and `rest` left silent failures across diagnostics, overload clash detection, packs, and signature help.

---

## Verdict: **Reject**

Before forking worktrees, revise `design.md`, `plan.md`, `architecture.md`, and the one stale line in `20-trailing-lambdas.md` to fix Findings 1–6:

1. **Drop `CheckedBody.coreOf` desugaring for trailing lambdas** (`design.md` §1, `architecture.md:408`); delete `checker/desugaring/deferred-calls.ts` outright, keep trailing lambdas in the "Resolved in the checker" tier, and update `rules/testing.ts:91` to use `writtenArgumentsOf`.
2. **Fix the `it` contract** (`design.md` §1 & §3): `Lambda.parameters = []` for block lambdas; binder side-table `implicitParameterOf(module, lambda)` (`ownCallOf` pattern) with NO `scope.define('it', ...)` so outer names link normally (suppressing `unresolvedName` on `it` inside blocks); per-pass `CheckedBody` entity override read by `FlowBuilder`, `places.ts`, `assignments.ts`, `disposal.ts`, and `lookup/denotations/named.ts`; state the rule for inner `let it = …` inside a block.
3. **Complete the §6.1 relaxation sweep** (`design.md` §3 & §4): update `binding.ts` (`positionalCounts` / `filled` returning `missing` past defaults/rest), `clashes.ts` (`shapeOf` / `slotPairs` / trailing-callback clash checks), `signatures.ts` (array rest only — packs stay last; `!isFieldsFunction` so variant constructors stay unchanged; non-last params after defaults still rejected), `parameters.ts`, `call-at.ts` (`writtenParameter`), and state `bindValue`'s positional rule for `const f = retry`.
4. **Keep `isTrailing`** (`design.md` §1, §3, §4): rename `isDeferred` → `isTrailing`, cap positional args at `slots.length - 1` when no rest precedes (avoiding false `twice` on `f(1, 2) { go() }`), fix `valueParameterTypes` on `writtenArgumentsOf`/packs/`takesNoCall`, remove `written-expectations.ts:58`'s `isDeferred` skip, and add the short-form missing-comma hint on 5641.
5. **Fix the parser & formatter contracts** (`design.md` §2 & §4): split `isCamelHead` vs `canTakeTrailing` so formatter preserves `()` on `f()() { … }`, dispatch infix `fn` + modifiers in `extend()` (keeping `infixWords` clean and `lineStartRole` intact), use speculative lookahead for short-form callees supporting `Repo.load(id)`, `items[0].save(x)`, `repo?.save(x)`, `Job{a}.run()` while rejecting `[a b < c]`, and walk the rightmost expression for head `:` diagnostics (including `parseMatch`).
6. **Plan/doc hygiene:** add `flow-builder.ts` and `places.ts` to `plan.md` commit 1 if touched, and update `20-trailing-lambdas.md:180` ("Today: 2130 misplaced label").
