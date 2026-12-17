# kit-checker-gaps

Goal: close every open language issue — the kit report, the language-coverage spec questions, and
the tracker's behaviour rows that are language (checker, runtime, std, codegen, spec). Inventory,
owner phase and status of each: `items.md`. Decisions: `spec-decisions.md`.

**Process:** three waves of phases, one phase per subsystem, each in its own worktree, with phase
review and QA (p1h: review only, its conformance cases are its check). `items.md` is the single owner
map; a phase's scope is its line there, and the sections below hold its acceptance.
- **Decisions gate the fork:** a phase forks only once every `D<n>` its items.md line lists is
  recorded as decided in `spec-decisions.md`.
- **Wave 1** phases touch disjoint subsystems and run in parallel.
- **Release per phase** (human, 2026-12-17): each phase merged with green checks goes to main at
  once; the task branch then continues from main.
- **Between waves:** a merge review of the merged wave-1 base; then the lead writes each wave-2
  phase's `design.md` section from its triage (shared roots named: one "may give back" fact for
  B202/B87, one "settle now" for B905–B908, one producer link for B236/B238), and has them
  plan-reviewed, before wave 2 forks. p1d waits for the implements-clause task (human, 2026-12-17),
  so the wave-1 merge review covers the rest; only p2e, whose B145 rests on the same proposal,
  waits for p1d.
- **Wave 2** phases build on that base and run in parallel; a merge review of the merged wave-2
  base precedes p3.
- **Wave 3** (p3) runs alone: the `Fn` slot rename sweeps names every phase uses.
- Final merge review over the task branch.
- Heavy test runs go through `herd queue`. Editor, tooling and test-infra rows stay in the tracker.

Every phase:
- Reproduces its items on its base first (`research/repros/`); one found fixed gets a conformance
  case and its row deleted.
- Closes each item with a conformance case under the spec section stating its rule (its repro, with
  the outcome its decision states) and deletes its tracker row or spec question.
- Builds decided items as recorded, editing the spec text the decision names.
- Lands refactors first (structural first) and updates the `docs/reuse/` lines its units change.
- Sends an item whose cause sits in another phase's subsystem to the lead, not fixed in place.

Repros: `research/repros.md` (kit), `research/repros/` (the rest). Causes and fix shapes:
`research/*.md`, and `design.md`, whose bullets cite the research they rest on.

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
the expected parameter types are still open, 5507 when no candidate fits, and 5503 naming every
candidate that fits (a prelude method included) when a named value stays ambiguous; B227, B239 (an arity mismatch or a lone
candidate reports its own misfit, not 5003/5100/5002).

Acceptance:
1. D1 calls report 5014/5013 naming `name`/`nmae`, and the String/Int misfit for `name: 3`.
2. `same(Params{…}, struct{nmae: 'x'})` and `box([Params{…}], struct{nmae: 'x'})` report the field
   misfit, not 5100.
3. Two user overloads `conv` differing only in result: `mk(conv)` picks the one whose result fits.
4. `Form{run: take}` with user `fn take(p: Params) -> Int` checks (the prelude `take` gives a
   future, so I3 picks the user's); two candidates that both fit report 5503 naming each where it
   is declared, prelude ones included.
5. `id(struct{a: 1}).a`, `same(struct{a: 1}, struct{a: 2}).a`, `ap(struct{a: 1}, fn(s): s.a)` still
   check (a placeholder alone still settles its parameter).
6. Every existing 5100/5507 conformance case keeps its code.
7. B227, B239 repros report the misfit of the candidate the call names.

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

Scope: `items.md` p1e.

Acceptance: each repro gives the outcome its decision states (Qp3e-1's `box` still holds 5; B900's
log has no `held:` past the call's end); B550's panic names `onAwait`; B800's marked case passes.

## P1f · Std checked as user code

Scope: `items.md` p1f.

Acceptance: `ista check` and `ista run` report a type error and a name error put in a std body (no
`Unreachable`); `ista check src/stdlib/time/time.ista` and the whole `src/stdlib` check clean.

## P1g · Codegen, definition and keys

Scope: `items.md` p1g.

Acceptance: B400's repro runs on Node 26 arm64; a Definition with a shared function's entry
mismatched fails validation with a named error; B142's repro keys each segment apart.

## P1i · Parser

Scope: `items.md` p1i.

Acceptance: B217's repro parses as its row states, and the parser's existing cases are unchanged.

## P1h · Spec statements

Scope: `items.md` p1h.

Acceptance: each item's spec section states the rule; its case passes; the prelude test fails on a
drifted fragment.

## P2a · Lifetimes through joins and cycles

Scope: `items.md` p2a.

Acceptance: B202's and B87's still-missed forms (joined argument, joined local, field callback,
`any(Homed)` witness, joined callback) report; Qp3c-2's and Qp3c-3's examples give their decided
outcome; the 6.x and 16 conformance cases keep their diagnostics otherwise.

## P2b · Inference order and settling

Scope: `items.md` p2b.

Acceptance: each repro checks or reports as its row states; a method call and its plain-call twin
(B906) give the same outcome; B191's result no longer depends on member order; B702 lowers.

## P2c · Agreeing values and literals

Scope: `items.md` p2c.

Acceptance: each repro gives the outcome its row or decision states; `if k: o() else: e()` and
`[o(), e()]` agree (B236).

## P2d · Type match and conditions

Scope: `items.md` p2d.

Acceptance: each repro gives the outcome its row or decision states; an emptied meet has one
representation, shown by its operator spelling in B176's misfit and reported as empty per D15.

## P2e · Marks and kinds

Scope: `items.md` p2e.

Acceptance: each repro gives the outcome its row or decision states.

## P2f · Visible copies

Scope: `items.md` p2f.

Acceptance: each repro gives the outcome its row or decision states; `clone(tail)` gets no 5233.

## P2g · Crash-mode re-runs

Scope: `items.md` p2g.

Acceptance: B301's and B805's `spawnCrashingEveryAwait` repros pass; live contexts can run in crash
mode and B803's opt-out marker is gone.

## P2h · Async traces

Scope: `items.md` p2h.

Acceptance: Qp3g-1's example lists the decided frames before and after the commit.

## P2i · Std modules

Scope: `items.md` p2i.

Acceptance: each item's example gives its decided outcome, as a std conformance case.

## P2j · Taking a Result's value

Scope: `items.md` p2j.

Acceptance: `Int.parse("12")!` gives the `Int` (or the decided form); no std or conformance file
keeps a hand-rolled unwrap-or-panic.

## P3 · Kind slot rename and docs

Scope: `items.md` p3.

Acceptance: no punned `Kind`/`simpleKind` name left in source or spec (D29); `check.test.ts` with
an empty `uncheckedExamples`; citations check passes.
