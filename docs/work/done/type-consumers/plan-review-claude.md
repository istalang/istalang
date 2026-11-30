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

---

# Round 2 (revised plan at 6ae5c7b6)

REVIEW: plan
VERDICT: approve with changes. A1, A2 and B may fork once the `phases.md` fixes below are made.
C forks only after its "take" has a type (R2-2).

## Round 1, resolved

- **Q1 (19 × 7 tables):** resolved. B now has one `decomposed` table and one fold per question, and
  `guaranteedTypesOf`/`outerLayoutOf` become views of it.
- **Q2 (layering):** resolved. There is no `types/queries` layer, each fold lives at its callers'
  layer, and the layout predicates sit at the lowest layer their callers share. The one remaining
  issue is the present part (R2-4).
- **Q3 (the B/C seam):** resolved. Every rename moved to A1 with fixed names, and the
  `Checker.fieldsOf` collision is gone because B keeps `fieldOf`. Bug 3 moved to C. Names are now
  frozen, and changes go through the tech-lead.
- **Q4 (budget policy):** resolved. I checked the truth table against `answers.ts`, and all four
  mappings are exact (`isYes`, `!isNo`, `holdsNow`, `!rulesOut`, for pending and for budget). Every
  site must state its reading, with no default.
- **Q5 (C's premise):** resolved in the premise. `research-raw/pattern-coverage.md` replaces the
  "second model" claim with the real double standard: `surely` vs `shape` per head, and `typeShape`
  copying the difference rule. "Pattern space stays in patterns" is now a shared decision. The
  contract is only half resolved (R2-2).
- **Plan changes 1–6:** resolved:
  - the Goal names what stays behind the engine;
  - there is an allow-list test (but see R2-1);
  - A2 runs in parallel, off the critical path;
  - each phase goes structure first, then behavior;
  - completion reads through `lookup`;
  - B's items and C's constructors no longer share a question.
- **Correctness 1–3:** resolved. The outside shape is memoized per `longer` within one match, and
  the type-only answer goes in the checker's dependency-tracked entries. Open questions may keep
  their kind reads (`type-matches.ts:310-314`, `type-match-patterns.ts:117`). The line-count and
  timing measures are now stated.

## New or not resolved

**R2-1. Containment: the allow-list test is wrong on day one and misses the codebase's own dispatch
idiom.** (must fix)
- **It misses kind tables.** The test matches `kind === 'meet' | 'difference'` and `case`. The
  project dispatches through kind-keyed tables (`satisfies Record<Kind, Handler>`), where the kinds
  appear as `meet:` and `difference:` keys. The five tables, `type-match-patterns.ts:222-223` and
  `definition/extern-key.ts` all use that form, so the wall has a hole exactly where the codebase
  dispatches. Match object keys too, or type the tables outside the list over
  `Exclude<Kind, 'meet' | 'difference'>`.
- **Legitimate sites are missing.** I grepped at 6ae5c7b6. These production files outside the list
  read the banned names, and research or the plan itself calls them legitimate:
  - `types/fitting/as-is.ts:71` and `fit/index.ts:250` (the undecided fit, research (c));
  - `types/inference/` (A2's own fix adds meet and difference cases to `relate.ts`/`equal.ts`);
  - `resolution/type-matches/type-match-patterns.ts` (research (b));
  - `types/properties/finiteness.ts:49-50` (research's hand-listed pair, not among the five tables);
  - `types/written/pattern-forms.ts:148`, `pattern-types.ts` and `exhaustiveness/outside-values.ts`
    (C's files: C must find a difference to ask `constructorsTaken`, and `decomposed` is banned to
    it too).
- **`tupleElements` is banned too broadly.** It is a representation accessor, correct wherever the
  type is already concrete:
  - a pack (`resolution/choosing/named-functions.ts:450`, `lowering/calls/packs.ts:22`);
  - after `concreteIn` (`lowering/flow/parts.ts:191`, `flow/places.ts:260`);
  - `rules/computation/forms.ts:166`, `rules/lifetimes/externs.ts:56`.

  Banning it by file forces those sites through a fold that only adds an indirection.
- **Fix:** build the list from the grep, with one reason per entry. Ban `tupleElements` only where
  the type may still be a meet or difference, or drop it from the test. Teach the test the table
  form. Then the list is the documentation of where raw kinds live.

**R2-2. Contract: C's "take" has no type.** (must fix before forking C)
"Each head yields one take, from which `surely` and the shape are both derived" is the centre of C,
and `phases.md` gives no type for it. Research §6 says the algebra cannot express "one variant" or "a
tuple with a tested item" as a type. So the take is either a `Shape` with a derived type, a `Type`
with a derived shape and two named gaps, or a new structure. A new structure would be a third
representation of what a case takes, the very double standard C exists to remove. State the type
(`interface Take { … }`), which of the two today's walk builds first, and how the named gaps appear
in it, as a variant rather than a flag. Without that, C repeats round 1's "the implementer invents
the contract".

**R2-3. One representation per meaning: `constructorsTaken` puns its result.** (must fix)
`'all' | readonly Type[] | undefined` puts two kinds of answer in one list. For a `members` or
`open` part, an entry is a constructor taken wholly. For a `tuple` part, an entry is a tuple type the
shape map must split again element by element (`typeShape`'s recursion). The result also carries
both `undefined` and `[]` for "takes nothing". Make it tagged, mirroring `Constructors`. For example:
`{ kind: 'all' } | { kind: 'members'; members } | { kind: 'tuples'; rows: readonly (readonly Type[])[] } | { kind: 'none' }`.
That way the shape map dispatches on it (AGENTS.md "One representation per meaning; no punning").

**R2-4. Correction to my round-1 finding 2: don't fold `unwrapped` into `presentPart`.** (must fix)
`presentPart(type) = type - None` answers a set question for every caller.
`unwrapped` (`types/fitting/unwrapped.ts:23`) answers a layout question: how `??`, `?.` and `!`
take a value apart. It answers undefined for a type parameter ("every instantiation lays it out as
it is, so a chain wraps it"), it reads the optional's laid-out inner type, and it already calls
`presentPart`. So nothing is duplicated, and folding `unwrapped`'s rules into `presentPart` would
change the set answer for every algebra caller. That puns two questions into one function. Keep
`unwrapped` as the operators' fold over `presentPart`, where it is (on the surface, below traits),
and drop the "fold" bullet. My round-1 suggestion seeded this; it was wrong.

**R2-5. Divergent budget readings are now kept, and nothing owns them.** (plan change)
A1 rightly reproduces each site's answer. That keeps the disagreements research found:
- `remaining.ts` reads `holdsNow` while `outside-values.ts` and `constructors-of.ts:70` read
  `isYes`, so under the retry the binder and coverage disagree;
- `unwrapped.ts` reads `holdsNow` while `lowering/flow/operations.ts` reads `!isNo`, two readings of
  "may hold none".

`research-raw/pattern-coverage.md` (f) says "Phase A covers it". After this revision, it doesn't.
Give the exhaustiveness pair to C, which rewrites both files, as a behavior row that is red first.
Give the may-hold-none pair either a row in B or a tracker entry with a reason. Leaving them
implicit makes "one home per collapse" true by name only.

**R2-6. A1's criterion contradicts itself.** (plan change)
"Every existing test passes unedited" can't hold while `isYes` is removed. `algebra/laws.test.ts:12,31`
and `naive.test-kit.ts:16,174,177` import it. Say instead "tests change only by the mechanical
rename", which is still checkable in review.

## Checked and fine

- **C's new "unreachable" row** (`case Int; case Int` on `any(Shows)`) is not a breaking change:
  §11.3 (`04-exhaustiveness.md`) warns about a case no value can reach.
- **A2's rows** are specific, and include the refusal row and the `T - None` control.
- **Ownership** is explicit, and `tracker.md` is the only shared file.

## ARCHITECTURE DOC

The same updates as round 1, now including:
- `decomposed` in `types/type`;
- `constructorsTaken` in `types/algebra`;
- the allow-list test as the enforcement of "raw kinds stay in".

The plan correctly moves these before wave 2.

---

# Round 3 (revised plan at d7044eea)

REVIEW: plan
VERDICT: approve with changes. The three edits below are one sentence each in `phases.md`. The
tech-lead may make them and fork without another round.

## Round 2, resolved

- **R2-1 (allow-list):** resolved. The boundary test now lists the consumers B migrates. It catches
  `meet:`/`difference:` table entries, and bans the raw layout helpers only inside those files. Packs,
  lowering, fitting, inference and patterns are rightly outside it. One trade-off to record: a list
  that consumers join must be remembered by the next consumer, which is the "apparent type" leak
  research warned of. Say so in `architecture.md`, beside the test, so a new value consumer is added
  to it in the same change.
- **R2-2 (`Take`):** resolved. The type is a tagged union, the named gaps are variants (`shaped`,
  `test`), and `test` is distinct from a guard. The §11.3 binder row now follows the spec: a pattern
  testing an item surely matches nothing.
- **R2-3 (`constructorsTaken`):** resolved. `Taken` is tagged. Partial tuple exclusion is kept
  through `rows`, and the 5422 row and the reachable `(true, false)` row preserve it.
- **R2-4 (present part):** resolved. Both contracts are kept and documented.
- **R2-5 (budget readings):** half resolved. The may-hold-none pair is documented as two questions.
  For the exhaustiveness trio, C says "one budget reading (A1's)", but A1 has no single reading,
  only one per site. See R3-3.
- **R2-6:** resolved.

## New

**R3-1. Make illegal states unrepresentable: `laidOut` carries an unnarrowed `Type`.** (must fix)
The five tables are `Handlers<…, Type, …>` keyed by every `Type` kind (`known-constraints.ts:66,110`,
`disposable.ts:31`, `sendability.ts:149`, `value-walk.ts:168`). They must "read `decomposed` instead
of listing" meet and difference, and the boundary test bans `meet:`/`difference:` entries in them.
After `decomposed`, each table still dispatches its `laidOut` arm per concrete kind: nominal, tuple,
function and so on. With `{ kind: 'laidOut'; type: Type }`, that inner table is over full `Type`, so
it must still list `meet`, `difference`, `union` and `recursive`. Those entries are either
`unreachable(…)` stubs or a test failure.
Fix: type the arm `{ kind: 'laidOut'; type: LaidOutType }`, where `LaidOutType` is `Type` without the
kinds `decomposed` splits off. Each table becomes `Handlers` over `LaidOutType['kind']`, which is
complete by construction and lists no split kind. This is the same "each arm carries the narrowed
input" rule the revision already states for `parameter`, `any` and `computed`.

**R3-2. DRY: how a `typed` take gets its shape is unstated, and it is the rule `constructorsTaken`
already owns.** (must fix)
`{ kind: 'typed'; type }`'s comment says "shape from it". A type's shape on a part depends on the
part. It is the set of constructors of the part that the type takes wholly, which is exactly
`constructorsTaken(part, type)`. Today the walk builds those shapes with a rule of its own
(`walk/members.ts:87,102`, per `pattern-coverage.md`). If C leaves that unchanged, it keeps a second
copy of the rule it moves beside `differenceOf`. "Agree by construction" then holds for `surely` vs
the row, but not for a case head vs a difference's `minus`.
Fix: state that a `typed` take's row is the same map from `Taken` to shapes that `outsideShape`
uses, over `constructorsTaken(part, take.type)`. Rename its second parameter from `minus` to
`taking`, since it serves both.

**R3-3. Contract: pin the exhaustiveness budget reading, and give it a row.** (must fix)
Name the reading for `remaining.ts`, `outside-values.ts` and `constructors-of.ts`, either
`reading(rules)` or a fixed `'fails'`. Under the diagnostic retry these differ today (round-2
research (f)), so unifying them is a behavior change. It needs a row that is red first: a member
past its budget under the retry, giving the same binder type and the same missing cases.

## Nits

- `constructorsTaken(…, rules: TypeRules)` lives in the algebra, whose seam is the narrower
  `AlgebraRules` (Interface segregation). Take `AlgebraRules`.
- The `Taken` comment says `members` are "members of part taken wholly". For an open part they are
  members of `minus`, the literals, `None`, nominals and `any` types it holds. Say "the constructors
  taken".

---

# Round 4 (revised plan at a64df5a4)

REVIEW: plan
VERDICT: approve with changes. R4-1 and R4-2 are contract edits to B and must be made before B
forks. A1, A2 and C may fork now.

## Round 3, resolved

- **R3-1 (unnarrowed `laidOut`):** resolved by redesign. `Decomposed` is gone, and the tables key on
  `Exclude<Kind, 'meet' | 'difference'>` plus one combinator call. The narrowing problem comes back
  in the combinator's own `ask` parameter (R4-1).
- **R3-2 (a typed take's row):** resolved. The row is the same `Taken`-to-shape map over
  `constructorsTaken(part, take.type)`, the parameter is renamed `taking`, and `walk/members.ts`
  keeps no copy. `alternatives` and `test.inner` close the composition gaps, and the `surely ≤ row`
  law pins "agree by construction".
- **R3-3 (budget reading):** resolved. Coverage reads `'fails'`, and the evidence holds:
  `checker.typeRules` never has `budgetHolds`, so `remaining.ts`'s `holdsNow(…, rules)` already reads
  `'fails'`. That makes it no behavior change, and the existing budget test pins it.
- **Nits:** resolved. `AlgebraRules` is used, the `members` comment is fixed, and the opt-in trade-off
  of the boundary list is recorded as a shared decision.

## New

**R4-1. `askGuaranteed` stops one step down, but its callers recurse today.** (must fix)
`guaranteedTypesOf` is one step: a meet's parts, a difference's `of`. Each answer is then laid out
by `outerLayoutOf`, whose stated return type `Exclude<Type, RecursiveType | DifferenceType>` still
admits `MeetType`. So for `(A & T) - None`, `ask` receives `A & T`.

Today `guaranteedConstraints` (`known-constraints.ts:95-102`) re-enters its own table for each
guaranteed type, so a nested meet or difference is handled. After the change the tables have no
`meet` key. A nested meet then reaches a table that can't index it. That is either a cast or a
silent wrong answer: for a struct field, a missing field instead of the part's.

Fix both parts of the contract:
- `askGuaranteed` recurses until neither a meet nor a difference is left.
- `ask` takes `Exclude<Type, MeetType | DifferenceType | RecursiveType>`, so the
  `Exclude<Kind, …>` tables index it without a cast.

Also state that laying out is part of the contract, not an accident. Research §4 lists the
constraint and disposal rows as asking each guaranteed type *not laid out*. Under the combinator a
recursive part reaches `known-constraints.ts` and `disposable.ts` as its unfolding, not as
`recursive: meetsNothing`/`neverDisposable`. Add a row to the structure step, green throughout,
with a recursive alias as one part of a meet, so that a change in those answers is caught.

**R4-2. Double standard: typing `fieldsOf`/`fieldNamed` contradicts the reason `tupleElements` stays
a probe, and it crosses into C.** (must fix)
- **The plan's own reasoning cuts against it.** `tupleElements` stays a probe because "a guard can
  compile back to a silent no". `research-raw/predicates-retry-accessors.md` §3 says the same of
  `fieldsOf`/`fieldNamed`. About 41 sites change, about 20 of them get narrowing guards
  (`isStructType(t) ? checker.fieldsOf(t) : undefined`) that "compile back to the silent no".
  Research's own verdict is "the compiler forces a decision at each site, but not the right one".
- **The cost:** the same guard repeated across about 20 callers (Contain complexity), against
  "production lines fall".
- **It is a high-fan-in root, and it crosses into C.** `Checker.fieldsOf` is on the checker's
  surface (`check.ts:140`) and is read by lowering, `runtime/snapshot/write.ts` and the editor.
  Four of its probe sites are C's files: `exhaustiveness/shapes.ts:252`,
  `walk/kinds/struct-fields.ts:36`, `walk/parts.ts:149` and `completion/places/patterns/matched-type.ts:81`.
  The ownership line promises only that `outerLayoutOf`'s narrowing compiles at C's sites.
- **Fix:** keep `fieldsOf`/`fieldNamed` probes, by the same rule as `tupleElements`, and let the
  migrated consumers read the field folder, which the boundary test guards. Narrowing
  `outerLayoutOf`'s return is free (no caller breaks) and can stay. If the narrowing is still
  wanted, give it its own step after C merges, with every caller re-checked (Stable dependencies).

**R4-3. DRY across a phase boundary: the "reduces once its unknowns are known" rule gets two homes.**
(plan change)
The two fixes come from the same rule. A2 extends inference's pending rule
(`relate.ts:242`/`equal.ts:105`, today `isComputed(…)`) to a meet or difference. Bug 6 extends
`awaitsInstantiation` (`types/parts`) with a meet. In both, a meet or difference over something
unknown is not decided yet. Written in parallel, they become two hand-listed kind tests. Have A2
name that rule once, in `types/type` beside `isComputed`. B's `awaitsInstantiation` reads it, and B
rebases on A2 for that line. Otherwise the merge review will find the copy.

**R4-4. Process sizing: B is now much the largest phase.** (plan change)
B holds the combinator and 8 sites, the field folder (7 decisions from 4 files plus the write
rule), 3 predicates across 3 layers, the typed accessors (about 50 sites by research), the boundary
test, 5 bugs, laws and the reuse table. With R4-2 applied it loses about 41 sites. If the typing
stays, split B into B1 (combinator, predicates, `outerLayoutOf`'s narrowing, bugs 1 and 6–7) and B2
(the field folder, write rule and bugs 2 and 4). The two have one seam: B2's folder calls
`askGuaranteed`.

## Nits

- C's text still says `minus` where the parameter is now `taking`: the `Taken` comments on `none`,
  `all` and `rows` ("for a tuple part it returns the rows `minus` holds").
- `knownByConstraints`'s callers list includes `checked-field.ts`, which B leaves without decisions.
  The caller is the field folder.
