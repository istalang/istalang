---
status: done
---
PHASE p3c — done

SHIPPED:
- **Rule 4 checked against bodies** (`checker/rules/words/`, a module rule after lends): `Words` reads each function's `nodes`-grain summary and flow, lambdas and local functions included (`closureSummaryOf`).
  - 5180 a plain parameter kept (quick fixes `esc`, or `clone(x)` at each direct keep site, through variables bound to it too: `bound-to.ts`); 5181 a lambda keeping a plain parameter of a type that may hold an unbounded node (fix: `clone`); 5182 a plain function parameter kept or returned (fix: `esc`).
  - 5183 `esc` never kept and 5184 `mut` never changed (warnings, fix: drop the word; a `drop` of the parameter needs a word, so none then). Changes are read off the flow: writes, `&` passes, `mut` callee parameters, variables bound by copies, closures capturing it (`changed.ts`).
  - 5185 a word on a type that takes none: primitives, handles, futures, `keyof(S)`, optionals and unions of them take none; function values `esc` only (`types/type/functions/words-taken.ts`). Checked on declared, nested and lambda parameters, and on function-type items in both spellings (`fn(mut A)`, `Fn<(mut A,), …>`, `written-words.ts`).
  - 5186 `confined` bodies writing an ambient input (`confined.ts`); 5188 a witness of a `confined` requirement not declared `confined` (fitted in conformance as words are; fix: write `confined`); a call through `any(Trait)` to a `confined` requirement reaches only what it is given.
  - 5187 a mock's replacement doing more than its target (keeps, opens, gives, writes handles other than the target's or a test's own): `MockFits`, its own module rule in `rules/testing/` (testing.ts moved to `rules/testing/index.ts`).
- **What a keep is** (`kept.ts`): an effect on the parameter or a part inside its value, the deepest part only (a struct whose handle is kept keeps the handle), parts that take no word excluded, items/elements excluded for the error and counted for the `esc` warning; values no summary follows, or holding no unbounded node by value, keep their `esc` as written (`mut` still checked).
- **Unseen code judged by words** (approved: "unseen code judged by its declared words, natives without @Keeps keep only esc and & params"): one home, `analysis/calls/unseen-given.ts` (`unseenGiven`, `runGiven`, `readOnlyPositions`): what fills a parameter taken by value without `esc` is read only, a function value called is only called, and comes to hold what fills its `esc` items; held values stay held through earlier leaks and aren't recorded as wholes of what unseen code writes into them; captures don't leak at the `nodes` grain; natives keep unplaced `esc` parameters in each handle/`&` parameter; `clone`'s summary shares (`clonedSummary`).
- **Model fix by the expert** (lolova, as approved): an effect on a part of an input whose whole is only its parts (a struct of handles) no longer makes the holder hold the whole (`partWholes`, `isOnlyItsParts`); regression test in copies.test.ts.
- **Migration:** `scripts/rewrite/passes/parameter-words` (each diagnostic's first fix from the quick-fix table, `fixesOf`, to a fixed point, `editsToFixedPoint`; the engine reports a source a pass throws on as skipped) over corpus, spec examples and TS literals; std written by hand (esc on keeping parameters, `confined` on `push`/`op_setIndex` natives, `reduce` takes `mut initial` with `fn(mut A, T)`, `IndexAssignable.op_setIndex` and `FormNode.load` requirements `esc`); FormBuilder by its project (generator writes the words).
- **Docs:** spec §6.1, §6.4, §18 (mock fit); architecture.md `words/`, `testing/`; reuse index lines.

DEVIATED:
- **Code in P2b/P2d's area** (unseen model, calls, invocations, captures, keepsOf, clone summary, reach/`partWholes` by the expert): approved by dara; dara resolves the calls.ts conflict with P2d at merge.
- **Element/item keeps are not 5180** (the copy demands', P4a): keeping `xs[0]` of a plain `xs` is not reported; an `esc` whose items are kept isn't warned of.
- **Witnesses of `confined` requirements must be declared `confined`** (dara's decision, reading A); spec §6.1 says so.
- **Release size budget raised** to 69,000 brotli bytes (68,677 measured): the `esc` words make the supplier form's parameters owned.
- **Std test modules** (`src/stdlib/**/*.test.ista`) migrated by hand, the pass leaving `src/stdlib/` alone; `testing.test.ista`'s pack-words target now keeps what it is given.
- **A mock's replacement may write its own captured state** (spec §18 says so now): the corpus's `aliasing.test.ista` fakes write captured handles.
- **`relations.ts` contract entry removed from tsm.json** (tsm: it decides nothing now). P4a may need it back when the copy demands import it.
- **`clone` is a named exception in summaries** (`clonedSummary`), as its `.ista` body (`value`) reads as giving, not sharing; a declaration claim would need a claim kind for one function. Kept named, banner says why.

PLAN IMPACT:
- P4a: `keepsParameter(summary, index, items)` and `isParameterPart` (state/paths.ts) read keeps; element keeps are yours to demand; `unseenGiven` is the one place unseen code's words are decided.
- P4b: `clone` has a sharing summary already.
- Body-level writes still alias a part to a node-less whole (the expert's note): `view = View{reader: self.any.dep}; self.node.seen()` in a body reports 5180 on a struct holding a type parameter. Not hit by std, corpus or FormBuilder; filed in debts.md.

DEFERRED:
- Words in couldEqual/meets: not touched; function types already order by words (P1b), nothing more found needing it.
- Field defaults of fields functions aren't word-checked (no closure summary for them).

DEBT FILED:
- the reviewer's: `keepsByWords` widens the nodes/handles grain split P2b's debt names.
- body writes to a part of an input alias its node-less whole (see PLAN IMPACT).
- a mock whose target takes a `mut` parameter crashes the run (`Unreachable: Expected an array` in `Run.callValue`): a runtime bug, needs a phase owner before the merge review (the reviewer's note).

QA: VERDICT: pass. I recorded `herd verdict p3c approve`. I re-checked after `135717ae4`: the three violations are fixed. The lead's reading A of `confined` witnesses (a witness of a confined requirement must itself be declared `confined`) is covered by `words.test.ts` (33 tests, all passing). 917 tests pass across `checker/rules`, the quick fixes, `scripts/rewrite` and the mock tests. Typecheck and biome are clean. The FormBuilder examples still check with no diagnostics on a fresh build. The earlier UNCOVERED items stand and are not violations. Two are open for the spec owner: natives' word claims (the underscore externs such as `_later` and `_settle` carry no `esc`, and user code can't reach them to test); ambiguity 1 (a `confined` function that calls a plain function parameter reports nothing, and the proposal doesn't say whether it should).
(First round: VERDICT: fail — 5184 on a `mut` parameter a closure changes; a `confined` requirement not binding its witnesses; a call through `any(Trait)` to a confined requirement not confined. All fixed; the second by dara's reading A, with 5188 and a fix writing `confined`.)

REVIEW: p3c re-review: approve. All 6 must-fix items and both correctness points resolved (unseen-given.ts is the one home for read-only givens; argumentPassing; shared boundTo; editsToFixedPoint plus the K9 fixesOf; rules/testing/; engine reports when a pass throws; scratch file gone). Remaining nit, not blocking: mock-fits.ts still finds the target from the flow (madeOf) while testing/index.ts checkTarget finds it from syntax. Both are in one folder now, and they run in different phases (body vs module lifetimes), so it is acceptable. Note the new debt: a mock of a mut target crashes the run. It is a runtime bug, so give it a phase owner before the merge review.
(First round: changes required — the words-trust rule in 4 places; passing looked up 3 ways; bound variables followed two ways; the rewrite pass's second dispatch and local rebasing; mock fit inside `Words`; a stale banner; the pass's bare catch.)

RISK:
- The unseen-code model now trusts declared words everywhere at the `nodes` grain; a native whose words under-claim (an underscore extern) is trusted silently.
- calls.ts conflict with P2d at merge (calls.ts was split: effects.ts, unseen-given.ts).
- Verification: every test passes (`npx vitest run`: 648 files, 24,786 tests), biome ci, depcruise, cohesion, knip, citations, build.

MERGE WITH P2D (after the report above):
- Task branch merged (1d613305e): `plainParametersOf` takes P2d's `Instantiation` (members: positions every member takes plain); P2d's Runner (substituted-invocations.ts) takes an `UnseenGiven`; P2d's own invocations (`invokedHere`) relate storage only past what words hold (`heldByWords`); the analysis knows its `esc` parameters (`AnalyzeOptions.kept`), which are never held.
- `witnessFor` memoized per (required parameter, member, trait bound, function, type arguments) by identities, a per-checker memo (an entries table fails the revisions sweeps: identities are numbered per checker), so root-goals' "searched once" holds with the `nodes` grain computed for every function.
- QA (recheck): VERDICT: pass. I recorded `herd verdict p3c approve` again. After merging P2d's witness substitution (`199d2e9aa`): 947 tests pass across `checker/rules`, the quick fixes, `scripts/rewrite` and `runtime/testing`. Typecheck and biome are clean. The FormBuilder examples still check with no diagnostics on a fresh build.
- REVIEW (recheck): p3c: approve. a2b20535d keys the memo by identities (identityOf + boundKeyOf + typeKey), so the collision is gone. I accept the per-checker memo: identities are numbered per checker, so an entries table carried across revisions would answer for stale objects, and the field doc records that alternative and why it was rejected.
- Every test passes (648 files, 24,796 tests); biome ci, depcruise, cohesion, knip, build clean.
