---
description: raw scout evidence — where the checker/parser/lowering/editor compute and consume a function's context clause, and the call-graph fixpoint helpers; read before implementing inferred using clauses
owner: inferred-contexts lead
status: active
applies_to: src/compiler
last_verified: 2026-12-21
last_updated: 2026-12-21
tags: [research, context-params, checker]
---

# Checker context machinery: evidence (paths under src/)

Main finding: today a function's clause never depends on its body, except that the parser scans the
body's text for `__caller`.

## 1. Where a clause is computed
- `checker/constructs/declarations/functions/parameters.ts` `contextParameters()`: table
  `'context parameters'` computing `contextParameterOf(checker, declaration)`. No `cyclic`
  stand-in and no `equal`, so a recomputed answer counts as unchanged only when it is the identical
  object, and an edit gets no early cutoff. Its siblings (`#types`, `#defaults`, `#defaulted`,
  `#ends`) all have `cyclic`.
- `.../functions/signatures.ts` `contextParameterOf` (~396): returns
  `{node: declaration.context, type: contextStructOf(...)}`, or `undefined` when the parser made no
  node.
- `checker/surface/declared/parameters.ts` `contextStructOf`: the written clause
  (`clauseContext`), plus `__caller: Caller?` when `bindsCaller(node)`. A type-parameter clause
  together with a `__caller` read gives 5555 `callerBesideOpenContext` and the error type.
- `__caller` is detected **by the parser, from text**: `parser/grammar/parts/implicit-contexts.ts`
  `implicitContext(parser, place, {using, body})` computes
  `place.readsCaller && body !== undefined && readsCaller(parser, body)`. `readsCaller` scans
  `nodesUnder(body)` for an Identifier `__caller` that is not a named argument's name.
  `if (using === undefined && !caller) return undefined` means a function with no clause and no
  `__caller` has no `__context` node. Called from `parser/grammar/declarations/functions.ts:89` and
  `parser/grammar/expressions/lambdas.ts:36`. It runs at parse time; no semantic pass over bodies
  runs before signatures.
- Others reading `__caller` syntactically:
  - `rules/callers/keyless-calls.ts` `takesCaller`:
    `context !== undefined && bindsCaller(context)`.
  - `constructs/declarations/declarations.ts:133,168` report 5552 `contextOnBoundary` from
    `node.using.span` (extern, start/main).

## 2. Call needs vs providers; lambdas
- `checker/resolution/applying/context-provisions.ts`:
  - The chain is `fillCalleeContext` → `calleeContextOf` (reads `application.signature.context`)
    → `fillContext` → `provideContext` / `provideSolved`.
  - `provideSolved` takes `nearestFrame` per field, then `unfilledFields` (an optional field gets
    `none`), then reports 5553 `contextUnprovided` or 5554 `contextMistyped`, then
    `context.recordProvisions(site, ...)`.
  - Fit: `fitsWithin` → `checker.fitOf`. `fieldOf` never treats `__caller` as provided.
- A context still being inferred is already handled. `captureProviders` and `mayProvide`: "A
  context still being inferred then may provide any name, so it is captured too". `provideContext`
  defers through `context.scopes.whenHeldSolved(...)`. Today this serves block lambdas whose
  expected type is open.
- `resolution/calls/resolve/index.ts` `noteCandidates` →
  `captureProviders(context, candidates.map(declaredContextOf))`. `declaredContextOf` reads
  `checker.contextParameterOf(declaration)?.type`.
- `constructs/closures/provided-contexts.ts` `providedBy(...)`: gives `{holder, type}` only when
  `hidden?.node.name` binds to a variable. It is wired in
  `wiring/body/body-checker/index.ts:171`.
- Frames: `contexts/body/function-frames.ts` (`ProvidedContext`, `nearestFrame`).
- Lambdas: `constructs/closures/nested-functions.ts`:
  - `lambdaContext(context, lambda, slots)`: the written clause, else `slots?.context`;
  - `nestedContext(context, node)` → `contextStructOf`;
  - used by `blocks.ts:68`, `lambdas.ts:276` and `checkLocalFunction`.
- Binder: `binder/entities/implicit-parameters.ts` `lambdaContextEntity`, "the variable holding
  the `__context` of a lambda writing no `using` clause … No text names it". It is declared in
  `binder/module/local-binder.ts:162` when `lambda.context === undefined`. Named functions have no
  counterpart.
- Witnesses: `resolution/conformance/witnesses/declared-witness.ts` `unprovidedContextOf` reads
  `checker.contextParameterOf(call.function)` against the requirement.
- Function values: `resolution/choosing/function-values.ts:40` gives
  `context: signature.context && placed(...)`. The fit is in
  `types/fitting/fit/conversions/contexts.ts` (`contextFitOf`).

## 3. Signature/body order; SCC and fixpoint helpers
- Memo tables are lazy, and they find cycles as they compute:
  `foundation/structures/memo/entries/index.ts`, "A cycle's members are the entries of a strongly
  connected component … (Tarjan's algorithm, run as entries compute). A member answers its table's
  stand-in". There is no fixpoint iteration. Reaching a table with no stand-in while it computes
  breaks an invariant.
- An inferred result type already depends on the body (`functions/functions.ts`).
  - Its `'results'` table is `declared === undefined ? this.#checkedBody(declaration)?.result`.
  - On a cycle, `cyclic: {standIn: errorType, reportMember: recursiveReturnType}` reports
    recursion with no written result as an error.
  - Copying this pattern would make recursion an error.
- Contexts are read eagerly while choosing a candidate:
  - `resolution/choosing/choice.ts` `signatureOf` substitutes `context` eagerly, but `result` is a
    thunk;
  - `resolution/choosing/binding/applicability.ts:150/162` uses
    `takesContext: takes.context !== undefined`, and the shape key gets `'@'`.
  - So whether a function takes a context affects binding (spreads).
- Fixpoint over a call graph, model A: `foundation/structures/graphs/closed-sets.ts`
  `closedSets`.
  - Each node's set is its own items plus its callees' items, read through each edge with
    `through(node, edge, items)`.
  - "A cycle of edges is closed together … One entry, keyed by its members, closes a component",
    in rounds up to the component's size.
  - Users: `noted-checks/reduction-requirements.ts`, `noted-checks/any-entries.ts`,
    `declarations/expansion/functions.ts`, `rules/reach/index.ts`,
    `rules/lifetimes/type-facts/transients.ts`.
  - All take their edges from checked bodies.
- Model B: `rules/lifetimes/call-graph/groups.ts` and `edges.ts`. Edges come from `callsMadeBy`,
  which reads `body.madeCalls()`, again after checking.
- Others:
  - `types/variance/variance.ts` (fixpoint over `stronglyConnected`);
  - `declarations/bodies/recursive-bodies.ts` and `body-cycles.ts`;
  - `foundation/structures/graphs/strongly-connected.ts`.
- Marks are never inferred from bodies (`types/marks/function-marks.ts`).

## 4. Lowering
- `lowering/calls/contexts.ts`: `withContext` → `calledContext`. Each field is
  `given.provided` (the checker's `ProvidedField`, from `provisionsAt` via
  `rules/flow/build/implicit-calls.ts:101`), else `none`.
- `lowering/declared-types.ts:178` `contextParameterOf` reads `checker.contextParameterOf`. It is
  consumed by:
  - `calls/closed-calls.ts:104`;
  - `functions/frames.ts:132,153` (`instanceFrame`, `builtFrame`);
  - `synthesized/boundary/starts/starts.ts:298`;
  - `synthesized/trait-objects.ts:89`.
- The type at a call needs no change. The catch: frames bind `SignatureParameter.node`, a syntax
  `Parameter`. A provision names a holder `VariableEntity`, and an inferred clause has no parser
  node, so its frame has nowhere to bind `__context`.

## 5. Editor and incremental checking
- `editor/language-service/signatures/signatures.ts` `signatureOf` builds its label from the
  parameters and `checker.resultOf`, as used by `hover/hover-code.ts` `signatureCode`. It never
  shows a `using` clause. Written function types show one through
  `types/text/function-spellings.ts` `usingText`.
- `editor/language-service/inlay-hints.ts` covers only let/for/lambda parameters.
- `parser/incremental/reuse.ts:140-145`: "Whether it takes a `__context` follows its body, so a
  header alike may differ in it". It compares only whether `context` is there.
- `docs/work/done/m6-m7/incremental-checking.md` §2 says a header is reused "when its text is
  equal" and that "A function's header node is its identity everywhere".

## 6. Tests
- Conformance, `test/conformance/06-functions/01-function-declarations/`:
  - `context-parameters.test.ista`, `invalid-context-parameters.ista`,
    `invalid-context-on-main.ista`;
  - `callers.test.ista`, `caller-values*.test.ista`, `caller-of-start.ista`;
  - `invalid-callers.ista`, `invalid-caller-functions.ista`, `invalid-caller-types.ista`.
- Unit:
  - `parser/grammar/declarations/implicit-contexts.test.ts`;
  - `checker/rules/callers/caller-keys.test.ts`;
  - `checker/diagnostics/call-messages.test.ts`;
  - `checker/types/text/type-text.test.ts`;
  - `resolution/choosing/binding/binding.test.ts`;
  - `formatter/using-clauses.test.ts`;
  - `cli/context-starts.test.ts`, `runtime/host/contexts.test.ts`,
    `test/golden/caller-keys.test.ts`.
- No unit test covers context-provisions or contextParameterOf.

## Byproducts
1. A possible stale header: `reuse.ts` checks only whether a context is there, not its pattern,
   so a body edit adding or removing `__caller` beside a written clause may keep the old header.
   Not tested.
2. "Takes `__caller`" is decided three ways: `readsCaller` (parser), `bindsCaller`
   (keyless-calls) and `contextStructOf`.
3. 5552 is reported at `node.using.span`, so an inferred clause needs a new place to report it.
4. Named functions have no counterpart to `lambdaContextEntity`.
5. `'context parameters'` has no `cyclic` and no `equal`.
6. Every call-graph closure takes its edges from checked bodies. A caller's body check reads its
   callees' contexts, during choice and during provisioning.
