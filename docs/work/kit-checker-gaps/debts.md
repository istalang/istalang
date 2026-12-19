---
description: debts kit-checker-gaps made or found, each paid before the task is done — read before closing a phase or the task
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-17
last_updated: 2026-12-19
tags: [debts, kit-checker-gaps]
---
# Debts

- [x] (paid by p2b) (p1c, pre-existing) A function with a defaulted parameter named where a call is still finding its parameters gets 5100: `fn conv(p: Params, extra: Int = 0) -> Int` with `fn mk<P>(run: fn(P) -> Int)`, `mk(conv)` says "Can't infer 'P'", though §6.4 says a function with defaults fits a type leaving them out. Same on main for a lone `conv`; p1c's overload narrowing now behaves alike.
- [x] → p2c (p1c, pre-existing) A `struct{…}` built as a declared struct reports an unknown field as `struct has no field 'nmae'`, naming no struct (also for `fn d() -> Params: struct{nmae: "x"}`); naming `Params` would say what it was built as.
- [x] → p2b (p1c review, pre-existing, route to p2b) A lambda placeholder's `Never` result leaks into a settled type parameter: `fn lam<T>(a: T, b: T) -> T` with `lam(fn(x: Int): 1, fn x: "s")(1)` gives two 5001 "Expected fn(Int) -> Never"; with `-> Int` and no call it checks clean. Same on 23b29263d.
- [x] → p2b (p1b, found on main) The call rule judges every witness a generic call carries as called (`callsMadeWith`), so `fn loaderOf<P: Loads>() -> live async fn(Int) -> P: P.load` called as `loaderOf<Home>()` from unmarked code reports 5606 "calls live 'Home.load'", though `loaderOf` only names the witness as a value. Constructors are exempt since p1b (their defaults' calls are judged at the declaration); a general fix needs per-callee "calls vs names" data. Repro: p1b report.
- [x] (paid by p2b) (p1b) `x[k] = v` on a container its uses still decide (`let b = Bag{items: []}` with open type arguments) types the element by its `op_index` (`indexing.ts` `checkWrittenElement`), since `op_setIndex` is chosen only once the local settles (`writeElement`): for a user container with a marked `op_index`, the data rule still judges it there. Std `Array`/`Map` locals are unaffected (their accessors are unmarked).
- [x] (paid by p2g) (p1e) A take a mock's replacement gives back (a mocked `receive` returning an inbox's future,
  `testing.FakeQueue`) counts as taken (`_taken`, through `_followed`) from the moment
  `remote-calls.ts` follows it, not from when the caller's code awaits the follower, so such a
  receive losing a `select` still consumes its message. The fix makes the follower a taker only
  while the caller's own waiter on it may decide: the answer's standing must read the caller's
  follower, across instances (an arrival), which the cross-instance follower protocol doesn't carry
  yet.
- [x] → p2h (p1e review; paid in p2h: no name carried, the trace names who dropped it) B550's `handedTo` is a diagnostic string carried in runtime state: a string
  constant emitted at every await site and persisted in every pending case resolution
  (`_Decides.Case`), only to name an `onAwait` in a panic that rarely fires. Question for the lead:
  keep it, or name the site through what the Definition already knows (a per-wait-site table
  lowering writes), so snapshots and emitted code carry no message text.
- [x] (p1e, old; left by the human 2026-12-17: lint and cohesion don't flag it) `checker/rules/flow/build/builder/flow-builder.ts` stands over the 400-line cap
  (429 lines on main; p1e's `operations()` makes it 434): split along its capabilities (values and
  temporaries, blocks and exits, views) before it grows again.
- [ ] → tracker, not language (lead files it) (p1g, found) Compiling a function of thousands of registers is slow: B400's 600-await
  expression (about 6,000 registers) spends about 5 s in register liveness
  (`definition/analysis/liveness.ts` `grew`/`liveBefore`, `flow/liveness.ts` `walkBack`) and about
  5 s in GC, about 19 s for `ista run` in all; `ista check` takes 3 s. Its slow test
  (`codegen/control/parking.slow.test.ts`) takes the long limit for it.
- [x] (wave-1 review; paid by p1a's reopen) `argumentTaking` reads `Passing` alone yet lives in `rules/lifetimes/analysis/calls/unseen-given.ts`, and direct `passing.kind === 'value' && passing.esc` readings remain (`surface/flow/flow-graph.ts`, `lifetimes/summaries/declaration-summaries.ts` twice, `lifetimes/type-facts/externs.ts`): move it beside `Passing` and route them through it.
- [x] (paid by p2g: one `outcomeJson`, its policy passed in) (wave-1 review) A start's encoded outcome (`starts.ts` `jsonOut`: refusal, no depth check) and an instance's (`answering.ts` `outcomeJson`: panic after `tooDeepToPersist`) convert alike under two policies: one function with the policy passed in, or the reason they differ written down.
- [x] (paid by p2b) (wave-1 review) `writtenElementType` probes through `applyCall`/`completeCall`, which may report and settle scope variables, though it claims to record and report nothing: choose through `chooseCall` alone, or state why it is safe.
- [ ] → p2f (wave-1 review) `callValue.async` (flow-ir.ts) stores what the callee's type says while `isAsyncCall` reads a `call`'s declaration: one question, two answers; note why, or pass the reading in.
- [x] → p3 (wave-1 review) `stdModuleSourcedAt` resolves a project path with `realpathSync`, past the `ProjectFiles` seam. Paid in p3: `ProjectFiles.resolvedPath` says where the disk keeps a file.
- [x] → p2b (wave-1 review) The p1b debt on witnesses judged as called should, when paid, delete `callsChosenBy`'s `isFieldsFunction` exemption, its special case.
- [x] (p2b, found, pre-existing) A local whose initializer passes a struct literal through a generic call keeps none of the literal's type arguments open for its uses (proposal 21, Rule 3): `const b = id(Bag{label: "x"})` reports 5100 at the declaration, so neither `b.put([1])` nor `put(b, [1])` decides `T`, where `const b = Bag{label: "x"}` leaves it to them. Same on the wave-1 base.
- [x] (p2b, found, pre-existing) Lambdas joined into one type parameter that disagree on their result settle it silently with the error type in the result: `fn lam<T>(a: T, b: T) -> T`, `const f = lam(fn(x: Int): 1, fn x: "s")` reports nothing, and `const r: Int = f` says "found fn(Int) -> ?"; as `lam(1, "s")` does, it should report 5100 "Can't infer 'T'" (an unreported error type in an inferred function result).
- [x] (p2b qa, pre-existing) A lambda passed where the expected type is a bare type parameter takes no mark from its body in live code, against §6.4 ("where its body calls … anything of a kind, that of the code around it"): `live fn lv() -> Int: 1`, `fn id<T>(x: T) -> T: x`, `live fn m() -> Int: id(fn(): lv())()` (also `const f = id(fn(): lv())` then `f()`) reports 5606 "a lambda calls live 'lv'", though `const f = fn(): lv()` checks. Same on the wave-1 base. Belongs with P2b's S5 rule (an open expected mark never decides the lambda's).
- [x] (p2b review) Two readings of "fixed": `fixJointlyIn` returns a `fixed` substitution that
  `settle-now.ts` re-applies because the system's `fixedOf` (`fixedByBounds`) won't read a fix
  mentioning a variable still open, as `headsOnly` makes. One fact, two holders: let the system's
  own reading answer a heads-only fix, and drop the returned copy.
- [x] (paid by p2b) (p2b review) The error type means both "a mistake reported here" and "abandoned by a failed
  call, nothing reported", so `reportUnmade` reconstructs which by scanning the system
  (`resolve/index.ts` `reachesError`, `erred`/`abandonedHere`). Give the two meanings their own
  representation (AGENTS.md "no punning") and delete the scan; until then `reachesError` belongs
  beside `reachedFrom`/`abandonedFrom` in `system-reading.ts`, not in call resolution.
  Paid by the fallback: `reachesError` is a reading in `system-reading.ts`, and `reportUnmade` reads
  it once, before it abandons its arguments, and dispatches on the choice it gets (`unexplained`).
  Not split: an unmade call's error leaving an argument unbounded explains a later failure there as
  a reported mistake does (cascade), and a call's own abandoning can't reach it, as it reads first.
- [x] (p2b qa re-exam, new) A local through a generic call whose uses disagree reports 5100 at the declaration, where the direct literal reports 5310 at the disagreeing use (§7.1): `fn id<T>(x: T) -> T: x`, `struct Bag<T> { label: String, items: Array<T> = [] }`, `fn put<T>(self: Bag<T>, xs: Array<T>) -> Bag<T>: self`; `const b = id(Bag{label: "x"})` then `b.put([1])` and `b.put(["s"])` gives "Can't infer 'T' for 'Bag'" at `id(Bag{…})`; `const b = Bag{label: "x"}` with the same two uses gives 5310 at `b.put(["s"])`.
- [x] (paid by p2b) (p2b re-review) The error type's two meanings ("reported mistake" vs "nothing reported") now
  have a third reader beside `reachesError`/`abandonUnmade`: `settle.ts` `Closing` tells an
  unreported error by `isPlaceholderKey` and `#unsettled`. The "not split" rationale on the closed
  debt above covers the cascade case only; if a fourth reader appears, give the unreported error
  its own variant instead.
  Paid: the error nothing reports is its own variant, `ErrorType.unsettled` (`type/error-type.ts`,
  beside `unreduced`), which `Closing` substitutes and dispatches on; `#unsettled` and `readsOf` are
  gone. `reachesError` needs no variant: any error met explains a call's failure, and its own isn't
  met yet when it reads. An "unmade call's" variant was rejected: every construct judged against an
  expected error (`[]`, a bare variant, a lambda) builds a fresh `errorType`, so it would be lost on
  the way and the call fall silent (B702 again). A refused call an error explains now says nothing
  more once its arguments settle, written (no 5380) and value calls alike.
- [x] → lead (p1d review; paid in p1d: a program-wide `traits requiring` entry per name, cut off when alike, witness-overlaps.test.ts) `checkWitnessOverlaps` (`witness-overlaps.ts` `programTraits`) reads every module's items from each module's overlap entry, so any item edit anywhere re-runs every module's overlap check (cf. `lifetimes.ts` transients, the one other whole-program read). Narrow the dependency to the traits requiring a function of the declaration's name (a program-wide entry keyed by requirement name), or state why the whole-program read is acceptable.
- [ ] A mapped field whose value reads no source (`[F in keyof(S)]: Int`) is declared nowhere, so renaming `S`'s field leaves its reads behind; the link is the `keyof(S)` domain, gone once keys are substituted before `mappedTypeOf` (lekezo, rename-sweep fix f86b5139f). Owner: p3.
- [ ] → lead (p2j QA) An argument of `Result<Int, Never>` makes overload resolution take `fn t<T>(e: T?)` over `fn t<T, E: Stringable>(e: Result<T, E>)`, which `Result<Int, String>` and an explicit `t<Int, Never>(r)` take: `E` read off `Never` decides nothing, so the `Result` candidate loses. Shows as `!` on a `Result<Int, Never>` refused with 5438 "Never isn't Stringable", though `Never` meets `Stringable` (§8.2). Repro: those two overloads and `fn h(r: Result<Int, Never>) -> Int: t(r)` (5001, found String).
- [x] → lead (paid: made private, 'optionalOperand is private to optionals.ts') (found by p2l on the merged p2j base) `npm run knip` fails: `optionalOperand` (`constructs/expressions/access/optionals.ts`) is an unused export since p2j split it into `reportRedundant` and `testsForNone`.
- [ ] → lead (found by p2l on the merged base) `npm run cohesion` fails with 3 violations no p2l file causes: `checker/rules/lifetimes` crowded (11), and `tsm.json` entries that decide nothing (`--contract syntax/tree/node.ts`, `--unit lowering/tables/instances/index.ts`).
- [ ] → lead (p2j reopen, pre-existing) A whole program's warnings are checked against its markers only by `corpus-isolation.sweep`, on a sample, never by its chapter's runner (`harness/chapter.ts` fits `checked` and `suite` files alone): four ch17 programs warned 5411 unmarked and only the one sampled failed, at release verify. Fit `whole` files' markers in the chapter run too.
- [x] → lead (found by p2l; paid in p2l, f150213d1) `ConstantDeclaration` (`syntax/declarations/index.ts`) required `hold: undefined`, a field `VariableDeclaration` no longer has; dropped. Its `isMutable: false`/`isTransient: false` still narrow it, which `isConstantDeclaration` reads.
- [x] (p2d, pre-existing) A field default whose `is`/`match` on its own struct is a cycle (5112, D33) also draws a cascade from the cycle's stand-ins: `t is Tested{x == 1}` warns 5421 (always true), `case _` after `case Tested{x == 1}` warns 5401. The cycle's report should be its only diagnostic there. Paid in p2d: a comparison or literal over a part in error refuses its case, as every other pattern kind does (`pattern-kinds.ts` `tested`).
- [x] (p2d review) The `Counter` sweep case (check-totality.sweep.test.ts) now reports two 5112s for one cycle (struct check, field typing); one cause should give one report. Paid in p2d: a function's defaults cycle running through a parameter typed by its default is reported once, there (`onCycle`).
- [ ] (p2d review, pre-existing pattern) Checker answers steered by ambient evaluation state (`entries` `running`/`anyRunning`: `typingDefaults()` in expansion/types.ts, p2d's `typingDefaultOf`, `TypeMatchQueries.resolving()`): decide whether the pattern stays, and where it does, keep its answers out of memoized consumers. p2d's share not paid: keeping an answer told something runs out of the cache (volatile entries) made a later, outside recompute of it read the very entries that answer fed, a cycle the next revision replayed (editor-corpus rename sweep, false 5112 on `field-defaults-typed-alone`); reverted. What stays is the probe at each site (`resolving()`, `typingDefaultOf`, `typingDefaults()`) answering as it did.
- [ ] → lead (p2a, lead's call) B910: the §16.15 case (a call releasing its own future's last holder, stopped at its next `await`) can't be written from a live `main`: `runtime.run` is handed `{ _main() }`, so `/std/testing`'s `_metCalls` is taken to run around every future it reaches, and its generic transient `met` reaches the keeper by types (5720). `invalid-own-future-released.ista` is `#@ known-bug: B910`. Fix: F39 (`Mock` names its calls' type, deleting the transient).
- [ ] → lead (found by p2a, pre-existing on the task branch 30aa4b6b6) `revisions-2.sweep` over `04-types/06-type-aliases/invalid-recursive-aliases.ista` crashes with seed `659750202`, path `1:0:38:30` (edit `[{"kind":"replace","word":829838696,"by":259901704}]`): "An entry of 'type matches' was reached again while it computed, and the table has no stand-in" (`Bodies.typeMatchOf`). p2d's type-match area; random seeds make it intermittent.
- [x] → lead (p2c review, pre-existing root; paid in p2c: a receiver carries its scope, `writtenTuple` gone) A method call's receiver written of literals is matched through its own representation (`LookedUpReceiver.writtenTuple`, `resolution/choosing/members/receivers.ts`), never the per-element placeholders a plain call's argument settles through (`agreement/placeholders.ts`, `settling/settle.ts`), so every §4.3/§4.5 rule on literals in arguments is built twice (p2c: `builtThrough` beside `tupledInto`). `1.m()` and `m(1)` should be one argument path (§6.2: a method call is its plain call).
- [x] → p2c fix (p2c QA; paid: the part-by-part join stops at the argument's bound) B243b: values of `Box<"draft">` and `Box<"done">` (`struct Box<T: Status>`) join to `Box<String>`, outside the parameter's bound, in an `if` and in `[bD(), bN()]`; §4.3 says an argument widens no further than its bound. Case: `test/conformance/04-types/03-literal-types/invalid-bounded-argument-join.ista` (`known-bug: B243b`).
- [x] → p2f (paid: `handedTo` reads `handsOverParameter`) (p2f review, pre-existing) `lowering/calls/emit-call.ts` `handedTo` restates the checker's `handsOverParameter` (`surface/flow/hand-overs.ts`: `ownsParameter` and a parameter filled by an argument), so lowering predicts its own moves beside the checker's answer (`docs/reuse/lowering-and-ir.md`). Route it through `handsOverParameter`, or a shared predicate over a closed call.
- [x] → p2h (p2h review; paid in p2h: a prelude `dispose` is untraced) A dropped resolver's trace (§16, H4) opens with `at /std/prelude.dispose<_, _> (/std/prelude:381:3)`: `_Resolution`'s `dispose`, the language's own machinery, shows because `untraced` keys on a private *name* (§12 "a function private to the prelude"), and this method is public-named over a private type. The user frame naming the dropping case (`/pkg/main:8:5` in a `select`) comes second. Hide it through U3's hidden-frame reason (machinery = private name *or* receiver of a prelude-private type), then drop `traces.test.ts`'s `preludeDispose` pin; design/p2h-async-traces.md H4 calls it "the awaitable's `dispose`", which it is not.
