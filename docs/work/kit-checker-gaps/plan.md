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
Final state: `design.md`; each bullet there cites the research finding it rests on, or says what the
phase must root-cause first. Spec edits marked **[spec]** are written out in design.md; approving the
plan approves them. Each phase updates the `docs/reuse/` lines its units change. In every phase the
refactor items are its first commit, before behaviour (structural first).

## P1a · Escape words

Scope (design.md § Escape words), in order: W4 `mayBeFunction` reuses `wordsTakenBy` (refactor);
W3 root-caused first, then fixed in `unseenGiven`'s home; W1 forwarded-closure 5182; W2 `any(Trait)`
holds a closure, with `reachOf`'s three consumers checked.

Acceptance:
1. `research/repros.md` B1 checks clean; its twin returning `fn(): children()` reports 5182.
2. `fn boxesAny(f: fn() -> Int) -> any(Named): Wrap1{f: f}` reports 5182, as its struct twin does.
3. `fn k<T>(f: fn() -> T, wrap: fn(esc fn() -> T) -> T) -> T: wrap(f)` reports 5182; with `esc f`
   it checks clean.
4. The 6.x lifetimes conformance cases and the std/examples check keep their diagnostics, apart from
   the cases above.

## P1b · Compile-time constants

Scope (design.md § Constants), in order: C4 one home for `enclosing`/`closingIn` (refactor); C1
`P.load` field default in a const, **[spec]** §5.1 reworded; C2 root-caused first (why struct
literals don't report 5606), then variant constructors routed through the struct literals' path; C3
a sync `live fn` witness of an async requirement, as a `closedInside` result variant.

Acceptance:
1. B2 repro checks, builds and runs; `ista build --const app` lists `load: Home.load` and `Home.load`
   among the starts. Nested default (`Outer<Home>{}` → `W<P>{}` → `P.load`) and annotation
   `@Page<Home>{}` check. A requirement on an `any` type stays 5026.
2. `E.A()` with a field default `= P.load` or `= _load<P>`, in a const and in a plain function,
   reports no 5606; a default `= P.make()` with a live witness, built from plain code, still reports
   5606, as its struct twin does.
3. Same repro with `fn Home.load` a sync `live fn`: checks, builds, runs, and `--const` lists it.

## P1c · Inference and named overloads

Scope (design.md § Inference): I1 a placeholder's bound gives way to typed sources at matching
(5100 on `struct{…}`); I2 the same at settling, **[spec]** §8.1 rule 3; I3 an overload named as a
value is chosen by parameters and result through the existing chooser; I5 5507/5100 wording when
the expected parameter types are still open, and 5507 naming every candidate that fits (a prelude
method included) when a named value stays ambiguous.

Acceptance:
1. D1 calls report 5014/5013 naming `name`/`nmae`, and the String/Int misfit for `name: 3`.
2. `same(Params{…}, struct{nmae: 'x'})` and `box([Params{…}], struct{nmae: 'x'})` report the field
   misfit, not 5100.
3. Two user overloads `conv` differing only in result: `mk(conv)` picks the one whose result fits.
4. `Form{run: take}` with user `fn take(p: Params) -> Int` reports 5507 naming both `take`s (the
   user's and the prelude method) and suggesting a rename or a lambda.
5. `id(struct{a: 1}).a`, `same(struct{a: 1}, struct{a: 2}).a`, `ap(struct{a: 1}, fn(s): s.a)` still
   check (a placeholder alone still settles its parameter).
6. Every existing 5100/5507 conformance case keeps its code.

## P1d · Any types in their own traits

Scope (design.md § Any types): A1 object safety becomes a noted check (5007 on `-> any Shape`,
5112 on `other: any Shape`).

Acceptance:
1. `trait Shape { fn area(self: Self) -> Int; fn grow(self: Self) -> any Shape }` checks clean, and
   the parameter, mutual (`A`→`any B`→`any A`) and nested (`Array<any C>`) forms.
2. An unsafe `any X` reports 5150 once, with no extra diagnostics in the existing 5150/5151 cases.
3. A real recursive function without a return type still reports 5007; a real self-dependent default
   still reports 5112.
