---
description: raw plan review of proposal 20 by an Antigravity reviewer (2026-11-24), verdict reject, findings folded into design.md and plan.md — read for the evidence behind the design's seam rules
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-24
last_updated: 2026-11-24
tags: [proposal-20, research-raw, plan-review]
probed_commit: a233f1502
---

# Plan Review: Trailing Lambdas (Proposal 20)

Reviewed `docs/work/done/trailing-lambdas/plan.md`, `design.md`, `research.md`, `research-raw/{parser,checker,migration}.md`, `decisions.md`, and `docs/proposals/done/20-trailing-lambdas.md` against the codebase at `HEAD` (`AGENTS.md`, `docs/arch/architecture.md`, `docs/reuse/*.md`, and `clean-dev`).

---

## Findings (ranked most severe first)

### 1. [CRITICAL] Unconditional binder-declared `it` breaks nested trailing lambdas (`xs.each { retry save(it) }`), splits entity identity across phases, and corrupts editor features

- **Evidence:**
  - `docs/work/done/trailing-lambdas/design.md` §3:
    > "**`it`**: the binder declares an implicit `it` in each block lambda; a use where an outer `it` is reachable (scope chain, then the linker's module, imports and prelude) is an error at the use. The checker reports a use of `it` when the arity isn't one."
    > "**Arity**: ... Its parameters are synthesized `Parameter` nodes (`it`, or anonymous), so closures lower with the right arity."
  - `docs/proposals/done/20-trailing-lambdas.md` §2:
    > "`it` is the parameter when the function type it is expected as takes exactly one ... With none or several, `it` isn't bound, and a use says how many the callee passes and suggests `fn(…)`."
    > "`it` hides nothing. A use of `it` where a name `it` is reachable from outside (a local, a parameter, an enclosing trailing lambda's `it`, ...) is a compile error at the use"
  - Code verified:
    - `src/compiler/checker/constructs/statements/variables.ts:99-115,137-139` (`VariableScope` keys declared types by `Identifier` object identity)
    - `src/compiler/checker/rules/flow/build/parts.ts:44` (`builder.entityOf(node.name)` keys by `Identifier` object identity in `bindings.entityOf`)
    - `src/compiler/lowering/functions/frame-variables.ts:195-203` (`declareVariable` keys registers by `parameter.node.name` object identity)
    - `src/compiler/syntax/expressions/index.ts:201-205` (`ParameterBinding` requires either `name: Identifier` or `pattern: Pattern` — an anonymous `Parameter` with neither does not satisfy the type)
    - `src/compiler/binder/link/index.ts:189-211` (`visibleAt`) → `src/editor/language-service/completion/visible.ts:17`
    - `src/editor/language-service/navigation/rename.ts:97-120` (only refuses `self`, not synthetic `it`)
- **Problems:**
  1. **Idiomatic nested 0-arg trailing lambdas break (and expose a spec/UX ambiguity — `clean-dev:b.1`, `clean-dev:b.2`).** Because `retry save(it)`, `retry { save(it) }`, and `hold onExit { log(it) }` are all block lambdas, declaring an implicit `it` in *every* block lambda makes `xs.each { retry save(it) }` and `test("parses", setup) { retry { check(it.parse()) } }` resolve `it` to the inner `retry`'s implicit `it`, firing **both** a binder hiding error (outer `it` from `xs.each`/`test`) **and** a checker arity error (`retry` takes 0 params). The same double-error happens for `let it = 5; retry { log(it) }`. Before coding, the human must confirm whether a 0-arg (or multi-arg) block lambda inside a scope with `it` (a) binds `it` to the outer `it` (so `xs.each { retry save(it) }` works — matching Proposal §2's "With none or several, `it` isn't bound"), or (b) rejects `it` as an arity error without also emitting a duplicate hiding error.
  2. **Broken `Identifier` identity between binder and checker.** If the binder creates one synthetic `Identifier` for `it`'s `VariableEntity` and `lambdas.ts` synthesizes a second `Parameter` node with a different `Identifier`, `variables.typeOf(entity)` returns `errorType`, `FlowBuilder.bindParameters` fails to match `builder.entityOf(node.name)` and leaves `it` unbound/global, and `frame-variables.ts` declares the register under the wrong `Identifier` key.
  3. **Invalid `Parameter` shape for anonymous slots.** `ParameterBinding` forbids `{ name: undefined, pattern: undefined }`. Synthesizing `{ name: undefined, pattern: WildcardPattern }` satisfies `Parameter`, declares 0 targets, and passes through `bindParameters` and `frame-variables.ts` cleanly.
  4. **Editor breakage.** Putting implicit `it` into every block lambda's binder scope makes `visibleAt` offer `it` in completion inside 0-arg (`retry { ‸ }`) and 2-arg (`xs.reduce(0) { ‸ }`) blocks, lets Rename (`rename.ts`) try to edit a synthetic zero-width span, and sends Go-to-Definition to a synthetic span.
- **Recommended fix:**
  1. **Clarify with the human first** whether `xs.each { retry save(it) }` and `let it = 5; retry { log(it) }` should capture the outer `it` or error.
  2. Have **one owner** for `it`'s `Parameter` and `VariableEntity` (modeled on `ownCallOf(module, node)` in `src/compiler/binder/bindings.ts` / `entities.ts:281-290` — `clean-dev:single-source-of-truth`), so binder, checker, flow, and lowering share the exact same `Parameter` and `Identifier` node. If outer `it` is allowed in 0/N-arg blocks, resolve `it` in the checker (or record outer lookup alongside the implicit entity in the binder) rather than unconditionally shadowing in the binder.
  3. Explicitly handle implicit `it` in `rename.ts` (refuse renaming implicit `it`), `navigation/declarations.ts`, and completion (`visibleNames` / expected callback arity).
  4. Use `pattern: WildcardPattern` (with `name: undefined`) for synthesized ignored parameters.

---

### 2. [CRITICAL] Deciding block-lambda asyncness "where its scope is built" breaks overload filtering, return typing, lifetimes, and lowering — and misses `await select:`

- **Evidence:**
  - `docs/work/done/trailing-lambdas/design.md` §3:
    > "**Async**: a block lambda is async when its own body awaits, decided once where its scope is built; its kind still comes from the expected type."
  - Compare `docs/work/done/trailing-lambdas/research-raw/checker.md` §5 (which got this right, and `design.md` regressed from it):
    > "A block must be marked async when its body contains `await`; doing it at node construction (parser or desugaring) lets `lambdaAccepts`, `bodyResultGiven` and lowering follow unchanged."
  - Code verified — **all** downstream phases read `awaits(node.qualifiers)` / `qualifiers.async` directly off the `Lambda` node:
    - `src/compiler/checker/constructs/closures/lambdas.ts:117` (`lambdaAccepts` filters overloads *before* checking the lambda or building `FunctionScope`)
    - `src/compiler/checker/constructs/closures/lambdas.ts:250` (`bodyResultGiven` runs *before* `checkNested` builds `FunctionScope`; false-sync breaks `guided` futures and sets `orFuture`)
    - `src/compiler/checker/constructs/closures/lambdas.ts:347` (`unkindedFuture` check runs before `FunctionScope`)
    - `src/compiler/checker/constructs/closures/nested-types.ts:82,108` (`headResult(..., node.qualifiers, ...)` wraps return type in `Future<T>` only if `awaits(node.qualifiers)` is true; `nestedValueKind` uses it too)
    - `src/compiler/checker/rules/lifetimes/analysis/index.ts:260-265` (`isAsyncSite` checks `(site as Lambda).qualifiers.async !== undefined`)
    - **`src/compiler/lowering/functions/frames.ts:186`**: `mode: codeModeOf(awaits(node.qualifiers), type.mark)` — lowering emits a `simple` (non-suspendable) frame if `node.qualifiers.async` is unset!
    - `src/compiler/lowering/synthesized/boundary/starts.ts:127` (`awaits(constant.form.lambda.qualifiers)`)
    - `src/compiler/syntax/expressions/index.ts:350-354`: "`await select` is one node, never an Await" (`Select { awaits: true }`).
- **Recommended fix:**
  - Follow `AGENTS.md` ("Normalize at construction, in one place") and `docs/reuse/syntax-and-trees.md:29` ("whether a head is async (read it nowhere else) → `awaits`"): set `qualifiers: { ...unqualified, async: 'async' }` **once at parser construction** of a block lambda whenever a walk via `bodyChildrenOf` (which stops at `nestsFunction`, so nested lambdas' waits are excluded) encounters `node.kind === 'Await'` or `node.kind === 'Select' && node.awaits`. The formatter prints block lambdas by their block-form marker, never `modifiersText(node.qualifiers)`, so no `async` keyword is printed.

---

### 3. [CRITICAL] Parser design breaks chained/arbitrary method receivers (`xs.map { … }.filter { … }`), leaves `[a b]` vs `retry x` contradictory, and omits `hold onExit { … }` and several parser couplings

- **Evidence:**
  - `docs/work/done/trailing-lambdas/design.md` §2:
    > "`{` after a camelCase path, its type arguments, or a call, on its line: a trailing block; after a PascalCase one, a struct literal. One postfix parselet decides by `casedAsType` on the last segment."
    > "An infix `fn` after a call head on its line parses a lambda (`parseLambda`) as the trailing lambda; it must declare at least one parameter."
    > "The short form's operand is one call: a path callee, receiver and arguments with no call, `await` or `?` (lambda literals excepted), or a nested short form. Anything else is a parser error suggesting braces; `[a b]` no longer starts a short form, so it is a plain missing comma."
  - `docs/proposals/done/20-trailing-lambdas.md` lines 24, 158, 159:
    > `hold onExit { if not shipped: release(item) }`
    > `hold start { await a() ⏎ await b() }`
  - Code verified:
    - `src/compiler/syntax/expressions/readings.ts:33-41`: `qualifiedPath` only accepts `Identifier` and non-optional `MemberAccess` chains rooted in an `Identifier`.
    - `src/compiler/parser/grammar/expressions/postfix.ts:83-108` (`appliedName` eagerly consumes `{` as `StructLiteral`), `postfix.ts:146-162` (`endsTypeArguments`), `postfix.ts:327-335` (`structLiteralParselet`).
    - `src/compiler/parser/grammar/expressions/expression.ts:228-242` (`canFollowRegex`).
    - `src/compiler/parser/layout/item-breaks.ts:105-117` (`atPostfix` vs `onOperandLine`).
    - `src/compiler/parser/layout/annotations.ts:37-43` (calls `parser.typeApplication` then `continueExpression(applied, 'postfix')`).
- **Problems:**
  1. **Chained/arbitrary receivers fail to parse.** Because `qualifiedPath` rejects any `MemberAccess` whose `target` isn't a plain path (and rejects `isOptional: true`), restricting `{`, `fn`, and short form to a "camelCase path" breaks `xs.map { it * 2 }.filter { it > 0 }`, `getUsers().map { it.name }`, `[1, 2, 3].map { it * 2 }`, `matrix[0].map { it * 2 }`, `opt?.map { it * 2 }`, `handle->items.map { it * 2 }`, and `[1, 2].reduce(0) fn(a, b): a + b`. Struct literals require `qualifiedPath(left)` + `casedAsType(last)`; trailing lambdas must allow *any* `Identifier` (camelCase), *any* `MemberAccess` with camelCase `member` (regardless of `target` or `isOptional`), *any* `TypeApplication` ending in camelCase, or *any* `Call` with `trailing === undefined`.
  2. **Double trailing lambda (`g { a } { b }`, `g { a } fn(x): x`) is unhandled.** Since `g { a }` produces a `Call`, attaching `{` or `fn` to any `Call` without checking `left.trailing === undefined` either overwrites `trailing` or silently parses a second call on the return value.
  3. **`[a b]` vs "Anything else is a parser error suggesting braces" is contradictory without a trigger rule.** At the token level, `[a b]` and `retry x` are both `<identifier> <identifier>` on one line. Today `deferredCallParselet` triggers on any `identifier`, which is why `[a b]` parses as `DeferredCall`. `design.md` §2 specifies no lookahead/speculation rule to distinguish `[a b]` (must decline → plain missing comma) from `retry x` / `xs.filter it > 0` (must error suggesting braces?) vs `retry f(g())` (call shape, invalid interior → error suggesting braces).
  4. **Short-form operand rule omits `hold onExit { … }` and `hold start { await a() ⏎ await b() }`.** Both are required by Proposal lines 24, 158, 159. Here the short form's operand is a `Call` whose own argument is a `Call.trailing` block lambda (which contains calls and `await`s!). Also, "a path callee, receiver and arguments" is ambiguous on `items[0].save(x)` (allowed by Proposal §4 line 97), `repo?.save(x)` (Proposal §4 line 96), `f<Int>(x)`, and `spawn Job{a}.run()` (`deferred-calls.test.ts:39`).
  5. **Missing parser couplings:**
     - `appliedName` (`postfix.ts:99`) currently swallows `{` as `StructLiteral` before returning to `extend`, which breaks `g<Int> { … }` unless `{` is moved to the unified `{` parselet (keeping `@Tag<Int>{ x: 1 }` working via `annotations.ts:39` `continueExpression(..., 'postfix')` when the `{` parselet handles `TypeApplication`).
     - `endsTypeArguments` (`postfix.ts:147`) doesn't accept `fn` (so `f<Int> fn(x): x` misparses as `(f < Int) > (fn(x): x)`).
     - `canFollowRegex` (`expression.ts:238-240`) must exclude the infix `fn` parselet alongside `deferredCallParselet` and `structLiteralParselet`.
     - `atPostfix` (`item-breaks.ts:105`) allows a newline inside `(...)` and `${...}` because `startsLineInList()` is false there; all three trailing forms must use `onOperandLine` (`!token.firstOnLine`).
     - Infix `fn` has no stated precedence level and doesn't address modifiers (`xs.reduce(0) async fn(acc, x): await combine(acc, x)` via `headAhead(parser)?.keyword === 'fn'`).
- **Recommended fix:** Specify all of the above explicitly in `design.md` §2: the exact `canTakeTrailing(left)` predicate (separate from `qualifiedPath` for struct literals), `left.trailing === undefined`, the exact short-form trigger/lookahead rule reconciling `[a b]` vs `retry x` vs `retry f(g())`, walking receiver + `arguments` via `bodyChildrenOf` (stopping at `nestsFunction`, automatically exempting lambda literals and `Call.trailing`, and catching `Call`, `Await`, `Select{awaits: true}`, `Propagate` inside templates/comprehensions too), infix `fn` precedence (`postfix`) and whether `async`/`live`/`ista` modifiers work on trailing `fn`, plus `appliedName`, `endsTypeArguments`, `canFollowRegex`, and `onOperandLine`.

---

### 4. [CRITICAL] Moving error 5642 (`missingComma`) to the parser is impossible for `[a b(c)]`

- **Evidence:**
  - `docs/work/done/trailing-lambdas/design.md` §1 & §2:
    > "`DeferredCall` goes. ... How it was spelled is kept only for the formatter. ... `checker/desugaring/deferred-calls.ts` and its hoisting helpers are deleted, with no desugaring left for trailing lambdas."
    > "5640 and 5642 leave the checker for the parser's catalog."
  - `docs/proposals/done/20-trailing-lambdas.md` §4:
    > "**A missing comma.** `[a b(c)]` reads as a deferred call; where `a` takes no lambda, the error points at the comma likely missing after it."
  - Code verified:
    - `src/compiler/checker/diagnostics/concurrency.ts:32-36`: 5642 `missingComma` (`'${taker}' is no function, so it takes no call to run later: is a ',' missing after it (§6.5)?`)
    - `src/compiler/checker/desugaring/deferred-calls.ts:92-100`: `deferredCalls.wording` rewrites `notFunction` on the taker into 5642.
    - `test/corpus/deferred-calls/invalid-deferred.ista:45-46`: `const a = 1; _ = [a twice(1)] # error: 5642 at 46:9`.
- **Problem:** `[a b(c)]` is syntactically a valid short-form call (`a` followed by `b(c)`). The parser does not know whether `a` is a variable (`const a = 1`), a function taking no lambda (`fn a(x: Int)`), or `retry`. Only the checker can emit 5642 when `a` is not a function (or augment 5641 when `a` takes no lambda). Deleting `DeferredCall` and moving 5642 out of the checker silently regresses `[a twice(1)]` to a plain `notFunction` error (`Int` is not a function). And contrary to `design.md` §1, the trailing lambda's spelling (`'short'` vs `'block'`/`'declared'`) **is** needed by the checker for this diagnostic.
- **Recommended fix:** Keep 5642 in the checker catalog (only 5640 moves to the parser). Keep a discriminant on `Lambda` (or `Call.trailing`) identifying the short form, and emit 5642 in `checkValueCall` (`src/compiler/checker/constructs/closures/value-calls.ts:158-162`, when `calleeType.kind !== 'function'` and the call has a short-form trailing lambda) and add the missing-comma hint on `takesNoCall` (5641) when short-form.

---

### 5. [CRITICAL — Process / Plan] Phase 2 cannot pass `npm run verify` before Phase 1 merges

- **Evidence:**
  - `docs/work/done/trailing-lambdas/plan.md`:
    > "Two phases in parallel worktrees, then a merge review."
    > "Phase 1 — spec text ... Merges after phase 2, rebased onto it, since spec examples are compiled by tests."
    > "Phase 2 — trailing lambdas ... The tech-lead runs `npm run verify` before merge."
  - Code verified:
    - `test/corpus/spec-examples.ts:44-50,143-145`: loads all `docs/spec/**/*.md` and `docs/guide.md` at test load time.
    - `src/compiler/parser/parse.test.ts:47-57`: parses every module and `statements` example in `docs/spec/` and `docs/guide.md`, asserting zero unexpected parser diagnostics.
    - `src/compiler/checker/check.test.ts:288-378`: checks every module example (`20.1 Purchase approval` must check clean; `uncheckedExamples` asserts exact diagnostic code sets via `toEqual`).
    - Concrete spec/guide files that **immediately fail `npm run verify`** under Phase 2's parser/stdlib changes:
      1. `docs/spec/06-functions/05-deferred-calls.md:19` (`retry load(id).process()`) → fails `parse.test.ts:52`
      2. `docs/spec/20-examples/01-purchase-approval.md:128,148` (`hold reviewQueue(role).sendRevertible(...)`, `hold notifications(role).sendRevertible(...)`) → fails `parse.test.ts:48` and `check.test.ts:369`
      3. `docs/spec/07-variables-and-references/01-variables.md:33` (`hold reviewQueue(role).sendRevertible(request)`) → fails `parse.test.ts`
      4. `docs/spec/07-variables-and-references/03-references.md:18` (`runtime.delegate signatures(signer).receive()`) → fails `parse.test.ts` and `check.test.ts:292` (code set `[4000, 5103]`)
      5. `docs/spec/20-examples/03-broadcast-with-expiry.md:26` → fails `parse.test.ts` and `check.test.ts:308`
      6. `docs/guide.md:68` (`verdicts(req.id).receive()`) and `docs/guide.md:305` (`hold reviewQueue(role).sendRevertible(req)`) → fails `parse.test.ts` and `check.test.ts:313` (code set `[5022, 5026, 5103]`)
- **Problem:** Phase 2's pre-merge gate (`npm run verify`) is impossible to satisfy without editing the spec/guide files owned by Phase 1 — creating either a blocked merge, a broken `main`, or direct file conflicts across the two parallel worktrees.
- **Recommended fix:** Keep drafting in parallel if desired, but integrate Phase 1 onto Phase 2 (or fold the 7 broken spec/guide code examples into a shared integration step) and run `npm run verify` on the combined result before merging to `main` (atomic merge or stacked branches where `main` never sees Phase 2 without updated spec examples). Also add explicit internal commit/verification checkpoints inside Phase 2 (which touches 40+ files across 6 subsystems: structural splits → syntax/parser → binder/checker → formatter/editor → std/migration/tests).

---

### 6. [HIGH] `written-expectations.ts` punning `hasDefault: true` breaks Rule 3 completion for every incomplete call with a trailing lambda

- **Evidence:**
  - `docs/work/done/trailing-lambdas/design.md` §3 & §4:
    > "**Binding** (`binding.ts`): the trailing slot is the candidate's last parameter with no default and not a rest"
    > "**Editor**: ... written expectations include it"
  - Code verified: `src/compiler/checker/resolution/calls/resolve/written-expectations.ts:34-39`:
    ```ts
    const lenient = signature.parameters.map((slot) => ({ ...slot, hasDefault: true }));
    const callArguments = request.arguments;
    const binding = bindArguments(lenient, callArguments);
    if (!isBinding(binding)) {
      return;
    }
    ```
- **Problem:** Setting `hasDefault: true` on every slot causes Rule 3's "last parameter with no default and not a rest" to find **no** trailing slot, so `bindArguments(lenient, callArguments)` returns `{ kind: 'takesNoCall' }` for every incomplete call with a trailing lambda (`test("a") { … }`, `xs.reduce() { … }`, `f(1, ‸) { … }`), bailing out at line 38 and recording zero completion expectations.
- **Recommended fix:** Stop punning `hasDefault` to mean "lenient completion" (`AGENTS.md`: "One representation per meaning; no punning"). Give `bindArguments` an explicit `allowMissing?: boolean` (or a `bindPartialArguments` helper in `binding.ts`) so Rule 3 still reads the real `slot.hasDefault` while missing non-default arguments are allowed during incomplete-call expectation gathering.

---

### 7. [HIGH] Changing `Lambda.body` from `Expression` to statements/`Block` omits multiple `Lambda.body` consumers (including transient declarations and flow scoping)

- **Evidence:**
  - `docs/work/done/trailing-lambdas/design.md` §1:
    > "Its body is the statements, not a `BlockExpression`, so the one-line `;` rule (2012) never sees it."
  - Code verified — `Lambda.body` (`src/compiler/syntax/expressions/index.ts:213`) is currently `Expression`, and consumers assume that:
    1. `src/compiler/syntax/statements/readings.ts:86-91` (`leadsFunctionBody` / `runsAsBody`): checks `holder?.kind === 'BlockExpression' && outer?.kind === 'Lambda' && outer.body === holder`. A `Block` directly on `Lambda.body` breaks `transient let` leading a trailing block (§7.1) and `surroundings.ts:39`.
    2. `src/compiler/binder/constructs/declarations.ts:82-84`: calls `binder.walk.expression(binder, node.body, body)`.
    3. `src/compiler/checker/constructs/closures/lambdas.ts:290-296`: calls `context.part(node.body, ...)` and `unparenthesized(node.body)` (both take `Expression`).
    4. `src/compiler/checker/rules/flow/build/index.ts:119-121`: calls `builder.expression(node.body)`. Note also the semantic difference between `builder.block(block)` (wraps in `inScope`, releasing block locals before return) and `builder.functionBlock(block)`.
    5. `src/formatter/expressions/index.ts:188-189,305`: inspects `argument.body.kind === 'BlockExpression'` and calls `printer.print(node.body)`.
    6. Note that error 2012 (`blockWithoutSemicolon`) is **only** emitted in `parseBlockExpression` (`src/compiler/parser/grammar/expressions/branches.ts:137-139`), nowhere else.
- **Recommended fix:** `Lambda.body: Expression | Block` is a clean representation (and avoids wrapping in `BlockExpression`), **provided** `design.md` explicitly records the contract change and updates all 5 consumers above (`runsAsBody` handling `holder?.kind === 'Lambda' && holder.body === block`, `bindFunction` dispatching `Block` vs `Expression`, `checkLambdaAs` calling `context.block` + `blockTail`, `nestedFlow` calling `builder.block` vs `builder.expression`, and formatter).

---

### 8. [HIGH] Rule 3 binding, `value-calls.ts`, and overload arity diagnostics have concrete edge-case gaps

- **Evidence:**
  - `docs/work/done/trailing-lambdas/design.md` §3:
    > "**Binding** (`binding.ts`): the trailing slot is the candidate's last parameter with no default and not a rest; its declared type must be a function type (a bare type parameter isn't). ... Positional arguments fill only slots before it; later slots are named or defaulted. 5641 is reworded for the new rule. Methods, `op_call` and function values (`value-calls.ts`, which must count the trailing lambda) all go through it."
    > "Overload candidates left disagreeing on the callback's arity: a new diagnostic asking for `fn(…)`."
  - Code verified:
    - `src/compiler/checker/resolution/choosing/binding.ts:138-166,197-211,249-251`
    - `src/compiler/checker/resolution/calls/resolve/explanations.ts:123-151`
    - `src/compiler/checker/constructs/closures/value-calls.ts:62-82,165`
    - `src/compiler/checker/resolution/applying/applied-call.ts:211-214,273-288`
    - `src/compiler/checker/constructs/expressions/calls.ts:111-118`
- **Problems:**
  1. **Wrong arity message on `retry(5) { save(order) }` (Proposal behaviour table row 5).** Returning `arityOf(slots)` from `bindByPosition` feeds `explanations.ts:127-130`, where `request.arguments.length` is 2 (counting the trailing lambda!) and `positionalCounts(slots)` is `{ minimum: 1, maximum: 3 }`, producing `"Expected 1 argument, found 2"` instead of explaining that no ordered parameter precedes `attempt` (and `times` must be named). Needs a dedicated `BindingFailure` variant (`AGENTS.md`: "One representation per meaning; no punning").
  2. **Named collision (`retry(attempt: f) { g() }`) unspecified.** When the trailing slot was already filled by a named argument, binding must return `{ kind: 'twice', name }`, not `takesNoCall`.
  3. **Spread in parens before a trailing rest (`fn f(x: Int, cb: fn(), ...more: Int)` called as `f(1, ...xs) { go() }`).** Today `bindByPosition` routes spreads directly to `restIndex` (`binding.ts:144-155`). With a trailing lambda, spreads in parentheses must not jump past `trailingIndex` into a rest parameter declared after the callback (`f(1, more: xs) { go() }` is by name per Proposal §3).
  4. **`valueParameterTypes` (`value-calls.ts:62-82`) breaks `takesNoCall` on non-callback function values and packs.** If `f: fn(Int, Int)` is called as `f(1) { 2 }` and `valueParameterTypes` blindly includes `node.trailing`, it assigns `known[1] = Int`, causing `writtenArgument` (`call-arguments.ts:85-86`) to report a type mismatch and replace the lambda with `errorType`, which then suppresses `takesNoCall` at `value-calls.ts:165`. And for `f: fn(Int, fn(), ...Args)`, `valueParameterTypes` must check Rule 3 (last non-pack slot is function-typed, parens args ≤ `trailingIndex`) before returning `known`.
  5. **Overload arity disagreement diagnostic belongs in `applied-call.ts` (`ambiguity`), not `explanations.ts`.** `research-raw/checker.md:46` pointed to `choice.ts`/`explanations.ts`, but `choice.kind === 'several'` bypasses `explanations.ts` completely and goes to `ambiguity()` (`applied-call.ts:211-214,273-288`). `ambiguity()` must also verify that the tied candidates' trailing callback slots actually have **differing arities** so same-arity ties like `fn f(cb: fn(Int))` vs `fn f(cb: fn(String))` keep ordinary 5003 `ambiguousCall`.
  6. **Recursive function type aliases.** `design.md` should specify `unfolded(slot.type).kind === 'function'` so recursive aliases (`type Rec = fn(Rec) -> Unit`) work while optional unions (`(fn())?`) and bare type parameters are excluded.
- **Recommended fix:** Update `design.md` §3 with all six rules above.

---

### 9. [HIGH] Kotlin `{ x -> x * 2 }` suggestion collides with `arrowParselet` in the parser and crosses the binder→linker boundary

- **Evidence:**
  - `docs/work/done/trailing-lambdas/design.md` §3:
    > "Kotlin's `{ x -> … }` with `x` unresolved: the unresolved-name report suggests `fn(x): …`."
  - Code verified:
    - `src/compiler/parser/grammar/expressions/postfix.ts:250-276` (`arrowParselet` parses `x -> <member>` via `parseMember`)
    - `src/compiler/binder/link/index.ts:296` & `src/compiler/binder/naming.ts:45-60` (`unresolvedName` runs during linking, taking only `(name, isAssigned, miss)` with no AST parent context)
- **Problems:**
  1. `arrowParselet` immediately calls `parseMember`, which only accepts an identifier or integer/float. For `xs.map { x -> (x + 1) }`, `xs.map { x -> -x }`, `xs.map { x -> "hi" }`, or `xs.map { a, b -> a + b }`, the **parser** fails first with 2001 `"Expected a member name"`. Even for `xs.map { x -> x * 2 }`, it parses as `(x->x) * 2` (only the first `x` is a variable reference; the second is a member name).
  2. `unresolvedName` is called in the **linker** (`binder/link/index.ts:296`), not the checker, and has no access to the AST parent chain to know that `x` was the leading operand of `Dereference(operator: '->')` in a block lambda.
- **Recommended fix:** Either (a) have `LocalBinder` note a `FreeName` standing at the head of `x -> …` inside a block lambda so the linker's `unresolvedName` has the fact (and handle non-identifier RHS recovery in `parseMember` or a leading-statement check in block lambdas if `{ x -> -x }` / `{ x -> "hi" }` should also suggest `fn(x): …`), or (b) clarify in `design.md` the exact cases supported and how the hint travels from `LocalBinder` → `FreeName` → `Linker`.

---

### 10. [MEDIUM] Missed consumer sites & subtle regressions in `call-kinds.ts`, `captured-sends.ts`, editor (`call-at.ts`, `position.ts`, `surroundings.ts`), and formatter

Verified directly in code; none of these are accounted for in `design.md`:

1. **`call-kinds.ts` (`hasHead` / `functionName`)** (`src/compiler/checker/resolution/applying/call-kinds.ts:210,230-240`, `src/compiler/checker/rules/kinds/data-kinds.ts:314`):
   - `hasHead` checks `originOf(node) === undefined`. Once block lambdas are parsed `Lambda`s (not desugared), `hasHead` returns `true` for `{ … }` and `retry save(order)` — emitting nonsensical advice like `"a lambda calls ista 'save'; declare it 'ista fn'"` on a construct with no `fn` head. Fix: `hasHead` must return `false` for block lambdas, and `functionName` should name them appropriately.
2. **`captured-sends.ts` (`explainedCaptures`)** (`src/compiler/checker/resolution/applying/captured-sends.ts:38-46`):
   - Suggesting `"put it in a const first"` for *any* captured `let` is wrong in two cases:
     - When `expected` is `sendable` and the `let` holds a **non-sendable** type (e.g. `Shared<Int>`): copying into a `const` still won't be sendable → must keep 5644 `captureBeyondSendability`, not the misleading `const` hint.
     - When `expected` is `inert` and the `let` holds an inert type: a `_Cell` of an inert type *is* inert, so it is allowed and must not be refused.
   - Fix: only emit the new `const`-hint diagnostic when `isChangeable(entity)` && `!isCapturableBy(checker, cellTypeOf(checker, type), expected.send)` && `isCapturableBy(checker, type, expected.send)`.
3. **`signatures/call-at.ts` (`callAround` / `openingAfter`)** (`src/editor/language-service/signatures/call-at.ts:128-146,168-176`):
   - `openingAfter(tokens, spanIn(tree, call.callee.span).end)` scans forward with **no upper bound** for the first `(`. For a paren-less trailing-lambda call like `xs.map { it + (‸1 + 2) }`, it scans into `call.trailing`, finds the `(` of `(1 + 2)`, and falsely triggers signature help for `xs.map`!
   - Fix: only match a `(` immediately after the callee / type arguments (and `?.`), strictly before `call.trailing`'s start.
4. **`completion/places/grammar/position.ts` (`takesAlone`)** (`src/editor/language-service/completion/places/grammar/position.ts:270-277`):
   - `design.md` §4 mentions replacing `startsDeferredCall` (`position.ts:131`), but misses `takesAlone` (`position.ts:270`), which also inspects `node.kind === 'DeferredCall'` so `live ‸` / `ista ‸` is recognized as a lambda head modifier.
5. **`completion/places/grammar/surroundings.ts:51-56`**:
   - Inside a block lambda being written (`retry { ‸ }`), no `await` has been typed yet, so `awaits(node.qualifiers)` is `false` and completion will not offer `await` (and will still offer `return`, which is illegal in a block lambda).
6. **Formatter `()` elision and `linedKinds`** (`src/formatter/expressions/index.ts:126-131,194-213,307-311`):
   - Dropping `()` whenever `arguments.length === 0 && trailing !== undefined` corrupts valid code into syntax errors or different ASTs: `f?.() { … }` → `f?. { … }` (invalid), `arr[0]() { … }` → `arr[0] { … }` (invalid), `f()() { … }` → `f() { … }` (changes meaning!), `Handler() { … }` → `Handler { … }` (struct literal!). `()` may only be omitted when `!node.isOptional && arguments.length === 0` and `node.callee` is a camelCase head that parses a trailing lambda directly.
   - `linedKinds` (`formatter/expressions/index.ts:126`) must account for multi-line block lambdas (whose body is `Block`, not `BlockExpression`), otherwise `operatorRun` (`line 171`) flattens them with `oneLine(run)`.
7. **`alias-rewrites/index.ts:101` and `precedence.test-kit.ts:233-249`**:
   - Both reference `DeferredCall` directly (`research-raw/parser.md` listed `alias-rewrites`, not `precedence.test-kit.ts`). Confirm `xs.any { it > 0 }` → `xs.some { it > 0 }` works once the `DeferredCall` exclusion is removed.

---

### 11. [MEDIUM — Plan & Hygiene] Incomplete 400-line structural split plan and inaccurate "remove `isDeferred`" claim

- **Evidence:**
  - `AGENTS.md`: "**400 lines per file at most.**"
  - `docs/work/done/trailing-lambdas/plan.md` Phase 2:
    > "Structural commits (splitting `lambdas.ts` under 400 lines, the `ReturnScope` flag) come first."
    > "`DeferredCall`, `Call.given`, the deferred-call desugaring, 5643 and the duplicates named in `research.md` (Risks) are gone; no file passes 400 lines."
  - Actual line counts (`wc -l`) of files Phase 2 edits:
    - Over 400 already: `checked-body.ts` (458), `lambdas.ts` (456), `syntax/expressions/index.ts` (420), `applicability.ts` (414), `calls.ts` (401).
    - At/near 400: `binder/link/index.ts` (399), `local-binder.ts` (398), `choice.ts` (389), `body-checker/index.ts` (383), `formatter/expressions/index.ts` (369), `postfix.ts` (335 — will exceed 400 if trailing-lambda parsing lands in it instead of a dedicated `trailing-lambdas.ts` module).
- **Problems:**
  1. `plan.md` plans structural splits only for `lambdas.ts`, yet its own acceptance criterion says "no file passes 400 lines". Several other edited files already exceed 400 or have 1–2 lines of headroom.
  2. `research.md` (Risks) and `plan.md` say to delete `isDeferred` as a duplicate, but `binding.ts` **still requires** a trailing-argument marker (`isTrailing?: boolean` on `BoundArgument` / `CallArgument`) to separate positional parens arguments (`< trailingIndex`) from the trailing lambda (`trailingIndex`). That is a semantic rename (`clean-dev:e`), not a removal. Also `takesNothing` (slot predicate) and `lambdaAccepts` (placeholder admission) were distinct roles, not duplicates.
  3. Minor: `docs/proposals/done/20-trailing-lambdas.md:169` ("Today" column for `retry:` + indented block) still says "a label", though `src/compiler/parser/grammar/statements/loops.ts:44-48` already reports 2130 `misplacedLabel`.
- **Recommended fix:** Add the over/at-limit files Phase 2 touches (`syntax/expressions/index.ts`, `checked-body.ts`, `calls.ts`, `local-binder.ts`, `binder/link/index.ts`) to the structural-first commits, place new trailing-lambda parser and formatter logic in dedicated modules (`trailing-lambdas.ts`), and clarify `isDeferred` → `isTrailing`.

---

## Root Causes / Design-Level Concerns

1. **Splitting normalization across phases instead of normalizing at construction (`AGENTS.md`, `clean-dev:single-source-of-truth`).**
   Three critical bugs stem from the same design error:
   - Asyncness of a block lambda was pushed down to "where its scope is built" instead of normalized at AST construction (`qualifiers.async`), desynchronizing 6 downstream consumers (`lambdaAccepts`, `bodyResultGiven`, `nestedTypeOf`, `lifetimes`, `lowering/frames.ts`, `starts.ts`).
   - `it` was split across binder ("declares implicit `it`") and checker ("synthesizes `Parameter` nodes"), breaking object-identity keys across binder, checker, flow, and lowering, and forcing a binder-level commitment before arity is known.
   - Changing `Lambda.body` to `Block` was treated as a parser-local trick to dodge error 2012 rather than a syntax-contract change whose consumers (`leadsFunctionBody`, binder, checker, flow, formatter) must all be designed up front.

2. **Treating `design.md` as high-level prose instead of fixing the exact AST, seam, and edge-case contracts (`clean-dev:contain-complexity`).**
   Every single parser and checker surprise above (`qualifiedPath` failing on chained methods, `[a b]` vs `retry x`, `hold onExit { … }`, 5642 requiring checker knowledge of short-form spelling, `written-expectations.ts`'s `hasDefault: true` punning, `call-at.ts` scanning into `call.trailing`, formatter dropping required `()`) happened because `design.md` compressed rich scout findings into 1-sentence summaries without checking the invariants of the seams being modified (`qualifiedPath`, `awaits`, `hasDefault`, `originOf`, `openingAfter`, `arrowParselet`).

3. **Unverified assumption that spec text and implementation are merge-independent.**
   In this repo, `docs/spec/` and `docs/guide.md` are **live test inputs** compiled by `parse.test.ts`, `check.test.ts`, `format.sweep.test.ts`, and `test/golden`. Any language change that breaks existing spec examples cannot treat spec edits as an independent post-merge phase behind an `npm run verify` gate.

---

## Verdict: **Reject**

Do not fork implementation worktrees until:
1. **Human clarification (B.1)** is obtained on `xs.each { retry save(it) }` and `let it = 5; retry { log(it) }` (whether a 0/N-arg block lambda sees outer `it` or refuses `it`, without double diagnostics).
2. **`design.md`** is revised to fix Findings 1–4 and 6–10:
   - Single-owner design for `it`'s `Parameter`/`VariableEntity` (plus `WildcardPattern` for ignored params and editor rename/completion rules).
   - Block-lambda asyncness set on `qualifiers.async` at parser construction (covering both `Await` and `Select { awaits: true }` via `bodyChildrenOf`).
   - Exact parser contracts: `canTakeTrailing` allowing arbitrary `MemberAccess` receivers (not `qualifiedPath`), `left.trailing === undefined`, short-form trigger reconciling `[a b]` vs `retry x` vs `hold onExit { … }`, `appliedName`/`endsTypeArguments`/`canFollowRegex`/`onOperandLine`, and infix `fn` precedence/modifiers.
   - Keep 5642 (`missingComma`) in the checker using the short-form spelling discriminant.
   - Explicit updates for `written-expectations.ts` (`allowMissing`), all `Lambda.body: Expression | Block` consumers, Rule 3 binding edge cases (`retry(5) { … }`, `retry(attempt: f) { … }`, trailing rest + spread, `valueParameterTypes`, `applied-call.ts` `ambiguity`), Kotlin `{ x -> … }` across parser/binder/linker, `call-kinds.ts` `hasHead`, `captured-sends.ts` `const`-hint guard, `call-at.ts` `openingAfter` bound, `position.ts` `takesAlone`, `surroundings.ts`, and formatter `()` preservation + `linedKinds`.
3. **`plan.md`** is revised to fix Findings 5 and 11:
   - Integrate Phase 1's spec/guide updates before running `npm run verify` and merging to `main` (so `spec-examples` never fail the gate).
   - List all touched >400 / near-400 files in the structural-first commits, fix the `isDeferred` → `isTrailing` note, and structure Phase 2 into attributable commit batches.
