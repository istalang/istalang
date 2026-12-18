---
description: final state of kit-checker-gaps — the rules each checker fix establishes, per phase, with the research each rests on — read when implementing or examining the task
status: active
last_updated: 2026-12-17
---
# kit-checker-gaps · design

Research files: `5182` = `research/forwarded-closure-5182.md`, `5026` =
`research/static-field-default-5026.md`, `D` = `research/diagnostics-d1-d2.md`. "Root-cause first"
marks an item the research only observed: its phase finds the cause before changing code, and
raises a cause that doesn't fit the rule below to the lead.

## Escape words (P1a, `checker/rules/words`, lifetimes)
- **W4 (refactor).** "May a value of this type be a function" has one home, `mayBeFunction`, beside
  `wordsTakenBy` (`words-taken.ts`), which reads the same members; it can't be expressed through
  `wordsTakenBy` (`Int | fn` takes `esc`, `Struct | fn` both). [5182, quality notes]
- **W1.** §6.1: a parameter that may be a function escapes when a kept or returned closure captures
  it, or a result holding a closure returns it. The words rule's "given" test is one condition: may
  be a function **and** `holdsClosure(given)` **and** the summary relates result to parameter by
  `aliases` or `reaches`. `givesParameter` drops the boolean that gated only `aliases` (`kept.ts`).
  `readThrough` is unchanged: it over-approximates, and the rule decides the error. Verified: repro
  clean, `givesCapture` twin still 5182, 6873 tests unchanged. [5182 §fix]
- **W2.** `any(Trait)` may hold a closure: its value's own type is unknown. The rule lives in
  `reachOf`'s reading of `any` (`type-facts/reach.ts`), the single home of "may hold a closure". Its
  three consumers take the change: `Lifetimes.holdsClosure`, `summaries/escaping.ts`,
  `analysis/state/nodes.ts`; the phase checks each against its conformance cases. [5182, quality
  notes; consumers from plan review]
- **W3 + Qp3c-1 (root-caused in p1a: `research/w3-esc-invocations.md`).** §6.4: a parameter passed
  where a function input (a function parameter, or a requirement's witness) takes an `esc` parameter
  is kept, the input's words being a claim callers trust. Such a call is substituted by callers, so it
  records an `Invocation`, not an effect; each invocation argument carries how the input takes it
  (`InvokedArgument.taking`), and `keepsParameter` counts one taken `esc` that is or holds the
  parameter. One reading of a passing's words, `argumentTaking` (`argument-taking.ts`, beside `Passing`: read,
  unsaid or kept), serves lifetimes and words alike; takings from several calls join to the strongest, and a
  summary's equality compares them.

## Constants (P1b, `checker/rules/computation`)
- **C4 (refactor).** `enclosing` / `closingIn(enclosing)` is computed once for `#namedFunction` and
  `#defaultValue`. [5026, quality 3]
- **C1.** The constant walk takes a named function value by closing it inside its enclosing owner
  (`closedInside(named, closing, checker)`, the closing lowering uses) and accepts it when that gives a
  `function` call, which it emits as `{kind: 'named', call: closed}`. An `any`-type, union or
  function-type-parameter requirement stays open and refused. Lowering, start listing and `--const`
  export are unchanged. Verified: repro checks, builds, runs, `--const` lists `Home.load`; nested
  default and annotation forms check. [5026 §fix]
- **[spec] §5.1.** Replace "a trait's requirement named on a type parameter dispatches at run time, so
  it is no compile-time value" with: "a trait's requirement named on a type parameter is the function
  its instance's witness gives, where the instance is known, as in a field default at a construction
  (§17.3, §19.2); elsewhere it dispatches at run time, so it is no compile-time value."
- **C2 (root-cause first).** A variant constructor and a struct literal with the same field default
  follow one rule for 5606. The phase first finds why the struct literal doesn't report (research:
  likely `callsMadeWith`, `surface/calls/call-walks.ts`, counts every witness of a constructor call)
  and routes variants through the struct literals' path. `callsMadeWith` has three consumers
  (`call-kinds.ts`, `rules/reach/index.ts` — whose invariant is "what one counts the other makes" with
  lowering's closing — and `data-kinds.ts`); if the fix must change what it counts rather than route
  variants, the phase stops and raises it. A default that calls a witness (`= P.make()`) still counts
  as a call. [5026, quality 1; consumers from plan review]
- **C3.** A sync witness of an async requirement, closed at a known instance, is the value
  `const f: live async fn(Int) -> Home = Home.load` already makes: `{converted, from, to, value: named
  witness}`. The constant walk resolves the `members` dispatch `closedGiven` returns on a known type with
  `memberWitness` (what lowering uses), and types the witness through the one rule `valueTypeOf`
  (`named-functions.ts`) states, refactored so both call it. `closedInside` and its consumers are
  unchanged: a `ResolvedCall` variant would touch every switch on that union for one case only the walk
  needs. [p1b, approved deviation 2026-12-17]
- **I1.** A placeholder (`struct{…}`, `isPlaceholder`) has no type of its own: its bound gives way to
  bounds from typed sources and never conflicts with them; with no other source it still settles the
  parameter. At matching this is `judgedArgument` (`applicability.ts`): a `TypeBinder` conflict the
  placeholder's match brings is that argument's misfit, reported through `explainMisfit`'s placeholder
  path (`expectSettled`). Conflicts between typed sources keep 5100. Verified: D1 gives 5014/5013 and
  the String/Int 5001; the 31 conformance files expecting 5100 unchanged. [D §D1 fix]
- **I2 + [spec] §8.1 rule 3.** At settling, the same rule: a placeholder lower bound the others' join
  doesn't take is built at that join (`settling/settle.ts`), so `same(Params{…}, struct{nmae})` settles
  `T = Params` and the literal reports its fields. Rule 3 gains: "a `struct{…}` given (§5.2) takes the
  join of the others, where they have one, and is then judged against it." [D §still open]
- **I3.** §6.4: an overloaded function named as a value is chosen by its parameters and what its result
  gives. It reuses the existing chooser (`loneFunction` / `chosenFor`) over candidates narrowed by arity
  and the known result; `takesCount` stays the arity step, with no second filter beside it. [D §side
  observation]
- **I4 (dropped, human 2026-12-17).** Bare self-first functions stay nameable as values
  (`ps.map(double)` works today; Rust, Kotlin and Swift allow it). The `take` clash resolves by I3: the prelude `take` gives a future.
- **I5.** 5507 and 5100 say the expected parameter types are still open when they are, rather than
  printing a type that isn't known yet (`reportUnchosen`, `closures.ts`); 5507 means no candidate
  fits. A named value that stays ambiguous after I3 reports 5503 naming every candidate that fits
  where it is declared, a prelude method included. No side attribution in
  `between`: which side refuses depends on bounding order. [D quality notes; attribution rejected in D]

## Any types (P1d, `checker/types`, `noted-checks`)
- **A1.** Resolving `any Trait` notes an object-safety check rather than running it inline (it reads the
  trait's method results, which may be the signature being resolved: `resultOf(grow)` →
  `resolveAnyType` → `object-safety.ts` → `resultOf(grow)`). A new noted-check kind in `context.ts`,
  noted from `any-types.ts` `admitted`, run in `noted-checks/index.ts`, reports 5150 once the module's
  signatures settle — the rule `resolve-type.ts` states for type-argument conditions. An unsafe
  `any X` resolves to its `any` type plus 5150, not the error type. Verified with the check skipped:
  `Shape` clean, the 8 conformance files with 5150/5151 unchanged. `docs/reuse/types-and-fitting.md`
  updates its `objectUnsafety` and NotedCheck lines. [D §D2 fix]
- **K1 · B145 (D27; moved from wave 2, rests on proposal 29).** A type parameter meets a
  `DataKind` only where its own bounds imply it (§8.5's implication edge, extended by proposal 29): `lackedKind`'s reading of
  an unbounded parameter as simple aligns with `mayBeOfKind` (`types/traits/derived/data-kind.ts`,
  `rules/kinds/data-kinds.ts`). `h<U: Tag>(w: W<U>) -> Int: f(w)` is 5134, fixed by
  `U: Tag & DataKind<Never>` or a mark. **[spec] §9.2** says so. Breaks: generic code forwarding
  unbounded parameters into simple-kinded ones.

## Wave 2 · shared roots

Triage files: `TA` = `research/triage-tracker-b-a.md`, `TB` = `research/triage-tracker-b-b.md`,
`QB` = `research/triage-spec-questions-b.md`; repros under `research/repros/<item>`. Every repro
below was re-run on d2669bae6 (wave 1 merged) and still shows the triage's outcome; anchors were
checked against that base (B106's `scope-protocol.ts`, B908's `BoundStore.handTo`, B450's
`'built'` origin, B259's `cyclic: { standIn: () => [] }`, Qp3c-3's `transients: () =>
checker.inputs.modules()…`, B804's `isTestModulePath(String(declaring))` are where the triage says).
Wave 1 moved two contracts these phases read: lifetimes invocations carry `InvokedArgument.taking`
(P1a), and a struct literal's placeholder gives way through one flag at matching, the bound store,
the scope expectation (`SiblingsTelling`) and settling (P1c).

- **One "may give back" fact** (B202, B87; P2a): what a function value may give back is one fact,
  read wherever the value is called unseen.
- **One "settle now"** (B905, B906, B908, B196; P2b): a local's and a scope's settling share one
  path, `settle-now.ts`, and nothing handed between systems is dropped. P2b owns
  `types/inference/settling/` and `wiring/body/scopes/`; other phases state the hook they need
  (plan.md § Seams).
- **One lambda-mark rule** (B907 and B200, both P2b): a lambda's mark comes from what its body
  calls, then fits the expected mark. One rule, built once (see P2b · S5).
- **One callee closure** (B259, Qp3c-3; P2k): every set closed over callees (reach, expansion,
  any-entries, reduction requirements, a future's transients) is one generalized closure.
- **One producer link** (B235, B236, B238; P2c): every value taking one type links as a producer
  before any settles its default.
- **One emptiness reading of meets** (B170/D15, B176; P2d): an empty meet is reported where it is
  written and spelled as written where instantiation empties it.

## Lifetimes through joins and cycles (P2a, `checker/rules/lifetimes`)
- **L0 (refactor, root-cause first).** Find the one place that today catches a closure passed
  straight (B202's `install(target, fn(): weak.deref())`, B87's `settleCb(ista fn(): homes, n)`):
  by the P1a contract, a lambda argument's call is substituted by its callers
  (`analysis/calls/callbacks/substituted-invocations.ts`), so its body's result relation is read
  there. The fact L1 adds generalizes that reading to a value whose body isn't at hand; the phase
  names the current path before adding the fact, and routes the straight case through the fact
  too, so there is one way, not two.
- **L1 · B202 + B87 (D25).** A function value carries what it may give back: a watched value (what
  a `deref` gives, `analysis/calls/given.ts` `watchedValue`) and a global (any global, not which).
  It is computed at the value's source (a lambda's or declared function's summary result) and
  survives the steps `summaries/value-sources.ts` already names: a join (`if`, `match`), a part read
  (a struct field, B202's `Cb.make`) and a parameter (the caller's argument, through the summary's
  inputs). A call of a function value whose body is unseen gives back what the fact says; an
  `any(Trait)` requirement call takes the union over the program's witnesses of that requirement
  (B87's `settleAny`). Conservative per §16 and the lifetimes rule: over-approximate, never track
  which global. Repros: `b202`, `b202b`, `b87`, `b87b` give 5720/5721 at each missed site.
  **[spec] §16:** state that what a function value may give back survives joins, fields and
  parameters, a global counting as one.
- **L2 · Qp3c-2 (D23).** A `deref()` result held in a local no `await` outlives isn't a hold the
  cycle rule (5720) counts: the weak-self pattern. Only that case: a field, a captured variable or a
  local crossing an `await` still holds. **[spec] §16** gains the sentence; §16.15's conformance case
  ("a call that releases the last holder of its own future runs on") becomes writable and is
  added.
- **L4 · B258.** Root-cause first: the lift (`analysis/callers/inputs.ts` `liftedPairs`) keeps
  only naming holders when any holder names the write, dropping a share holder on another branch.
  The phase first finds a caller whose verdict depends on it (today the caller's coarser state
  masks it, `b258`'s control gives 5721 too); with one, keep the share pair of non-naming holders
  where the naming set doesn't cover every branch; without one, it adds the conformance case
  pinning today's verdict and records the lift's over-approximation in the file's banner.

## Inference order and settling (P2b, `checker/types/inference`, `wiring/body/scopes`)
- **S0 (refactor).** `BoundStore.handTo` (`system/bounding/bounds/index.ts`) returns or notes what
  `into.add` refuses, so a refused bound handed between systems becomes a conflicting use
  (`conflicting-uses.ts`), never lost. This is B908's root and the seam S3 builds on.
- **S1 · B106.** `Binary` and `Unary` stand as `opens` in `scope-protocol.ts`, like a call: the
  banner's reason (`add(twice(x), x)`, 5380) no longer holds (`b106b` checks). `id(b + b)` with
  `op_add<R>` checks; the banner's operator sentence is rewritten. Conformance 08/10 run for
  regressions.
- **S2 · B191 (root-cause first).** A meet's members pair with the argument's order-free, and a
  failed pairing probe leaves no binding (AGENTS.md "Probes do not mutate"). Today's leak is in
  equating parts (`system/relating/equal.ts`, `through-parts.ts`, `pairedParts`): the phase finds
  the binding a failed candidate leaves, then either isolates each candidate's bindings or pairs a
  meet's members as a union's are paired (only where the pairing is the only one). Repro `b191`:
  both orders check.
- **S3 · B905, B906, B908 (one "settle now").** A local declared inside an argument settles its
  variables in the argument's scope before the call's scope reads them (B905); member lookup on a
  receiver settles only the receiver's head, leaving its arguments open (B906: the method call and
  its plain call agree, §6.2); a conflicting local use reports 5310 by every route (B908's
  `h(xs[0] + 1, &xs, none)` gives 5310, not 5300). All three go through `settle-now.ts` and S0's
  `handTo`; no second settling path.
- **S4 · B260, B702 and the P1c lambda debt (root-cause first each).** An error in a callee's
  inferred result keeps its declared parameters in a lambda argument's expected type, and an
  argument whose type carries the error reports no misfit (B260: only the 4000s). Parentheses are
  transparent to postponement, one rule with the unparenthesized form (B702: `take(id(([])))`
  checks as `take(id([]))` does, or reports 5300; never a recorded mistake left unreported, which
  lowering throws on). A lambda placeholder's `Never` result doesn't leak into a settled type
  parameter (P1c's `debts.md` line: `lam(fn(x: Int): 1, fn x: "s")(1)`).
- **S5 · B907, B200.** A lambda's mark is inferred from its body's calls first, as a
  declared function's is (§6.4, §9.2), then fitted to the expected mark; an open expected mark
  never decides it. `live fn a() -> Int: run(box { l() }, 1)` checks. B200 is the same rule read at
  a settled `M`: `mkD(fn(): nothing())` inside an `ista` function gives a simple lambda, so
  `g: fn() -> D<Never>` fits; the `dispose` candidate's mark is read after `M` settles.

- **S6 · B196 (D28).** A variable no use bounds settles as the calling code's kind, so
  `const timer = time.delay(1s)` in simple code is 5613 like `_ =` and the bare call. **[spec] §9.2
  Settling** gains the clause.

## Agreeing values and literals (P2c, `checker/constructs/agreement`, `types/fitting`, `types/parts`)
- **A0 (refactor).** The join (`types/fitting/join.ts`) joins compound types part by part in one
  place: tuple elements (B701, `agreeing-tuples-with-none`: `[(1, 20), (none, none)]` agrees on
  `(Int?, Int?)`) and covariant arguments (D18).
- **A1 · B235, B236, B238 (D17, D18; one producer link).** Every value taking one type links as a
  producer before any settles a default (§4.3): a body's exits (`?`) join the result's producers
  before branch tails settle theirs (B235: `b235b` checks with no written result), and a collection
  literal's items, nested in branches too, are producers (B236). Two closed instantiations of one
  covariant type join pointwise (`Result<Int, Never>` and `Result<Never, String>` give
  `Result<Int, String>`, D18), and lowering emits the conversion that fit needs (B238, reachable
  once B236 checks). **[spec] §4.3** names items and the pointwise join. Hook: A1 changes only where
  producers are registered (`agreement/open-agreement.ts`) and relies on settling rule 5
  (`settle.ts`) calling `defaultOf` after every producer of its scope is registered, the order P2b
  keeps; a change A1 needs inside settling goes to the lead for P2b.
- **A2 · B450 (D19).** §4.3 is reworded: a freshly built literal stays open and may widen its
  invariant parts in a join (no alias sees it narrower). The code (`widening.ts` origin `'built'`)
  stays; `invalid-invariant-widening.ista`'s known-bug expectation goes, the file renamed to state
  the rule.
- **A3 · B243.** Widening a nominal type's argument stops at its parameter's bound
  (`widenedChildren`): `[bD(), bD()]` is `Array<Box<"draft">>`. The bound comes from the existing
  `TypeRules` reader of a declared parameter's bounds (`knownBoundsOf`, or `openBoundOf` as P2d · T1
  extends it), substituted against the other arguments; no new member beside them.
- **A4 · B185.** A literal waiting on a conversion is refitted once its target is fixed, and an
  element built through its guide is advised as the whole (`fitting/fit/literal-advice.ts`,
  `resolution/applying/argument-fit.ts`): all four `b185` forms check.
- **A5 · B208 (D16).** An assignment narrows to the literal where the declared type holds literal
  members, widening to the base only where the declared type holds the base; `y == E.C` decides as
  `y is C` does (one rule). **[spec] §11.3** Narrowing reworded. New 5421s in such code are the
  intended break.

## Type match and conditions (P2d, `checker/types/algebra`, `resolution/type-matches`, patterns)
- **T7 · B100, B101 (D33; `research/b100-b101-field-reads.md`).** A read of one field never needs the
  others; `is`/`match` judge the whole struct. B99's rule is completed: a default is checked with
  only the earlier parameters it names declared (`parametersRead`), so it never types a parameter
  it doesn't read. `x->f` reads behind the handle through the link's value as a link reads it
  (`linkedValueOf`): a field its default is typing now stands for itself, and a read of that field
  goes through its own entry (`Layouts.fieldNamed`), the cycle a default reading itself is; while a
  default types, every field typed by its default stands in that value, none typed eagerly, so a
  chain `g → f → x` types each alone. B101
  stays a cycle: 5112 is reported at the field (from the defaulted-parameter entry), naming it and
  suggesting its type. `b100` checks; `b101` is 5112 at `f`. Seam first: `fieldNamesOf` (a struct's
  names without typing its fields), as struct-ness tests read it.
- **T1 · B139 (D14).** An unreduced type `match` is known by the union of its cases' types, each
  `infer` at its bound, for fitting and member/template lookup: `openBoundOf`'s `knownCasesOf`
  gains the `match` case, `caseBoundsOf` beside `caseTypesOf` (`types/written/matches/type-match.ts`).
  A case is unknown where its written type reaches its own alias again (a use of it, or of an alias
  whose cases reach it: `TypeMatchQueries.reachedFrom`, the expansion module's transitive reach),
  holds an unbounded `infer`, or is typed in error; and so is every use asked while a type `match`
  resolves (`TypeMatchQueries.resolving`, the entries framework's running probe over the match
  tables, since the matches a use reaches can't be named without reading them; a stand-in for a
  running match was rejected: every member of its cycle would answer it, losing the match itself).
  **[spec] §4.6** replaces "opaque and equal only to the same alias" with the bound. Repros
  `b139`–`b139c` check; `b139d` (a template over the bound) stays 5060, as over `T: Int | String`.
- **T2 · B902, Qp4d-1 (D21) (`resolution/type-matches`).** Root-cause first for B902: an `and` case
  matches when each part matches, bindings unioned (`infer-beside-fixed-and`). Qp4d-1: a top-level
  union case holding `infer` beside fixed members is an error by extending 5892 (which refuses
  `exactly U` for the same distribution reason), with its `match (T,)` hint; no new code. **[spec]
  §4.6** says so.
- **T3 · B170 (D15), B176 (one emptiness reading).** A written meet empty for every
  instantiation is 5147 where written, spelled as its parts are: an `inhabited` `NotedCheck` noted by
  `meetTypeOf` asks the emptiness algebra, then whether a struct part misses what an open part is
  known to meet (`rootGoals.meets` against `knownOf`): a struct value's type is that struct, so
  `U & { y: String }` and `U & { x: String }` under `U: { x: Int }` hold none, nor `U & P` under
  `U: Named` with `P` unnamed. A meet written as a condition is the condition's (5834). A meet an
  instantiation empties keeps its written spelling (`typeText` reads the operator spelling off a
  `Never`), so B176 reports `Expected Int & (Int,), found Int`.
- **T4 · B242 (D20).** A mapped entry over a member parameter is 5135 at its `K`, where condition
  resolution (`conditions/resolve.ts` `memberUnionWritten`) refuses any member union naming one
  type; a member-bounded associated type (`[F in K.Key]`) still keys one, as §5.2 has it.
- **T5 · B257, B700 (patterns).** On an open part, a base made of finitely many literals (`Bool`)
  is taken as its literals under the base's key, as a literal there is (`constructors-of.ts`
  `openMemberTaken`), so `case true`/`case false` then `case Bool` warns 5401 as over `Int | Bool`.
  A bare generic alias names no type a pattern can test: one rule (`covers.ts`
  `bareAliasProblem`), asked by selection before any member is selected and by destructuring (an
  `any` part's downcast keeps 5154).
- **T6 · B600.** A spread in a struct literal of an opaque type reads the fields its shape names,
  each `S["x"]` (`structs.ts` `openShapeOf`, §8.6), so an item writing one is judged as a write is
  (5840 under `x: Int`); `update-copy` checks under `x: exactly Int`.
## Visible copies (P2f, `checker/rules/copies`, lifetimes summaries, `runtime/run/holders`)
One rule for the copy demands (§7.2, proposal 25B rule 2): every copy a write makes traces to a
`clone` written in the source, whatever the function's mark and whoever makes the part copied.
- **F1 · B500 (root-cause first).** A `mut` parameter is the callee's own copy (§6.1), so a call
  passing a value its caller still reads is a second holder: 5230 at the argument, fixed by
  `clone`. Natives already say so: their summary `opens` every `mut` parameter
  (`declaration-summaries.ts` `nodeItems`, `passing.mut`). Suspected cause: a code function's body
  summary records no opening rooted at a `mut` parameter it writes, the write landing on its own
  local, so the caller's copy-openings see nothing at the call. Target: a code function's summary
  `opens` each `mut` parameter its body (or a closure it makes, `capturesWrittenBy`) may write,
  the same `Opening` natives give, so `copyEventsOf` finds the call's opening (`by: 'call'`) with
  no new event kind. A `mut` default reading another parameter (`mut ns = base`) is a second holder
  inside the callee: 5230 at `base` in the declaration (`defaultsFlows`). Cases: the three in
  `invalid-mut-parameter-copies.ista` (its `known-bug` goes) and `mut-parameters.test.ista`.
- **F2 · B901 (D26, root-cause first).** `clone` is required in every mark: code nobody sees may
  copy a value it reaches (§7.2), and an `ista async` body is no exception. Today the unmarked
  `keeps(held)` reports 5230, the `ista async` twin `await keepsLater(held)` is silent. Suspected
  cause: the "code running unseen" opening (`copy-openings/state-openings.ts`, `by: 'unseen'`) or
  the async call's holder (`blame.ts`, `isAsyncCall` branch) reads the enclosing mark. The phase
  finds which and removes the mark from the rule; no mark-dependent branch remains in
  `rules/copies` or `copy-openings`. `invalid-kept-trait-objects.ista` flips: its banner states
  D26, the async twin gains `#~^ 5230 \`held\``, the `known-bug` goes; the combinations grid line
  citing B901 (`grids/holders.ts`) is rewritten to the rule.
- **F3 · B903 (root-cause first, two sides, one fact).** A part a call gives back of its argument
  (a rest pattern's tail, a native's `ResultRelation` `shares`/`movedFrom`) is the argument's part,
  so a `clone` of it is a copy cause, both where the checker decides a clone counts and where the
  test build audits copies. Checker: `clone-uses.ts` "holding only what the flow made" must read
  the producer's result relation (`flow-facts.ts`), not treat a fresh array as owning its elements:
  `clone(tail)` stops being 5233. Runtime: the copy-cause record (`holders/lifetimes/copy-causes.ts`)
  follows a part a native returns to the clone its sharer came from. Cases: `rest-clones.test.ista`
  (marker and `failing` go); `native-parts.test.ts` runs without its `audits`-only carve-out.
- **F5 · Qk-1 (D30).** A conversion is transparent to `==` (§6.4): two conversions of one function
  between the same types are equal, as the function is to itself (`app.load == built().load`).
  **[spec] §6.4 Equality** gains the clause; a conformance case pins it. Its code is the built-in
  `==` over function values (`foundation/language/`), not `rules/copies`.

## Crash-mode re-runs (P2g, `runtime/run`, `runtime/host/instances`, `runtime/testing`)
One contract (§14, §18): a segment run again from its snapshot takes what arrived as its first run
did, so `crashEveryAwait` changes no outcome. Nothing the run needs after a wait lives outside what
a snapshot writes or derives, or outside the segment's arrivals. Each item is root-cause first; the
phase states for each which state was lost and which side of the contract now carries it.
- **R1 · B301.** `settleTogether` meets an entry whose `listeners` is undefined
  (`executions/settling.ts`). `restore.ts` builds every future through `new Future`, which has
  `listeners`, so the triage's "restored future has no list" is unconfirmed: the entry is likely not
  a `Future` (a value resolved through a stale id, or a mock's replacement future made outside the
  run). Fix at the producer, not by a guard in `settleTogether`.
- **R2 · B805.** A mock replacement's answers to calls from other instances are not among the
  holder's arrivals, so a re-run of the test's segment finds none. Target: they arrive as any
  cross-instance answer does (`instances/remote-calls.ts`), recorded with the segment's arrivals.
  The p1e debt (a remote follower counts as a taker from follow time; the follower protocol must
  carry the caller's interest) rides the same protocol and is paid here.
- **R3 · B803.** A context that panicked answers a later call after a re-run with the call's value
  instead of `Err` (§17.1). Its panicked state must be in what a re-run restores (snapshot) or
  derived from it.
- Each case drops its `#@ modes: -crashEveryAwait` opt-out (`functions.test.ista`,
  `mocks-across-instances.test.ista`, `re-runs.test.ista`, `spawn-options.test.ista`,
  `context-after-panic.ista`), so the sweep's crash mode runs it.

## Async traces (P2h, `runtime/run/compiled/traces.ts`, `codegen/program-debug.ts`, §12)
- **H1 · Qp3g-1 + F35 (D4).** A trace after a wait lists the whole await chain: the frames since
  the segment resumed, then each frame awaiting the one before, through the frame awaiting the
  outermost, panics included. A future nobody awaits (a `start`ed call, a `select` case) ends the
  chain at its own frame. §12 states it.
- **H2 · where the chain comes from (root-cause first).** Not a caller link written on every live
  async call (F35's hot-path cost): the awaiter is known where a frame parks on a future, off the
  hot path. The phase first checks whether the run already holds it (a future's `waiting`, the
  execution parked on it, its park label → line through the debug information); else the park
  records the awaiting execution beside its label. Either way the chain is read at trace time only,
  and a re-run segment rebuilds it from restored frames, so traces match under `crashEveryAwait`
  (checked against P2g's contract: nothing the run needs after a wait lives outside the snapshot).
  Before building, the phase states whether its choice changes the snapshot body (plan.md § Seams).
- **H3.** A release build has no debug information, so its traces stay empty (§12); the chain is
  never walked there.
- **H4 · p1e debt (`handedTo`).** The dropped-resolver panic names its `onAwait` through the same
  debug information (a per-wait-site entry lowering writes), not a string constant in runtime
  state and every snapshot. Paid here, since this phase owns how a trace names a wait site.
- **H5 · B268 (root-cause first).** A host stack exhausted inside a runtime helper is a panic only
  where the Definition says one may happen (`definition/instructions/effects.ts` `mayPanic`). The
  phase lists which helpers can exhaust the stack (recursion over a value's depth, or calling
  compiled code) and picks one of: (a) those instructions say `mayPanic: true`; (b) one depth guard
  at compiled calls keeps the headroom helpers need, so the recursion panic is raised at a `call`
  (what `run/compiled/traces.ts` already assumes). (b) is preferred if the helpers' recursion is
  bounded; a deep value built in a test shows the chosen form.
- Cases: `traces.test.ista`'s async case expects `asyncCalling` and the test runner's frames; a
  panic after a wait shows its awaiters; an un-awaited `start` ends at its own frame.

## Std modules (P2i, `src/stdlib`, `definition/formats/codec.ts`, §19.2–19.3)
Each decision is stated in §19.2 with a std test; code changes stay in `.ista` where they can.
- **S1 · D6 (spec only).** `min`/`max`/`clamp` are the generic `Comparable` rule
  (`math.ista`, `if other < self: other else: self`): comparisons with NaN are false, the first of
  equal arguments wins, a NaN bound never panics. §19.2's examples are corrected:
  `min(NaN, 1.0)` is NaN, `min(1.0, NaN)` is 1.0.
- **S2 · D7.** Float text writes `-0.0` (`stdlib/math/text-forms.ts` `primitiveText`, today
  `String(-0)`), so `toString` → `parse` round-trips; JSON keeps Qp3i-19 (`-0` reads as `0`).
- **S3 · D8.** `DateTime.parse` reads only a date-time with an optional fraction; an offset, a zone
  or a bare date is an `Err` (a shape check before Temporal, `time/zones.ts`).
  `program-interface-schemas.test.ts` moves to a plain date-time.
- **S4 · D9.** `t.format(z)` writes a seconds offset (`+00:53:28`) when the offset isn't whole
  minutes, and `Time.parse` reads it: the round trip is exact.
- **S5 · D10, D11.** `time.ista` declares, beside `op_add`/`op_multiply`: `Int * Duration`,
  `Time - Time -> Duration`, `Time - Duration -> Time`, `Duration - Duration`, unary `-Duration`,
  `Duration / Int` (truncating toward zero, panicking on 0, as Int `div` does). §19.2 lists them.
- **S6 · D12 (spec only).** `replace` expands JavaScript's whole replacement set (`$&`, `$n`,
  `$nn` with JS's fallback, `$<name>`, `$$`, `` $` ``, `$'`); `split` never includes groups.
- **S7 · D13 (Qp3i-14's `from`).** `indexOf` and `lastIndexOf` take `from` on `String`
  (`strings.ista`) and `Array` (`prelude.ista`), JavaScript's signatures; a negative `from` counts
  from the end, the language's index rule (strings clamp it to 0 today: changed). `startsWith`'s
  position and `split`'s limit stay out (ranges cover them), stated.
- **S8 · B850.** `json.parse` refuses an object naming a key twice, equal values included
  (§19.2); the duplicate check lives in the reader (`codec.ts`), and `json-values.ts`'s banner
  states the rule. **B851.** A number whose decimal value is whole reads exactly as an `Int` from
  its digits and exponent (BigInt), not through `Number(text)` (`codec.ts` `decodeNumber`). Both
  `failing` marks in `json.test.ista` go.

## Taking a Result's value (P2j, `checker/constructs`, prelude, checker inputs, §10.4, §12, §18)
- **U0 (refactor) · the `isTestModule` input.** The checker gains one input `isTestModule: (module)
  => boolean` over `compiler/program/modules.ts` `isTestModule` (`wiring/program/program-inputs.ts`);
  D31 and U5 read it. `isTestModulePath` keeps only its path readers (`project/file-loader.ts`, the
  program test-kit). `architecture.md`'s checker-inputs seam lists it.
- **U1 · D5, D32 (`!` is one prelude function).** `a!` desugars, type-blind, to one call of a
  prelude `.ista` function overloaded on `T?` and on `Result<T, E: Stringable>`. The optional
  overload gives the value or panics "Force-unwrapped none."; the `Result` one gives the `Ok` value
  or panics with the error's `toString` (D32; an `Error` gives its message). The sugar's `checked`
  (`desugaring/index.ts`) reads once both the operand's carrier (as `?` does: optional first, then
  `Result`) and the overload the core chose, and refuses a `Result` operand that got the optional
  overload, which is what an `E` that isn't `Stringable` gets by implicit wrap: the wording names
  `match` (D32), reported instead of 5406, never beside it; its case asserts that one diagnostic. A `Result` with a `Stringable` `E` takes the `Result` overload as the more specific
  one; a case pins it. A value that is neither optional nor `Result` takes the optional overload and
  is warned of once as redundant (5406), as today. Order: on `Result<T, E>?` the carrier read is the
  optional one, so `!` takes the optional's value; the phase first checks `?`'s outcome there
  (`checkPropagate` reads `optionalOperand` before refusing) and pins both carriers alike with one
  case, going to the lead if they can't agree. `!` on a `Result` is warned of as on an optional
  (5411), with wording naming `Err`, except in test modules (D31, through U0).
- **U2 · Q141 (refactor first).** The redundancy of `!` is decided once: the sugar's `checked` reads
  the overload its core chose and the operand's type, instead of re-deriving it before
  `locals.choosing` (`unwrap.ts` `besidePossibleNone`). Landed before U1's `Result` overload, so U1
  extends one decision.
- **U3.** A panic in either overload is reported at the `!` site: the prelude function's own frame
  is left out of the trace, through the rule traces already have for frames they omit; if there is
  none, the need goes to the lead (P2h owns traces, plan.md § Seams).
- **U4 · std cleanup.** The hand-rolled "value or panic" copies (`strings.ista`, `decimal.ista`,
  `time.ista`), `/std/testing`'s `assertOk` and the ch17 programs' `unwrap` move to `!`;
  `assertOk` is removed from §18 and the std.
- **U5 · B804.** `isTestHandle` (`rules/testing/mock-fits.ts`) tells a test module by its `isTest`
  (`compiler/program/modules.ts` `isTestModule`, through the checker input U0 adds), not its id's
  `.test.ista` ending, which project ids drop: `b804`'s `a.test.ista` checks in a project.
  `isTestModulePath` keeps only the callers that read a path.

## Callee closure (P2k, `checker/rules/reach`, `noted-checks`, `rules/lifetimes`)
- **E0 (refactor).** `calleeClosure` (`rules/reach/callee-closure.ts`) is generalized over keys and
  edges; reduction requirements (`noted-checks/reduction-requirements.ts`) build on it, dropping
  their own `cyclic: { standIn: () => [] }`. Its other users (reach, expansion, any-entries) move
  onto the generalized form unchanged in behaviour. If it leaves `rules/reach/`, it gets a
  neutral home and a `docs/reuse/structures-and-invariants.md` line.
- **E1 · B259.** Reduction requirements on E0's closure: `rec(1, 0)`, `g(1, 0)`, `h(1, 0)`
  give 5106 as `direct(1)` does.
- **E2 · Qp3c-3 (D24), after E0.** First a repro: a program whose verdict changes because a
  future holds a transient its call can't reach (importing `/std/testing`, or two modules sharing a batch). With
  one, a future holds the transients its call may reach through its callees: E0's closure with
  lifetimes' `#callees` table as its edges (`lifetimes.ts`'s `transients` reads every module's
  today), replacing the program-wide constant; no third closure algorithm.
  Without one, the spec states the general rule (§16), the item records "no observable change",
  and the code stays.
