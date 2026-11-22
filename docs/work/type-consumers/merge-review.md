---
description: merge review of type-consumers (A1, A2, B, C) at type-algebra 98da12a9 against 9e9e0b1e — verdict, findings, seams and root causes; read before merging the feature or fixing what it lists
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
- **C: met by its letter (see B168).**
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

1. **B168: the take is chosen between two rules, not built as one.** Every pattern-kind handler
   still returns a `Shape`, and `coverOf` still computes what the head surely covers. `takeRest`
   (`walk/index.ts:350-368`) picks one by heuristics: no test past the head's own, no guard, not
   `Never`. The handler's shape for a typed head is built and discarded, and guard-ness stays a
   second rule (`holdsGuard`). B166's imprecision has the same source. The fix is for handlers to
   return a `Take`. → `docs/work/tracker.md` B168 (added in this worktree, uncommitted).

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
   (B168). The `undefined`/`nothingShape` pun (Q1) comes from the same incremental path: each step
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
