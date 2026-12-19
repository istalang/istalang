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
  so the wave-1 merge review covers the rest; B145, which rests on the same proposal, moved into
  p1d, and nothing in wave 2 waits for it.
- **Wave 2** phases build on that base and run in parallel; a merge review of the merged wave-2
  base precedes p3.
- **Wave 3** (p3) runs alone: the `Fn` slot rename sweeps names every phase uses.
- Final merge review over the task branch.
- Heavy test runs go through `herd queue`. Editor, tooling and test-infra rows stay in the tracker.

Every phase:
- Reproduces its items on its base first (`research/repros/`); one found fixed gets a conformance
  case and its row deleted.
- Closes each item with a conformance case under the spec section stating its rule (its repro, with
  the outcome its design.md bullet states) and deletes its tracker row or spec question.
- Builds decided items as recorded, editing the spec text the decision names.
- Lands refactors first (structural first) and updates the `docs/reuse/` lines its units change.
- Sends an item whose cause sits in another phase's subsystem to the lead, not fixed in place.

## Seams

Surfaces two wave-2 phases touch: one owner builds, the others state the hook they need and send a
change inside it to the lead.
- Settling (`types/inference/settling/`, `wiring/body/scopes/`): p2b. p2c's A1 relies on rule 5
  calling `defaultOf` after every producer is registered.
- Callee closure (`rules/reach/callee-closure.ts`, generalized): p2k; read by reach, expansion,
  any-entries, reduction requirements and lifetimes' transients.
- Checker input `isTestModule`: p2j (U0); read by D31 and B804, both p2j.
- `TypeRules` bounds (`openBoundOf`, `knownBoundsOf`): p2d (T1 extends `openBoundOf`); p2c's A3
  reads them.
- Lifetimes summaries (`rules/lifetimes/summaries/`): p2a; p2f's F1 adds `mut`-parameter openings
  through the existing `Opening` item.
- Lifetimes' transients (`rules/lifetimes/lifetimes.ts`): p2a; p2k's E2 reads them through the
  callee closure and states its hook there.
- Traces (`run/compiled/traces.ts`): p2h; p2j's U3 adds the hidden-frame reason (a prelude-private function shows no frame), which p2h builds on.
- Snapshot body (`definition/formats/format.ts`): p2g (R2, R3) and p2h (H2, H4) may change it.
  Each phase that changes it bumps the format's version on its rebase; p2h states before building
  whether H2 changes it, and checks H2's re-run claim against p2g's contract.

Repros: `research/repros.md` (kit), `research/repros/` (the rest). Causes and fix shapes:
`research/*.md`, and `design/<phase>.md` (index: `design.md`), whose bullets cite the research they rest on.

## P1a · Escape words

Scope (design/p1a-escape-words.md), in order: W4 `mayBeFunction` reuses `wordsTakenBy` (refactor);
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

Scope (design/p1b-constants.md), in order: C4 one home for `enclosing`/`closingIn` (refactor); C1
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

Scope (design/p2b-inference.md): I1 a placeholder's bound gives way to typed sources at matching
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

Scope (design/p1d-any-types.md): A1 object safety becomes a noted check (5007 on `-> any Shape`,
5112 on `other: any Shape`); B232 (an imported trait's coherence, 5141); B156 (the witness retry at
the host site goes through the one witness search); B261; B189 and B262 (fixed: regression cases);
Qp4d-2; K1 · B145 (D27, on proposal 29's implication edge).

Acceptance:
1. `trait Shape { fn area(self: Self) -> Int; fn grow(self: Self) -> any Shape }` checks clean, and
   the parameter, mutual (`A`→`any B`→`any A`) and nested (`Array<any C>`) forms.
2. An unsafe `any X` reports 5150 once, with no extra diagnostics in the existing 5150/5151 cases.
3. A real recursive function without a return type still reports 5007; a real self-dependent default
   still reports 5112.
4. B232, B156, B261 repros give their stated outcome; B189, B262 each pinned by a case.
5. B145 (`b145`): `h<U: Tag>(w: W<U>) -> Int: f(w)` is 5134, and checks with
   `U: Tag & DataKind<Never>` or a mark (design/p1d-any-types.md · K1).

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

Wave 2: each phase's scope is its `items.md` line (items, repro dirs, debts); its acceptance is
the outcome each item's bullet in its `design/<phase>.md` states, shown by that item's repro or case, plus what
follows.

## P2a · Lifetimes through joins and cycles

Acceptance: design/p2a-lifetimes.md L0–L4: a future holds only the transients code handed to unseen calls may reach (L3, D24); B202's and B87's still-missed forms (joined
argument, joined local, field callback, `any(Homed)` witness, joined callback) report 5720/5721;
the weak-self `deref()` local (Qp3c-2) checks; the 6.x and 16 conformance cases keep their
diagnostics otherwise.

## P2b · Inference order and settling

Acceptance: design/p2b-inference.md S0–S6: `b106b`, `b191` (both orders), `b905`, `b907`,
`b200`, `b260` check; a method call and its plain-call twin (B906) agree; B908's
`h(xs[0] + 1, &xs, none)` gives 5310; `take(id(([])))` and `take(id([]))` both report 5100, never a mistake left unreported (B702, §8.1); `const timer =
time.delay(1s)` in simple code is 5613 (B196); each debt its line names has a case.

## P2c · Agreeing values and literals

Acceptance: design/p2c-agreeing-values.md A0–A5: `b235b` checks with no written result; `if k: o()
else: e()` and `[o(), e()]` agree (B236); `Result<Int, Never>` and `Result<Never, String>` join to
`Result<Int, String>`; `[(1, 20), (none, none)]` is `Array<(Int?, Int?)>`; `[bD(), bD()]` is
`Array<Box<"draft">>`; all four `b185` forms check.

## P2d · Type match and conditions

Acceptance: design/p2d-type-match.md T7 (landed first), T1–T6: `b100` and `b139`–`b139c` check, `b101` is 5112 (D33), `b139d` (a template over an unreduced match's bound) is 5060 as over any `T: Int | String`;
`U & { y: String }` under `U: { x: Int }` and `Int & String` are reported where written (D15);
B176's misfit spells `Int & (Int,)`; `[P in K]` over a member parameter is 5135; B257 warns 5401;
B700 reports 5416; `inf` is 5892 (D21); `update-copy` is 5840 under `x: Int`.

## P2f · Visible copies

Acceptance: design/p2f-visible-copies.md F1, F2, F3, F5: `b500` gives 5230 at the argument; the
`ista async` twin in `b901` gives 5230 (D26); `clone(tail)` gets no 5233 and
`native-parts.test.ts` runs without its carve-out; two conversions of one function are `==`.

## P2g · Crash-mode re-runs

Acceptance: design/p2g-crash-mode.md R1–R3: B301's and B805's repros pass under
`spawnCrashingEveryAwait`; every `#@ modes: -crashEveryAwait` opt-out R3 names is gone, except tests counting a crashing caller's mock calls, which a re-run calls again (§14); a mocked
receive losing a `select` consumes nothing (p1e debt).

## P2h · Async traces

Acceptance: design/p2h-async-traces.md H1–H5: Qp3g-1's example lists the whole await chain before
and after the commit, alike under `crashEveryAwait`; an un-awaited `start` ends at its own frame;
the dropped-resolver panic's trace stands where it was let go, with no `handedTo` string in runtime state; a deep value in a
test panics through the form H5 chose.

## P2i · Std modules

Acceptance: design/p2i-std-modules.md S1–S8: each decision's example as a std test; both `failing`
marks in `json.test.ista` go.

## P2j · Taking a Result's value

Acceptance: design/p2j-result-value.md U0–U5: `Int.parse("12")!` gives the `Int` (`un`);
`!` on an `Err` panics with its error's text at the `!` site; a non-`Stringable` `E` is refused
naming `match`; no 5411 in a test module; `b804`'s `a.test.ista` checks in a project; no std or
conformance file keeps a hand-rolled unwrap-or-panic or `assertOk`.

## P2k · Callee closure

Acceptance: design/p2k-callee-closure.md E0–E2: one closure algorithm over callees (reach,
expansion, any-entries, reduction requirements) with unchanged behaviour; `rec(1, 0)`, `g(1, 0)`,
`h(1, 0)` give 5106 (B259); Qp3c-3 per D24: a repro whose verdict changes and the narrower
transients, or the §16 rule stated and "no observable change" recorded.

## P2l · Ista-apps reports

Acceptance: design/p2l-ista-apps.md I1–I3: `i1` and its `runtime.delegate` variant check clean, a
direct `P.load` keeps 5607; the `i2` host (`host.md`) with `job` answers with no crash; `i5` builds with `--const page`
and its lambda keyed.

## P3 · Kind slot rename and docs

Scope: `items.md` p3.

Acceptance: no punned `Kind`/`simpleKind` name left in source or spec (D29); `check.test.ts` with
an empty `uncheckedExamples`; citations check passes.

## P4 · Lead debts

Scope: the open `debts.md` lines owned by the lead or left unpaid by a merged phase: `callValue.async`
beside `isAsyncCall` (wave-1 review); `Result<Int, Never>` overload choice (p2j QA); cohesion's three
hits (p2l); a whole program's markers fitted by its chapter's runner (p2j reopen); ambient
`running`/`anyRunning` answers kept out of memoized consumers, or the pattern removed (p2d review);
the `revisions-2` type-matches crash, seed `659750202` (p2a). Runs beside P3 in its own worktree.

Acceptance: each line's repro or case passes and the line is ticked with where it was paid;
`npm run cohesion` passes with `tsm` on `PATH`; the chapter runner fails on an unmarked warning in a
`whole` program.

## P5 · Last debts

Scope: the open `debts.md` lines left after P4: the mapped field read by no source and its rename
(was P3's); a borrowed parameter's local alias written by a closure given back (p2f reopen, a test
build panics); member completion leaving state behind its probe (p2f reopen, `member.test.ts` fails
on the task branch).

Acceptance: each line's repro is a case that passes, and the line is ticked with where it was paid;
`aliasOf`'s caller gets its copy demand (no test-build panic); completing `self.n` in
`invalid-getters.ista` offers the same after any other probe as alone; renaming `S`'s field renames
a `[F in keyof(S)]` field's reads.

## P6 · Function parameters in a type match

Scope: F39 by D36 (design/p6-function-parameters-match.md): a type `match`'s `...infer` at `Fn`'s
parameters binds them as one tuple; `/std/testing`'s `Mock` holds its calls typed and the
`_metCalls` transient goes, which settles B910.

Acceptance: `ArgsOf<fn(String, mut Int) -> Bool>` is `(String, mut Int)`, `ArgsOf<fn() -> Unit>` is
`()`, an `ista fn` matches through `Fn<...infer A, …>`, a `&` parameter falls through, and inside
`fn f<...A, R>(g: Fn<A, R>)` `ArgsOf<Fn<A, R>>` fits `A` both ways; `testing.ista` has no `_metCalls`
or `_offer`; `invalid-own-future-released.ista` checks with no `known-bug` marker; every existing
mock and `calls` test passes unchanged.
