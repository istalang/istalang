---
description: cold phase review of type-conditions phase 3b (one `meets` for every condition), diff 04efeb81f..1697f4400; read before fixing 3b or starting phase 4
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-04
last_updated: 2026-12-04
tags: [type-conditions, review, phase-3b]
---

# Review: type-conditions phase 3b

A second witness, not an instruction: validate each point against the code and decide yourself.

```
REVIEW: phase 3b
VERDICT: changes required
```

## QUALITY — must fix

1. **Contain complexity / DRY (one judge)** — `parameter-bounds.ts` `argumentWitnesses` + `askedOf`
   judge a condition outside `meets`: `askedOf` probes alternatives one by one (rebuilding each
   `Conjunction` into a `Condition` via `conditionOf(conjunctionParts(..))`), then `argumentWitnesses`
   splits the chosen conjunction into traits vs. the rest (`untraited`) and judges the rest again.
   That is the split-and-rebuild-the-rest pattern Q185 just deleted from shapes, reborn one layer up,
   and it breaks the acceptance line "no unit outside `meets` judges a condition". Up to N+2 `meets`
   calls per argument, and an `or`'s traits searched twice (silent asking, then `goals.witnesses`).
   Direction: `Met`'s yes carries the alternative that held (`conditionJudged` already returns on it).
   Then: one `meets`; on yes, witnesses for that alternative's traits; on no, dispatch on the
   shortfall's kind (`notOneMember` → `reportNotOneMember`, `unmetTrait` → `goals.witnesses` reports
   it with its own message, else `reportUnmetCondition`). `askedOf`, `untraited` and the two
   rebuilds go. (`meetingEveryBoundAt` stays a site rule ahead of it.)
   cost if unfixed: every future relation on a type argument is judged in two places.

2. **Build red** — `npm run knip` (part of `verify`) reports `surelyImplies` unused
   (`types/conditions/implication.ts:82`): its last outside caller, `conditionMeetsTrait`, went in
   d434de011. Un-export it; fix `docs/reuse/types-and-fitting.md` lines 112 and 120, which still
   advertise it as "the one trait-implication rule every layer asks".

3. **Acceptance not met (process honesty)** — (a) Q182 and Q184 are still open in the tracker; the
   phase's acceptance closes them. (b) Net non-test `src` lines over phases 2+3 (b6a1ddaab..HEAD):
   +3944 −3061 = **+883**; 3b alone +157. Either do the work or get the lead to re-scope explicitly;
   don't let the criteria silently lapse. Q184 is also the enabler of finding 1: once a trait met
   through parts lacks a `Shortfall` (not a string) and `GoalAsking.enter`/`enterShape` collapse to one,
   a trait's lack can travel through `Met` like every other part.

## QUALITY — filed as debt

1. `RootGoals` puns two things: kept, once-per-program goals (`witnesses`) and stateless pass-throughs
   (`meets`, `asking`, each a fresh silent search). Its banner ("each searched once per program") is
   now false for two of three members, and `docs/reuse/calls-and-resolution.md:51` still says struct
   constraints are root goals searched once per program. Shape goals lost their program-wide memo
   (`KeptGoals` 'root struct goals' deleted) — question, not defect: was that intended? → Q189
2. `implyingAt` (`meets/index.ts`) has no production caller (only `implication.test.ts`), while
   `known.ts` builds the same thing by hand through `implyingThrough` + `rootGoals.meets`. Two ways to
   get "implication as the checker judges it". Delete `implyingAt` or make it the one way. → Q190
3. `meets/shapes.ts` threads a mutable `waiting: { judged?: Judged }` out-parameter through
   `checkEntries`' callback, because `checkEntries` answers only a `Shortfall`. Side channel in a judge
   whose rule is "probes do not mutate"; make `checkEntries` fold a `Judged`. → Q191

## CORRECTNESS

1. Nit — `type-matches.ts` `caseMet` builds `silentAsking(searchSite(checker))` twice; once suffices.
2. Nit — the `exactly` test judges `exactly` inside a shape entry only; the acceptance asked for a type
   argument's `exactly`. A top-level `exactly` case is one line more.
3. Nit — `matching.ts` `everyJudged`: `open` only ever holds a not-yet, so `open?.kind !== 'notYet'`
   is `open === undefined`.

## Q187 decision (not a defect)

`inspectsSubject` keeps body recursion a syntax reader, documented in `syntax/types/type-matches.ts`,
since it runs before resolution. The acceptance's wording ("body recursion's `bareOperandOf`
included") reads as wanting it gone; the tracker's Q187 allowed this option. Lead's call.

## Root cause

The judge answers *whether*, not *how*: `Met` says yes without the alternative that held, and a trait's
lack has two shapes (search strings vs. `Shortfall`). So every asker that needs the how (a type
argument's witnesses, a trait's own diagnostic) re-derives it by re-probing and re-splitting outside
`meets`. Make the answer carry what callers need (met alternative; one lack shape, Q184) and the
callers shrink to dispatch — which is also where the missing net-line reduction lives.

## ARCHITECTURE DOC

Accurate on the judge (`architecture.md:510`). Needs: `RootGoals` described as what it now is (Q189).
`docs/reuse/types-and-fitting.md:112,120` and `calls-and-resolution.md:51` stale (must-fix 2, Q189).

## Re-review: fixes 1697f4400..ecda24b85

```
VERDICT: approve with debt (Q191 open; Q182, Q184 and net lines with the lead)
```

- Must-fix 1: resolved. `argumentWitnesses` makes one `meets` call. `Met` carries the alternative that
  held, the code dispatches on the shortfall's kind, and `askedOf` and the rebuilds are gone. Traits
  are no longer searched twice: root asking goes through the kept trait goals, and a search's asking
  shares its goal table (`meetingKey` ignores the site).
- Must-fix 2: resolved. knip is clean, `surelyImplies` is private and the reuse docs are fixed.
- Q189: resolved. Root `asking` reads the kept trait goals, and the banner and reuse docs are true.
  Q190: resolved, with `rootImplying` the one checker implication.
- Nit: the `unmetTrait` branch returns `traitWitnesses(argument, [bound], goals)`. If the goals ever
  found that trait met, the caller would get a one-trait witness list as success and the alternative's
  other traits would have none. It can't happen with today's shared keys, but nothing enforces it.
  Return the failure, or `unreachable` on a success.
- Nit: `meetsNothing: 'failed' as readonly Witness[] | Failure` in root-goals.ts widens through a
  cast. A type argument on `KeptGoals` would say it without one.
