---
description: debts kit-checker-gaps made or found, each paid before the task is done — read before closing a phase or the task
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-17
last_updated: 2026-12-17
tags: [debts, kit-checker-gaps]
---
# Debts

- [ ] → p2b (p1c, pre-existing) A function with a defaulted parameter named where a call is still finding its parameters gets 5100: `fn conv(p: Params, extra: Int = 0) -> Int` with `fn mk<P>(run: fn(P) -> Int)`, `mk(conv)` says "Can't infer 'P'", though §6.4 says a function with defaults fits a type leaving them out. Same on main for a lone `conv`; p1c's overload narrowing now behaves alike.
- [ ] → p2c (p1c, pre-existing) A `struct{…}` built as a declared struct reports an unknown field as `struct has no field 'nmae'`, naming no struct (also for `fn d() -> Params: struct{nmae: "x"}`); naming `Params` would say what it was built as.
- [ ] → p2b (p1c review, pre-existing, route to p2b) A lambda placeholder's `Never` result leaks into a settled type parameter: `fn lam<T>(a: T, b: T) -> T` with `lam(fn(x: Int): 1, fn x: "s")(1)` gives two 5001 "Expected fn(Int) -> Never"; with `-> Int` and no call it checks clean. Same on 23b29263d.
- [ ] → p2b (p1b, found on main) The call rule judges every witness a generic call carries as called (`callsMadeWith`), so `fn loaderOf<P: Loads>() -> live async fn(Int) -> P: P.load` called as `loaderOf<Home>()` from unmarked code reports 5606 "calls live 'Home.load'", though `loaderOf` only names the witness as a value. Constructors are exempt since p1b (their defaults' calls are judged at the declaration); a general fix needs per-callee "calls vs names" data. Repro: p1b report.
- [ ] → p2b (p1b) `x[k] = v` on a container its uses still decide (`let b = Bag{items: []}` with open type arguments) types the element by its `op_index` (`indexing.ts` `checkWrittenElement`), since `op_setIndex` is chosen only once the local settles (`writeElement`): for a user container with a marked `op_index`, the data rule still judges it there. Std `Array`/`Map` locals are unaffected (their accessors are unmarked).
- [ ] → p2g (p1e) A take a mock's replacement gives back (a mocked `receive` returning an inbox's future,
  `testing.FakeQueue`) counts as taken (`_taken`, through `_followed`) from the moment
  `remote-calls.ts` follows it, not from when the caller's code awaits the follower, so such a
  receive losing a `select` still consumes its message. The fix makes the follower a taker only
  while the caller's own waiter on it may decide: the answer's standing must read the caller's
  follower, across instances (an arrival), which the cross-instance follower protocol doesn't carry
  yet.
- [ ] → p2h (p1e review) B550's `handedTo` is a diagnostic string carried in runtime state: a string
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
- [ ] → p2g (wave-1 review) A start's encoded outcome (`starts.ts` `jsonOut`: refusal, no depth check) and an instance's (`answering.ts` `outcomeJson`: panic after `tooDeepToPersist`) convert alike under two policies: one function with the policy passed in, or the reason they differ written down.
- [ ] → p2b (wave-1 review) `writtenElementType` probes through `applyCall`/`completeCall`, which may report and settle scope variables, though it claims to record and report nothing: choose through `chooseCall` alone, or state why it is safe.
- [ ] → p2f (wave-1 review) `callValue.async` (flow-ir.ts) stores what the callee's type says while `isAsyncCall` reads a `call`'s declaration: one question, two answers; note why, or pass the reading in.
- [ ] → p3 (wave-1 review) `stdModuleSourcedAt` resolves a project path with `realpathSync`, past the `ProjectFiles` seam.
- [ ] → p2b (wave-1 review) The p1b debt on witnesses judged as called should, when paid, delete `callsChosenBy`'s `isFieldsFunction` exemption, its special case.
- [x] (p2d, pre-existing) A field default whose `is`/`match` on its own struct is a cycle (5112, D33) also draws a cascade from the cycle's stand-ins: `t is Tested{x == 1}` warns 5421 (always true), `case _` after `case Tested{x == 1}` warns 5401. The cycle's report should be its only diagnostic there. Paid in p2d: a comparison or literal over a part in error refuses its case, as every other pattern kind does (`pattern-kinds.ts` `tested`).
- [x] (p2d review) The `Counter` sweep case (check-totality.sweep.test.ts) now reports two 5112s for one cycle (struct check, field typing); one cause should give one report. Paid in p2d: a function's defaults cycle running through a parameter typed by its default is reported once, there (`onCycle`).
- [ ] (p2d review, pre-existing pattern) Checker answers steered by ambient evaluation state (`entries` `running`/`anyRunning`: `typingDefaults()` in expansion/types.ts, p2d's `typingDefaultOf`, `TypeMatchQueries.resolving()`): decide whether the pattern stays, and where it does, keep its answers out of memoized consumers. p2d's share paid: an answer given while told an entry around it runs is not kept (`entries` volatile entries), which covers `TypeMatchQueries.resolving()` and `typingDefaultOf`; the pre-existing `typingDefaults()` stays (lead's).
