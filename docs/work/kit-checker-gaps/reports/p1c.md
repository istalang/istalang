---
status: done
---
PHASE p1c — done
SHIPPED:
- I1/I2: a `struct{…}` gives no type of its own. Beside a typed argument it takes that argument's type and is built as it (`same(Params{…}, struct{…})` settles `T = Params`). A misfit reports the literal's own field errors (5014/5013/5001), never 5100, and leaves no cascade in the call's value.
  One rule, keyed on the store's struct-literal flag at each layer:
  - matching (`judgedArgument`, struct literals only);
  - the bound store (an equality fixing a variable takes the literal);
  - the scope's expectation (a literal takes the join of its typed siblings, `SiblingsTelling 'typed'`);
  - settling (rule 3 joins literals only where nothing typed stands beside them).
  §8.1 rule 3 and its "types that disagree" paragraph are reworded.
- I3: an overloaded name used where a call is still finding its parameters is chosen by count (`takingCount`) and by its instantiated result (`meantFunctions`, sharing `valueGiving` with `takesValue`). `mk(conv)` picks the `conv` giving an `Int`, and `Form{run: take}` now checks: the prelude `take` gives a future.
- I5: when several functions remain, 5503 names each where it is declared (related locations, unit-tested). When none fits, 5507 says "takes that many parameters and gives what is expected". `findsParameters` is the one home for "still finding".
- B227: a written lambda's parameter count rules out function types of another count even while their types are open; the lambda's own admits own that rule (`postponedAdmits` keeps no kind dispatch). Tracker row deleted.
- B239: when one overload alone takes the call's shape, its own misfit is reported (`meantReason`, `refusesShape` typed table). Tracker row deleted.
- Refactor: `ownChoice`/`ownArguments` moved to `own-choice.ts`, which keeps `named-functions.ts` under 400 lines.
DEVIATED:
- Acceptance 4: `Form{run: take}` checks rather than reporting "5507 naming both takes". This follows design I3's result-based choice; the ambiguity report is 5503, not 5507, because 5507 means "fits none".
- The 5100-wording part of design I5 is moot: the struct-literal case no longer produces 5100.
- Both were raised to the lead during the phase; plan.md § P1c acceptance 4 and the I5 wording should be amended.
PLAN IMPACT:
- `SiblingsTelling` ('all' | 'typed' | 'none') replaces the boolean `siblings` of `expectationIn`/`expectationOf`.
- Placeholder admission: each kind's admits now owns "a part a call is still finding may be anything" (`admittingOpen` in postponed.ts; lambdas and blocks own theirs).
- p2b inherits one debt (lambda `Never` result leak).
DEFERRED: none
DEBT FILED (docs/work/kit-checker-gaps/debts.md):
- defaulted-parameter function named while parameters are open gives 5100 (pre-existing)
- `struct has no field` names no struct (pre-existing)
- lambda placeholder's `Never` result leaks into a settled type parameter (pre-existing, for p2b)
QA (rifu, r14), first round: VERDICT: fail
  1. §8.1 rule 3: the call's value kept the raw `T`, so reading it added `T has no field 'name'` (cascade).
  2. Acceptance 4: 5503 reported where the plan says 5507.
  3. I5: listed candidates were filtered by arity only, not by result.
QA (rifu, r14), recheck of 9591cbefc: VERDICT: pass
  1. The cascade is fixed. `same(Params{…}, struct{nmae:…}).name` now gives only 5014/5013; the `struct{name: 3}` form only 5001; the `extra`-field and `box(…)` forms are clean too; the committed `cascade` case passes.
  2. `mk3(conv)`, where no `conv` returns `Bool`, now reports 5507 with the "gives what is expected" wording and no longer lists the two non-fitting `conv`s.
  3. Acceptance 4 no longer applies as written: the prelude `take` returns `Future<T, Ista>`, so result-based choice picks the user's `take`. That follows from I3. A truly ambiguous named value still reports 5503 with every candidate listed.
  Ambiguities for the lead: plan acceptance 4 contradicts I3; plan scope says 5507 where the fixture pins 5503; `struct has no field 'nmae'` names no struct (recorded in debts.md).
  Checks: acceptance 1, 2, 3, 5, 6 and 7 hold; conformance 06 and 08 plus the function-values unit test pass (770). Tests added: `cascade` and `retyped` (3ad83b9ea). Root causes: none remaining.
REVIEW (nefi, r13), first round: VERDICT: changes required
  Five quality findings: a second arity filter beside `takingCount`; "still finding" written three ways; two predicates for "gives no type of its own"; the lambda count as a second dispatch; the placeholder re-checked at fitting. Plus correctness nits (5503 vs 5507 unraised, 5100 wording, an unasserted related list, a flag-chosen message, the `refusesShape` switch) and a spec gap (two literals with nothing typed). Root cause: what is known of an expected function shape had no single unit.
REVIEW (nefi, r13), recheck of 3ad83b9ea, 9591cbefc: VERDICT: changes required (one small item left)
  Findings 1, 2, 4 and 5 fixed; finding 3 open at matching only (`judgedArgument` skipped the conflict for every `isPlaceholder`).
REVIEW (nefi, r13), recheck of d6ff48c20: approve
  "p1c recheck d6ff48c20: finding 3 fixed. Matching now uses the same isAnonymousStruct bound flag as settling (isStructLiteral), and the banner matches. The probe file is gone and the lambda Never-leak is filed in debts.md. Approved. Non-blocking: amend plan acceptance 4 and the I5 wording (5503 when several fit, 5507 when none; Form{run: take} now resolves by result)."
RISK:
- The bound store and the scope expectation changed for struct literals across all inference. Conformance and checker tests pass (4199); the three `combinations` test files can't run here because `covertable` is missing from the shared `node_modules` (pre-existing).
- `herd recheck` sent examiners every commit back to fa7f6bbdf, not just the phase's new ones.

## Reopen · wave-1 merge review finding 1

Finding holds: a struct literal's shape giving way was coded at four sites with differing policies.
- Strength model tried and rejected: a `shape` strength below advice fits settling and sibling expectations, but the bound store must still check a shape against upper bounds, both to refuse it (a lambda's `Never` result: `(fn(): struct{a: 3})()` broke with 5506) and to bound what its fields hold. Recorded in the new module's banner.
- Fix: the rule has one home, `types/inference/shapes.ts` (`isAnonymousStruct`, `typedBounds`, `givingLower`), registered as a `tsm.json` contract. Settling calls `givingLower` (`settlingLower` gone). `typedSiblingType` is gone: `siblingType` reads bounds through a `SiblingsTelling` table (`all`, `typedBounds`, none), with `tentativeOf` taking the bounds it reads; the open-bound drop is gone. The store's equality and applicability's misfit name the home. `variable-bounds.ts` export cap 26 → 25; architecture.md names the home.
- Checks: tsc clean; `test/conformance` + `src/compiler/checker`: 207 files, 13741 passed; cohesion clean but for the pre-existing `node.ts` contract entry.
- Behaviour note (nefi nit 1): the typed sibling reading now keeps lower bounds that mention open variables and goes through `tentativeOf`/aggregate guides like the `all` reading; no test changed.
- REVIEW (nefi, r13), recheck of b2666ace5: approve. Nits fixed after: banners rewrapped, `isStructLiteral` reads `hasShape` (shapes.ts).
- REVIEW (nefi, r13), recheck of d01718b45: approve. "All three nits are fixed: hasShape lives in shapes.ts, the banners are rewrapped, and the behaviour note is recorded in the report."
- QA (rifu, r14), recheck of b2666ace5 and d01718b45: approve.
