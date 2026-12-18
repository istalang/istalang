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
              `reportUnmade`, not parentheses. B702 reports 5100 for `take(id(([])))` and
              `take(id([]))` (lead decided 2026-12-18; plan.md and design.md say so).
PLAN IMPACT:  `BodyContext.settled(node, expected?, at?)`; `Scopes.headed`; `judgedOnceSettled`, the
              one deferral every instantiation a body records goes through (calls and functions named
              as values); `abandonUnmade` for any call refused while its arguments are open;
              `metRequirements` for any reader of witnesses; a fields function's witnesses follow the
              general rule; settling rule 6: an expression placeholder that settles to nothing leaves
              what reads it unsettled (`Closing`, settle.ts); the conformance harness refuses a
              malformed `#~^` marker.
DEFERRED:     none
DEBT FILED:   none open. The five p2b filed are paid in p2b, at the lead's request:
              - `const b = id(Bag{label: "x"})` leaves `Bag`'s `T` to the local's uses
                (`unboundVariablesIn` follows bounds; case local-through-a-generic-call.ista).
              - disagreeing joined lambdas report 5100 (settling rule 6; invalid-joined-lambdas.ista).
              - a lambda expected as a bare `T` takes its mark from its body (`judgeLambda`'s shell
                branch; lambda-marks-from-bodies.ista).
              - one reading of "fixed": `fixedByBounds` finds a chosen equality, `JointlyLeft.fixed`
                gone.
              - the error-type pun: not split (no reader would dispatch on a second variant: a call
                reads its arguments before it abandons them, and every other error has an owner that
                reports it); `reachesError` moved to system-reading.ts, read-then-abandon in one
                place (`abandonUnmade`).
              Filed at recheck and paid too:
              - (QA) a local's disagreeing use written inside another (returned `b.put(["s"])`) was
                dropped from the judgement, so 5100 at the declaration: every written use is now
                judged, named at its outermost use (5310) (`conflicting-uses.ts`).
              - (review) the unreported error type told apart a third time (settle.ts `Closing`): it
                has its own variant, `ErrorType.unsettled`, read by `errorIn(type, matching)`.
              - (review question) one rule for refused calls: a refusal an argument's reported error
                explains says nothing more once they settle, written or value call (a written one
                reported a cascade 5380 before; unmade-calls.ista f29).
              Found and fixed on the way: a function value call refused while its argument was open
              (`g(id([]))`, `g: fn(Gate) -> Int`) checked clean and crashed lowering; it reports
              5001 (invalid-open-value-call-arguments.ista). The harness ignored a malformed marker;
              it fails now (stated.test.ts).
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
              Recheck after the debts (all p2b commits through 892748fa7):
              livepa: "p2b re-review: APPROVE. The punning debt is paid at its root:
              ErrorType.unsettled is the error nothing reports, settling dispatches on it through
              errorIn(type, isUnsettled), and the Closing #unsettled/readsOf set is gone. The rejected
              'unmade call' variant has its reason written down. My value-call vs written-call
              question is resolved: a refusal an error explains now says nothing more in both.
              conflicting-uses namedAtOutermost and the tsm.json entry (with its reason) look fine.
              Nit, not blocking: unsettled is an optional flag on one kind:error shape, not a union
              member of its own; it works because errorIn takes a matcher, but if a third way of
              reporting appears, make ErrorType a union."
              geroze: "VERDICT: pass (re-recorded after the five new commits) … the criteria repros
              still check or give their expected codes … `test/conformance` and
              `src/compiler/checker` pass: 188 files, 5315 tests. … `const b = id(Bag{label: "x"})`
              followed by disagreeing `b.put(...)` uses gives 5310 at the disagreeing use, the same as
              the direct literal."
RISK:         - B106 changes how every arithmetic operator stands in a scope; B906 changes `.` link
                targets; B702 narrows what `[]`/`[:]` admit; settling rule 6 makes a placeholder that
                settles to nothing propagate.
              - `ErrorType.unsettled` is a flag like `unreduced`, kept so (review nit): a third way of
                reporting would make `ErrorType` a union.
              - The first commit mixed structure and behaviour (review PROCESS note); every later
                commit is one or the other.
