---
description: final state of kit-checker-gaps — the rules each of the four checker fixes establishes — read when implementing or examining the task
status: active
last_updated: 2026-12-17
---
# kit-checker-gaps · design

## B1 · A function parameter is given only through a result that holds a closure
§6.1: passing a parameter that may be a function makes it escape when it is captured by a closure
that is kept or returned, or when it is returned in a result that holds a closure. In the words rule,
the "given" test is a single condition: the parameter may be a function, **and** the result type
holds a closure (`Lifetimes.holdsClosure`), **and** the summary relates the result to the
parameter by `aliases` or `reaches`. `givesParameter` loses its boolean that gated only `aliases`.
Real keeps (summary effects, `keepsParameter`) are unaffected. The analysis (`readThrough`) is
unchanged: it over-approximates by design, and the rule decides what is an error.

## B2 · A requirement closed at a known instance is a named function
The constant walk (`rules/computation`) accepts a named function value when closing it inside its
enclosing owner (`closedInside` / `closingIn`, the same closing lowering uses) gives a `function`
call; it emits that closed call. A requirement still open after closing (an `any` type, a union, a
type parameter of a function) stays refused. Lowering, start listing and `--const` export are
unchanged: they already take a concrete named call. `enclosing`/`closingIn` is computed in one place
for `#namedFunction` and `#defaultValue`.

Spec §5.1 replaces "a trait's requirement named on a type parameter dispatches at run time, so it is
no compile-time value" with: a requirement named on a type parameter is the function that the
instance's witness gives, where the instance is known (a field default at a construction), as in
§17.3/§19.2.

## D1 · A placeholder gives no type of its own to conflict with
In applicability, a `TypeBinder` conflict whose argument is a placeholder (`struct{…}`, `isPlaceholder`)
is not an inference conflict: the parameter settles from its other sources (§8.1 rule 4), and the
argument is then judged as a misfit, reported through the existing `explainMisfit` placeholder path
(`expectSettled`). Conflicts between two real given types keep 5100.

## D2 · Object safety is a noted check
Resolving `any Trait` no longer runs the object-safety check inline (it reads the trait's method
results, which may be the signature being resolved). `any-types` notes a check, which the noted-checks
pass runs once the module's signatures settle, reporting 5150 there — the same rule
`resolve-type.ts` states for type-argument conditions. An unsafe `any X` resolves to its `any` type
plus 5150, not the error type.
