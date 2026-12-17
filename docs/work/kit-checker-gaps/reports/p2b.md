---
status: done
---
PHASE p2b — done
SHIPPED:      design.md § Inference order and settling S0–S6 and the p2b debts:
              - S0 `BoundStore.handTo` notes what `into` refuses (a local's refused use, else a
                conflict), never drops it (unit tests).
              - S1 B106: an operator calling a function (arithmetic, negation) joins the scope as its
                call; its operands are read settled at the operator, so `id(b + b)` with `op_add<R>`
                infers `R`, `add(twice(x), x)` and `2 in [1, 2, 3]` stay chosen; comparisons, logic,
                `??`, `not` stay boundaries (`operatorStanding` over the operator tables).
              - S2 B191: an `any` type's traits pair order-free, a candidate filtered by `couldEqual`
                (binds nothing) before it is equated.
              - S3 B905 (expert panu): settling reads a held-open local variable by its bounds
                (`system-reading.ts` `fitsAsKnown`). B906 (panu): a `.` link's target settles
                heads-only on the one settle-now path (`Scopes.headed`, `FixingAt.headsOnly`).
                B908: a choice made now inside an argument is its own use, ordered by span end
                (`conflicting-uses.ts`): every route gives 5310.
              - S4 B702 (expert lafaze): `[]`/`[:]` admit only a buildable head (`emptyBuilds`), and
                `reportUnmade` reports an ambiguity whose arguments were abandoned into the error
                type. B260 (panu): an argument a made call already expects is never abandoned
                (`abandonedFrom`); p1c's lambda `Never` leak (panu): a placeholder counts itself among
                what a choice made now judges first (`placeholders.ts` `#gives`).
              - S5 B907, B200: a callee of a fixed kind marks its code as relying on a kind when
                chosen (`noteChosenKind`); `handledBy` waits for kinds no scope still infers.
              - S6 B196 (D28): a type argument a local's uses settled is judged by its condition in
                `judgedCall`'s one deferral (`judgeSettledConditions`); §9.2 clause written.
              - Debts paid: a lone function with a default takes the shape's count
                (`chosenByCount`); `x[k] = v` on an open container is typed by the head's
                `op_setIndex`; `writtenElementType` is a silent probe; witnesses of a requirement
                with a fixed `live`/`ista` mark are no longer judged at the call site and the
                `isFieldsFunction` exemption is gone (expert tiruvo, `met-requirements.ts`, the one
                reader of the witness layout).
              Conformance cases for each; tracker rows B106, B191, B196, B200, B260, B702, B905, B906,
              B907, B908 deleted; docs/reuse lines for `Scopes.headed`, `metRequirements`.
DEVIATED:     Causes differed from design.md (updated): B908's root was the use ordering, not
              `handTo` (S0 kept as the guard the design asks for); B905 is a settling-view read, not a
              settle-now of the argument's locals; B702 was an admission bug plus a silent
              `reportUnmade`, not parentheses. B702's outcome: `take(id(([])))` and `take(id([]))`
              report 5100 (inference has nothing to go on, §8.1), not "lowers": both forms agree and
              nothing is left unreported (QA flags this as the one open ambiguity for the lead).
PLAN IMPACT:  `BodyContext.settled(node, expected?, at?)`; `Scopes.headed`; `FixingAt.headsOnly`
              (`JointlyLeft.fixed`); `judgedCall` judges settled conditions; `metRequirements` for
              any reader of witnesses; a fields function's witnesses follow the general rule (a
              default naming a witness of an unmarked requirement whose witness has a kind now reports
              5606, as its 5609 already did). p2c's A1 relies on settling rule 5 as before.
DEFERRED:     none
DEBT FILED:   - [ ] (p2b, found, pre-existing) `const b = id(Bag{label: "x"})` reports 5100: a struct
                literal's type arguments through a generic call aren't left to the local's uses.
              - [ ] (p2b, found, pre-existing) disagreeing joined lambdas settle silently with an
                error result (`lam(fn(x: Int): 1, fn x: "s")`), where `lam(1, "s")` gives 5100.
              - [ ] (p2b qa, pre-existing) a lambda expected as a bare type parameter takes no mark
                from its body in live code (`id(fn(): lv())()` → 5606): the postponed lambda's shell
                is simple before its body is checked.
              - [ ] (p2b review) two readings of "fixed" (`fixJointlyIn`'s `fixed` beside `fixedOf`).
              - [ ] (p2b review) the error type punned as reported vs abandoned (`reachesError`).
QA:           geroze (r47): "VERDICT: pass — I ran the criteria repros through a fresh
              `dist/cli/main.js`, plus my own probes. The quick suite passed on `test/conformance`
              and `src/compiler/checker` (188 files, 5311 tests). … `b106b`, `b191` (both orders),
              `b905`, `b907`, `b200`, `b200b`, `b906b` and the debt's defaulted-parameter case
              `mk(conv)` all check clean. `b908` gives 5310 in every form, including
              `h(xs[0] + 1, &xs, none)`. `b196` gives 5613 for `const timer = time.delay(1s)`. …
              AMBIGUITY — B702: the plan says `take(id(([])))` "lowers". It now reports 5100 … The
              plan or design needs to say whether 5100 is intended. … Filed as a debt: [bare-T lambda
              mark] … E2E TESTS ADDED: invalid-settling.ista (an unused `id(time.delay(1s))` local in
              simple code gives 5613; the same in `ista` and `live` code is fine)." Recheck of
              647d4ae32: "VERDICT: pass (re-recorded after `647d4ae32`) The refactor changed no
              behavior I had checked … `test/conformance` and `src/compiler/checker` pass: 188 files,
              5311 tests. My two earlier findings stand unchanged."
REVIEW:       livepa (r46), round 1: "VERDICT: changes required … 1. … `instantiated.ts`
              `witnessesOf` re-judges an argument once the locals settle … a second 'judge once the
              locals' uses decide' hook … Fix: one deferral per root call … 2. DRY … 'choose by the
              shape's count' … three times … 3. `operandType` = `scopes.choosing(placeType(operand),
              operation)` … Use `settled` … 4. `Binary` reads the operator table … `Unary` hard-codes
              `node.operator === 'not'` … `!isComparison(node)` is dead … 5. Nit … `silent(bodySite(…))`
              6. Nit … `ownAdmits` TSDoc … PROCESS 1. A single commit mixes structural changes … with
              behaviour … split commits in the phases still to come." Recheck of 647d4ae32: "APPROVE.
              647d4ae32 resolves all six findings. … Both debts are committed. b196 and b908 still give
              5613 and 5310. Remaining (minor): a function named as a value (madeValue) no longer gets
              the settled-condition re-judge, since that path does not go through judgedCall; this
              does not affect B196. Please check it yourself and decide."
RISK:         - The `madeValue` path (a function named as a value whose type argument a local holds)
                isn't judged again once the local settles; no reachable program found (`time.delay`
                named as a value is 5503 for its overloads).
              - B106 changes how every arithmetic operator stands in a scope; B906 changes `.` link
                targets (tuple elements read heads-only too); B702 narrows what `[]`/`[:]` admit.
              - One commit mixed structure and behaviour (review PROCESS note).
