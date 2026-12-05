---
description: merge review part 2 of 4 for type-conditions (proposal 22) — src/compiler/checker/resolution/ (meets/, conformance/, choosing/, type-matches/, applying/, calls/); read before fixing its findings
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-05
last_updated: 2026-12-05
tags: [review, type-conditions, merge]
---

# Merge review 2: `src/compiler/checker/resolution/`

This is a second opinion, not a set of orders. Check each finding against the code yourself and decide.

```
REVIEW: merge (part 2: checker/resolution/)
VERDICT: changes required
```

One confirmed defect (exponential search) and a few small DRY and punning fixes, each worth doing
while the code is fresh. Overall the structure is good. `meets/` really is the one judge: the old
`type-match-patterns.ts`, `meetsStructModel`, `silentMeets` and `search.endless` are all gone
without leaving a second copy. Shortfalls are now structured and worded in one place
(`shortfalls/wording.ts`). The mutable `search.endless` became an `endless` shortfall, so probes no
longer mutate.

## CORRECTNESS

1. **Exponential union matching**, `meets/members.ts:35-75` (`heldApart`), reached from
   `meets/index.ts` `byMembers`. `assigned(index, taken)` runs again for every alternative an
   earlier member meets. When none of those alternatives is a shape, `taken` doesn't change and
   `rest` doesn't depend on what the earlier member bound, because `meeting` judges into a copy
   (`apart`) while the recursion uses the outer `matching`. Together these make the search
   k^n when a late member fails. **Confirmed** with `dist` (built after the last `meets/` commit):

   ```ista
   trait A:            # likewise B with `fn b`
     fn a(self: Self) -> Int
   struct S0:          # … S0..S(n-1) each with `fn a` and `fn b`
     n: Int
   struct Z:           # meets neither
     n: Int
   fn f<T: A or B>(t: T) -> Int: 0
   fn g(x: S0 | … | Z) -> Int: f(x)
   ```

   `ista check` times: n=16 1.0s, n=18 1.3s, n=20 2.7s, n=22 8.5s (about ×3 per two members).
   The language server hangs the same way on a user error.

   Fix (small): memoize `assigned` by `(index, taken)` with `memo` or a local map. `taken` only
   ever holds shape alternatives, so the key space is tiny. Add a property test beside `members.ts`
   (see debt 1).

2. **Question**, `conformance/parameter-bounds.ts:88-95` (`unmetTrait`). After `meets` says a trait
   is unmet through `goals.asking` (silent), `goals.witnesses` searches again so that it reports,
   and `unreachable`s if that search succeeds. In `searchGoalsAt` (`conformance.ts:155-163`) the
   two calls don't search the same way. `asking` is `silentAsking(site, search)`, which searches at
   `deeper(search)` through `goals.witnesses`. `witnesses` searches at `search` through
   `witnessesReported`, which looks for a failure again. Near `maximumDepth` the deeper search can
   fail where the shallower one succeeds. Is agreement guaranteed (an `endless` always surfaces as
   `endless`, never as `failed`)? If it is, write the reason next to the `unreachable`. If not, the
   compiler crashes there.

## QUALITY — must fix

1. **No punning (AGENTS "one representation per meaning")**, `conformance/witnesses/declared-witness.ts:158`
   and `:241` (`ownerSlotOf`). `RequiredSignature.declaration: FunctionDeclaration | undefined`
   uses `undefined` to mean "a getter", and `ownerSlotOf` works backward from that ("no
   declaration, so slot 0"). The meaning belongs on the contract where the signature is built: an
   explicit owner slot on `RequiredSignature`, set to 0 by `fieldGetterSignature` and computed once
   for a function requirement. That also removes the second `signatureOf(checker, required.declaration)`
   on every witness choice.
   Cost if unfixed: the next signature without a declaration (a synthesized requirement, a computed
   one) is silently read as a getter.

2. **DRY inside the new judge** (cheap now, since everything is fresh):
   - `meets()` (`meets/index.ts:81-89`) re-implements `memberwiseJudged` (`:96-104`). It is
     `memberwiseJudged(matching, subject, condition, 'asked')` plus `bound` on a yes.
   - `relatesWithin` and `relatesConstraint` (`meets/inclusion.ts:67-90`, `:96-127`) repeat the
     same collect, `settledOf`, `bindSettled`, then judge-again sequence. Extract one
     `settledAndBound(matching, bounds)`.
   - "A shape's entry conditions" is spelled `[...entries.map(c), ...(others ? [others] : [])]` in
     `meets/matching.ts:129-142` and `meets/shapes.ts:198-203`, and again in `types/conditions/reading/guarantees.ts`
     `typesNamedByShape`. Add one reader beside `entryOf` in `guarantees.ts` and use it in all three.
   - `shortfalls/associated-types.ts:65-69` rebuilds `substituteCondition(checker.conditionOf(binder), …)`,
     which is `parameterBounds(checker, binder, substitution).condition`.
   - One "no, lacking X" answer has two spellings in `meets/`: `{ kind: 'no', shortfall }` (8 times
     in `shapes.ts`) and `{ ...noAnswer, shortfall }` (`index.ts`). Pick one, ideally a `lacking(shortfall)`
     constructor in `matching.ts` next to `Judged`. (No double standards.)

## QUALITY — filed as debt

The brief says this worktree is read-only, so I haven't edited `docs/work/tracker.md`. Please file
these:

1. **meets/ has no tests of its own** (tests sit beside their code). This is 1,220 lines and the
   one judge of every condition, but its behaviour is only tested from
   `constructs/declarations/type-parameters/conditions/*.test.ts`. Missing properties: a probe or a
   failed `tried` leaves `bound` as it was; `byMembers` agrees with judging each member alone; it
   stays polynomial in the number of members (the finding above).
2. **Cohesion**: `selfDefaultOf` (`declared-witness.ts:300`) is a fact about a trait parameter, and
   `met-instantiations/index.ts` imports it from a witness-choosing module. Move it next to
   `writtenDefaultArgument` (types/written/type-arguments.ts) or `types/type/traits/trait.ts`.
3. **Edge case patched at the caller**: `meets/inclusion.ts:259` handles "all lower bounds `Never`"
   because `joinOf` filters out `Never` and returns undefined when nothing is left. If "the join of
   only `Never` is `Never`" holds for inference too, make `joinOf` own it and delete the branch
   (Contain complexity, pull edge cases downward). If inference depends on undefined, keep the
   branch and say why.

## INTEGRATION

- The seams in this part agree. `meets` is reached by conformance (`argumentWitnesses`,
  `associatedShortfall`), type-matches (`caseMet` with `silentAsking`) and the root-goals seam
  (`RootGoals.meets`, for units below that would cycle). Each passes an `Asking`, and none keeps a
  private copy of a relation.
- `found-bounds.ts` moving to `choosing/` is right: its callers are choosing's (receivers,
  ranking).
- `ArgumentGoals` now carries two trait askers: `witnesses` (reporting) and `asking.trait`
  (silent). In `candidateBoundGoals` they are the same function, while in `searchGoalsAt` and
  `rootGoalsAt` they differ (see correctness question 2). `rootGoalsAt` also spreads `checker` into
  an asking that `askingWith` already gives it (`root-goals.ts:77`); a type gap in
  `RootGoals.asking` (`GoalAsking`), not a defect.

## ARCHITECTURE DOC

Needs these updates:

- `architecture.md`, Folders → `resolution/`: there's no entry for `meets/`, the new one-judge
  folder (it appears only under "Conditions"). Also missing: `choosing/found-bounds.ts` and
  `applying/literal-settled-on-bound.ts` (the Rule 4 hint).
- `docs/reuse/calls-and-resolution.md:55` still names `neverWitness`. It is now `neverRuns`, which
  `functionWitness` asks whatever is declared (`conformance.ts`).

## Root causes

- **A search written without its state space bounded.** The code follows "probes do not mutate"
  (each member judges into a copy), but the backtracking never asks what its result depends on. It
  depends only on `(index, taken)`. `SearchGoals` already memoizes by goal for the same reason.
  Any new search in this layer should name its key.
- **Reporting is rebuilt after judging.** `meets` answers with a structured `Shortfall` for every
  part except a trait's own report, which only the goal search can make. So callers judge silently
  and then search again to report (`argumentWitnesses`), backed by `unreachable`. If
  `Asking.trait`'s failure carried its reports, as `KeptGoals.Searched` already records them, the
  reporting site could replay them, and the second path and its depth question would go away.
- **The `Shape` model keeps `others` apart from `entries`.** So every walker over a shape's
  conditions re-spells the join of the two. One reader for it is the cheap fix. Unifying them in
  the model isn't worth the churn now.

## Re-review (worktree-tc-m2, c43629a67..375e32dcc)

```
VERDICT: approve
```

Every finding is closed. As before, check this yourself rather than taking it as authoritative.

- **Correctness 1, exponential union matching**: fixed. `heldApart` caches each result by
  `(index, taken shapes)`. `members.test.ts` checks the bound with a property: each member is
  asked at most `count × alternatives` times.
- **Correctness 2, re-asking a trait at another depth**: closed by a stated decision. A trait the
  silent judge finds unmet but the reporting search meets now fails as `endless`, since the answer
  depends on depth. The reason is written next to the code and a test covers it. The `unreachable`
  is gone.
- **Must-fix 1, punning**: fixed. `RequiredSignature.owner` is set where each signature is built
  (`requiredSignatureOf`, `fieldGetterSignature`). `witness-bindings.ts` now takes a narrower
  `SignatureShape`, which is right.
- **Must-fix 2, DRY**: all five closed. `meets()` now goes through `memberwiseJudged`; one
  `settledAndBound`; one `entryConditionsOf`, used in matching, shapes and guarantees; associated
  types use `parameterBounds`; one `lacking()` constructor.
- **Debt**: `meets/` now has tests beside it (`matching.test.ts`: a probe binds nothing, a try
  keeps its bindings only on success; `members.test.ts`). `selfDefaultOf` has its own module,
  `witnesses/self-defaults.ts`. The all-`Never` case stays in `settledType`, with the reason
  written beside it (`joinOf`'s other callers read "no producers" as no join), which was one of
  the two options offered.
- **Integration**: `Asking` is now one interface in `contexts/goals.ts`, carrying its checker, so
  the redundant spread is gone.
- **Docs**: `architecture.md` lists `meets/`, `found-bounds.ts` and the literal hint. The reuse docs
  name `neverRuns` and the moved `reading/entry-rows.ts`.

The tests in `meets/` and `parameter-bounds.test.ts` pass (18/18).
