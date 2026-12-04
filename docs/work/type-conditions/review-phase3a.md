---
description: cold phase review of type-conditions phase 3a (type match cases as conditions, judged by a first `meets`), diff d715d895c..3ec9c8a11; read before fixing 3a or starting 3b
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-04
last_updated: 2026-12-04
tags: [type-conditions, review, phase-3a]
---

# Review: type-conditions phase 3a

```
REVIEW: phase 3a
VERDICT: approve with debt (items 1–2 are must-fix: in 3a's fixes or as 3b's first structural commit, before 3b builds on them)
```

This is a second opinion, not an instruction. Check each finding against the code yourself and decide.

**What is good.** A case's pattern is now a `Condition` from the one resolver (`resolveCaseCondition`).
`CasePatternForm`, `StructConstraintModel`, `resolveStructConstraint`, `substituteStructConstraint`,
`shapeOfStructModel`, `writtenShape` and `writtenPattern` are gone, and no stale references remain.
`TypeParameterType.meeting` is a `Condition` keyed by `condition.key`. `substituteCondition` now
reduces to `conditionTypesMapped`, so substitution and instantiation share one walk. `tried` honours
"probes do not mutate". The phase removes net 150 lines. No test changed.

## QUALITY — must fix

1. **Contract §5 home, Stable dependencies / no double standards.** The new `meets` is in
   `resolution/type-matches/meets/`, but the contract puts it in `resolution/conformance/meets/`.
   3b will make it the one judge, absorbing parameter-bounds' `boundWitnesses`. At that point
   `conformance/conformance.ts`, which imports `parameter-bounds.ts`, would import
   `type-matches/meets/index.ts`, and that file already imports `conformance/conformance.ts`
   (`silentMeets`). That is a file cycle, and lint rejects it. Moving the folder now is one `tsm`
   move. Doing it after 3b grows the folder costs more.
   The names also collide. There are now two exported `meetsShape` functions:
   `type-matches/meets/shapes.ts` (binds variables, returns `Answer`) and
   `conformance/shortfalls/index.ts` (reports, returns `boolean`). There are also two exported
   `meets` functions: the new judge and `witnesses/root-goals.ts`'s trait check (`boolean`). On top
   of those are a `Meets` callback type and a `matching.meets` field holding that callback. That
   makes four meanings of "meets" in one call chain.
   cost if unfixed: 3b must either restructure under a cycle or leave the judge in a type-match
   folder. Every reader has to work out which `meets` a call means.
   Direction: move to `conformance/meets/`, and rename the trait-only units so the name says what
   they check (`meetsTrait`, `traitMeets`). Contract §6 already reserves `meets/shapes.ts` for the
   one shape judge, so 3b merges the two `meetsShape` functions instead of keeping both.

2. **No double standards: one relation, two semantics.** `meets/relations.ts` presents itself as "the
   `exactly` relation". Its `exactlyWhole` also accepts a literal or difference subject by the type it
   refines (`"a"` meets `exactly String`), and it relates types part by part through aliases and
   unfoldings, with `notYet`. `conditionShortfall`'s `exactly` (shortfalls.ts:101) is
   `sameNormalForm` and nothing more. The refinement fallback is type `match`'s rule about a
   subject matched whole (§4.6). It is not a meaning of `exactly`.
   cost if unfixed: when 3b's `meets` absorbs `conditionShortfall`, either a binder's
   `T exactly String` starts accepting `"a"`, or the judge keeps two `exactly` rules under one name.
   Direction: rename the relation module for what it is today (the case's form test), or move the
   refined-type retry to the asker (`type-matches.ts` asks `meets(subject)`, then on a `no` asks
   `meets(refinedOf(subject))`). Then `exactly` has one meaning when 3b unifies. Phase 5's
   `within`-by-default cases (P22 line 248) subsume the fallback anyway.

## QUALITY — filed as debt

1. `meets` is not recursive over conditions. It splits a conjunction into `exactly`, a rebuilt
   `rest` (judged by `conditionShortfall`) and `shape`. `meetsShape` then splits entries into
   "plain" and "binding" (`bindingPattern`: `guaranteedBy(entry).exactly` mentioning a variable).
   This drops a binding entry's other relations (`x: exactly List<infer T> & is Sendable` never
   checks `Sendable`), and an entry whose `or` alternatives bind differently is treated as plain,
   with unbound variables. 3b's one judge should recurse:
   `meets(fieldType, entry.condition)` on the shared `Matching`. That deletes `bindingPattern`, the
   plain/binding split, `othersPattern` and `meetsConjunction`'s per-call `conditionOf` rebuild.
   -> **Q185**
2. A condition holds its variables per condition, not per alternative. `meets` judges every
   variable's own condition in every alternative, and an unbound one answers `pendingAnswer`. A case
   `or` whose variable appears in one alternative only is therefore never decided. This shares a
   root with Q181. Due by phase 5, when `or` patterns arrive. -> **Q186**
3. Phase 3's criterion "no unit outside `meets` reads a case pattern" does not hold yet:
   - `expansion/type-matches.ts` `caseReading` reads `guaranteedBy(pattern).exactly` and lines it up
     against the subject with its own walk (`matchedParts`).
   - `written-matches.ts` reads `guaranteedBy(pattern).shape`.
   - `body-recursion.ts` reads the pattern's syntax (`bareOperandOf`, `inferTypesIn`).

   The expansion graph and body recursion ask static questions about generic subjects that `meets`
   cannot answer, so some of this may be load-bearing (**question**, not a defect). Either reword the
   criterion to "no unit outside `meets` judges a case pattern", or give `caseReading` its
   correspondence from `meets/`. -> **Q187**
4. `meetsOwnCondition` substitutes only the variable itself into its condition. A condition naming a
   sibling `infer` (`Pair<infer A, infer B within A>`) is judged with that sibling still open. Every
   variable is bound by then, so `substituteCondition(condition, matching.bound, rules)` is the
   one-line fix. This pre-dates the phase (`variableMeets` did the same). -> **Q188**

## CORRECTNESS

Behaviour is kept, as far as reading shows, apart from one intended widening: a variable's own
condition is now judged whole (`conditionShortfall`), including `in`/`within`/`exactly` and `or`,
where `variableMeets` read only `guaranteedBy`'s traits and shape. This is the right direction.
Note it in phases.md's 3a outcome, because "every test passes unchanged" does not show it. The
latent issues are debt 1, 2 and 4.

## ARCHITECTURE DOC

`architecture.md` and `types-and-fitting.md` match the code. Contract §7 ("as built") needs 3a's
deviations recorded:
- `meets`'s home (until item 1 moves it).
- `Met` is a flat `YesAnswer & { bound } | NoAnswer | NotYet`, with no shortfall or witnesses yet.
- `ConditionVariable.variable` is `OpenKey`, not `Variable`.
- The judging order is `exactly`, then the rest, then `shape`, then the variables. §2 fixes
  `memberOf`, `exactly`, `within`, variables, `shape`, traits.
- `admitsUnion` lives in `reading/guarantees.ts`, not `condition.ts`.

## Root causes

- **The interim judge was ported, not designed.** `meets/relations.ts` is the old matcher renamed
  almost function for function: `matchType` became `exactly`, `matchUnion` became `exactlyUnion`,
  `matchWhole` became `exactlyWhole`. It was then filed under the model's relation names. Keeping
  behaviour by moving the old semantics under new names is what produced items 1–2: the matcher's
  home and its literal rule now carry the names `meets` and `exactly`. 3b should design the judge
  from the record (recurse over alternatives, conjunction, relations, entries) and let the type
  match rules (refinement, union distribution) stay with the asker.
- **The 3a/3b cut leaves a non-recursive judge.** `meets` handles the top conjunction only and hands
  entries to `structShortfall`, so binding needs a second notion of "entry" (debt 1). That is a
  boundary created by the phase split, not by the domain. It goes away once 3b makes `meets`
  recursive, which is the main thing to get right in 3b.
- **Variables sit at the wrong level of the record** (debt 2, Q181). They belong to the
  alternative that writes them, not to the condition.
