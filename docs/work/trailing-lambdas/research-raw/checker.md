---
description: raw scout report for proposal 20 planning — checker, binder and closures touch points of deferred calls and trailing lambdas (desugaring, argument binding, lambda arity, `it`, ReturnScope, sendability hint); read when implementing the semantic side
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-24
last_updated: 2026-11-24
tags: [proposal-20, research-raw, checker, binder]
probed_commit: a233f1502
---

# Brief

Read docs/proposals/done/20-trailing-lambdas.md. WHY: plan phase boundaries and touch points for the
semantic side (checker and below): reusable machinery, hidden assumptions, duplication, risks
(overloads, inference, async kinds, sendability, durable frames). Asked: what
`desugaring/deferred-calls.ts` does and what must change; argument filling and where the
trailing-lambda rule goes; untyped lambdas and arity from the expected type; scope and the `it`
hiding check; ReturnScope, 5022, 5643, async kind; spawn/delegate/call/run and 5001; quality flags.

# Report

Traced end to end. The lowering layer needs no changes. The work splits into three checker hot
spots (binding, lambda arity, the return/`?`/async split), plus the binder for `it`.

## 1. `desugaring/deferred-calls.ts` (275 lines; tests 324 + 135)
- Today: `deferredCalls.core` builds `Call{callee: taker, arguments: taker args, given}`; `given` = `afterConstants(constants, Lambda{parameters: [], body: later call})`. Pieces run now go into `const`s via `hoisted`, `argumentHoisted`, `constant`, `heldConstant` (core-nodes.ts). `computesNothing` decides which arguments stay in place. `&` refused with 5643 (line 219). The wording table turns `notFunction` into `missingComma` 5642.
- Only caller: `desugaring/index.ts:54`.
- Reads `Call.given`: `syntax/expressions/readings.ts writtenArgumentsOf` (used by `calls.ts:112`, `rules/flow/build/calls.ts:123`, `rules/computation/constructors.ts:69`), `calls.ts:117` (sets `isDeferred`), `explanations.ts:172 takerAt`, `written-expectations.ts:58` (gives the deferred function no expected type, "no expression written").
- Reads the core it builds: `BodyFacts.coreOf`, `recorded-body.ts coreAt`, `lookup/denotations` (`DeferredCall` at line 106), `surface/resolved-call.ts ResolvedSite`, `rules/kinds/data-kinds.ts childrenRunning`.
- To make it exactly `fn(): f(args)`: delete `hoisted`, `argumentHoisted`, `constant`, `computesNothing`, the `afterConstants` wrapper (~60 lines left); the lambda's body is the call as written. The one-call check moves to the parser. 5643 and the `constantChanged`→`deferredReference` rewording go. The lambda needs a "block" flag (refuses `return`, arity from expected type so `xs.map double(it)` works). Stale comments: `captured-sends.ts:73 valueIn`, `disposal.ts:216`, `lambdas.ts:28`.
- Suggestion: with blocks written syntax, make `Call.given` (or renamed `trailing`) a parsed field; the deferred form desugars into that same field.

## 2. Argument filling: `resolution/choosing/binding.ts` (282 lines)
- Single home: `bindArguments` = `bindByPosition` → `bindByName` → `bindDeferred` → `filled`.
- Today `bindDeferred` picks the first unfilled parameter whose type takes nothing (`takesCall` → `function-types.ts takesNothing`); none → `takesNoCall` 5641 (`explanations.ts:144`).
- New rule replaces `bindDeferred`/`takesCall`: the last slot with `!hasDefault && rest === undefined` must be function-typed (new predicate; `takesNothing` too narrow for `reduce`/`map`). Positional arguments must be limited to slots before that index (today `bindByPosition` would fill it). Slots come from `takenBy` (`applicability.ts:93`, `binder(takes.parameters, …)`) per candidate, before inference, so the rule checks declared slot types. A slot typed by a bare type parameter `F` is not function-typed — the plan must say whether it counts.
- Methods: `self` is an ordinary unnamed slot (parenthesized args include the receiver); `receivers.ts:90` binds only `self`. `op_call`: `callable-structs.ts` puts the receiver before `call.written`, the trailing lambda passes through. Function values: `value-calls.ts:246`.
- Gap: `valueParameterTypes` (value-calls.ts:69) looks only at `node.arguments`; with a trailing lambda lengths differ → `[]`, so a trailing lambda on a function value gets no known type. Include `given`.
- Editor: `written-expectations.ts:58` must stop skipping `isDeferred` (a block is written text).

## 3. Untyped lambdas and arity
- Reusable: `postponed.ts` `ownAdmits` → `lambdaAccepts`, then `judgeLambda` → `inferLambda`/`checkLambda`; the lambda waits as a placeholder of the constraint scope.
- Arity fixed by written parameters today: `lambdaAccepts:121` requires `shape.parameters.length === fixed` — that filters overload candidates by callback arity.
- Block arity: in `lambdaAccepts`, a block accepts any arity (exactly 1 when it uses `it`); `nestedParameters` (lambdas.ts:391) builds parameters from `slots.parameters`; `SignatureParameter.node: Parameter` (check.ts:352) and `recordedNested` need real `Parameter` nodes so lowering gets the closure arity right → synthesized `it` and anonymous parameter nodes.
- Different callback arities across overloads: nothing handles it today; a new outcome beside `ambiguousCall` 5003 in `choice.ts`/`explanations.ts`. `test` (testing.ista:166/170) is a real overload pair.

## 4. Scope and `it`
- Parameters are declared twice: binder `binder/constructs/declarations.ts bindParameters` → `declareVariable`; checker `declareParameter` in `checkNested`.
- Names resolve in the binder (`module/scope.ts lookup`/`#definingScope`); imports/prelude are added by the linker (`bindingLevel`). So the hiding check runs in the binder plus link step, not the checker scope chain.
- Shape: the binder declares an implicit `it` on every block lambda; when bound, check `scope.lookup('it')`; the link step checks module/imports/prelude. The checker only judges arity.
- Size risk: `local-binder.ts` 398 lines.

## 5. `returns.ts` ReturnScope (266 lines)
- One boolean `#isFunction` drives both `returnOutsideFunction` (`check`) and `propagateOutsideFunction` (`propagate`). Constructed `true` in `lambdas.ts:359`, `kind.kind === 'function'` in `body-checker/index.ts:152`.
- Split into two capabilities, e.g. `{returns, propagates}`; a block gets `{false, true}`.
- `?` on optionals already works via `checkPropagation` against the lambda's own result.
- Async today only from written qualifiers: `FunctionScope.isAsync = awaits(node.qualifiers)`; `reportWait` emits 5022 when `!context.inAsync` (await.ts:141). Kind from expected type: `givenKindOf(qualifiers, slots.mark)` (nested-types.ts:36).
- A block must be marked async when its body contains `await`; doing it at node construction (parser or desugaring) lets `lambdaAccepts`, `bodyResultGiven` and lowering follow unchanged.
- 5643 only from deferred-calls.ts; deleted with hoisting.

## 6. spawn / delegate / rt.call / runtime.run
- Nothing special in the checker: ordinary std functions whose callback is the last parameter (fits Rule 3): `spawn(f: sendable ista async fn() -> R)` (prelude.ista:598), `delegate(job)`, `call(self, key, f)`, `run(key, f)`.
- `retry(attempt, times = 3, backoff = 1s)` already fits; `reduce(self, f, initial)` (prelude.ista:977) must swap.
- 5001 for a captured `let`: `explainedCaptures` (`captured-sends.ts:27`) reports 5644 only for captures beyond the sendability. A captured `let` of a sendable type is a cell, `beyond` is empty, returns false; both callers (`reported-fits.ts:67 reportMisfit`, `explanations.ts:211 explainMisfit`) fall to `misfitOf` → 5001 "Expected …, found …".
- Hint: detect mutable-variable captures in `explainedCaptures` and report "put it in a `const` first" there — one change covers both sites.

## 7. Quality flags
- Two arity checks for one idea: `takesNothing` (binding) and `lambdaAccepts` arity (placeholder) — leave one predicate for "takes a trailing lambda".
- Double standard: `isDeferred` threaded through `call-arguments.ts:65`, `binding.ts`, `calls.ts:117`, `written-expectations.ts` — replace with one trailing-argument notion.
- Dead after the change: `computesNothing`, hoisting helpers, `valueIn`'s block unwrapping (captured-sends.ts), the unreachable `takesNoCall` case in `variant-calls.ts:375`. 5641 needs rewording.
- Near/over 400 lines (raw / non-blank): `lambdas.ts` 456/436 (over; arity/block work lands here — extract first), `body-context.ts` 490/469, `applicability.ts` 414/397, `calls.ts` 401/387, `local-binder.ts` 398, `choice.ts` 389, `body-checker/index.ts` 383.
- Durable frames: lowering has no deferred-specific code; lowers the core `Call` through `Binding`. Captured `let`s as cells change frame layout and snapshot tests, no lowering code.
