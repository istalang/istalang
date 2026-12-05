---
description: size/simplicity audit C of type conditions — checker outside types/ and constructs/ (resolution, contexts, diagnostics, lookup, rules, surface, wiring); read before refactoring those folders
owner: type-conditions
status: active
applies_to: checker
last_verified: 2026-12-05
last_updated: 2026-12-05
tags: [audit, type-conditions, simplification]
---

# Audit C: checker outside `types/` and `constructs/`

Diff `47a7fc531..HEAD`. Every entry is a second opinion, not an instruction: check it yourself before you act. Entries are ordered by an estimate of the lines they remove. Total is about 330–370 lines.

## Findings

1. **`resolveDefault`'s private conformance path → `declaresWitness` + `defaultWitness`** (~30)
   - `resolution/conformance/witnesses/default-witness.ts` `resolveDefault`, `conformWitnesses`; `witnesses/witness-outcomes.ts` `ConformanceOutcome`; `conformance.ts` `conform`'s `unmet?` parameter, which only `conformWitnesses` passes; caller `constructs/expressions/collections/collections.ts` `checkDeclaredLiteral`.
   - It is a second way to ask "does T meet `Default`". It runs a fresh `startSearch()` that skips the root goals, and it uses a mutable `undeclared` flag set inside a callback (probe state).
   - Change: write `declared = declaresWitness(checker, type, Default)` and `made = declared ? defaultWitness(site, type) : undefined`. Delete `resolveDefault`, `conformWitnesses`, `ConformanceOutcome` and the `unmet` parameter.
   - Check first: the type-parameter-meeting-`any` path and `Never` behave the same both ways.

2. **`endlessIn`'s 26-entry `nestedIn` table → a 3-case function** (~20)
   - `witnesses/witness-outcomes.ts` `endlessIn`, `nestedIn`, `none`. Only `noAlternative`, `entry` and `associated` nest a shortfall. Replace the table with `nestedShortfalls(shortfall)` placed beside the `Shortfall` union (`types/type/conditions/shortfalls.ts`).
   - Trade-off: the table forces every new kind to be classified. If you keep it for that, at least move it beside the type.

3. **`within` polarity re-states the variance lattice and pair fitting** (~20)
   - `resolution/meets/inclusion.ts` `Polarity`, `composed`, `holdsAt`, `boundsAt`. They duplicate `types/type/variance-lattice.ts` `composed`/`flipped` and `types/fitting/fit/parts.ts` `fitsPosition`/`pairsFit`.
   - Change: key `Bounds` by `Variance` (covariant→lower, contravariant→upper, invariant→exact), compose with the lattice, and do the final check with `pairsFit({ fits: isWithin, same: sameNormalForm })`.

4. **One shortfall reporter, not two** (~20, folding the 39-line `shortfalls/index.ts`)
   - `witnesses/meetings.ts` `lacks`; `shortfalls/index.ts` `reportUnmetCondition`, `UnmetCondition`, `shortfallWording`; the default branch of `parameter-bounds.ts` `argumentWitnesses`.
   - Both functions check `endlessIn`, then call `shortfallWording`, then `shortfallText`, then `site.report`. They differ only in the diagnostic (`notConforming` vs `unmetCondition`).
   - `UnmetCondition.asked` is a callback with one shape, `s => conditionText(condition, s)`: pass the `Condition` instead.
   - Change: move `shortfallWording` into `shortfalls/wording.ts`, write one `reportShortfall(site, search, subject, shortfall, diagnostic)`, and delete `shortfalls/index.ts`.

5. **Type-match reduction finds the first met case twice** (~17)
   - `resolution/type-matches/type-matches.ts`: `#structCaseOf` and `#memberReduced` both run `typeMatchOf` → `substitutionFor` → `instantiated(subject)`, then loop the cases with `caseMet(…, instantiatedCasePattern(…))`.
   - Change: one `#firstMetCase(form, substitution, subject)`, absorbing `caseMet` and `instantiatedCasePattern`, which are always called together.
   - Same file: `unreducedUse` and `holdingItself` build one error shape, so use one builder with an optional `field`. Delete the stale duplicate doc `/** The reductions under way now. */` above `isIdle`.

6. **`relatesWithin` is `relatesConstraint` over one covariant pair** (~15)
   - `meets/inclusion.ts`: both substitute what is bound, then `collect`, then `settledAndBound`, then check again by inclusion.
   - Change: one `relatesPairs(matching, pairs, rules)`. `relatesWithin` keeps only its shortcut for a pattern with no variable.

7. **`everyJudged` is `everyAsked`** (~14)
   - `meets/index.ts` `everyJudged` versus `types/type/answers.ts` `everyAnswer`/`everyAsked`. The only difference is that it returns the item's own no/notYet, so the `shortfall` survives.
   - Change: make `everyAnswer` generic (`<A extends Answer>` → `A | YesAnswer`) and return the item's answer. That answer is already interned for plain `Answer` callers.
   - Behaviour note: `everyAnswer` prefers a `budget` notYet; `everyJudged` takes the first.

8. **`fieldsReadByName` re-implements operand classification** (~12)
   - `lookup/fields-read-by-name.ts` `namesCondition` repeats `types/written/names/operand-kinds.ts` `operandOf`/`namedOperandOf` (`namedPathOf`, then trait or shape declaration with no members). Replace it with `operandOf(…)?.kind !== 'type'`.
   - The unparenthesize-and-split of `MeetType`/`UnionType` in `converted` copies `constructs/declarations/conditions/reading.ts` `readJoins`. One syntax-level `joinedOperands(node)` could feed both.

9. **Field-or-getter decided in three places** (~12)
   - `witnesses/meetings.ts` `getterRequirementWitness`, whose banner says it is "the one place that decides which"; `met-instantiations/index.ts` `instantiationsMet`, getter branch; `witnesses/declared-witness.ts` `chooseFieldGetter`.
   - `instantiationsMet` calls `fieldOf` without `constraint`, so it can disagree with the other two.
   - Change: one `getterSource(checker, type, getter, constraint)` that returns `{ field } | { candidates, signature }`.

10. **`boundShortfall` → inline** (~12)
    - `shortfalls/associated-types.ts`: it has one caller and a three-field parameter object that only carries loop variables.
    - `meets(…).shortfall ?? unreachable(…)` repeats here and in `parameter-bounds.ts`. One "meets a closed condition" reader would serve both.

11. **`TraitObjects.fieldMeeting` wraps `memberFieldMeeting`** (~11)
    - `check.ts` (interface and doc) and `resolution/conformance/trait-objects.ts`. The only caller, `lowering/flow/places/parts.ts`, already builds `traitAsAny(constraint, type)` a few lines below, so hoist it and call `memberFieldMeeting`.
    - `TraitObjects.resolvesFuture(witness, { through, on, required, typeArguments })` is a second shape of `callSubstitution(through, on, { required, typeArguments })`. Give both the same parameters.

12. **The four goal/asking builders repeat one lambda** (~10)
    - `conformance.ts` `searchGoalsAt.witnesses`, `candidateBoundGoals.witnesses`, `askingWithin`, `rootSearch`. Each builds a meeting, then calls `search.goals.<method>(meetingKey(m), () => conform(m, within))`. Only the site, the method and the depth vary.
    - Change: one `goalSearch(site, search, within, mode)`.

13. **`CodecSearch` duplicates `Asking`** (~10)
    - `surface/declared/json-form.ts` `CodecSearch { trait, enter }` against `contexts/goals.ts` `Asking`. Its only producer passes an `Asking` (`derived-traits.ts`). Delete it and type with `Pick<Asking, 'trait' | 'enter'>`.

14. **`DecisionRecord` has three vocabularies over one table** (~10)
    - `rules/flow/flow-decisions.ts` and `contexts/body/unit-records.ts`: `ruleOut(body)` is `decide(body, false)`, and `decidedAt(node)` (one caller, `constructs/desugaring/is-not.ts`) is `decisionOf(node)?.value`.
    - Change: widen `decide` to take a `DecidedNode`, expose `decisionOf`, and delete `ruleOut` and `decidedAt`.

15. **Witness walks scattered across consumers** (~10)
    - `[...witnesses.values()].flat().flatMap(witnessCalls)` appears 3× (`contexts/use-site.ts`, `rules/lifetimes/analysis/calls/calls.ts`, `surface/calls/call-walks.ts`), so add one `allWitnessCalls`.
    - `witnessCallAt(traitObjects.memberWitnesses(through, on), member)` appears 4× (`surface/calls/witness-closing.ts` ×2, `rules/lifetimes/summaries/dispatch.ts`, `lowering/synthesized/trait-objects.ts`), so add one `memberWitnessCall`. Both belong in `surface/calls/resolved-call.ts`.
    - `witness-closing.ts` `closeWitnesses` is a one-line forward to `mapWitnessCalls`: inline it.

16. **`ProgramChecker` forwards condition queries two ways** (~10)
    - `wiring/program/program-checker.ts`: `conditionOf`, `boundsConditionOf`, `declaredShapeOf` and `nestedConditionOf` are 3-line forwarders to `#conditions`. The same diff assigns `traitRecordOf` as a bound field. Pick one idiom.

17. **`exactly` and `collect` share a prologue** (~8)
    - `meets/relations.ts` `exactly` and `meets/inclusion.ts` `collect` both run: error → variable → awaits (`sameNormalForm ? yes : pending`) → recursive `unfolding.relate` → union pattern. Move that into one helper in `meets/matching.ts`.

18. **`witnesses/self-defaults.ts` → `declared-witness.ts`** (~8)
    - Two callers. `met-instantiations` already imports from `declared-witness.ts`, so there is no cycle, and a 20-line file goes.

19. **`RootGoals.witnesses` turns `Failure` into `undefined` and back** (~6)
    - `witnesses/root-goals.ts` `programRootGoals`/`rootGoalsAt`, `contexts/goals.ts`. The round trip loses `'endless'`. Return `Failure` and map it only in `witnessesFor`/`callWitnessesFor`. Those two differ only in `onValues`, so merge them as well.

20. **One-trait `any` → constraint, written three times** (~6)
    - `union-traits.ts` `traitMetBy`, `membersShortfall`; `trait-objects.ts` `calledConstraint`. Use `types/type/index.ts` `soleConstraint`.

21. **`requirementsOn` maps requirements three times** (~6)
    - `known-requirements.ts`: one map, with `origin` chosen by a switch on `on.kind`.

22. **The "'any' takes a shape …" diagnostics share their text** (~6, user-visible)
    - `diagnostics/trait-objects.ts` 5813–5815 repeat the same lead sentence. Use one template with a reason.
    - Cohesion question: 5810–5812 (`requirements.ts`) and 5813–5815 are all Rule 1 conversion errors, split across two catalogs.

23. **The trait-goal key is spelled twice** (~5)
    - `witnesses/meetings.ts` `meetingKey` and the `programRootGoals` `keyOf` lambda. Make one `meetingKey(keys, goal, key?)`.

24. **`knownCasesOf` + `knownOfCases`** (~5)
    - `wiring/program/program-type-rules.ts`: one caller, which only `flatMap`s. Merge them.

25. **`instantiationsMet` builds two near-equal substitutions** (~5)
    - `met-instantiations/index.ts` `self` and `called`. Use one `givenSubstitution(include)`.

26. **`allVariablesOf` walks the condition tree again** (~5)
    - `meets/matching.ts` repeats `types/conditions/reading/guarantees.ts` `typesNamedBy`'s walk (alternatives, entries, variables' conditions). Add one `conditionsWithin(condition)` walker that both map over.

27. **`ResolvedCall` → `Witness` wrapping repeated** (~4)
    - `isFailure(x) ? x : { kind: 'call', call: x }` appears 3× in `conformance.ts` and `meetings.ts`. Have `metBy` return `Witness | Failure`.

28. **One-use helper** (~4)
    - `resolution/choosing/found-bounds.ts` `boundParameters`: inline it.

29. **Split type and value imports from `binders.ts`** (~4)
    - `witness-closing.ts`, `use-site.ts`, `opaque-parameters.ts`, `opaque-types.ts`. Other migrated files merged theirs.

30. **`builder.body.decisionOf(x)?.value` 7×** (~3)
    - `rules/flow/build/expressions/control.ts` (5×, plus a local `decidedOf` arrow), `chains.ts` and `loops.ts`. Add one `FlowBuilder.decided(node)`.

31. **Stale or garbled comments** (0)
    - `surface/body/checked-body.ts` cites a `decisions.ts` `decidedValue` that doesn't exist. The `diagnostics/conditions.ts` banner breaks a line mid-sentence.

## Questions (not counted)

- **Two readings of "the union a key parameter stands for."** `memberUnionOf(checker.conditionOf(p))` (`resolve/explanations.ts`, `members/keyed-indexes.ts`, `lookup/key-denotations.ts`) versus `unionStoodFor(type, rules)` (`calls/places.ts`, `applying/literal-settled-on-bound.ts`). If the declared reading is load-bearing, name it once. If not, use `unionStoodFor`.
- **`settling/admits.ts` `admitting`** judges a reduced condition (`memberOf` + traits) beside `meets`. Could it be `meets(…).kind !== 'no'`? That removes about 15 lines and leaves one judge. It also starts checking shapes, `exactly` and `within` while settling, which is a behaviour decision.
- **Correctness:** `conformance.ts` `candidateBoundGoals` gives `site: quiet` but builds `endless` with the loud `site`. At depth 0, a candidate probe may report "endless conformance" at the root.
- **`RootGoals.meets` / `RootGoals.asking`** (`contexts/goals.ts`) are implemented and used almost entirely inside `root-goals.ts`. Do they need to be on the context?

## Root causes

- **A second, smaller inference engine.** `meets/inclusion.ts` collects lower, upper and exact bounds per variable, then settles them by join, meet and exact. Its banner says this is "as §8.1 joins a parameter's bounds", which is the rule `types/inference/settling/` already owns, and `settledType` even carves out its own `Never` exception to `joinOf`. Findings 3, 6 and 17 are the visible part. The question is whether `infer` in `within` can feed the inference system's bound reading instead of reimplementing it.
- **Deep units grew adapters instead of wider interfaces.** The root-goal cache, the condition judge (`meets`) and the shortfall wording are each reached through per-caller adapters: `resolveDefault`, `reportUnmetCondition`, `boundShortfall`, the four goal builders, the `undefined`/`'failed'` round trip and `CodecSearch` (findings 1, 4, 10, 12, 13, 19). Widen each unit a little (a key function, a `Failure` return, a "closed condition" reader) and delete the adapters.
- **A representation change left its old entry points behind.** Moving from `ResolvedCall` to `Witness` and unifying decisions into one table each left the old vocabulary in place and re-adapted at every consumer: `fieldMeeting`, `closeWitnesses`, `ruleOut`, `decidedAt`, repeated flattening (findings 11, 14, 15, 30). After a unification, delete the old API surface in the same change, and let the owning module (`resolved-call.ts`, `DecisionRecord`) own every walk over the new shape.
