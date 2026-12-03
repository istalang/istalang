---
description: cold phase review of type-conditions phase 2b (meets/Shortfall, implies, shortfallText, normal form, properties, architecture section), diff c576b6011..371d6f701
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-04
last_updated: 2026-12-04
tags: [type-conditions, review, phase-2b]
---

# Review: type-conditions phase 2b

```
REVIEW: phase 2b
VERDICT: changes required
```

This is a second opinion, not an instruction: check each finding against the code yourself and decide.

**What is good.** Shortfalls are now structured values, worded in one place (`shortfallText`, a `Handlers` table). One implication rule (`conjunctionImplies`) replaces `entailed` and adds the missing `in`/`within` cases. The `Implying` judge is the right seam: the constructor uses the record alone, and the checker adds witnesses. Moving the keys into `condition/keys.ts` is clean. No expectation was re-baselined.

## QUALITY — must fix

1. **No double standards / contract §2 ("`meets` is the only check"): meeting still has two judges, and they disagree.**
   `parameter-bounds.ts` `boundWitnesses` judges a type argument from `guaranteedBy(condition)`. It reads
   only `memberOf`, `shape` and `traits`, so it ignores `exactly`, `within` and the `or` alternatives
   (only what every alternative guarantees is checked). `conditionShortfall` (`types/traits/conditions/shortfalls.ts`)
   judges every other subject against the whole record, alternative by alternative. The new
   architecture section writes this split down ("**Meeting**: a type argument's bound … at its
   instantiation …; every other subject … by `conditionShortfall`"). That breaks the section's own
   opening line, "The questions about it have one home each". The agreed scope was "`meets` and
   `Shortfall`", and neither `meets`/`Met` nor `TypeRules.meets(type, condition)` exists. Phase 3
   ("type match calls `meets(subject, caseCondition)` and reads `bound`") has nothing to call.
   Direction: make `conditionShortfall` the one judge. Have its trait step return witnesses through
   `Meets`, which already abstracts the goal store. Then `boundWitnesses` becomes "run it, then read the
   witnesses", and its member-union, shape and trait steps go.
   *Cost if unfixed:* every bound kind phases 5–6 add (`within`, `exactly`, `or` on type parameters)
   has to be added twice, or it silently passes at instantiation. Phase 3 also starts by building the
   judge 2b was meant to deliver.
   If the tech-lead re-homes `meets` instead, record that in `contract.md` §7 before phase 3 forks.

2. **DRY / acceptance (`tsm refs` finds no `traitImplies`): trait implication still has two rules, and `implies` uses the weaker one.**
   `TypeRules.traitImplies` is still a seam (`type-rules.ts:116`, `program-type-rules.ts:231`,
   `emptiness.ts:266`, `algebra/index.ts:234`). It is backed by `traitsImply`, which is
   `constraintsImply`, plus `witnessedForAll`, plus variance over trait arguments. `implyingAt.traitImplied`
   calls plain `constraintsImply`. So `implies(a, b)` can answer no where the algebra's `any` subsumption
   answers yes, for the same pair of traits. Separately, `known.ts` `conditionMeetsTrait` (now private)
   repeats `implyingAt`: the exact type is judged by its witnesses, and otherwise `constraintsImply`
   decides. Direction: keep one trait rule (`traitsImply`'s), let `implyingAt` call it, and turn
   `conditionMeetsTrait` into `implies(given, conditionOf([trait]), implyingAt(…))`. Then delete the
   seam, which `emptiness`/`algebra` reach through `implies` or a narrowed `Implying`.
   *Cost if unfixed:* two answers to "does A imply B" in one checker. The acceptance criterion also
   fails.

3. **Contract rule "no string shortfall" / type safety: the goal store mixes strings and `Shortfall`s behind an unchecked cast.**
   `witness-outcomes.ts`: `type Lack = Shortfall | string`, and `SearchGoals.shortfall<Found extends Lack>`
   returns `answer.shortfall as Found | undefined`. Its comment says this is safe because "a key names its goal", an
   invariant no type enforces. `Meets.enter` repeats the `Shortfall | string` union. The strings
   still come from `union-traits.ts` `membersShortfall` and `associated-types.ts`. `associated-types.ts`
   also writes "one member of …" for `notOneMember` itself, which repeats the wording `shortfallText` owns.
   Direction: make the associated-type and union-member lacks `Shortfall` variants (or one
   `{ kind: 'associated'; name; lacks }`), word them in `shortfallText`, and drop `Lack`, the generic
   and the cast.
   *Cost if unfixed:* a wrong key-to-kind pairing turns into a wrongly typed value at runtime with no
   compile error. Wording also stays split between two homes.

4. **DRY: `implication.ts` `isMemberOf` restates `identity.ts` `hasMember`, and `isMemberOfEither` diverges from `isOneMember`.**
   `isMemberOf` compares members by `sameNormalForm`, which is `typeKey`, exactly as `hasMember` does.
   `conjunctionShortfall` judges `in U` with `fitting/member-arguments.ts` `isOneMember`, which also
   recurses through `unionStoodFor`. Implication judges it with `isMemberOfEither`, which does not. These
   are two definitions of "one member of", one for meeting and one for implying.
   Direction: use `hasMember`. If implication needs the opaque case, lift `isOneMember`'s rule (it takes
   `knownBoundsOf`, which `Implying.rules` has) and use it on both sides.

5. **Acceptance (phases.md): the property "substitution builds through the constructor" is missing, and the generator avoids the hard cases.**
   `implication.test.ts` has three properties: key equality, monotonicity, and rebuilding from parts
   (idempotence). None of them substitutes anything. The pool's exact types never appear with traits
   or a shape (the first `oneof` arm), the unions are two constants, and there are no `others`, open
   types or variables. The banner says why: the pool is chosen so "exact types meet none of its traits
   or shapes". That choice also hides Correctness 1 below. Direction: add `substituteCondition` over
   generated substitutions, comparing against `conditionOf(parts substituted)`. Let the exact arm carry
   traits and shapes, and generate `memberOf`/`within` from the pool (`fc.subarray` of members).

6. **Docs are the contract (plan.md, contract.md "Fixed … every phase codes against these"): 2b's deviations aren't written back.**
   `implies` takes `Implying` and returns `boolean`, where the contract has `rules` and `Answer`, so a
   "not yet" is lost. The `Shortfall` variants differ: `unmetTrait` has no `failure`, `noStruct` has no
   `reason`, and `noField`/`othersUnknown`/`entryUnknown` are new. `meets`, `Met` and `TypeRules.meets` are
   not built. `traitImplies` stays. `contract.md` §7 (as built) says none of this, and phases 3–6 code
   against it.

## QUALITY — filed as debt

1. `ShapeLacks<Lack>` is a generic with three callbacks, plus `lacksAny`, plus `opaqueLacks`. It exists
   only so `shapeLack` can serve both a yes/no verdict and a `Shortfall`. `checkEntries`/`RowChecks`,
   the row walk used for meeting, now sit in `implication.ts`. A fixed small lack value (field, asked,
   missing), mapped once by `shortfalls.ts`, would be simpler. → Q180
2. `eitherOf`/`finished` drops an absorbed alternative but keeps every input's `variables`, so two
   conditions with one meaning can differ in key once phase 5 fills variables. → Q181

## CORRECTNESS

1. `shortfalls.ts` `conjunctionShortfall`: an `exactly` returns early, so the same conjunction's traits,
   shape and an open `within` are never judged. `exactly P & Sized` is met by `P` even when `P` doesn't
   meet `Sized`. The old `entryShortfall` had the same shortcut, but this is now the one judge, and
   `implyingAt.exactMeets` goes through it, so implication inherits the gap. Fold it into the order
   contract §2 fixes (`memberOf`, `exactly`, `within`, traits, shape), and do not return early.
2. Question: `finished` breaks ties between alternatives that imply each other "first by key". That
   means the normal form still allows two keys for one meaning, for example `in X` with a one-member
   `X` beside `exactly X`. Both imply each other under `recordImplying`, yet the keys differ. If
   `in X` with a non-union `X` can be written, the key property fails outside the generator.
   Canonicalize it in `folded` (`in X` with one member → `exactly X`), and the tie-break can go.
3. `implies` returning `boolean` treats "not yet" as no. That is safe for the constructor, which keeps
   both alternatives. Whether it is safe for the checker's judge on open types is unchecked. Record it
   (must-fix 6) or return `Answer`.

Nit (B.5): one commit mixes the move and extraction (`condition.ts` → `condition/index.ts`,
`keys.ts`) with new behaviour in the normal form (dropping alternatives and relations).

Net lines: +901 / −403 (tests +158). This is tracked to phase 3's end. Must-fixes 1–3 remove code
(`boundWitnesses`' steps, the `traitImplies` seam, `conditionMeetsTrait`, `isMemberOf`, `Lack`).

## Root causes

- **Built beside, not instead.** Each new unit is sound, but each one landed next to the incumbent it was meant to
  replace: `conditionShortfall` beside `boundWitnesses`, `implyingAt` beside `TypeRules.traitImplies`
  and `conditionMeetsTrait`, `Shortfall` beside string lacks, and `isMemberOf` beside `hasMember`. The
  `Implying` seam was the right tool to route the incumbents through. The phase stopped one step short of
  deleting them, so "one home each" holds for building and resolving, but not yet for meeting or implying.
- **Properties shaped around known gaps.** The generator excludes, by design, the cases the
  implementation can't yet decide. That turns acceptance properties into confirmation rather than
  search. A property's pool should be chosen for coverage, with known gaps listed as `fc.pre` or as
  failing cases with a tracker reference.
- **Contract drift.** As-built signatures diverge from `contract.md`, and §7 says nothing. With phases running
  in parallel (4 beside 3/5/6), an unrecorded deviation becomes a merge-time disagreement.

## ARCHITECTURE DOC

Needs updates:
- The "Conditions" section's **Meeting** bullet lists two homes, which contradicts "one home each". After
  must-fix 1 it names one judge.
- The **Implication** bullet should name the single trait rule once must-fix 2 lands.
- The `types/conditions/` folder line is accurate.

---

# Re-review: phase 2b (5a47b1141, amend of 371d6f701)

```
REVIEW: phase 2b (re-review)
VERDICT: approve with debt, after one rename (must-fix 1)
```

This is still a second opinion: check each point yourself.

## Earlier findings

| # | Then | Now |
| --- | --- | --- |
| 1 | two meeting judges | Re-homed to phase 3 by the tech-lead. Contract §7 states the interim ("two judges until phase 3"). Accepted. |
| 2 | two trait-implication rules | Fixed. `implies` asks `TypeRules.traitImplies`, and `constraintsImply` is private. `conditionMeetsTrait` remains → Q183. A new name clash is below. |
| 3 | string/`Shortfall` cast | The cast is gone: `traitLack`/`shapeLack` answers are typed, with `unreachable` guards. Strings remain for traits met through parts and for associated types → Q184. |
| 4 | `isMemberOf` vs `hasMember` | Fixed. `hasMember` is used, and the more conservative record-level membership is documented. |
| 5 | substitution property, narrow pool | Fixed. Substitution is tested over an open `A`. Exact types now carry traits and shapes. There is a new property that what the record implies, the checker implies too. Key equality is now claimed only for the record judge, which is honest. |
| 6 | contract drift | Fixed on `type-conditions` (0c4b06cf7, §7 "2b: …"). |
| C1 | `exactly` short-circuit | Fixed: `conjunctionShortfall` goes on to the within, trait and shape checks. |
| C2 | non-canonical keys | Narrowed to supertraits → Q182 (filed by the implementer). |
| C3 | `implies` loses "not yet" | Fixed in substance: `exactMeets` is three-valued (`exactRelations` is undefined over open types), and `folded` keeps those conjunctions. |
| Q180 | `ShapeLacks` generic | Fixed: `ShapeGap` is a plain union, and `checkEntries` moved to `entry-rows.ts`. |

## QUALITY — must fix

1. **One name per concept (Clean Dev E, no double standards): two exported `traitsImply` functions.**
   `types/conditions/implication.ts` has `traitsImply(given, trait, rules): boolean`, and
   `types/traits/trait-implication.ts` has `traitsImply(checker, given, needed): Answer`. They have the
   same name, different parameter orders and different results, and one wraps the other through the
   seam. Auto-import will pick either one. Rename the boolean wrapper (say `surelyImplies`), or inline
   `mustHold(rules.traitImplies(…), 'fails')` in its two callers.

## QUALITY — filed as debt

1. `conditionMeetsTrait` restates `implyingAt` → Q183.
2. String lacks for traits met through parts and for associated types; `notOneMember` is worded twice → Q184.

## DOCS

- On `type-conditions`, `phases.md`'s phase 2 acceptance still lists `traitImplies` among the names
  `tsm refs` must not find. Contract §7 now keeps it as the algebra's seam. One of them is wrong:
  amend the acceptance line.

## ARCHITECTURE DOC

The section is accurate for the interim: the **Meeting** bullet's two homes now match contract §7.
Phase 3 must reduce them to one. The reuse index matches the code (`traitsImply`, `entry-rows.ts`,
`shapeGap`), apart from the name clash above.

## Root cause

The fixes went to the root this time: the cast was removed by typing the answers, not by guarding
them, and membership uses the incumbent `hasMember`. What remains, the two judges, `conditionMeetsTrait`
and the string lacks, comes from one missing unit, phase 3's `meets`. Q183 and Q184 depend on it, so
they close together.
