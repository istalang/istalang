---
description: merge review of type-consumers (A1, A2, B, C) at type-algebra 98da12a9, re-passed at a47b17f9, against 9e9e0b1e — verdict, findings, seams and root causes; read before merging the feature or fixing what it lists
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-22
last_updated: 2026-11-22
tags: [review, merge, type-consumers]
---

# Type consumers — merge review

REVIEW: merge
VERDICT: approve with debt. Two small must-fix items (Q1, Q2) before the merge; neither blocks
end-to-end QA.

Scope: implementation `9e9e0b1e..98da12a9` (38 commits, 106 files), against `plan.md`'s acceptance
criteria and `phases.md`. Fast checks only, all green:
- `tsc`;
- `biome ci`;
- `depcruise` (no violations);
- the quick suite over `test/unions`, `constructs/patterns`, `types/`, `lookup/`, `rules/flow` and
  `test/type-consumers.test.ts` (80 files, 1637 tests);
- the editor's completion (member, patterns) and hover tests (5 files, 67 tests).

## Acceptance, phase by phase

- **A1: met.**
  - No caller of `isYes`, `isNo`, `holdsNow` or `rulesOut` is left.
  - The only reads of an answer's kind are the open-question and 5381 sites the plan names
    (`type-matches.ts:313,316,354`, `pattern-types.ts:249`).
  - `budgetReadingOf` is the one bridge from `TypeRules.budgetHolds`, and every site states its
    reading.
  - The renames are done, and Q108 (filed) covers the class of check that would have caught the six
    collisions.
- **A2: met.**
  - `reducesOnceKnown` is the one home for "reduces once its unknowns are known". `equal.ts`,
    `awaitsInstantiation` and `layoutDecided` (now in `types/parts`) all read it, so the round-4
    duplication risk did not happen.
  - Relating into a meet takes known parts first, so a refusal binds nothing.
- **B: met.**
  - `askGuaranteed` descends to a fixpoint. `askLaidOut` and the tables key on `Guaranteed`, with no
    `meet:`/`difference:` entries left.
  - The `fields/` folder holds the field, item, key and write decisions, and `checked-field.ts`
    keeps only builders.
  - Every export on the gone list is gone.
  - Above the type model, only the legitimate raw-kind sites read `'meet'`/`'difference'`
    (`json-forms.ts`, `type-match-patterns.ts`, `outside-values.ts`).
  - The boundary test holds.
- **C: met by its letter (see the take debt below, fixed in C).**
  - `constructorsTaken` shares `membersSharing` with `differenceOf`, and `typeShape` is gone.
  - `Take` matches the amended contract, and `rowOf`/`surelyOf` derive both answers from it.
  - `walk/members.ts` builds no shapes any more.
  - A guard is a `Shape`, never `undefined`.
  - The laws are in `walk/takes.test.ts`.
- **Lines: not verifiable from the branch.** Production code grew by **+541** net (1684 added,
  1143 removed): about +295 in pattern space, about +239 for A1, A2 and B. The criterion ("lines
  moved and removed are listed; growth is only what `phases.md` names") needs those lists, and none
  is in the branch. Attach them to the merge, or confirm where the phase reports keep them.

## QUALITY — must fix

1. **One representation per meaning: "takes no value" has two shapes.**
   - `shape-forms.ts` exports `nothingShape = { kind: 'or', alternatives: [] }` for a pattern its
     part rules out.
   - In the same module `coveringOf` returns `undefined` for "covers nothing", and maps an empty
     `or` to `undefined` too.
   - `takenShape` returns `undefined` for `Taken.none`, and `eitherOf` returns `undefined` for no
     shapes.

   So "covers no value" is either an empty `or` or `undefined`, depending on which path built it.
   Every reader has to handle both, and `rowOf` then turns `undefined` into `guardShape`, a third
   meaning. Pick one, preferably `nothingShape`, since `Shape` already admits it. Then
   `coveringOf`, `takenShape` and `eitherOf` return `Shape`, and `rowOf`'s budget case maps
   `Taken.none` explicitly.
   cost if unfixed: the next reader of a coverage result checks one form and misses the other, and
   C's own banner ("a guard is a Shape, never `Shape | undefined`") is half true.

2. **The architecture doc is not true yet.** The decision entry (`architecture.md:474`) records A
   and B's descents, but two of the feature's decisions are missing:
   - **The value's exact layout** (`valueLayoutOf`: `exact` vs `bounded`, with the right sides
     taken out). Writes and struct-constraint conformance read it, and a meet is refused there by
     design (Q109). The entry also says "no apparent-type view is added", so state why this one,
     read only by writes and conformance, is not such a view.
   - **C's model:** one `Take` per pattern head; `constructorsTaken` in the algebra, shared with
     `differenceOf`; coverage reading `'fails'`.

   Also bump the front-matter's `last_updated`/`last_verified`, which still say 2026-11-21.

## QUALITY — filed as debt

1. **The take is chosen between two rules, not built as one.** Every pattern-kind handler
   still returns a `Shape`, and `coverOf` still computes what the head surely covers. `takeRest`
   (`walk/index.ts:350-368`) picks one by heuristics: no test past the head's own, no guard, not
   `Never`. The handler's shape for a typed head is built and discarded, and guard-ness stays a
   second rule (`holdsGuard`). B166's imprecision has the same source. The fix is for handlers to
   return a `Take`. Fixed in C before merge, not filed.

## CORRECTNESS

Nothing confirmed. Checked and found sound:
- **`unfoldRecursive` now throws instead of returning its argument** (`computed-types.ts:162`, in
  refactor commit c42a5c3a). The throw is safe: `RecursiveGraph.build` creates the recursive types
  before their nodes, but `rebuiltFrom` never unfolds (`coreUnionOf` runs only without recursion).
  It is still a behavior change inside a refactor commit.
- **Relating into a meet with two open parts** (`relate.ts`) can bind through the first and then be
  refused by the second. The callers run it inside `atomic(…)` (`system/rules.ts:63`), which rolls
  back.

## INTEGRATION

1. **B/C seam:** `outerLayoutOf`'s narrowed return compiles at C's call sites, and C's array
   signature reads it. B's `laidOutTupleOf` sees `(Int, Int) & T` as a tuple, while C's
   `constructorsOf` calls it open. That disagreement is deliberate and filed as B162.
2. **A2/B seam:** one predicate, `reducesOnceKnown`. B's `layoutDecided` reads it, and nothing
   else re-lists meet or difference for it.
3. **Duplication across phases (nit):** `outside-values.ts` `outsideShape` walks a difference chain
   itself (`value.kind === 'difference'`, then `outerLayoutOf(value.of)`), beside B's
   `laidOutThrough`, which returns the laid-out type with every right side passed. In normal form a
   chain is one step, so this costs nothing today. Reading `laidOutThrough` there would leave one
   walk.
4. **Cohesion (nit):** `fields/field-reads.ts` imports `storedFieldOf` from `fields/writes.ts`, so a
   read depends on the write module. "How a value stores a field" is a read question both use, and
   belongs in `field-reads.ts`.

## ARCHITECTURE DOC

Needs the updates in Q2. `docs/reuse/types-and-fitting.md` is updated: the fields folder, the
renames, `canHold`, `heldPartsOf`, `unfolded`.

## Root causes

These are what produced the findings above and the branch's shape, apart from the findings
themselves.

1. **The plan was amended to match the code.** Five docs commits amend `phases.md` "as built"
   (0609f3d3, bd5039db, c839db74, 4d9ec835, b2810963), and the line criterion went from "does not
   grow" to "falls" to "growth is only what `phases.md` names". A contract edited by the side it
   binds stops binding. Review then measures the code against its own description, and +541 lines
   in a consolidation passes. Amendments to acceptance should go through the tech-lead with the
   reason recorded, as the plan's own "names are fixed" rule already requires for names.
2. **The take was retrofitted onto the walk instead of replacing what the walk produces.** `Take`
   was added at the selection point (`takeRest`), while handlers kept returning `Shape`. So
   "derived from one take" holds downstream, but upstream two producers and a selector remain
   (the take debt). The `undefined`/`nothingShape` pun (Q1) comes from the same incremental path: each step
   kept the previous step's representation of "nothing".
3. **A spec gap was resolved by QA ping-pong.** Three commits flip how a meet meets a struct
   constraint (2e69aa28, c0ff9fd9, 1e4b54ea) before landing on "refuse" with Q109 filed. The spec
   is silent on whether a meet whose parts all have exact layouts meets a struct constraint. The
   question should have gone to the spec (Q109) before the first implementation, not after the
   third.
4. **No mechanical guard for one-meaning names** existed before this feature, so six collisions
   were caught by hand in reviews. That is fixed going forward only if Q108 lands.
5. **Hot-path allocation is a price of the combinator design, not measured yet.**
   - `knownConstraints`, `structConstraintsOn` and `isDisposable` now build an array and run a
     combine on every call, even for a plain type (`parts(type) → [type]`).
   - 83ebd041 already shares the empty taken-out list for the same reason.

   The merge's timing row (golden corpus ≤ 10%) is the check. If it fails, the fix is a fast path
   for a type that is neither meet nor difference inside `askGuaranteed`, not a cache.

# Round 2: re-pass at a47b17f9

REVIEW: merge (re-pass)
VERDICT: approve with debt. Two small must-fix items (R1, R2). Q111 is the one structural debt, and
it is filed.

Scope: `98da12a9..a47b17f9` (34 commits). Two sets of changes:
- the round-1 fixes in patterns and fields;
- A2 reworked after merge QA, so that a meet or difference over an unknown infers nothing (§4.2),
  plus new overload-choice and difference-conversion rules.

Fast checks, all green:
- `tsc`;
- `biome ci`;
- `depcruise`;
- the quick suite over `test/unions`, `constructs/patterns`, `constructs/statements`, `types/`,
  `resolution/` and `test/type-consumers.test.ts` (92 files, 1241 tests);
- the editor's completion and hover tests (16 files, 310 tests).

Treat this as a second witness. Check each item yourself before acting on it.

## Round-1 items

- **Q1 (two forms of "nothing"): fixed.**
  - `coveringOf`, `takenShape` and `eitherOf` return `Shape`.
  - `isNothing` is the one test, and `rowOf` maps `Taken.none` to a guard explicitly (`typedRow`).
  - `takenSome`'s `unreachable` is gone with it.
- **Q2 (architecture doc): fixed.** The decision entry now states:
  - `valueLayoutOf`, and why it is not an apparent-type view;
  - C's model: one `Take`, `constructorsTaken` shared with `differenceOf`, and the `'fails'`
    reading;
  - how inference reads a meet by where it stands.

  The dates are bumped.
- **Take debt: fixed.**
  - Handlers return a `KindTake`.
  - `headedTake` is the one place that chooses between the head's values and the shape built from
    the parts' rows.
  - `holdsGuard` and `isHeadTest` are gone.
- **Nit 3 (`outsideShape`): fixed.** It reads `laidOutThrough`.
- **Nit 4 (`storedFieldOf`): fixed.** It moved to `field-reads.ts` as `storesField` and
  `namedByConstraint`, and the tri-state result went with it.

## QUALITY — must fix

1. **R1. A1's invariant is broken by two new reads of an answer's kind** (DRY / one home: A1
   acceptance says the only kind reads are the named open-question and 5381 sites).
   - `inference/relate.ts:246` `throughOne`: `relates(each).kind !== 'no'` silently applies the
     `'holds'` budget reading. The code it replaced went through the fitting's own reading. Use
     `mayHold(…, budgetReadingOf(…))`.
   - `inference/notes.ts:69` `held`: `answer.kind === 'notYet' && answer.cause === 'pending'`.
     Until Q111 removes the counter, give this question a named predicate in `answers.ts`.

   cost if unfixed: A1's "every site states its reading" stops being checkable by grep. Nothing
   else guards it (see root cause 2).
2. **R2. Stale banner** (Readability: comments describe the current state).
   - `fitting/fit/conversion.ts` cites `decided-forms.ts`, which does not exist.
   - It also says a difference *over a type not known yet* tests the converted value. In fact
     `convertedInto` does this only for a difference known now (`!reducesOnceKnown`).

   cost if unfixed: the next reader looks for a file that isn't there and gets the rule backwards.

## QUALITY — filed as debt

1. **Q111, "not yet" as a counter beside a boolean.** I agree with filing it, and it is the
   structural item of this round. One round added three side channels that recover a collapsed
   `Answer`:
   - `MatchNotes.held` counts pending answers, and `judgedArgument` diffs the count;
   - `equalFunctions` pushes answers from inside a boolean callback;
   - `convertedInto` smuggles `conversion` out of `rules.attempt` through a captured `let`.

   All three exist because `ConversionRules` (`exact`, `entersAny`, `attempt`) answer `boolean`.
   Add the captured `let` to Q111's scope: `attempt` generic over its result removes it, as the item
   already proposes for `functionShapeFits`.
2. **Reuse index (AGENTS: update in the same commit), small, not filed.** `docs/reuse/` lists none
   of these:
   - `reducesOnceKnown`;
   - `waitsOnFinding`;
   - `isValueOf` (`as-is.ts`);
   - `Conversion` / `convertedValueOf` (`fit/conversion.ts`);
   - `unsettledMisfit`.

   Fold it into R2's commit.

## CORRECTNESS

Nothing confirmed. Checked:
- **`fitsAsIs` refactor.** `Never` and `explained` moved inside `laidOutAlike`, which returns true
  for both, so behaviour is preserved.
- **`convertedInto`.** The attempt rolls back a failed disjointness check, and the difference law
  (`difference-laws.test.ts`) covers the universe.
- **Question, not a defect** (`choice.ts` `chosenAmong`): whether a candidate applies now depends on
  how many others apply. `unsettledMisfit` runs only when more than one applies. That is non-local,
  and it gives a refused candidate a misfit reason it would not have alone (Q112). The spec is
  silent (Q113). If §6.3 settles on "a pending relation ranks lower", an entry in the existing
  `preferred` ranks would replace the second judging pass. The two are not equivalent, so let the
  spec decide.

## INTEGRATION

1. **One predicate family.** It is consistent: `reducesOnceKnown` ⊂ `awaitsInstantiation`, with
   `waitsOnFinding` = `reducesOnceKnown` ∧ a variable being found. `equal.ts`, `relate.ts` and
   `fit/index.ts` each read the one they mean.
2. **`instantiatedFitOf`.** It is shared by `reshapesArguments` and `unsettledMisfit`, so the
   argument-as-instantiated fit is not duplicated.
3. **Timing.** Merge QA measured the timing row at 98da12a9, before the A2 rework. That rework adds
   a second fit pass only when several candidates apply and one waits. The risk is low, but the row
   is not measured at this head.
4. **Lines.** Production code is now +788 net against `9e9e0b1e` (+247 this round: +60 in patterns,
   +187 in inference, fitting and choosing). The round-1 point stands: the moved/removed lists are
   still not in the branch.

## ARCHITECTURE DOC

Accurate for this head. The overload rule ("a pending relation counts for no candidate among
several") lives only in `choice.ts`'s banner and `phases.md`. That is fine until Q113 settles it in
the spec.

## Root causes (round 2)

1. **A2's contract was reversed at merge, and the plan review (mine) did not catch it.** A2 shipped
   "relate a value into a meet through each part". §4.2 already said a meet over an unknown infers no
   type argument. Merge QA's inference soundness law found it (and the unsound `(0,)` into
   `Int - 0`, now fixed), and the plan was amended "as shipped" again (2d1ba520). The laws that found
   it are now a plan rule ("Laws (all phases)"). That is the right fix: put them in the plan from the
   start, so phase QA runs them, not merge QA.
2. **A1 ended at "collapse with `mayHold` at the site", but left fitting's rule interface
   `boolean`.** The first later need for the third value, choosing over a pending relation,
   therefore came back through side channels: a counter, collected answers and a captured `let`
   (Q111). Structural-first (B.5) would have made the fit carry the `Answer` before adding the
   choosing rule. Also, A1's invariant has no mechanical guard (R1 slipped in one round). A check in
   the boundary test, "kind reads only in `answers.ts` plus an allow-list", would hold it, as Q108
   would for names.
3. **Spec questions are still settled in code first.** Q110 and Q113 are new spec gaps. The
   overload rule is implemented before §6.3 says it (root cause 3 of round 1, again). File the spec
   question before the first implementation.

# Round 3: Follow-up D at 637152b45

REVIEW: merge (A1, A2, B, C and Follow-up D)
VERDICT: approve with debt, provided the human accepts B175 (R3-1). Otherwise changes required.
There are two small must-fix items (R3-2, R3-3).

Scope: `75f21b42..637152b45` (49 commits, 75 source files), Follow-up D1–D7 against `plan.md`.

Fast checks:
- `tsc`, `biome ci` and `depcruise` are green.
- Quick suite over `test/unions`, `src/compiler/checker` and `test/type-consumers.test.ts`: 172
  files, 4835 tests, green.
  - A first run in parallel with the editor suite failed 2 tests:
    - The recursive-types property is B152/B164. I replayed seed 970327914 at 637152b45, 75f21b42
      and 9e9e0b1e, and it fails at all three, so it predates the feature.
    - `revision-lifetimes` passes alone; I filed it as B179.
- Editor completion and hover: 16 files, 310 tests, green.

Treat this as a second witness. Check each item yourself before acting on it.

## Acceptance (D)

Each D part's rows exist and pass. The spec moved with the code in the same branch:
- §4.2 for D1, §6.3 for D2 and D3, §4.3/§4.5 for D4, §8.1 for D5, §11.3 for D6, §8.2/§8.3 for D7.

Q107, Q109, Q110 and Q113 are closed by D.

## QUALITY — must fix

1. **R3-1. D7 stores one value in two representations, and `==` tells them apart.** This breaks
   "one representation per meaning" (AGENTS) and D's own least-surprise rule. Filed as B175; needs a
   human decision before merge.
   - A union that enters an `any` whole sits in its own variant, so `5` may be in `Int`'s variant or
     inside `Int?`'s.
   - Probe, run and then deleted: `const a: any(Describe) = m` (with `m: Int? = 5`) and
     `const b: any(Describe) = 5` give `a == b` **false**.
   - Map keys, hashing, printing and encoding inherit the same split.
   - D7's decision text names the dispatch outcome, not this consequence.

   Decide one of two things:
   - accept B175 as debt for this merge, in writing;
   - or fix identity first (identity by member value, as Swift's `AnyHashable`).

   cost if unfixed and unaccepted: user-visible inequality of equal values, and every new reader of
   an `any` variant must remember `unionsHolding` (see debt 2).
2. **R3-2. `shortfalls.ts` crosses the 400-line limit** (AGENTS). D5 took it from 398 to 461 lines.
   `meetShortfall`, `namedShortfall` and `NamedFields` form a cohesive unit to move out, by the
   `name/index.ts` rule. The other files over 400 were over before D.
3. **R3-3. Docs that are no longer true.**
   - `docs/arch/definition.md`'s `any` row says a downcast is "a `switch` on the type's variant". A
     union held whole now has its own variant, and reads and tests look inside it
     (`unionsHolding`, `switchIntoUnions`). State this.
   - `tracker.md`'s next ids said B176 while B176 and B178 existed. I set them to Q118 and B180
     while filing (below).

## QUALITY — filed as debt

1. **Q117 (filed): a rank and its exception live in two places.**
   - `preferred` ranks a meet's own requirement out (`membersRequirementOf === undefined`).
   - `meetRequirementAmong` then searches all applications after the ranks to bring it back on a
     tie between parts.
   - Contain complexity: one place should own a preference.
2. **Fold into B175's fix: a "remember to" rule across readers.** The `holdings.ts` banner says
   "every reader of an `any` type's variants asks `unionsHolding`". `readHeld` and
   `branchOnAnyVariants` each call `heldVariants` and `unionsHolding` separately. Where a member
   sits should be one answer, so that one lookup returns both its own variant and the union
   variants. Then no reader can forget it.
3. **Already filed, agreed.**
   - B176: a misfit names `Never`.
   - B178: the clash check's `ranked` bounds hide some clashes.
   - B171: `isTypeParameter` is spelled in 10 places.
   - B172 and B173.
   - Q111, widened with the bounds probe.

## CORRECTNESS

Nothing new confirmed. Checked:
- **An `any(Describe & Tag)` holding a union whole, narrowed to `any(Describe)`, then dispatched.**
  It runs `Int?`'s function for both `5` and `none` (probe). I suspected the conversion entry's
  `unreachable` for variants not kept; it doesn't fire.
- **Witness search.** `witnessesUnlessRunning` generalises the hypothesis to `met | unmet`.
  Falsification compares the outcome with the assumed value, and the one `#running` stack replaces
  the second `#hypotheses` map. This is sound, and simpler than before.
- **`differenceOf`.** It no longer throws on a right side no test tells apart: an instantiation may
  make a type parameter one. Written `-` and narrowing still check `isTestable`. The invariant
  moved from the constructor to its producers on purpose, and the banner says why.

## INTEGRATION

1. **D1 × D2.** Inference through a meet now gives `T`, and choosing's `unsettledMisfit` judges
   the argument at the found `T`. The one visible seam is B176 (the misfit names `Never`).
2. **D2 × the witness search.** `foundMeetBounds` is the one home for the found-type-arguments
   probe. `receivers.ts`'s copy is gone, and calls, function values and witness searches pass
   their goals to it.
3. **D5 × fields.** `partFieldOf` (`fixed | open`) is the one per-part answer. `storesField`,
   `fixedFieldTypeOf`, `fieldTypeOf` and `meetShortfall` read it. `fieldType`'s "no field" is now
   `undefined`, not the error type, which removes a pun. The remaining `?? errorType` sites
   (`computed-reduction.ts`, `named-types.ts`) are error paths after a report.
4. **D4.** `singleElement` moved below fitting. `literalOrBase` and `singleConversion` read the
   same element rule.
5. **Lines.** Production code is +1470 net against `9e9e0b1e`; D added about +680. The plan's line
   criterion no longer describes this feature. Say so in `plan.md` rather than leave it unmet
   without comment.

## ARCHITECTURE DOC

`architecture.md` is still accurate at the level it describes. `definition.md` needs R3-3.

## Root causes (round 3)

1. **D7 encoded a dispatch choice in the value's layout.** "Which function runs" is a property of
   the conversion. The `any` value has no slot for it except its variant, so the choice became part
   of the value, and every value reader (`==`, hash, codecs, tests, reads) inherits it. "Contracts
   carry semantics, never premature layout" applies. The decision table should have listed the
   identity consequence beside the dispatch outcome. A human weighing D7 saw only half of it.
2. **Choosing is a chain of filters, with exceptions added after it.**
   - `chosenAmong` is an ordered list of unary filters, then `mostSpecific`'s binary ranks, then
     post-passes (`unsettledMisfit` before, `meetRequirementAmong` after).
   - Each new rule in this branch (D2's bounds, D3, D7's meet requirement) went in as one more
     stage, and its banner is now a long, order-dependent paragraph.
   - Five D commits touched `choice.ts`. That makes it the branch's hottest unit, and the place
     where a model of preference would pay back first.
3. **The A2 inference rule flipped three times:** through each part, then infers nothing (§4.2),
   then infers through parts (D1, with §4.2 rewritten). The §4.2 sentence was never a deliberate
   decision. D's process fixes this going forward: spec and code change together, red first, and a
   human decides each item. Keep it as the rule for later follow-ups.

# Round 4: delta `637152b45..e0a7424f`

REVIEW: merge (delta re-pass)
VERDICT: approve with debt. R3-2 and R3-3 are done. R3-1 (B175) still waits on the human, and the
verdict stays conditional on it as in round 3.

Fast checks are green:
- `tsc`, `biome ci` and `depcruise`;
- the quick suite over `test/unions`, `src/compiler/checker` and `test/type-consumers.test.ts`
  (172 files, 4840 tests), rerun on a clean tree.

Treat this as a second witness. Check each item yourself before acting on it.

## Round-3 items

- **R3-2: done.**
  - `shortfalls/` is split on the §8.1/§8.2 seam: associated types (93 lines) and struct
    constraints in `index.ts` (387 lines).
  - That cut is better than the one I proposed: it follows the spec, not the newest code.
- **R3-3: done.** `definition.md`'s `any` row states:
  - the union variant held whole;
  - its members' variants for values converted one by one;
  - where reads and tests look.

  The front-matter date is bumped, and the tracker's next ids are right.
- **B178: fixed as narrowed.** `Bounds` is gone. Choosing takes `preferring` and `ranking` goals,
  and the clash trial prefers by goals that take its own type parameters as meeting every bound.
  - `boundWitnesses` now reads its site from the goals (`ArgumentGoals.site`), so a caller can no
    longer pass the wrong one.
  - `requiredOf` and `membersRequirementFor` moved beside the meeting and union code they belong
    to.
  - `constraintRequirements` single-homes the requirements of a constraint.

## Findings

No must-fix.

1. **Question, not a defect: the assumption has four readers.** `UseSite.meetingEveryBound` is a
   hypothesis threaded through the site and read in four places:
   - trait goals (`conformance.ts`);
   - struct goals (`shortfalls/index.ts`);
   - derived Sendable and inert (`derived-traits.ts`, through `sendabilityOfValues`'s new
     `takenAsNothing`);
   - the root-goal key.

   That is one reader per goal kind, which looks load-bearing: a conditional conformance
   (`Array<T>`) must see the assumption on an inner parameter, so it can't sit only in
   `boundWitnesses`. Keep it that way. A new goal kind must read it too, and the `use-site.ts`
   banner says so.
2. **B180 (filed): false clashes on struct and member bounds no type meets jointly.** I checked
   whether this delta caused it. Probe (run, then deleted): `<S is struct { x: Int }>` beside
   `<R is struct { x: String }>`, and `<S is struct { x: Int }>` beside `<K in "a" | "b">`, both
   give 5105 at e0a7424f **and at 637152b45**. So it predates this delta; the delta's assumption
   just did not fix it. Filed correctly as debt.

## Root cause (round 4)

The clash check judges "could some call fit both" by building trial calls. Every bound kind then
needs its own way to fake an argument meeting it:
- a meet failed on conditional conformance;
- a site assumption fails on closed bounds (B180);
- member unions need concrete shared members (B178).

The spec's own definition is a satisfiability question over the two bound sets. Answering it
directly would replace the trials' per-kind workarounds. Weigh that when B178 or B180 come up,
before adding a fourth.

# Round 5: whole feature at c367084b

REVIEW: merge (A1, A2, B, C and Follow-up D, D8 included)
VERDICT: changes required, small. No structural blocker: four cheap fixes, then approve with debt.
R3-1/B175 is settled by D8. This is a second witness: verify each item yourself before acting.

Earlier rounds covered 9e9e0b1e..e0a7424f; this round re-reads the delta e0a7424f..c367084b
(D8, the literal-tuple and literal-receiver fixes) against the whole feature.

Checks at c367084b: tsc, biome, depcruise green. Quick suite 9436 passed, 1 failed:
`cut-names.test.ts` at seed 425498706, `5020 'Array' takes 0 type arguments` at `Int.\n  Array`,
which is B167 (pre-existing, random-seed corpus, Q114); it passes on rerun.

## D8 (B175) — resolved

D8 is the right fix for round 3's root cause (a dispatch choice encoded in the value layout).
`entersWhole`, `unionsHolding`, `switchIntoUnions` and the `readInAny` switch are gone from
fitting, conformance, lowering and `definition.md`, with no leftovers (grep clean); lowering is
about 150 lines smaller. The overlap check (5141) chooses each member's witness through
`chooseWitness` itself, so "tie" has one definition. Probes (run, then deleted): a `-> Self`
requirement met through `pick(self: Int?) -> Int?` is refused for `Int` (5101), so the covering
rule is sound there.

## QUALITY — must fix

1. **AGENTS.md 400-line rule** — `checker/diagnostics/generics.ts` crossed the limit in this delta
   (387 at the base, 402 now, from the 5141 entry).
   cost if unfixed: the rule erodes one tolerated file at a time.
2. **DRY / one definition of membership** — `holdsAsMember` (`conformance/declared-witness.ts`)
   re-encodes "a union holds this member, a literal by its base", which `holdingOf`
   (`lowering/values/members/holdings.ts`, the `hasMember` then `hasMember(baseOf)` pair) already
   encodes, and with a different equality (`sameNormalForm` there, `typeKey` in `hasMember`).
   Give `identity.ts` the one predicate and call it from both.
   cost if unfixed: the two drift (a recursive or keyed member), and conformance then covers a
   member lowering can't find a variant for.
3. **Reuse index names a unit that doesn't exist** — `docs/reuse/types-and-fitting.md` lists
   `takesTupleDifference`; the unit is `tupleDifferenceLeft` (`fitting/expected.ts`).
4. **Tracker accuracy** — B181's parenthetical cites `coversMember` (gone; `coveredUnion`) and says
   its banner and the code disagree on `None` meeting through `T?`. Both the code and §8.2 now say
   it doesn't, so B181 is only the leaked 5100. (The next-ids header also still read B180 with
   B180–B182 filed; corrected to Q119, B183.)

## QUALITY — filed as debt

1. B159's interim spreads one syntactic test over six sites, and §4.3 now states it as language
   -> Q118 (filed, depends on B159).

## CORRECTNESS

1. **Spec gap, §8.2 Unions/Coherence** — "a function declared for a union … is one for each of its
   members too, the member's value passed as the union's" doesn't say that only the receiver widens.
   The code keeps `Self` exact elsewhere: `same(self: Int?, other: Int?)` doesn't make `None` meet
   `trait Same { fn same(self: Self, other: Self) -> Bool }` (5101). That is defensible, since the
   result must stay `Self`, but say it in §8.2.
2. **A question, not a defect** — after D8, `m.describe()` on `m: Int?` runs the union's function,
   and the same value through `any(Describe)` runs the member's. §8.2 and §8.3 now state that
   carve-out, and it is the human's decision. Noted only because it is the one place coherence no
   longer means "one function per value".

## INTEGRATION

1. D7→D8 seam: clean. Every layer that knew a union held whole has dropped it in the same delta.
2. Literal tuples and receivers: the one-element-tuple rule (D4) and the new
   "written of literals alone" rule agree on `(1,)`. B182 (a literal receiver and its plain call
   choosing differently) is filed and stays open; it is Q118's product.

## ARCHITECTURE DOC

Still accurate. `definition.md`'s `any` row matches D8. `witness-overlaps.ts` sits in an existing
folder, so no layer change.

## Root causes (round 5)

- **An implementation interim written into the spec.** Round 2 found spec gaps settled in code
  first. Here it runs the other way: the literal-tuple interim (literals typed by syntax, because
  inference doesn't keep a tuple element's literal open) went into §4.3 as a language rule, with a
  user-visible cliff between `(1, 2)` and `(1, if c: 0 else: 2)`. A spec sentence is a promise.
  Mark interim rules as interim, or keep them in the tracker.
- **Witness choice grows by post-passes and mode flags.** `chooseWitness` now runs "own, else
  covering", with `asMember` switching argument 0's exactness. The spec states that order, so it is
  faithful, but it is the same shape as Q117 (a rank, then its exception elsewhere). When Q117 is
  fixed, fold "own before covering" into the same rank.
- **Fixed since round 3:** layout no longer encodes dispatch (D8). The value model is one
  representation per value again.

# Round 6: delta c367084b..786e097e

REVIEW: merge (A1, A2, B, C and Follow-up D)
VERDICT: approve with debt. No must-fix. This is a second witness: verify each item yourself.

Checks at 786e097e: tsc, biome, depcruise green. Quick suite 9456 passed, 6 expected fail (B186
pinned), 0 failed.

## Round 5 items

1. 400-line rule: done. The struct-key diagnostics moved to `diagnostics/struct-keys.ts`; B184
   files the rest of the split.
2. DRY membership: done. `memberHolding` in `identity.ts` is the one predicate, read by conformance
   and lowering; B183 files the `baseOf` pun behind the old copies.
3. Reuse index: done.
4. B181: done.
5. Q118: resolved, and better than asked. The syntax gate is gone: literals stay open until the
   fit settles them (`fit/literal-advice.ts`). The receiver is the one syntactic read, kept in
   `method-receivers.ts` with its helper private, so the interim has one wall. §4.3 now states
   the rule by meaning ("typed by what its value goes into") and the receiver as its one exception.

## QUALITY — must fix

None.

## QUALITY — filed as debt

1. Files already over 400 lines grew again (body-scopes 408 to 425, inference system 435 to 441)
   -> Q120.

## CORRECTNESS

1. **A regression accepted as debt** — B186: `keep((1, 2))` passed where a
   `Map<(Int, Int), Int>` is wanted was accepted before open literals and is refused now. It is
   consistent: the scalar `keep(1)` already infers `Map<1, Int>`, so tuples now share the scalar's
   defect instead of escaping it. Filing it is defensible because one fix serves both, but it is a
   regression, not old debt; say so in B186 so it isn't ranked as a nice-to-have.
2. **The spec claims what B187 contradicts** — §4.3 says choosing sees a tuple's literals as it sees
   a scalar's. B187 shows that a tuple of literals and a named tuple choose differently between
   generic overloads. This delta made `reshapesArguments` read the bases, while
   `takesAsDeclared` still reads the open literals: two readings of one argument inside one
   choice. Keep B187 next to that sentence.

## INTEGRATION

1. **Advice is a side channel, but a safe one.** Fitting now pushes advice through
   `ConversionRules.advise` (and `Relating.advise`). I checked whether a failed probe leaves advice
   behind: it doesn't. `convertedInto` calls it inside `rules.attempt`, whose store rolls back, and
   advice yields wherever it disagrees (`bounds.ts`). So "probes do not mutate" holds.

## ARCHITECTURE DOC

Still accurate.

## Root causes (round 6)

- **Fitting can only answer yes or no, so it reaches the inference through callbacks.**
  `ConversionRules` returning a boolean is round 2's root cause, and here it recurs: telling the
  inference about a literal had to become an optional `advise` callback, present "while inferring
  only". It is contained and rolls back, but every new piece of knowledge the fit gathers will need
  another such channel. A fit that returns what it learned (bounds and advice) beside its verdict
  would end the pattern; weigh it next to Q117.
- **The tracker's next-ids header is a mirrored copy.** Every filer has to remember to bump it.
  It was stale in round 5 (B180 with B182 filed) and again here (B183 with B187 filed); corrected
  to Q121, B188. Derive the next id from the table (delete the header's ids, or have a script read
  the highest), as AGENTS.md says: derive, never mirror.
- **Interims in the spec, improved.** The receiver exception is now one marked sentence, not a
  rule spread over the text. That is the right shape. Still, mark it interim there, pointing at
  B182, so the spec stops promising it.

# Round 7 (final): delta 786e097e..dca32994

REVIEW: merge (A1, A2, B, C and Follow-up D)
VERDICT: **approve with debt — final.** No must-fix. This is a second witness: verify it yourself.

Checks at dca32994: tsc, biome, depcruise green. Quick suite 9476 passed, 3 expected fail,
1 failed: `cut-names` at seed 853655314, the same corpus program as B167 (round 5), which passes on
rerun.

## Round 6 items

1. B186 regression: fixed. A type argument takes its literals' bases at the positions literals
   were written open (`withWrittenBases`), while the value keeps its literals. A placeholder versus
   a type argument is told apart by `standingParameter`, which `fillings.ts` and `settled-bounds.ts`
   both ask, so there is one discriminator.
2. B187: fixed. `instantiatedFitOf` reads a written literal as its literal and the expected type
   tentatively, so reshaping and the declared rank see one argument; §6.3 states the result.
3. Q120: done. `body-scopes.ts` 425 to 324 (`body-locals.ts`), inference `system/index.ts` 441 to
   400 (`variable-table.ts`), `contexts/scopes.ts` to `locals.ts`. These landed as their own
   refactor commits, structure separate from behaviour.
4. §4.3 receiver exception: marked interim, pointing at B182.
5. The tracker's next ids are now derived ("highest id plus one"), which ends the mirrored-header
   drift. That was the root cause, and it is fixed.

## Findings

1. **Tracker accuracy (fixed in the tracker by me):** Q121 named `resolution/calls/calls.ts`, which
   doesn't exist (it is `constructs/expressions/calls.ts`), and it missed three files over the
   limit that this feature touched: `contexts/body-context.ts` (482, which grew from 479 in this
   delta), `types/inference/bounds.ts` (466) and `constructs/patterns/walk/index.ts` (462).
2. **Nit, `LowerBound.joined?`.** It is a read-time projection that only `closedBounds` sets and only
   the join of a type argument reads, so it is derived, not mirrored. But `undefined` means both
   "not a type argument" and "not read closed". Acceptable while it has one writer; if a second
   writer appears, give it a kind.

## Whole feature

All of A1, A2, B, C and D (D1–D8) is reviewed across rounds 1–7:
- B175 is settled by D8;
- every must-fix from rounds 2, 3 and 5 has landed;
- open debt is filed: Q111, Q115–Q117, Q119, Q121, B178, B180–B185, B182 as the one interim.

## Root causes still open (carried, not blocking)

- Fitting answers yes or no, so it reaches inference through callbacks (`advise`, round 6). Weigh
  a fit that returns what it learned, together with Q117.
- The clash check fakes trial arguments per bound kind instead of asking whether the two bound sets
  are satisfiable together (round 4, B178/B180).
- Choosing grows as a chain of filters plus post-passes (Q117; `chooseWitness` own-then-covering).
