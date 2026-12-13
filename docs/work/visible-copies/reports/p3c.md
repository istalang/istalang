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

QA: (initial) VERDICT: fail — violations: 1. 5184 fires on a `mut` parameter a closure changes; 2. a `confined` requirement doesn't bind its witnesses; 3. a call through `any(Trait)` to a confined requirement isn't confined. Uncovered: natives' claims on underscore externs; `confined fn f(g: fn()): g()` reading; `mut` warning gated on summary tracking for structs of Ints; no fixes for 5186/5187.
REVIEW: (initial) VERDICT: changes required — must fix: 1. the words-trust rule spelled in 4 places, `keepsByWords` read at 9 sites; 2. argument passing looked up 3 ways, `isPlainPart` duplicating `isOwnPartOf`; 3. bound-variable following two ways (`boundTo` vs keep sites); 4. the rewrite pass's second fix dispatch and local rebasing/fixed point; 5. mock fit inside `Words`, not by feature; 6. a stale banner reference. Correctness: the pass's bare catch; a scratch file. Questions: `clone` as a named exception; commit mixing structure and behaviour. Nits: unused `parameters` in confined.ts, duplicated `parameter` closure.

RISK:
- The unseen-code model now trusts declared words everywhere at the `nodes` grain; a native whose words under-claim (an underscore extern) is trusted silently.
- calls.ts conflict with P2d at merge.
