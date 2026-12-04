---
description: cold review of type-conditions phase 3c (answers carry what callers need), diff 05f5dcb78..838391c52; read before fixing 3c or forking phase 4
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-04
last_updated: 2026-12-04
tags: [type-conditions, review, phase-3c]
---

# Review: type-conditions phase 3c

This is a second opinion, not an instruction. Check each point against the code and decide for yourself.

```
REVIEW: phase 3c
VERDICT: changes required (the code's direction is right; part of the acceptance is unmet and not re-scoped, and one probe's semantics changed)
```

Net non-test `src`: +442 −480 = **−38**. The structural work is good:
- `Met` carries witnesses, and `traitWitnesses` is gone.
- The `unmetTrait` success path is now `unreachable`, and `notYet` reads as a no where it is stated.
- `ShapeGap` is gone. `Shortfall` lost its `subject`, so the subject passes to `shortfallText` once.
  That is better than the converter I suggested.
- The `waiting` channel is gone; `rowEntries` is a generator.
- `KindOfGoal` and its generics are gone, and so is `shapeAsked`.
- `conditionChanged`/`shapeConditionsMapped` are the one rebuild (Q192). `conditionOfConjunction` and
  `conditionKey(condition)` cover Q194.
- `meets` now lives beside conformance, and `inspectsSubject` lives with its user.

## QUALITY — must fix

1. **The acceptance is unmet and was not re-scoped (process honesty).** `phases.md` §3c lists:
   - (a) `enterShape` gone and **Q184 closed**. It is still in `goals.ts:50`, `witness-outcomes.ts`
     and `meets/shapes.ts`, and trait lacks are still strings (`associated-types.ts`,
     `union-traits.ts`).
   - (b) The two questions "answered by deleting what isn't needed". `ConditionStage` still has its
     four carriers, and `standsForOneMember` still reads both `writtenMemberOf` and the condition
     (`member-arguments.ts:143`).
   - (c) The tracker. Q184 and Q191 are still listed. Q191 is done in code, so close it.

   Do (a) and (b), or have the lead move them to a named later phase. A criterion that quietly lapses
   is how Q184 has slipped past three phases. Q184 is the one that remains from the root cause in
   `review-model.md`: a trait's lack is still a string, so `SearchGoals` still keeps two lack tables.

## QUALITY — filed as debt / nits

1. Q193 got its property (`implication.test.ts`: closed pairs relate exactly iff `sameNormalForm`),
   but `relations.ts` didn't shrink. Now that the property holds, a pattern that mentions no
   variable can answer `sameNormalForm ? yes : (awaits ? notYet : no)` at the top of `exactly`, and
   the part walk is left for patterns that bind. The property's generator is narrow (a few subjects
   and two unions, with no literals, recursion or differences), so widen it before relying on it.
   Small; part of Q193's closure.
2. `parameter-bounds.ts` `meetingEveryBoundAt` branch: the loop collecting `goals.witnesses` for
   each trait is `meets`' `traitsJudged` written again. If a type parameter taken as meeting every
   bound only needs its traits' witnesses, give it the one loop (export `traitsJudged`'s core or ask
   `meets` with an asking that holds). Nit, ~8 lines.
3. `Asking.trait` answers `Witness[] | undefined`, so the `Failure` kind is lost and `search.endless`
   stays a side channel that `reportEndless` reads later. This is acceptable for now; it goes away
   naturally with Q184.

## CORRECTNESS

1. **The probe's semantics changed, and nothing says why.** `meets/index.ts` `conditionJudged`:
   `own.kind === 'yes' || held.kind === 'notYet' ? held : own`. Before, `everyJudged([conjunction,
   ...own])` gave the **first no**. Now, when the conjunction is not-yet and a variable's own
   condition is a decided no, the answer is not-yet. For a type `match` that means a case its
   `infer` bound rules out keeps the use unreduced (opaque) instead of skipping to the next case
   (§8.1, "a part known to differ fails it"). Either restore first-no (`held.kind === 'notYet' &&
   own.kind !== 'no'`) or state why not-yet must win, and add a test for one or the other.
2. Note (not a defect): `rootGoals` candidate asking changed from `silentAsking(site, search)` to
   `askingWith(site, search, witnesses)`. It is consistent with "the goals' search, asked as the
   judge asked it", which is what makes the `unmetTrait` re-ask's success truly unreachable. Good,
   but it is a behaviour-level change inside a structural commit; the commit line should say so.

## Exact-type readers

`exactOnly` (condition-text) ends the disagreement between `askedText` and `entryText`.
`guaranteedBy(..).exactly` in `known.ts`/`field-types.ts` asks a different question (exact, traits
allowed), so two readers for two meanings is fine.

## Tracker note

My model review filed Q192–Q194 in the integration worktree's `tracker.md` (uncommitted, on
`type-conditions`). This branch's tracker doesn't have them. Whoever merges should add them and close
them there, since 3c does Q192 and Q194, and Q193 partly (finding 1 above).

## ARCHITECTURE DOC

Updated for `meets` in `resolution/meets/`. `contract.md` §7 still says "3b moves it to
resolution/conformance/meets/"; correct the path, or retire §7 as `review-model.md` suggested.

## Final verdict (838391c52..f44e0175d, re-scope c0113a731)

```
VERDICT: approve with debt (Q184 → phase 4, Q193 open)
```

- Correctness 1: fixed. The first no wins again: a variable known to miss its bound fails the
  alternative even while a part of the subject awaits. There is a test in `spec-rules.test.ts`.
- Must-fix 1: re-scoped explicitly by the lead. Q184 is now a phase-4 deliverable, the two questions
  are closed as load-bearing, and Q191, Q192 and Q194 are closed. That closes the process point.
- Still open: Q193 (shortcut variable-free patterns to `sameNormalForm`, widen the property's
  generator) and the `meetingEveryBoundAt` loop nit. Q184 should land before phase 4 adds trait lacks.
