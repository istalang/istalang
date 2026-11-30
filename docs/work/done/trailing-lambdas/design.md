---
description: implementation design for proposal 20 (trailing lambdas) — the syntax contract, parser, checker, binder, formatter and editor decisions with their seam rules, and what each part deletes; read before implementing any phase of docs/work/done/trailing-lambdas/plan.md
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-24
last_updated: 2026-11-24
tags: [proposal-20, trailing-lambdas, design]
---

# Trailing lambdas — design

The contract is `docs/proposals/done/20-trailing-lambdas.md`; evidence is in `research.md` and
`research-raw/` (`plan-review.md` and `plan-review-2.md` hold the seam evidence behind §2–§4).

## 1. One trailing lambda in the tree, a bound argument after the checker

- **`DeferredCall` goes.** A call's trailing lambda is a parsed field, `Call.trailing?: Lambda`,
  replacing the checker-filled `Call.given`. Every form builds it: `g { … }`, `g(a) { … }`,
  `g fn(x): …`, and the short form `g f(args)` as `Call{g, trailing: block lambda of f(args)}`.
  Nesting and results follow: `hold onExit cleanup()` is two calls; `g { a } { b }` is a call whose
  callee is `g { a }`.
- **No core form.** The checker binds the trailing lambda as the argument for the callee's last
  parameter; later phases read it through the binding like any argument. `writtenArgumentsOf`
  appends `trailing`, and every post-check reader of `arguments` goes through it (including
  `rules/testing.ts`). `checker/desugaring/deferred-calls.ts` is deleted outright; trailing lambdas
  stay in architecture's "resolved in the checker" tier.
- **A block lambda** is a `Lambda` with a block mark saying how it was written (braces or short)
  and no parameters in the tree. Consumers dispatch on the mark for: implicit parameters, `return`
  refused, `?` propagating. The checker also reads the short spelling, for the missing-comma hint
  (§3).
- **Async is normalized at construction:** the parser sets a block lambda's `async` qualifier when
  its own body (`bodyChildrenOf`, stopping at nested functions) holds an `Await` or an awaiting
  `Select`. Every reader of `awaits(qualifiers)` follows unchanged; the formatter prints by the
  block mark, never the qualifier.
- **`Lambda.body` becomes `Expression | Block`;** a block lambda's body is a `Block`, so 2012 never
  sees it. Consumers updated together: `runsAsBody` / `leadsFunctionBody`, the binder's
  `bindFunction`, the checker's `checkLambdaAs`, flow's nested-function build (`functionBlock`
  scoping), the formatter.
- `CallingNode`, `takerCallOf`, `deferredOf` and the like collapse onto `Call.trailing`.
  `isDeferred` is renamed to a trailing marker on the call argument (§3).

## 2. Parser

- **Heads:** `isCamelHead(e)` is a camelCase `Identifier`, a `MemberAccess` (any target, optional
  or not) with a camelCase member, or a `TypeApplication` of one. `canTakeTrailing(left)` is
  `isCamelHead(left)` or any `Call`: a `Call` without a trailing lambda takes it; one with a
  trailing lambda becomes the callee of a new call. After a PascalCase name or path
  (`qualifiedPath` + `casedAsType`) a `{` is a struct literal. One `{` parselet decides;
  `appliedName` hands `{` back to it, so `g<Int> { … }` and `@Tag<Int>{ x: 1 }` both work.
  All three forms require `onOperandLine` (never `atPostfix`).
- **Declared form:** dispatched in `extend()` beside type applications, not through
  `infixParselets`, so `infixWords` and completion stay clean: on its line, `fn` or a modifier
  (`async`, `live`, `ista`) heading a `fn` after a `canTakeTrailing` left parses `parseLambda` as
  the trailing lambda, at postfix level; it must declare at least one parameter.
  `endsTypeArguments` and `canFollowRegex` learn it.
- **Short form:** after a `canTakeTrailing` left, the parser speculates a callee on the same line:
  a non-call postfix chain (names, `.`/`?.`/`->`/`?->` members, `[…]` indexes, PascalCase struct
  literals) whose final segment is camelCase, ending in `(`, `{`, `fn`, or real type arguments
  (`tryTypeArguments`) followed by one of those. So `retry Repo.load(id)`, `retry items[0].save(x)`,
  `retry repo?.save(x)` and `spawn Job{a}.run()` start it; `[a b]`, `[a 1]` and `[a b < c]` don't,
  staying plain parses. The operand is one call; walking its receiver and parenthesized arguments
  (`bodyChildrenOf`, stopping at nested functions) finding a `Call`, `Await`, awaiting `Select` or
  `Propagate` is a parser error suggesting braces. 5640 moves to the parser.
- **Heads' `:`:** `if`, `elif`, `while`, `for` (`parseHeaderBody`) and `match` (`parseMatch`) pass
  their condition to the `:` check; where its rightmost operand (through `Unary`, `Binary`, `Await`,
  `Is`, `Range`) is a call with a trailing lambda, the missing `:` gets the targeted message, so
  `if not ready {` and `if a and ready {` get it too. `retry:` + block extends 2130's line-break
  branch with the `retry { … }` suggestion.
- New parsing lives in its own module beside `postfix.ts`, which stays under 400 lines.

## 3. Checker and binder

- **Binding** (`binding.ts`) sees the trailing marker. For a candidate, the trailing slot is
  `slots.at(-1)`: a rest or a type that isn't a function after `unfolded` (an optional function, a
  bare type parameter) is no trailing slot (5641, reworded; with a short-form trailing lambda it
  adds the missing-comma hint, so `[a b(c)]` with `fn a(x: Int)` suggests the comma). Positional
  arguments fill slots before it, a preceding rest taking the remaining ones; one too many is an
  arity error, never "given twice". A slot already given by name is `twice`. Function values bind
  the trailing lambda as their last positional argument; `valueParameterTypes` reads
  `writtenArgumentsOf` and types the trailing lambda only after the same check (no pack, last
  parameter function-typed), so `f(1) { 2 }` on `fn(Int, Int)` still reports 5641.
- **5642** stays in the checker: a short-form trailing lambda after a callee that isn't a function
  reports the comma likely missing.
- **Parameter order (§6.1, narrowed Kotlin):** only a function-typed last parameter may follow
  parameters with defaults or an array rest; anything else after them is still refused; a pack stays
  last; variants (`isFieldsFunction`) keep today's order. Every site assuming defaults trail and
  the rest is last is updated together:
  - `signatures.ts` (`checkRest` and the defaults check) and `parameters.ts` (`defaultsBody`'s
    `rest`);
  - `binding.ts` `positionalCounts`/`filled`: a required last parameter positions can't reach is
    `missing` by name, never "Expected 1 argument, found 1";
  - `clashes.ts` `shapeOf`/`slotPairs`: fixed parameters before the rest, the callback apart, and
    trailing calls tested for clashes (`f(x: Int = 0, cb: fn())` vs `f(cb: fn())`);
  - `named-functions.ts` `valueTypeOf` (untouched: packs stay last) and `frame-variables.ts`
    (defaults after an array rest);
  - `variant-calls.ts` guarded by the variant rule;
  - editor `call-at.ts` `writtenParameter` finds the rest by kind, not as the last parameter.
  `bindValue` stays positional: `const f = retry` is `fn(Int, Duration, fn())`.
- **Arity:** during overload admission a block lambda accepts any arity, except exactly one when
  it uses `it` and no outer or nearer `it` is reachable. Candidates tied on everything but their callbacks' arities get a new diagnostic in
  `applied-call.ts` `ambiguity`, asking for `fn(…)`; same-arity ties stay 5003.
- **`it`:** the binder never declares `it` in a block's scope, so every use of `it` resolves
  outward as written (local, module, import, prelude, namespace), `#free` and `#paths` included;
  inside a block lambda the linker doesn't report `it` unresolved. Instead the binder keeps a side
  table, `implicitParameterOf(module, lambda)` (the `ownCallOf` pattern), holding the block's `it`
  parameter and entity, spanned at the block's start. The checker decides per pass (field loops can
  give one block different arities) which uses bind a block's `it`: walking enclosing blocks
  innermost-first, stopping at a nearer `it` declaration, the first block taking one parameter binds
  it; an outer `it` reachable from there is the hiding error. It records them in a `PassTable` on
  `CheckedBody`. Every reader of a name's entity (flow builder, places, assignments, disposal,
  denotations) goes through one helper: the body's record, else `bindings.entityOf`. A `let it`
  inside a block follows the rule for a lambda's explicit parameter named `it`.
- **Returns:** `ReturnScope`'s one flag splits into returning and propagating; a block propagates
  and refuses `return`.
- **Call kinds:** `hasHead` is false for block lambdas; `functionName` names them as blocks.
- **Sendability:** `explainedCaptures` reports a captured `let` with the "put it in a `const`
  first" hint only where the `let`'s cell fails and its value would pass; otherwise 5644 stands,
  and an inert cell under an inert expectation is accepted.

## 4. Formatter, editor, std

- **Formatter:** printers for the three trailing forms in their own module, keeping a one-line
  block on one line and the short form as written. `()` is dropped only where the call isn't
  optional, has no arguments, and its callee is `isCamelHead` or a call with a trailing lambda
  (so `(g { a })() { b }` prints `g { a } { b }`, while `f()()`, `f?.()`, `arr[0]()` and a PascalCase
  callee keep it). `linedKinds` counts multi-line block lambdas.
- **Editor:** every `DeferredCall` consumer reads `Call.trailing`, including `takesAlone`,
  `alias-rewrites` and the precedence test kit; signature help matches a `(` only before
  `Call.trailing`; completion offers `await` and not `return` inside a block, and `it` only where
  bound; rename and go-to-definition refuse the implicit `it`. Written expectations stop punning
  `hasDefault` (an explicit allowance for missing arguments) and stop skipping the trailing
  argument.
- **Std:** `retry(times, backoff, attempt)` and `reduce(self, initial, f)`; nothing else changes
  signature. `docs/reuse` lines for calls, syntax and fitting are updated with the code.

## 5. Tests

- Laws (fast-check): `g f(args)` ≡ `g { f(args) }` ≡ `g(fn(): f(args))` in behaviour; the filled
  parameter for every mix of positional, named, default, rest, spread and trailing; parse ∘ format
  is stable for every trailing form.
- Every row of the proposal's behaviour table as a case in the matching `.test.ista` suite or
  checker test; the desugaring tests are deleted with the desugaring.
