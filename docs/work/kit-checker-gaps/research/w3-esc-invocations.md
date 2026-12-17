---
description: confirmed cause and fix of W3/Qp3c-1 (a parameter handed to a function value's or a requirement's `esc` parameter is never found kept) — read before changing invocations, unseen-given or the words rule's keeps
status: active
last_updated: 2026-12-17
---
# W3 / Qp3c-1 · an `esc` parameter of a function input (p1a)

## Repro (main 23b29263d)

```ista
fn k<T>(f: fn() -> T, wrap: fn(esc fn() -> T) -> T) -> T: wrap(f)        # no 5182 (expected)
fn viaFn<A>(f: fn(esc A) -> Unit, esc a: A): f(a)                          # 5183 'a' never kept (false)
trait SelfLinker { fn linkSelf(esc self: Self) }
fn runSelfLink<T: SelfLinker>(esc x: T): x.linkSelf()                      # 5183 'x' never kept (false)
```

`nodes`-grain summaries (copies.test-kit `copiesOf`), e.g. `k`:
```
calls wrap with #0 aliases f
calls wrap with #0 reachedBy f
calls wrap with #0 reaches f
result aliases wrap()
```
No effect keeps `f`.

## Cause

A call of one of the function's own function inputs (a function parameter, or a requirement on a
type parameter: a witness input) runs through `invokedHere` (calls/callbacks/invocations.ts). When
every argument relates to an input, the call is **substituted**: `unseenGiven(at, undefined, …)` is
asked with no function value, so no `kept` link is made, and the summary records an `Invocation`
that each caller fills with what it passes (substituted-invocations.ts). That is right for copies:
the caller knows the closure or witness and applies its real summary. But the words rule reads only
`summary.effects` (`keepsParameter`), so the claim the input's type makes (`esc` keeps, §6.4) was
never read at the function writing the words. The suspected gate in design.md (`calls.ts`
`calledBack`, `calledInput(…) === undefined`) is the callback path, not this one.

## Fix (built)

- Each invocation argument carries how the input takes it (`InvokedArgument.taking`, recorded
  where the call is analysed: the function type's parameters, or the required function's). Takings
  of several calls of one input join to the strongest (read < unsaid < kept), and summary equality
  compares them, so neither the order of the calls nor the fixpoint drops an `esc` (wave-1 review).
  Rejected: keeping the whole `Passing` on each argument; every reader asked only its taking, and a
  `Passing` has no join.
- `keepsParameter` (words/kept.ts) counts an invocation argument taken `esc` that is the parameter
  or holds it (`aliases`/`reaches`) as a keep. Callers still substitute: only the words read the
  claim, so no caller's copies get coarser.
- One reading of a passing's words: `argumentTaking` (types/type/functions/argument-taking.ts) → `read` | `unsaid` | `kept`;
  lifetimes reads `unsaid` as kept (leaks), words as no claim.
- Found on the way: substituted runs of an unknown function value took their arguments' passings
  from the invocation's *result* type (`typedArguments(invocation.result, …)`), so every argument
  leaked. `fn caller(h: Handlers, xs: Array<Int>): applies(h.g, xs)` (with `applies<T>(f: fn(T),
  x: T): f(x)`) got a false 5180 on `xs`; now the recorded passing is used. Pinned in
  `invalid-kept-parameters.ista` (`handsToReader`).

## Rejected

- Linking the called value to the `esc` argument in the substituted path (an effect "wrap keeps f"):
  callers applying the summary would treat their closure as holding the argument even where its own
  summary says it doesn't, coarsening every caller's copies, and a witness input has no node to link.
