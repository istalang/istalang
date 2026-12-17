---
description: plan for kit-checker-gaps — checker fixes for escape words, compile-time constants, inference and any-type resolution, with the bugs found researching them — read before working on the task
status: active
last_updated: 2026-12-17
---
# kit-checker-gaps

**Process:** four parallel phases, one per checker subsystem, each in its own worktree with a
phase review and QA; merge review after the last merge. Related bugs share a phase (one root, one
reading of the area). The subsystems don't share files, so nothing is sequential. Heavy test runs
go through `herd queue`.

Repros: `research/repros.md`. Causes, fix shapes and rejected options: `research/*.md`.
Final state: `design.md`. Spec edits marked **[spec]** are proposed with the plan, and approving
the plan approves them.

## P1a · Escape words

Scope (design.md § Escape words): W1 forwarded-closure 5182; W2 `any(Trait)` holding a closure;
W3 a parameter given to an `esc` parameter of a function argument; W4 `mayBeFunction` reuses
`wordsTakenBy`.

Acceptance:
1. `research/repros.md` B1 checks clean; its twin returning `fn(): children()` reports 5182.
2. `fn boxesAny(f: fn() -> Int) -> any(Named): Wrap1{f: f}` reports 5182, as its struct twin does.
3. `fn k<T>(f: fn() -> T, wrap: fn(esc fn() -> T) -> T) -> T: wrap(f)` reports 5182; with `esc f`
   it checks clean. (If the code shows W3 already reports, the phase records the case as a
   regression test and says so.)

## P1b · Compile-time constants

Scope (design.md § Constants): C1 `P.load` field default in a const; C2 5606 on an enum variant
whose field default names a witness; C3 a sync `live fn` witness of an async requirement in a
default; C4 one home for `enclosing`/`closingIn`. **[spec]** §5.1 reworded (design.md).

Acceptance:
1. B2 repro checks, builds and runs; `ista build --const app` lists `load: Home.load` and `Home.load`
   among the starts. Nested default (`Outer<Home>{}` → `W<P>{}` → `P.load`) and annotation
   `@Page<Home>{}` check. A requirement on an `any` type stays 5026.
2. `E.A()` with a field default `= P.load` or `= _load<P>`, in a const and in a plain function,
   reports no 5606.
3. Same repro with `fn Home.load` a sync `live fn`: checks, and `--const` lists it.

## P1c · Inference and named overloads

Scope (design.md § Inference): I1 a placeholder argument gives no bound (5100 on `struct{…}`);
I2 the same rule at settling (`same(Params{…}, struct{nmae})`); I3 an overload named as a value is
chosen by its parameters and its result; I4 a bare name's value candidates exclude methods
**[spec §6.4 confirms]**; I5 5507 and 5100 wording when parameters are open, and a conflict names
the side that refused.

Acceptance:
1. D1 calls report 5014/5013 naming `name`/`nmae`, and the String/Int misfit for `name: 3`.
2. `same(Params{…}, struct{nmae: 'x'})` and `box([Params{…}], struct{nmae: 'x'})` report the field
   misfit, not 5100.
3. Two user overloads `conv` differing only in result: `mk(conv)` picks the one whose result fits.
4. `Form{run: take}` with user `fn take(p: Params) -> Int` checks (the prelude method `take` is not a
   candidate).
5. Every existing 5100/5507 conformance case keeps its code.

## P1d · Any types and signature cycles

Scope (design.md § Any types): A1 object safety becomes a noted check (5007 on `-> any Shape`,
5112 on `other: any Shape`); A2 the 5007/5112 cycle reports name what the cycle runs through.

Acceptance:
1. `trait Shape { fn area(self: Self) -> Int; fn grow(self: Self) -> any Shape }` checks clean, and
   the parameter, mutual (`A`→`any B`→`any A`) and nested (`Array<any C>`) forms.
2. An unsafe `any X` reports 5150 once, with no extra diagnostics in the existing 5150/5151 cases.
3. A real recursive function without a return type still reports 5007; a real self-dependent default
   still reports 5112.
