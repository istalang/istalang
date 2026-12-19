---
status: done
---
PHASE p2a — done
SHIPPED:
- L0/L1 (B202, B87, D25). What a function value may give back that no caller binds (a watched
  value, any global) now survives a join, a struct's field and a parameter. An `any` value gives
  back what the witnesses its conversion put in give back. b202 joined, b202b field and joinedLocal,
  b87b `any` and joined all report 5721; b87's and b202's earlier sites are unchanged. After
  review it also survives a collection's item and a call's result read out of an argument
  (value-sources.ts's steps).
  - It is derived from the flow by walking writes back, never stored (`analysis/unseen/given-back.ts`).
  - It adds two inputs: `anyGlobal`, and `givenBack(of)`, which the caller binds to what its argument
    gives back.
  - It applies only at the `handles` grain, so copies (5231) are untouched.
  - The straight-closure path runs the closure's summary, the same reading (L0); a watched value
    bound to a requirement is checked through `withWatched`.
- L2 (Qp3c-2, D23). A future's reach counts a watched value only where a frame value holds it at a
  wait, the same `heldByFrame` rule `&` parameters use. `weak-self-reads.ista` covers it.
- L3 (D24, lead's addition). Code calling what it can't see now runs only what the program hands
  such code (call-graph.ts `handedOn`: functions named as values, closures' calls, witnesses), and
  what that reaches. Only modules that see the target's module, at any depth, are asked, so check
  time stays at par.
- L4 (B258). No caller's verdict depends on the dropped share pair: a caller binds each part of what
  it gave as the whole holds it, at its types. Today's verdict is pinned in
  `invalid-cycles-through-joined-holders.ista`, and the over-approximation is recorded in
  callers/inputs.ts's banner.
- §16 spec states L1, L2 and the narrowed transient rule.
- Tracker: B87, B202 and B258 deleted; B910 filed.
- docs/reuse: `walkedBack`, `writesOf`, `givenBackOf` and `handedOn` added.
DEVIATED:
- (lead-approved) `any(Trait)` calls: the fact sits on the `any` value at its conversion, not on a
  program-wide union of witnesses, so dispatch.ts keeps its locality. The gap is the one function
  values already have: a value read out of a global, or out of a field no one in the body made,
  gives back nothing extra.
- (lead-directed) Fixed the D24 transient rule here: p2k had collapsed it so that every future held
  every transient.
- (lead's call) The §16.15 case can't be written from a live `main`: `main` hands `{ _main() }` to
  `runtime.run`, so `/std/testing`'s `_metCalls` is taken to run around the future, and its generic
  `met` reaches the keeper by types. It is `invalid-own-future-released.ista`, marked
  `#@ known-bug: B910` (fix: F39). The same program run from bare `ista` callers checks
  (`weak-self-reads.ista`).
- `invalid-futures-and-transients.ista`: `runs(noop)` keeps its 5720 only because the module also
  hands on `touchesKept`, which reaches `kept`. That case was added.
PLAN IMPACT: plan.md § P2a's acceptance lists L0, L1, L2 and L4; L3 (the D24 fix) is in
  design/p2a only. The reviewer asks to add it there so the merge review checks it (the lead's
  file). p3 may want the F39 fix (B910).
DEFERRED: none
DEBT FILED:
- → lead: B910 (F39 fixes it).
- Tracker B911 (review): a function value read out of a global's state written by another body
  gives back nothing extra; `invalid-given-back-through-globals.ista`, `#@ known-bug`.
- → lead: a pre-existing `revisions-2.sweep` crash in 'type matches' (seed 659750202), which fails
  on the base branch too.
- The phase's own debt (`argumentTaking` beside `Passing`) had already been paid in p1a's reopen.
QA: VERDICT: pass
  VIOLATIONS: none. The repros `b202`, `b202b`, `b87` and `b87b` report 5720/5721 at each missed
  site. The weak-self `deref()` local checks. The chapter 06, 15 and 16 conformance slices keep
  their diagnostics. The lifetimes, lends and copies rule tests and the lifetimes-soups sweep all
  pass.
  E2E TESTS ADDED (all in test/conformance/16-lifetimes-and-disposal/00-lifetimes-and-disposal/):
  - invalid-given-back-routes.ista: L1 routes the implementer's cases skip, each 5721 (a `match`
    join, a forwarding function, a reassigned `let`, a nested struct, a closure calling another
    closure, a named function inside a closure); a fresh-node closure stays clean.
  - invalid-weak-reads-that-hold.ista: the L2 boundary, each 5720 (a `deref()` kept in a struct
    field, captured by a closure, held in a loop across an `await`, held in an array).
  - invalid-futures-and-handed-code.ista: the L3 narrowing; a closure's calls and a witness given
    to a call or an `any` value still reach the transient (5720).
  UNCOVERED: §16.15 from a live `main` (B910, known bug, fix F39; the bare-`ista` form is
  weak-self-reads.ista); a function value read out of a global's state (B911, known bug); L4 (B258)
  has no caller whose verdict changes, pinned by invalid-cycles-through-joined-holders.ista.
  ROOT CAUSES: none
REVIEW: (first pass) changes required: (1) call-graph hand-rolled closure walks beside
  `nestedFlowsOf`; (2) given-back's `any` branch repeated dispatch's conversion chain; (3)
  `unseenRuns` unmemoized per query; (4) docs vs code: design L0, the stated gap, §16 wording.
  Nits: `givenBackOf` typed on `At`; `passed.givenBack` evaluated twice. All fixed in 42ec00e56.
  (second pass) "p2a re-review of 42ec00e56: APPROVE. All 4 findings and both nits are addressed.
  ... Leftover nit, not blocking: given-back stepsOf still handles make itself instead of
  BackSteps.made ... a one-line why there would stop someone 'fixing' it." (fixed in d4a9eccf7)
  (third pass) "p2a re-review of 188c8a346 and d4a9eccf7: APPROVE. d4a9eccf7 adds the why-comment
  my last nit asked for. 188c8a346 only adds conformance coverage (given-back routes, weak reads
  that hold, handed-on code); no src changes, so no structural impact."
RISK:
- The handed-on set is only as complete as `handedOn` is. A function reaching unseen code by a
  route it doesn't list (a std extern handing a function value back) would under-hold transients.
- Remaining `npm run cohesion` hits predate this phase: lifetimes is crowded (11), plus the
  node.ts, instances, optionals and isConstantDeclaration entries.
