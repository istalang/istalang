---
description: cold review of the type-conditions condition model after its structural phases (b6a1ddaab..f1b81a4dc, src non-test), ranked by lines saved and risk; read before phase 4 forks or before shrinking the model
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-04
last_updated: 2026-12-04
tags: [type-conditions, review, condition-model]
---

# Review: the condition model after phases 2–3

This is a second opinion, not an instruction. Check each point against the code and decide for yourself.

```
REVIEW: phase (model after 2a–3b, structural)
VERDICT: changes required (one structural item, must-fix 1, before phase 4 forks; the rest are small)
```

Net non-test `src` for the range is +3954 −3083 = **+871**. The model is sound and well contained:
one constructor, one judge, and readers go through `guaranteedBy`. No unit outside
`types/conditions/` reads `.alternatives` except text, kinds and `meets`. The remaining size comes from
lossy answers and from small second copies, listed below with the lines each fix would save.

## QUALITY — must fix

1. **Contract / Contain complexity: the judge throws away its witnesses.** `askingWith`
   (`witness-outcomes.ts:304`) already gets `readonly Witness[] | Failure` for each trait. Its
   `trait` reduces that to a boolean (`!isFailure`), and `Met`'s yes has no witnesses, although the
   contract §2 gives `Met` "`witnesses` per TraitBound". So every asker that needs the answer has to
   ask a second time. `parameter-bounds.ts` `argumentWitnesses` asks `goals.witnesses` for each trait
   again (`traitWitnesses`, l.117–131). Its `unmetTrait` branch (l.100–107) asks the goals again to
   get the report, and then has a success path that should not exist (see CORRECTNESS 1).
   Direction: `Asking.trait` returns the outcome; `conjunctionJudged` collects it, so a yes carries
   `witnesses` and an `unmetTrait` shortfall carries its `Failure`. `argumentWitnesses` then becomes
   one `meets` plus a dispatch, and `traitWitnesses` and the re-ask go. There are three callers of
   `.trait` (`meets/index.ts:164`, `conformance.ts:203`, `codec-parts.ts:19`).
   *Saves ~30–40 lines; medium risk (seam shape).* It is also the enabler for Q184: once a trait's
   lack travels inside `Met`, `enter`/`enterShape` can become one.
   Cost if unfixed: phase 4 (`meets/traits.ts`, getter inclusion) builds on the boolean seam, and
   every new trait rule gets judged twice.

2. **Step back (abstraction with one caller)** — `root-goals.ts` `KeptGoals<Goal, Found>` +
   `KindOfGoal` + `meetsNothing: 'failed'` (cast-widened) are generic over goal kinds, but since shape
   goals left there is exactly one instance (`traits`, l.42). Inline it as the trait-goal table
   (an `EntryTable` and the `found`/`#searched` pair). *~20 lines, low risk*; the cast nit from the 3b
   re-review goes with it.

3. **No double standards (a converter between two shapes you own)** — `implication.ts` `ShapeGap`
   (`missing | unknown | others`) is a second shape for `Shortfall`'s `noField | entryUnknown |
   othersUnknown`, and `meets/shapes.ts` `opaqueShortfall` (l.210–217) only converts one into the
   other. Let `shapeGap(given, needed, implying, subject)` answer a `Shortfall` (the type lives below
   it, in `types/type/conditions.ts`); `implication.ts` only tests for `undefined`. *~15 lines, low
   risk.*

4. **DRY** — `known.ts` `shapeAsked` (l.356–359) is `guaranteedBy(condition).shape`: both give the
   shape for one alternative, none for several, none for none. Delete it. *5 lines, trivial.*

5. **DRY / consistency: "the exact type a condition asks"** is peeked four ways:
   `condition-text.ts` `entryText` (one alternative, exact, no traits and no shape),
   `askedText` (one alternative's `exactly`, traits ignored), `known.ts` `commonCondition` and
   `field-types.ts` (`guaranteedBy(..).exactly`). `askedText` and `entryText` disagree: for
   `exactly Int & Stringable`, a shortfall prints `Int` and drops the trait, while a shape prints the
   whole condition. One predicate in `reading/guarantees.ts` (`exactTypeOf(condition): Type |
   undefined`, exact and nothing more) serves all four. *~6 lines, low risk.*

## QUALITY — filed as debt

1. `kind-bounds.ts` `boundCondition` hand-rolls a walk that rebuilds a condition (each alternative,
   recursing into shape entries through `shapeOf`/`conjunctionParts`/`eitherOf`/`withVariables`). It
   is the same walk as the constructor's private `rebuilt` + `conditionTypesMapped`/`shapeTypesMapped`,
   and the contract rule says "no reader builds, patches or re-derives a condition". One exported
   `conditionMapped(condition, change, rules)` in `condition/index.ts`, recursing into entries, would
   serve `onSubject`, `ranging`, `conditionTypesMapped` and kind bounds. *~15 lines.* → **Q192**
2. **Is `exactly` defined twice?** `meets/relations.ts` relates by form, part by part
   (`exactlyByParts`, `sameOrFails`, recursive unfolding), while the constructor and implication
   (`bothExactly`, `exactRelations`) use `sameNormalForm`. Proposal §8 wants one definition. If both
   agree on closed types with no variables (they should), relate only the parts that hold a variable
   and let everything else fall through to `sameNormalForm`. That shrinks `relations.ts` and gives the
   rule one home. This is a question; verify with a property test (closed pairs: `relatesExactly` ⇔
   `sameNormalForm`). → **Q193**
3. Small round-trips: `conditionOf(conjunctionParts(x))` appears 3× (`meets/implying.ts`,
   `kind-bounds.ts`, `rebuilt`), a Conjunction→Condition converter inside the model. Either expose one
   `conditionOfConjunction` or let `Implying.exactMeets` take a `Condition`. `conditionKey` takes
   `(alternatives, variables)` and three callers unpack a `Condition` for it; take the `Condition`.
   `meets/asking.ts` is a 14-line file for one interface; it could go into `matching.ts`. *~15 lines
   together.* → **Q194**

Already tracked and still open, not refiled: Q179 (≈800 `constraint*` names over `TraitBound`: two
names for one concept), Q181/Q186 (variables on the condition, not the alternative), Q182, Q184
(lacks still as strings; must-fix 1 unblocks it), Q191 (`waiting` side channel in `shapes.ts`).

## CORRECTNESS

1. `argumentWitnesses` `unmetTrait` (l.100–107): when the judge says the trait is unmet but
   `goals.witnesses` finds it met, the code returns witnesses for `guaranteedBy(condition).traits`.
   That success path is either dead (the 3b re-review: shared keys make it unreachable) or a sign that
   two answers to one question disagree (a stand-in `'failed'` against a coinductive yes). Either way
   it should not quietly succeed. Make it `unreachable`, or fix the disagreement. It disappears with
   must-fix 1.
2. Question: `argumentWitnesses` treats a `notYet` `Met` as a no and reports it. That is right for a
   type argument (an opaque `T` must be *known* to meet its bound), but nothing says so. One line where
   `met.kind` is dispatched would make it deliberate.

## Questions (strange but maybe load-bearing)

- `ConditionStage` goes through four units (`Reading.stage`, `Standing.stage`, `Knowing.stage`,
  `declaredCondition`), and `TypeParameters` keeps three entry tables per binder. It is there to break
  cycles (bounds before shapes), so it looks justified. The question is only whether all four units
  need the parameter, or whether the binder-facing two (`declaredCondition`, `known`) would be enough.
- `member-arguments.ts` `standsForOneMember` reads both the syntax (`writtenMemberOf`) and the resolved
  condition for one fact. It is documented as being read while bounds resolve; check that the
  resolved arm is still needed.

## Root cause

**The answers are lossy, so callers re-derive.** `Asking.trait` collapses an outcome to a boolean,
`Met` drops witnesses, and a trait's lack stays a string (Q184). Each loss produces one re-ask or one
second shape outside the judge: `traitWitnesses`, the `unmetTrait` re-ask, `enter` against
`enterShape`, `ShapeGap` against `Shortfall`. The contract had it right (§2: `Met` carries
witnesses); the built version drifted toward "answer *whether*, let callers find *how*". Making the
answers carry what callers need removes code in several places at once, and that is where the
missing net-line reduction is.

A smaller point about process: phases added code beside the old shape and did not replace it
(`ShapeGap`, the generic `KeptGoals` that outlived its second kind, `shapeAsked`, four exact-type
peeks). Each phase was locally reasonable, but none deleted the scaffolding of the phase before.

## ARCHITECTURE DOC

`architecture.md:505–510` is accurate for the model. It needs one line once must-fix 1 lands: `meets`
answers witnesses as well. `contract.md` §7 has become a changelog of "as built" overrides, and
§1–§5 now contradict it: §1 homes, §2 `Met` with witnesses, §5 `meets` in `resolution/conformance/`,
and §7 still says "3b moves it to resolution/conformance/meets/". Its own header says that once phase
2 lands, `architecture.md` records the model and the contract points there. Do that, and keep only
the rules and the open items for phases 4–7.
