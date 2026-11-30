# P5b QA (flaky-zihime) — cycles, diff f604ac19e..HEAD

```
VERDICT: fail (acceptance criterion "the property passes 20 000 runs" not met; plus one spec violation. The six rows' own repros are fixed.)

VIOLATIONS
0. Acceptance: "the property it came from passes 20 000 runs" — `unexplainedErrorTypes` over `brokenText` (as
   totality.test.ts's property), numRuns 20 000, seed 20261130, failed at run 19 076 with another checker
   cycle crash, in the `parameter defaults` table (not touched by P5b; same crash on f604ac19e, there with
   the older message).
   repro:    reported() (checker/check.test-kit.ts) over
             struct Order { id: String, retries: Int = o }
             const o = Order{id: "o1"}
   observed: throws "Unreachable: An entry of 'parameter defaults' was reached again while it computed, and
             the table has no stand-in" (Parameters.defaultsOf <- Computation.defaultAt <- structField)
   expected: a diagnostic, no throw (§ "a source error must produce a diagnostic"; spec has no struct-default
             cycle rule I could find — if the human wants one, that is a spec decision).
   Filed as tracker B221; run P5b's 20 000 again after it is fixed, or accept B221 as out of scope.
1. spec §8.3 (docs/spec/08-generics-and-traits/03-trait-objects.md, Conversion: "The traits are a set:
   their order doesn't matter") — an `any` pattern with an inferred trait argument must match whichever
   order the traits are written in vs. matches only in the subject's order. Masked until P5b because B188
   crashed both orders; now one order checks, the other silently falls to `_`.
   repro:    reportedCodes of this text (checker/check.test-kit.ts) — or `ista check` on it:
             trait Source<T> { fn read(self: Self) -> T }
             trait Flag { fn flag(self: Self) -> Bool }
             type Element<D> = match D:
               case any(Flag & Source<infer T>): T
               case _: String
             fn f(x: Element<any(Source<Int> & Flag)>) -> Int: x
   observed: [5001] (Element<…> is String)
   expected: [] (T = Int), as with `case any(Source<infer T> & Flag)` and as with the closed
             `case any(Flag & Source<Int>)` pattern, both of which check.
   Out of P5b's crash scope: filed as tracker B220 and pinned by an `it.fails` in totality.test.ts.

E2E TESTS ADDED
- src/compiler/checker/totality.test.ts, describe "a type match inferring one trait among two of an `any`
  type (B188)": totality in both trait orders (passes) and `it.fails` "matches the same in either order"
  (flips green when B220 is fixed → remove `.fails` and the row).
- docs/work/tracker.md: rows B220, B221.
Existing P5b tests reviewed, no duplicates added: totality.test.ts (B198/B199/B50/B188/B194 examples, the
position × form grid, backwards-order), recursive-defaults.test.ts, data-kind-bounds.test.ts, corpus
unions/invalid-member-parameters.ista.

CHECKED (all pass)
- totality.test.ts, recursive-defaults.test.ts, data-kind-bounds.test.ts: 77 tests.
- check.test.ts, order.test.ts, revisions.test.ts, type-parameters.test.ts, constructs/declarations/aliases/*,
  rules/kinds/*: 16 files, 537 tests.
- Hand probes (~65 programs; throw-free and no unexplained error type in all): defaults on enum/alias/fn/trait,
  later/self/earlier default and member-union references on struct, enum, alias, trait and fn, trait-method
  unions over enclosing parameters, depth-3 `Self.Child.Child.Child`, B188 in both orders, decision 3/4 ok-forms
  (`T is Into<T>`, `S is struct { next: S? }`, mutual `A is Into<B>, B is Into<A>`), `Self.Child` use through a
  `T.Child` value (`c.next` types as `T.Child`), decision 5's kind rule, recursive default values run end to end.
- Property at 20 000 runs: FAILED at run 19 076, see violation 0 (19 075 runs before it were clean).

UNCOVERED / AMBIGUITIES (spec, not resolved)
A. §8.1 "names only the parameters before it": a same-named *outer* type is not "the parameter". With
   `type K = Int` then `fn f<K in K | "b">(k: K) -> Int: 0`, and with `type T = Int` then
   `struct Own<T = T> { value: T }`, checking reports nothing (the union/default resolves to the outer type).
   The spec says `<T = T>` is an error without addressing an outer `T`; say which reading holds.
B. Which code reports `<S in S>`/`<K in "a" | K>`/`<T = T>` is now 4002 (unknown name) where §8.1 earlier
   cited 5135 for `S in S`; the spec only says "error", so no violation, but the message says "unknown name"
   about a name the user can see two characters earlier.
C. Revisions sweeps (revisions-1..4.sweep.test.ts), the editor suites and the corpus sweeps were not run
   (machine load; the tech-lead's verify runs them). B194 was checked only through the checker's
   diagnostics (totality.test.ts example), not through an editor query.
D. Concurrent edits: while I ran, check.test-kit.ts in this worktree was modified, uncommitted, by someone
   else (`unexplainedErrorTypes` now explains errors per item). My 20 000-run property loaded the committed
   kit; the stricter uncommitted one was not run by me.

ROOT CAUSES / DESIGN
- B220: not traced to a line (unverified guess: positional pairing of the pattern's traits with the subject's
  when one carries `infer`, while closed patterns compare as sets). Matching code is untouched by this diff.

# Re-check (04437a09a, then 84c5d9293)

```
VERDICT: fail (one new finding at 84c5d9293; B220 fixed)
```

- B220 fixed: `Flag & Source<infer T>` and `Source<infer T> & Flag` both bind `T = Int`; `it.fails` became a plain
  test and passes. Probes around it behave: wrong return type 5001, missing/extra/different trait 5001,
  one trait twice 5151, `Two<infer T, Int> & Flag` over `Flag & Two<Bool, Int>` binds, `any` conversion in
  either order checks.
- totality, recursive-defaults, aliases, kinds, check, order tests at 04437a09a: 563 pass.
- §8.1 ambiguity A (outer same-named type) now answered by the spec text; closed.

NEW VIOLATION (84c5d9293): the "never throws on broken programs" property in `totality.test.ts` is flaky,
failing in about 1 of 3 runs, because the stricter `unexplainedErrorTypes` (error in an item the parser
couldn't read explains nothing elsewhere) flags a written type no diagnostic covers.
   repro:    `unexplainedErrorTypes` (checker/check.test-kit.ts) over
             import Duration '/std/time'
             fn retry(backoff: Duration = 1s) -> Int: 1
             (the guide's default-parameters example with `from`-less import; the corpus holds this import line)
             deterministic property seed: `fc.assert(..., { numRuns: 300, seed: -1234047196, path: "65:1:5" })`
             over `brokenText([subsetSource, ...corpusTexts, ...modules])`
   observed: reported codes [2001] (the import line), unexplainedErrorTypes → ["Duration"]
   expected: [] — either the kit treats an unreadable import (an `Invalid` item) as explaining names it
             would have bound, or the checker reports the unbound `Duration`; decide which (the property must
             be deterministic-green, as the acceptance needs it at 20 000 runs).

20 000-run property (my seed 20261201, B222-style crashes skipped) ran against the committed 04437a09a kit; its
result is appended below if it finishes before this report is read. It does not cover the 84c5d9293 kit.

B222 stays out of scope per seza.

20 000-run result (seed 20261201, 04437a09a kit): FAILED early with the same class — an unexplained `Decimal`
(a name lost to a broken import), no checker crash. So no throw found, but the property cannot reach 20 000
runs green until the import case above is decided.

# Re-check 2 (42286acf8)

```
VERDICT: pass (for P5b's scope; B221/B222 value-default cycle stays out, per seza)
```

- Broken-import seed no longer fails; `totality.test.ts` 53/53 on three consecutive runs.
- Acceptance property at 20 000 runs, fresh seed 20261202, on 42286acf8's kit (the value-default cycle, B222,
  skipped as known): PASSED, 1070 s.
- Earlier violations: B220 fixed; §8.1 outer-name ambiguity answered by spec text. Remaining open: B222 only.

# Re-check 3 (dc165a507, tested in a clean detached checkout)

```
VERDICT: pass
```

- 25 files, 713 tests pass (check-totality, memo entries, constructs/declarations, check, order, rules/kinds).
- B224 (former B222) fixed: `struct Order { id: String, retries: Int = o }` + `const o = Order{id: "o1"}`
  reports 5112 + 5027 instead of throwing; same for `= o.retries`, an enum variant default, and two structs
  reading each other's constants (5112 x2, 5027 x2). Reports are identical in either asking order.
  Function defaults that merely call each other (`fn f(a: Int = g())`/`fn g() = f()`) check, as before.
- One diagnostic per bound cycle: `Self.Child.Child` -> [5137]; `S["a"]`/`keyof(T)` in a struct bound -> [5137]
  (plus the unrelated 5013 where the body reads `s.a`, which has no bound to read — consistent).
- Acceptance property, 20 000 runs, fresh seed 20261203, no known-crash skip: PASSED (518 s).
- Observation, not a finding: `struct Order { retries: Int = Order{}.retries }` checks with no report, although
  building `Order{}` would read its own default at run time. No spec rule found for a default reading its own
  struct's value; flagging for the tech-lead.
- Not verified: the main worktree has uncommitted edits by someone else (struct-constraints, known-constraints,
  common-entry-rules, program-type-rules, shortfalls) that currently break it (`withKindBound is not defined`);
  I tested only the committed tree.

# Re-check 4 (4f53906a2, clean detached checkout)

```
VERDICT: pass
```

- 42 files, 941 tests pass (check-totality, memo, declarations, check, order, kinds, types/traits, conformance).
- B218: `type Child is struct { inner is struct { next: Self.Child } }` checks clean; a struct-entry bound
  `[_] is struct {…}` and `[_] is Into<Int>` check; derived-kind rule unchanged
  (`DataKind<"live" | "simple">` pinned in data-kind-bounds.test.ts, passing).
- B221 redo: one diagnostic per cycle still: `Self.Child.Child` [5137]; `S["a"]` / `keyof(T)` / `any(Into<T>) | T`
  [5137]; with a wrong argument count beside the cycle both stay ([5137, 5020], [5106, 5020]). Reads in a body
  through a broken bound report only the unrelated 5013 (`s.a`/`c.next` has no bound to read). Same codes asked
  backwards.
- Acceptance property, 20 000 runs, fresh seed 20261204, no skips: PASSED (1062 s).
- Not a finding (test-helper artifact, identical at dc165a507): `reportedAskedBackwards` gives an extra 5019
  "'Linked' is not a type" for `trait Linked { type Child is struct { v: Int } }` + `struct Owner { type Child =
  Chain }` + `fn hold<T is Linked>()` + a call `hold<Owner>()`: the helper resolves every written-type node as a
  type, including the trait name in `T is Linked`, which the checker never does itself. No spec impact.

# Re-checks 5 and 6 (a24e63a8d decision 9, 2aff1fa9e/6db15e6db lambda fix, a72d40a81/fd16500bb walk swap)

```
VERDICT: pass for decision 9 and the lambda fix; the 20 000-run acceptance property still fails on a
pre-existing crash (new row B220 in tracker.md, uncommitted)
```

- Decision 9 (checked on clean checkouts): `fn f(x: Int = f())`, `struct Order { retries: Int = Order{id: "x"}.retries }`,
  mutual defaults (`f`/`g`), `= o` through a const, a default calling `mk(x: Order = Order{…})` all report 5112;
  naming the part (`f(1)`, `f(x: 2)` with `a` left to its default is still 5112), a call in a body only, struct
  `A{}` reading another struct's default, recursive functions with defaults, the guide's `window` check clean;
  the same codes asked backwards.
- Finding on a24e63a8d (lambda default naming its own declaration → 5112, clean before) was fixed in
  2aff1fa9e: `fn f(g: fn() -> Int = fn() -> Int: f())` and `struct S { …, g: … = fn() -> Int: S{}.n }` now check;
  mutual-through-a-lambda checks; `if true: f() else: 1` as a default stays 5112 (as decision 9 says).
- fd16500bb/a72d40a81 (walk swap): behaviour identical on my probes; 640 tests pass (check-totality, cycles,
  declarations, rules/computation, check, order).
- Spec question (not resolved): a lambda *called while the default computes*, `fn f(a: Int = (fn() -> Int: f())()) -> Int: a`
  or `[1].map(fn(x: Int) -> Int: f())`, checks, though it would run its default again before ending; §6.1 says
  "a lambda it builds may make such a call, which runs only when the lambda is called", which this case does.
  The static rule can't tell; say whether such calls should count.
- Acceptance property on fd16500bb, 20 000 runs, seed 20261207: FAILED at run 9388 with a checker throw,
  `Unreachable: An entry of 'parameters with defaults' was reached again…`, same table decision 9 added a
  stand-in to. Not introduced by P5b (throws on f604ac19e with the older message; same on 4f53906a2).
  repro:    reported() (checker/check.test-kit.ts) over
            struct Counter:
              next =(c: Counter) -> Int: 1
            import fn m() -> Int:
              const c = Counter{}
              1
  observed: throws; expected: diagnostics only (the parse errors 2001 stay).
  Needs the broken field default (`=(c: Counter) -> Int:` without `fn`) and a body constructing the struct
  (a plain `fn m` body does not throw). Filed as tracker B220 (renumbered row; check the number).
  Earlier seeds 20261202–20261206 on earlier commits had passed.

# Re-checks 7 and 8 (a13c880c6; 1a618ff1f = 3480780e3 + test commit, clean checkouts)

```
VERDICT: fail on the acceptance property only (new, pre-existing inference crash); the P5b changes pass
```

- a13c880c6: the Counter crash gives diagnostics only (5112 + the parse errors; same asked backwards);
  `(fn() -> Int: f())()` was 5112 (decision 10 as then written); lazy lambdas, `[1].map(fn…)`, calls passing the
  part, the guide's `window`, direct/struct/mutual/const cycles behave. 643 tests pass.
- 1a618ff1f (decision 10 revised: only the calls a default makes itself count, no lambda): `(fn() -> Int: f())()`,
  the struct form, lazy lambdas and `map` lambdas check clean; direct, conditional (`if true: f() else: 1`),
  struct, mutual and const-through-struct cycles still 5112; Counter gives diagnostics only; 643 tests pass.
- 20 000 runs, a13c880c6, seed 20261208: PASSED (408 s).
- 20 000 runs, 1a618ff1f, seed 20261209: FAILED at run 5665, `RangeError: Maximum call stack size exceeded` in
  inference (`fillingOf` ← `VariableBinding.lower` ← `bindLower` ← `boundVariables`). Not from P5b: same overflow
  on a13c880c6, 4f53906a2 and f604ac19e; no default or bound is involved.
  repro:    reported() (checker/check.test-kit.ts) over
            fn mixed() -> Int:
              let xs = []
              xs.push(xs)
              1
  observed: throws RangeError (stack overflow); expected: a diagnostic, no throw. With a second `xs.push("a")`
            the program reports 5310 instead (the occurs-check-like path then fires).
  Decision for the tech-lead: same totality family (an inference variable bound to itself, `let xs = []; xs.push(xs)`),
  fix in P5b or file. I filed no row (ids are taken).

# Re-check 9 (a9df73ff7, clean checkout)

```
VERDICT: pass
```

- 51 files, 1313 tests pass (check-totality, cycles, declarations, rules, check, order, revisions).
- 28 behaviour probes unchanged from earlier re-checks, each also asked backwards with the same codes and no
  unexplained error type: default cycles (`S<T = S>` 5112, `Tag<T = Tag>` 5211, guarded/two-struct/earlier-passed
  accepted), irregular defaults and aliases 5128 (incl. `P<B = Array<P>, C = Map<B, P>>`, the placeholder pun),
  B198/B48 4002, B199 / struct and trait bound cycles 5137, B188 both orders, B194, decision 5 and B218 accept,
  value-default cycles 5112 (+5027), lambda default accepted, Counter crash diagnostics only.
- The `let xs = []; xs.push(xs)` stack overflow found in re-checks 7/8 now reports 5300 (no throw).
- Acceptance property, 20 000 runs, fresh seed 20261210, no skips: PASSED (480 s).
