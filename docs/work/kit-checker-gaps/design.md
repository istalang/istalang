---
description: final state of kit-checker-gaps — the rules each checker fix establishes, per phase — read when implementing or examining the task
status: active
last_updated: 2026-12-17
---
# kit-checker-gaps · design

## Escape words (P1a, `checker/rules/words`, `lifetimes`)
- **W1.** §6.1: a parameter that may be a function escapes when a kept or returned closure captures
  it, or when a result that holds a closure returns it. The "given" test is one condition: the
  parameter may be a function, **and** `holdsClosure(given)`, **and** the summary relates result to
  parameter by `aliases` or `reaches`. `givesParameter` drops the boolean that gated only `aliases`.
  The analysis (`readThrough`) stays as it is: it over-approximates, and the rule decides the error.
- **W2.** `holdsClosure` of `any(Trait)` is true: its value's own type is unknown and may hold one
  (one rule in `type-facts/reach.ts` `reachOf`, the single home of "may hold a closure").
- **W3.** §6.4: a parameter passed where a function argument takes an `esc` parameter is kept. The
  keep is a summary effect seen by `keepsParameter`, whether the callee is named or a parameter.
- **W4.** "which members of this type are functions" has one home (`wordsTakenBy`); `mayBeFunction`
  calls it.

## Constants (P1b, `checker/rules/computation`)
- **C1.** The constant walk takes a named function value by closing it inside its enclosing owner
  (`closedInside(named, closingIn(enclosing))`, the closing lowering uses) and accepts it when that
  gives a `function` call, which it emits. An `any`-type, union or function-type-parameter requirement
  stays open and refused. Lowering, start listing and `--const` export are unchanged.
- **C2.** A constructor call's witnesses are not calls it makes: `callsMadeWith` counts a witness as
  called only where the callee calls it, so a variant constructor with a witness default reports no
  5606. Struct literals and variant constructors follow one rule.
- **C3.** Closing a requirement to a sync witness where the requirement is async gives the witness as
  a function value converted to the async type (§6.4 conversion, as `const f: live async fn(Int) ->
  Home = Home.load` already is), not a run-time dispatch.
- **C4.** `enclosing`/`closingIn(enclosing)` is computed once for `#namedFunction` and `#defaultValue`.
- **[spec] §5.1** replaces "a trait's requirement named on a type parameter dispatches at run time, so
  it is no compile-time value" with: "a trait's requirement named on a type parameter is the function
  the instance's witness gives, where the instance is known, as in a field default at a construction
  (§17.3, §19.2)".

## Inference (P1c, `checker/calls`, `bounds`, `named-functions`)
- **I1/I2.** One rule: a placeholder (`struct{…}`, `isPlaceholder`) has no type of its own, so it never
  becomes a bound of a type parameter, at matching or at settling. The parameter settles from its other
  sources (§8.1 rule 4) and the placeholder is then judged against it, through `explainMisfit`'s
  placeholder path (`expectSettled`). Conflicts between two real types keep 5100. If §8.1 rule 3's
  wording counts a placeholder as a lower bound, it gets the same sentence **[spec, wording only]**.
- **I3.** §6.4: an overloaded function named as a value is chosen by its parameters and by what its
  result gives, against the expected function type; `takesCount` gives way to fitting each candidate's
  signature.
- **I4.** §6.4 "a method is called, never named as a value": a bare name's value candidates exclude
  functions whose first parameter is `self`.
- **I5.** A binder conflict names the side that refused (`between`), and 5507/5100 say so when the
  expected parameter types are still open, rather than asserting a type that isn't known yet.

## Any types (P1d, `checker/types`, `noted-checks`)
- **A1.** Resolving `any Trait` notes an object-safety check rather than running it inline (it reads
  the trait's method signatures, which may be the one being resolved). The noted-checks pass runs it
  once the module's signatures settle and reports 5150, the rule `resolve-type.ts` states for
  type-argument conditions. An unsafe `any X` resolves to its `any` type plus 5150.
- **A2.** The `results` and defaults cycle reports (5007, 5112) name the declaration the cycle runs
  through, rather than assuming direct recursion.
