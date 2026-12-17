# kit-checker-gaps

Goal: close every open language issue — the kit report, the language-coverage spec questions, and
the tracker's behaviour rows that are language (checker, runtime, std, codegen, spec). Inventory,
owner phase and status of each: `items.md`. Decisions: `spec-decisions.md`.

**Process:** three waves of phases, one phase per subsystem, each in its own worktree with phase
review and QA; merge review after the last merge. Related items share a phase (one root, one reading
of the area). Wave 1's phases touch disjoint subsystems and run in parallel; wave 2's build on the
wave-1 phase owning their subsystem's base (`needs` in task.yaml); wave 3 settles the spec's fences
and docs. Heavy test runs go through `herd queue`. Editor, tooling and test-infra rows stay in the
tracker (`items.md` § Not language).

Every phase:
- Items the triage marked open are first reproduced on the phase base; one found fixed gets a
  conformance case and its tracker row deleted.
- Each closed item gets a conformance case under the spec section stating its rule (its repro, with
  the outcome its decision states), and its tracker row or spec question is deleted.
- An item needing a decision (`spec-decisions.md` D…) is built as the human answered it; the phase
  edits the spec text that decision names.
- Refactors are its first commits, before behaviour (structural first); it updates the
  `docs/reuse/` lines its units change.
- An item whose cause turns out to sit in another phase's subsystem goes to the lead, not fixed
  in place.

Repros: `research/repros.md` (kit), `research/triage-*.md` (the rest). Causes and fix shapes for the
kit items: `research/*.md` and `design.md`, whose bullets cite the research they rest on.

## P1a · Escape words

Scope (design.md § Escape words), in order: W4 `mayBeFunction` reuses `wordsTakenBy` (refactor);
W3 root-caused first, then fixed in `unseenGiven`'s home; W1 forwarded-closure 5182; W2 `any(Trait)`
holds a closure, with `reachOf`'s three consumers checked. Qp3c-1 (a requirement's `esc`
parameter) is W3's rule for the other callee kind.

Acceptance:
1. `research/repros.md` B1 checks clean; its twin returning `fn(): children()` reports 5182.
2. `fn boxesAny(f: fn() -> Int) -> any(Named): Wrap1{f: f}` reports 5182, as its struct twin does.
3. `fn k<T>(f: fn() -> T, wrap: fn(esc fn() -> T) -> T) -> T: wrap(f)` reports 5182; with `esc f`
   it checks clean. `fn viaFn<A>(f: fn(esc A) -> Unit, esc a: A): f(a)` and Qp3c-1's requirement
   form get no 5183.
4. The 6.x lifetimes conformance cases and the std/examples check keep their diagnostics, apart from
   the cases above.

## P1b · Constants and field defaults

Scope (design.md § Constants), in order: C4 one home for `enclosing`/`closingIn` (refactor); C1
`P.load` field default in a const, **[spec]** §5.1 reworded; C2 root-caused first (why struct
literals don't report 5606), then variant constructors routed through the struct literals' path; C3
a sync `live fn` witness of an async requirement, as a `closedInside` result variant; B99, B100,
B101 (field defaults reported 5112); B650 (two 5607 on one span, the `callsMadeWith` seam C2 reads).

Acceptance:
1. B2 repro checks, builds and runs; `ista build --const app` lists `load: Home.load` and `Home.load`
   among the starts. Nested default (`Outer<Home>{}` → `W<P>{}` → `P.load`) and annotation
   `@Page<Home>{}` check. A requirement on an `any` type stays 5026.
2. `E.A()` with a field default `= P.load` or `= _load<P>`, in a const and in a plain function,
   reports no 5606; a default `= P.make()` with a live witness, built from plain code, still reports
   5606, as its struct twin does.
3. Same repro with `fn Home.load` a sync `live fn`: checks, builds, runs, and `--const` lists it.
4. B99, B100, B101, B650 repros give their stated outcome.

## P1c · Overloads and misfits

Scope (design.md § Inference): I1 a placeholder's bound gives way to typed sources at matching
(5100 on `struct{…}`); I2 the same at settling, **[spec]** §8.1 rule 3; I3 an overload named as a
value is chosen by parameters and result through the existing chooser; I5 5507/5100 wording when
the expected parameter types are still open, and 5507 naming every candidate that fits (a prelude
method included) when a named value stays ambiguous; B227, B239 (an arity mismatch or a lone
candidate reports its own misfit, not 5003/5100/5002); B176 ("Expected Never, found Int").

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
7. B227, B239, B176 repros report the misfit of the candidate the call names.

## P1d · Any types and traits

Scope (design.md § Any types): A1 object safety becomes a noted check (5007 on `-> any Shape`,
5112 on `other: any Shape`); B232 (an imported trait's coherence, 5141); B156 (the witness retry at
the host site goes through the one witness search); B261; B189 and B262 (fixed: regression cases).

Acceptance:
1. `trait Shape { fn area(self: Self) -> Int; fn grow(self: Self) -> any Shape }` checks clean, and
   the parameter, mutual (`A`→`any B`→`any A`) and nested (`Array<any C>`) forms.
2. An unsafe `any X` reports 5150 once, with no extra diagnostics in the existing 5150/5151 cases.
3. A real recursive function without a return type still reports 5007; a real self-dependent default
   still reports 5112.
4. B232, B156, B261 repros give their stated outcome; B189, B262 each pinned by a case.

## P1e · Select and disposal

Scope: Qp3e-1 + B651 (a losing case's take), Qp4a-1 + B900 (a winning case's call argument), B550,
B800. Decisions D… per `spec-decisions.md` § select.

Acceptance: each repro gives the outcome its decision states (Qp3e-1's `box` still holds 5; B900's
log has no `held:` past the call's end); B550's panic names `onAwait`; B800's marked case passes.

## P1f · Std checked as user code

Scope: B113 (std bodies go unchecked outside std's own tests), B114 (`check` on a std file), B267
(the errors inside `src/stdlib`). A checker false positive found in std goes to the lead.

Acceptance: `ista check` and `ista run` report a type error and a name error put in a std body (no
`Unreachable`); `ista check src/stdlib/time/time.ista` and the whole `src/stdlib` check clean.

## P1g · Codegen and definition

Scope: B400 (V8 `is_int26` crash on the emitted module), B263 (validation checks an entry against
whether its function is shared).

Acceptance: B400's repro runs on Node 26 arm64; a Definition with a shared function's entry
mismatched fails validation with a named error.

## P1h · Spec statements

Scope: every item in `spec-decisions.md` § Close without change: spec text, plus a conformance case
where none pins the behaviour; Qp3i-21 gets a test holding the spec's prelude fragment to the
prelude source.

Acceptance: each item's spec section states the rule; its case passes; the prelude test fails on a
drifted fragment.

## P2a · Lifetimes through joins and cycles

Scope: B202, B87 (one "may give back" fact that survives joins, fields and parameters), B258,
Qp3c-2 (`WeakRef.deref()` and the cycle rule), Qp3c-3 (what a future holds, one general rule).

Acceptance: B202's and B87's still-missed forms (joined argument, joined local, field callback,
`any(Homed)` witness, joined callback) report; Qp3c-2's and Qp3c-3's examples give their decided
outcome; the 6.x and 16 conformance cases keep their diagnostics otherwise.

## P2b · Inference order and settling

Scope: B106, B191, B905, B906, B908 (one "settle now" for a local), B260, B907, B702.

Acceptance: each repro checks or reports as its row states; a method call and its plain-call twin
(B906) give the same outcome; B191's result no longer depends on member order; B702 lowers.

## P2c · Agreeing values and literals

Scope: B235, B236, B238, B243, B450, B185, B208.

Acceptance: each repro gives the outcome its row or decision states; `if k: o() else: e()` and
`[o(), e()]` agree (B236).

## P2d · Type match and conditions

Scope: B139, B170, B242, B257, B700, B701, B902, B600, B259, Qp4d-1, Qp3f-1.

Acceptance: each repro gives the outcome its row or decision states.

## P2e · Marks and kinds

Scope: B145, B196, B200, B245, B804.

Acceptance: each repro gives the outcome its row or decision states; B245's rename leaves no
punned name in source or spec.

## P2f · Visible copies

Scope: B500, B901, B903, B268.

Acceptance: each repro gives the outcome its row or decision states; `clone(tail)` gets no 5233.

## P2g · Crash-mode re-runs

Scope: B301, B805, B803.

Acceptance: B301's and B805's `spawnCrashingEveryAwait` repros pass; live contexts can run in crash
mode and B803's opt-out marker is gone.

## P2h · Async traces

Scope: Qp3g-1 (+ F35): an `Error`'s trace across awaits, as decided.

Acceptance: Qp3g-1's example lists the decided frames before and after the commit.

## P2i · Std modules

Scope: time (Qp3i-9, 10, 11, 15, subtraction), strings and regex (Qp3i-13, 14, `Array.indexOf`
from), JSON (B850, B851, Qp3i-19), NaN, equality and array contracts (Qp3i-1, 2, 3, 5, 7), Float
`-0.0` text.

Acceptance: each item's example gives its decided outcome, as a std conformance case.

## P2j · Taking a Result's value

Scope: Qp6-1 + Q141, as decided; std's hand-rolled unwraps replaced.

Acceptance: `Int.parse("12")!` gives the `Int` (or the decided form); no std or conformance file
keeps a hand-rolled unwrap-or-panic.

## P3 · Spec fences and docs

Scope: B14 (spec and guide fences check clean; `uncheckedExamples` empty), `architecture.md` and
`docs/reuse` reconciled, `done/language-coverage/spec-questions.md` emptied.

Acceptance: `check.test.ts` with an empty `uncheckedExamples`; citations check passes.
