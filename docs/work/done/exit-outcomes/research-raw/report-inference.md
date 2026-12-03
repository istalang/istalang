---
description: evidence on the two checker gaps a std try/catch hits — overloads told apart only by a lambda's result, and `?` exits not joining an inferred result — with repros, spec lines, peers and fix costs
owner: tech-lead
status: active
applies_to: src/compiler/checker/resolution/choosing, src/compiler/checker/constructs/expressions/postponed.ts, src/compiler/checker/constructs/closures, docs/spec/06-functions, docs/spec/12-errors-and-panics
last_verified: 2026-12-01
last_updated: 2026-12-01
tags: [exit-outcomes, inference, overloads, lambdas, propagation, research]
---

# Two inference gaps for a std `try` (main `381a379b9`)

Repros: fresh `dist`, `node dist/cli/main.js check`, scratch `test/zz-*.ista` (deleted). Each probe
ends `const y: Never = x` so `5001 … found X` shows `x`'s inferred type.

## 1. Overloads told apart only by a lambda's result

R = `fn try<T, E>(work: Fn<(), Result<T, E>>)`, O = `fn try<T>(work: Fn<(), T?>)`; `parse` gives
`Result<Int, String>`, `find` gives `Int?`.

| call | overloads | outcome |
|---|---|---|
| `try { parse(s) }` | R+O, either order | ok: R chosen, `Int?` |
| `try { find(s) }` | R+O | **5100** 'E' (R chosen) |
| `try { none }`, `try { 1 }`, `try { Ok(1) }` | R+O | 5100 'E' (R chosen) |
| `try { find(s) }` / `try { parse(s) }` | O alone | ok, `Int?` / `Result<Int,String>?` |
| `try(fn() -> Int?: find(s))` | R+O | ok: O chosen |
| non-generic `g(Fn<(),Result<Int,String>>)` + `g(Fn<(),Int?>)` | both | **5003** several |
| `h<T>(Fn<(),T?>)` + `h<T>(Fn<(),Array<T>>)`, `h { find(s) }` | both | 5001: `Array` overload chosen |
| callable-struct prototype, two `op_call`s | — | `parse` ok; `find` 5100 |

`parse` succeeds only because R wins on specificity; the body never takes part.

**Where.** A lambda with unwritten result/parameter types is a placeholder
(`constructs/expressions/postponed.ts`) accepting by arity, written parameter types, written mark,
"awaitable or open" for `async fn` (`constructs/closures/lambdas.ts:53-98`, `blocks.ts:60-70`); a
fully written lambda (`writtenWhole`, lambdas.ts:61-63) isn't postponed — hence the `fn() -> Int?`
row. The choice is made once (`applied-call.ts:119` `chooseCall` → `choice.ts:288` `chosenAmong`;
ranks: bounds, numeric, union-whole, concrete, rest, `reshapesArguments`
(`ranking/tie-breaking.ts:67`), `mostSpecific`): R's `Result<T,E>` fits O's `T?`, so R wins; then the
lambda is checked against R (`judgeLambda` → `inferLambda`) and `E` stays unbound. No re-choose after
the lambda (only the open-locals loop, `applied-call.ts:132-144`); no non-mutating body check exists.

**Spec.** §6.3:22 ("resolved statically from the argument types … Return types play no part"),
§6.5:41 ("chosen by the other arguments first, as for a lambda with untyped parameters"), §6.4:70
(lambda waits for its parameters, then its result is checked) — today's behaviour follows the spec.
§6.3:33 covers 5003. §8.1:25. Proposal 20 (`done/20-trailing-lambdas.md:68`).

**Tracker.** No row. B227 shares the root (placeholder accepts too much, specificity decides
first); Q140 touches the same choosing code.

**Peers (2026-12-01).** Kotlin: opt-in `@OverloadResolutionByLambdaReturnType` (overloads differing
only in a functional parameter's return type; lambda analysed once; `create { 3.14 }` picks
`() -> Double`). C#: body checked per candidate (csharpstandard §10.7.1 applicability, §12.6.4.5–6
betterness via inferred return type, §12.6.3.14). TypeScript: first matching overload in declaration
order; a zero-parameter arrow's own return type decides (tsc 7.0.2: `() => find(s)` picks the
`T | undefined` overload; `() => parse(s)` depends on order). Swift: closures checked with the call;
SE-0326 extends to multi-statement closures, noting new ambiguities.

**Fixes.** (a) Kotlin's rule as a language rule: when applicable candidates differ only in the
result of a postponed lambda whose parameters are the same across them, check the lambda once
unguided and choose again with its type — `choice.ts` must not let specificity decide them,
`chooseCall` re-chooses, `postponed.ts` checks the placeholder early; ~100–150 lines + spec §6.3,
§6.5:41, §6.4:70. Medium risk: the body loses its result guide, so an unguided `try { Ok(x) }` gives
5107 — fixes `try { find(s) }`, not gap 2's `Ok(…)` bodies. No std overload pair differs only in a
lambda's result; corpus impact unmeasured. (b) C#'s rule: per-candidate body check needs a
speculative check leaving nothing behind (reports, decisions, captures, locals) — none exists;
large, high risk. Std-side: one `try<W>(work: Fn<(), W>)` dispatching through overloaded `op_call`s
on the returned struct hits the same 5107 for `Ok(…)` bodies.

### Async overload beside a sync one

Async: `K fn try<T, K in Persistence>(work: Fn<(), Future<T, K>, K>)`; probes in `ista async fn main`.

| sync overload | call | chosen |
|---|---|---|
| `fn try<T>(work: Fn<(), T>)` | `try { await load(x) }` | sync, then 5612/5607/5611/5616 |
| `M fn try<T, M in Mark>(work: Fn<(), T, M>)` | `try { await load(x) }` | async |
| same | `try { find(x) }` (no await) | async too (plain block made async, §6.4) |
| same | `try { load(x) }` | async |
| same | `try(async fn(): await load(x))` | sync, T := `Future<Int,"ista">` |
| same | `try(ista async fn() -> Int: await load(x))` | async |
| sync alone | `try { await load(x) }` | accepted, T := `Future<…>` |

`await` doesn't steer the choice (`blockAccepts` ignores it; `lambdaAccepts` lets `async fn` through
an open `T`); ranking decides — sync work can land on the async overload, an explicit `async fn` on
the sync one.

## 2. `?` exits and an inferred result

`constructs/closures/returns.ts` `ReturnScope`: `propagate` (118-124, from `control/propagate.ts:51`)
only records `#propagated`; `#inferred` (158-181) agrees on `[...#returned, tail]`; `#result`
(142-155) then `checkSettledExit` → `checkPropagation` (243-279) emits 5437/5404/5405. Call-guided
lambdas go through `#inScope`/`#guide`/`openAgreement` with producers as lower bounds.

`run<T,E>(Fn<(),Result<T,E>>)`, `runOpt<T>(Fn<(),T?>)` guide; `runAny<T>(Fn<(),T>)` doesn't;
`e()` gives `Result<Never, String>`.

| body | context | today |
|---|---|---|
| `Ok(parse(s)? + 1)` / `{ const v = parse(s)?; Ok(v+1) }` | `run` | 5100 'E' (+5405 vs default `E = Error`) |
| `Ok(parse(s)? + 1)` | `runAny`, const lambda, local fn, top-level fn | 5107 bare `Ok` |
| `Result.Ok(parse(s)? + 1)` | top-level | 5405: `E` defaults to `Error` |
| `find(s)? + 1` | `runOpt` | 5437: inferred `Int` |
| `fn g(x: Int?): x?` (§12:43) | top-level | 5437, as specified |
| `return Err("bad")` + tail `Ok(1)` | `run` | ok |
| `return e()` + tail `Ok(1)` | `run` | ok |
| `return e()` + tail `parse(s)` | top-level | ok |
| `return none` + tail `1` | top-level, `runOpt` | ok, `Int?` |
| `return Result.Err("bad")` + `Result.Ok(1)` | top-level, const lambda, `runAny` | 5100 'T' / 5005/5001 |
| `return e()` + `Ok(1)` / `Result.Ok(1)` | top-level, const lambda, `runAny` | 5001 |

Key: a returned `Result<Never, E>` or `None` already joins an inferred result, so "`?` exits join"
= add each exit to `#returned` as a producer (`Result<Never, E>` for an Err exit, `None` for a none
exit); agreement does the rest.

**By context.** Fixed: a lambda guided by `Result<T,E>` (`try`, `retry`); optional exits anywhere
(`fn pass(x: Int?): x?` infers `Int?`, flipping §12's example). Not fixed by joining: Result exits in
an unguided lambda, local fn or top-level fn without `->` — a tail `Ok(…)` is 5107 (§5.3) and
`Result.Ok(…)` settles `E` to `Error` before agreement; closing that means one scope result variable
every producer bounds before defaults (what `openAgreement` does for call-guided lambdas) — a
separate, larger change.

**Interactions.** Optional + Result `?` in one inferred body would silently infer `Result<…>?`
(callers then get 5436 on `?`); under a `Result` guide the `None` misfit is reported on the whole
lambda (5001) unless the new producer keeps 5437/5404/5405 at the `?` span; a declared `-> Result`
keeps 5437. `?` on a bare `Future` is warning 5406 with no exit; `(await loadR(s))?` behaves as sync;
`#orFuture` already counts `#returned`. Nested lambdas: each has its own scope; `run { [1].map {
parse(s)? }; … }` turns 5404 into a 5005/5001 mismatch unless the wording is kept. `checkSettledExit`'s
`whenSolved` becomes dead for inferred results.

**Spec.** §12:43 (returns, tail and each `?` exit determine the result; flip `pass`); §12:40 holds
for declared results; §4.4:13, §6.1:25 unchanged; banners `returns.ts:14-16`, `propagate.ts:4`.

**Peers.** TypeScript infers from every `return`; C# best common type (§12.6.3.14); Rust doesn't
infer the error type (`?` converts via `From`, E0282); Swift infers throwing from uncaught sites,
SE-0413 proposes unions of error types under `FullTypedThrows` (not in 6.0).

**Cost.** ~30–60 lines in `returns.ts` (`propagate` adds a `Produced` `{ type: Result<Never,E> | None,
span, site }` with a mismatch keeping 5404/5405/5437; `checkSettledExit` dropped or narrowed;
`Result<Never,E>` via `checker.wellKnownType`); flip 5437 tests for inferred bodies; spec §12:43.
Risk low–medium.
