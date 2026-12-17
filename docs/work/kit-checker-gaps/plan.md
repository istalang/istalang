---
description: plan for kit-checker-gaps — four checker fixes (5182 forwarded closure, 5026 static default in a const, 5100 on anonymous struct args, 5007 on self-referencing any) — read before working on the task
status: active
last_updated: 2026-12-17
---
# kit-checker-gaps

**Process:** one phase, forked, with a phase review and QA; no merge review (the phase review sees
the whole diff). Each fix is researched and was tried as a patch: four small, independent edits
in the checker, smaller than the cost of four branches. Review is kept because B1 relaxes a
soundness rule (lifetimes) and B2 widens what a constant's start keys hold.

Repros: `research/repros.md`. Causes and fix shapes: `research/*.md`. Final state: `design.md`.

## P1 · Four checker fixes

Scope (design.md § B1, B2, D1, D2):
- B1: the words rule treats a parameter as given only when the result can hold a closure, for both
  `aliases` and `reaches`.
- B2: a field default naming a requirement through a type parameter (`P.load`) is a compile-time
  function value when it closes to a function at the instance; spec §5.1 reworded to match.
- D1: an anonymous `struct{…}` argument that fails to fit its inferred parameter reports the
  field misfit, not 5100.
- D2: `any Trait` checks its object safety after signatures settle, so a trait's method may
  return or take `any` of its own trait.

Acceptance criteria (conformance cases, `.ista` text in, diagnostics/value out):
1. B1 repro checks clean; a twin returning `fn(): children()` still reports 5182.
2. B2 repro checks, builds and runs; `ista build --const app` lists `Home.load` under `load` and
   among the starts. Nested default (`Outer<Home>{}` → `W<P>{}` → `P.load`) and an annotation
   `@Page<Home>{}` check too. A requirement on an `any` type stays refused (5026).
3. D1: `ask(form, struct{nmae: 'x'})` reports 5014/5013 naming `name`/`nmae`;
   `ask(form, struct{name: 3})` reports the String/Int misfit. Every existing 5100 case unchanged.
4. D2: `trait Shape { fn area(self: Self) -> Int; fn grow(self: Self) -> any Shape }` checks clean,
   as do the parameter, mutual (`A`→`any B`→`any A`) and nested (`Array<any C>`) forms; an unsafe
   `any X` still reports 5150.
