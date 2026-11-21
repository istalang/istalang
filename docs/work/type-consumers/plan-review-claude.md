---
description: cold plan review of type-consumers (plan.md, phases.md) at type-algebra 6a51a055 — contract gaps, layering, the B/C seam, and the verdict; read before revising the plan
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [review, plan, type-consumers]
---

# Type consumers — plan review (Claude)

REVIEW: plan
VERDICT: rework (the contracts in `phases.md` and phase C's premise; the A → B‖C wave shape stands)

Every claim below was checked against the code at 6a51a055. Paths are under `src/compiler/checker/`.

## QUALITY — must fix

1. **Step back / DRY: B's contract braids 19 kinds × 7 questions.** It says "each answers for every
   `Type` kind through a kind-keyed table". That is seven tables over 19 kinds, about 130 entries.
   Each table repeats the same decomposition: a difference reads its left side, a meet its parts, a
   recursive type unfolds, a parameter or `any` reads its constraints, a union reads its members.
   Research already found this pair copied into five tables (`known-constraints.ts` ×2,
   `disposable.ts`, `value-walk.ts`, `sendability.ts`). B would add seven more copies, all in one
   folder.
   Fix: give the module one kind-keyed table from `Type` to a small private view. The view is a
   closed union (laid-out struct, shape or tuple; parts to meet; members to join; constraints;
   opaque), and it carries writability: a difference whose `minus` holds a tuple, a meet field no
   struct constraint names. Each question then folds over that view, so the cost is 19 + 7, not
   19 × 7. A new kind still fails to compile, but in one place. Without this, "Production code does
   not grow" and the contract contradict each other.
   cost if unfixed: the five-table smell becomes seven tables. Every future kind or decomposition
   rule takes seven edits.

2. **Layering: two of B's targets can't live in `types/queries/`.** The plan puts the folder above
   `types/traits` (`.dependency-cruiser.mjs` `checkerLayers`). Two things in it would then sit above
   their own callers:
   - `awaitsInstance` merges `isOpaque` (`types/type`), `awaitsInstantiation` (`types/parts`) and
     `layoutDecided` (`types/fitting/as-is.ts`). Their callers include `fitting/as-is.ts`,
     `fitting/fit/index.ts`, `parts/type-parts.ts`, `traits/known-constraints.ts`,
     `traits/sendability.ts` and `traits/struct-keys.ts`. None of them may import a layer above
     traits.
   - `fitting/unwrapped.ts` is listed as a consumer moved onto `presentPartOf`, but `types/fitting`
     sits below `types/traits`. It is also on `checkerSurface`, and lowering and
     `editor/.../signature-help.ts` call it.

   Fix: put the merged predicate at the lowest layer its callers share (`types/type` or
   `types/parts`). Settle `presentPartOf` as follows: it is the algebra's existing `presentPart`
   (`algebra/index.ts:71`) with the `any` member rule from `unwrapped`, or `unwrapped` is folded
   into it, staying below fitting. Never make it a third "present part" in queries.
   cost if unfixed: B finds this at its first lint run and redesigns mid-phase while C runs on the
   old contract.

3. **Contract: B and C are not disjoint.** The plan says their areas are disjoint and neither
   consumes the other. The code says otherwise:
   - B renames `membersOf` (53 files), `memberUnionOf` (30) and `partsOf` (16). These appear in
     C's files: `exhaustiveness/remaining.ts`, `outside-values.ts`, `written/pattern-types.ts` and
     `algebra/constructors-of.ts` (which reads `rules.memberUnionOf` and `rules.partsOf`).
   - B restricts `tupleElements` to "the module and the algebra". `outside-values.ts` and
     `pattern-types.ts` (C) read it.
   - B adds `fieldsOf(checker, type)` and forbids two-meaning names. `Checker.fieldsOf`
     (`check.ts:140`) already exists, and C's `ShapeChecker` picks it
     (`exhaustiveness/shapes.ts:42,252`).
   - `phases.md` lets "an implementer rename within it and report the rename". Across parallel
     partitions that means both sides invent a name.

   Fix: move every rename (`membersOf`, `memberUnionOf`, `partsOf`, lowering's `fieldOf`,
   `laidOutAs` → `unfolded`, and `Checker.fieldsOf` vs the new `fieldsOf`) into wave 1, as an A2
   step or inside A. Fix the final names in `phases.md`. State who owns `tupleElements` callers in
   C's files. B's renames are pure structure, and C needs the final names as much as B does.
   cost if unfixed: a merge conflict in a soundness-sensitive area, which the merge review has to
   untangle.

4. **Contract: A's budget policy contradicts itself.** `phases.md` says that with the plain policy,
   `mustHold` is today's `isYes` and `mayHold` is today's `!isNo`. Today the plain policy is also
   what inference passes to `!rulesOut(…)` (`inference/equal.ts:91,147,153`,
   `system/index.ts:398`, `system/rules.ts:63,69`). With no `budgetHolds`, `!rulesOut(budget)` is
   **false**, while `!isNo(budget)` (`lowering/flow/operations.ts:139`) is **true**. One `mayHold`
   with one plain policy can't reproduce both. Also, `BudgetPolicy` has only `budgetHolds?: true`,
   so it can't express "the rules say it doesn't hold", which the `mayHold` doc needs.
   Fix: give each question its budget reading in the contract, and list the sites whose behavior
   flips. The two "may hold none" sites must "agree after A", but on which side? Writing that down
   is a decision, not an implementation detail, so give it a row, red first. (Clean Dev B.1:
   decisions made silently are defects. B.5: never mix behavior into a phase the plan calls
   structural.)
   cost if unfixed: inference's or lowering's budget behavior changes inside a "structural, small"
   phase, and only a budget-exhausting test would notice.

5. **Step back: phase C has no contract and an unsupported premise.**
   - The Goal says exhaustiveness "keeps a second model of which values a type holds beside the
     algebra". No research document says this. In the code, `outside-values.ts` already splits
     types through the algebra's `constructorsOf` (via `shapes.ts` `keyedConstructorsOf`) and
     `isBelow`. Its own logic projects a difference's `minus` onto exhaustiveness' `Shape`.
     Research lists this as a legitimate raw-kind need ("where hiding a kind would lose precision":
     `consumer-catalog.md` (c), and `external-designs.md` line 149: the negative part is used only
     by exhaustiveness).
   - The "declaration walk" the criterion deletes isn't in `outside-values.ts`. The only second
     declaration read is `shapes.ts` `fieldsOfConstructor` (`checker.variantsOf`/`fieldsOf`), and it
     exists for writing witness field names.
   - The contract ("the algebra answers which values of a type a pattern's constructors leave")
     gives no signature, no result type and no owner of `Shape`. Shapes belong to
     `constructs/patterns`, so the algebra can't return them without an upward import. It would need
     a new intermediate representation, which would be a second shape for one concept (No double
     standards).

   Fix: either cite evidence of a real duplication and give C a typed contract that respects the
   layers, or cut C down to what the evidence supports. That is: `outside-values.ts` uses A's
   collapse (already in A's scope), plus the memoization if a test shows the deep-recursion case is
   slow. Then C no longer needs a phase of its own.
   cost if unfixed: an implementer with no contract invents one. The likely result is either a
   leaky `Shape` in the algebra or a parallel value-set model, which is the debt C claims to remove.

## QUALITY — plan changes (not code debt yet)

1. **Goal vs scope: the goal promises more than B delivers.** The Goal says "code consuming a Type
   never switches on meet, difference, …". B covers fields, items, keys, requirements, present
   part and layout. Research ranks other question classes as larger: fit/relate/layout (~22
   files), conversions into an `any` (~15) and iterating parts (~12, including the five-table
   `meet`/`difference` → `guaranteed…` duplication). None of them is in scope or in "Out of
   scope". Either narrow the Goal to the questions B answers, or add those classes to "Out of
   scope" with tracker rows. Otherwise the merge review can't tell whether the goal was met.

2. **Containment: no wall keeps the boundary.** Research found that a view consumers must remember
   to call is exactly what leaks (TypeScript, Go). The plan lists where raw kinds stay legitimate,
   but nothing enforces the list after merge. Add a check: a dependency-cruiser or Biome restriction,
   or a test in the style of `test/vscode-grammar.test.ts`, that fails when `kind === 'meet' |
   'difference'`, `tupleElements` or `outerLayoutOf` appears outside the allowed folders. Make it an
   acceptance row for B.

3. **Process: bug 5 doesn't belong on the critical path.** It changes inference (`relate.ts`,
   `equal.ts`). It doesn't depend on the answer rename, and nothing in B or C depends on it. In a
   phase labelled "structural, small" it serializes a soundness change in front of both
   wave-2 phases. Run it as its own parallel item, or at least as a separate commit after A's
   structural rename, with its own QA row.

4. **B is oversized and mixes structure with behavior.** Once the renames move to wave 1 (finding
   3), B still holds a new module, about 11 consumer migrations, a predicate merge at another layer
   (finding 2), four bug fixes and the reuse table. Sequence it structural-first in the plan: (i)
   the module answering today's behavior, writability included, with the consumers moved; (ii) the
   bug rows, red then green. Today's single acceptance list hides this order.

5. **The editor's route to the module is unstated.** The editor imports only `check.ts`,
   `surface/*`, `types/type/*` and `types/text/type-text.ts`. B names both `lookup/members.ts` and
   `editor/.../completion/` as consumers. Say whether completion reads through `lookup`, which is
   the existing pattern, or whether `types/queries/` joins `checkerSurface`. Then architecture.md's
   shared-decision bullet can say which.

6. **Same question or different? B's items vs C's constructors on a meet.** For `(Int, Int) & T`,
   `tupleItemsOf` gives `Int, Int`, while `constructorsOf` calls the type open (`views-inventory.md`
   §2). With B and C in parallel, write down that these answer different questions ("what a value
   reads" vs "what a match splits"). Otherwise one partition will "fix" the other's answer under
   the one-answer-per-question goal.

## CORRECTNESS

1. **C's memo key is too narrow:** "each answer is memoized by type key". `outsideShape` also
   depends on `shaping.longer` (array lengths), and its declarations come through a particular
   checker. A memo keyed by the type key alone returns another program's or another length's shape.
   The key must include `longer` and be scoped to one checker, keyed by its immutable input
   (AGENTS.md "Derive, never mirror").

2. **A's "no reads of `notYet`" criterion forbids legitimate sites.** `resolution/type-matches/
   type-matches.ts:310-314` branches three ways. A budget answer becomes an unreduced use, a
   pending one becomes a deferred `#useOf`, and a decided one reduces. The pending branch
   propagates the open question; it isn't a 5381 report, and neither `mustHold` nor `mayHold` can
   express it. `type-match-patterns.ts:117` (`!isNo(outcome)` → return the outcome) is the same
   kind of short-circuit. Allow "a site that keeps the question open", or the implementer either
   breaks the criterion or changes behavior.

3. **Two criteria can't be checked yet:**
   - "Production code does not grow": state the measure (non-test `.ts` lines under `src/`, at the
     checkpoint) and the baseline.
   - Merge's "at most 10% longer": state the runs, the statistic and the command.

## ARCHITECTURE DOC

These updates belong to the merge, as the plan says:
- the `types/queries` layer, placed per finding 2;
- where the merged layout predicate lives;
- whether queries is on the checker's surface;
- the raw-kind allow-list, with its enforcement.

`architecture.md:113` (answers.ts) and `:125` (constructors-of.ts) must also reflect A's names and
whatever C really changes. `docs/reuse/types-and-fitting.md:19` (`tupleElements`) and `:89`/`:94`
(`fieldOf`, `keysOf`, `fieldTypeOf`) are the lines B's table replaces.

## What is sound

- Research comes before the fork, so neither branch repeats it.
- A goes first for the names both wave-2 phases code against.
- Bug rows go red first.
- The out-of-scope list cites tracker rows.
- Per-phase QA and review are sized to the soundness risk.
- The legitimate raw-kind list matches research (c).
