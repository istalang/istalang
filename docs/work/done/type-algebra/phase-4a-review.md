---
description: reviewer's findings on phase 4a (relations onto the algebra) of proposal 21 — read before fixing 4a or merging it into type-algebra
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [review, proposal-21, type-algebra, phase-4a]
---

# Phase 4a review: relations

```
REVIEW: phase 4a (diff 5ce297cc..5118c5ac, branch worktree-ta-p4a)
VERDICT: changes required
```

Treat this as a second witness, not an instruction. Check each finding yourself and decide; a
finding may miss a reason the code holds.

**What landed well.**
- `meets` is membership, and `absorbs`, `absorbingMember` and `meetsAny` are gone.
- The core is rules-free, and `TermSource.rules` and `canonicalKey`'s `absorbs: () => false` are
  gone.
- `holds`, `assignable.ts`, `functionFits`, `sendFits` and `unions/` are deleted.
- `UsageWalk` and `partPairs` read the per-form table.
- The `as-is.ts` split (set question first, then layout) is a clean answer to design open point 3.
- P59's component grouping keeps `unionOf` near linear, with a test.
- Typecheck, dependency-cruiser and knip are clean. Biome fails only on the untracked
  `test/perf-scratch.test.ts` (C2).

## QUALITY — must fix

1. **DRY, No double standards — design 4.3 isn't done, and one name now means two things.**
   - **Joins.** `fitting/join.ts` still has the eight units design 4.3 folds into one
     `joinOf(types, fitting)`: `commonType`, `orWidened`, `presentPart`, `optionalOver`,
     `joinWidened`, `withinOptional`, `presentJoin`, `firstHolder` and `optionalJoin`.
   - **Agreement.** `rules/agreement.ts` keeps `rebuiltAgreement`, `wholeWidened`, `insideWidened`
     and `deeplyWidened`.
   - **Other leftovers.** `inference/fillings.ts` keeps `joinedLower`. `parts/widening.ts` still
     exports two widenings (`widened`, `plainFunctionsWidened`), and agreement imports both.
   - **How the rows were fixed instead.** B125 got a `wrapping` tie-break inside `firstHolder`. B132
     got a new helper `beside` in `access/optionals.ts` that calls `commonType`. Both are patches on
     the units the design deletes.
   - **The worse part: two `presentPart`s.**
     - `join.presentPart(type)` reads the form: `optionalInner(type) ?? type`.
     - `algebra.presentPart(type, rules)` reads the set: `type - None`.
     - Example: for a recursive `Json`, which holds `none` (§4.6: `Json?` is `Json`),
       `join.presentPart(Json)` returns `Json`, meaning "never none". `mayBeNone(Json)` says yes.
       Which question a caller gets depends on which file it imports from.
     - **Cost if unfixed:** every later join fix lands in one of nine places, and the next caller
       picks a `presentPart` by accident.
   - **Fix:** one `joinOf` as design 4.3 writes it, and one `widened`. Delete `join.presentPart`.
     Callers that mean the written form say `optionalInner`, and those that mean the set call the
     algebra.

2. **Contain complexity, one mechanism per problem — cycle handling is now spread across the seam,
   in three ad-hoc guards beside the entries tables' own stand-in.**
   - **What the entries module allows.** Its banner sanctions a `running()` probe for a table "that
     can answer such a reach itself", by other means: `met`'s fresh search is one.
   - **Variance.** `program-type-rules.ts:148` uses that probe to return a constant, all-`invariant`.
     A constant is the job of `cyclic.standIn` (`entries/entry.ts` `answerOf`), and the probe gives up
     what the stand-in brings:
     - `running()` records no read, so the reader never joins the strongly connected component;
     - so it isn't known as a cycle member, it can be taken over, and its answer depends on which
       entry was entered first. The banner's "every member sees every other as its stand-in
       whichever was entered first" no longer holds.
   - **`metInstantiation`.** `:282–300` adds a second, mutable guard inside that escape, the
     `searchingAfresh` set, which answers `{ kind: 'none' }` on re-entry.
     - That `none` flows into whichever outer answer is being cached (the algebra's `meets` table,
       through `mayHold`).
   - **Emptiness.** `emptiness.ts` `traitsDecide` drops a parameter's constraints so that merging
     `T | None` while `T`'s constraints resolve never asks them. That is a third sidestep of the same
     cycle.
   - **Example:** a union holding `any(Tr<S<T>>)`, built while `S`'s variance is being derived,
     merges under "invariant". The same union built after derivation merges under the real variance.
     Two checking orders, two normal forms, two keys.
   - **Cost if unfixed:** answers that depend on checking order, which incremental checking turns
     into "works cold, wrong after an edit".
   - **Fix:**
     - Declare `cyclic: { standIn: … invariant }` on the variance table, and drop the probe. Then
       readers are cycle members, and the answer doesn't depend on order.
     - For `met`, keep the sanctioned fresh search, but replace the set with a stand-in, or make the
       fresh search's result explicitly uncacheable.
     - Pin it with a shuffled-order test, as phase 5 does for properties.

3. **The docs/reuse one-way rule "recognize well-known types by binder entity, never by declaration
   name string", plus DRY and Stable dependencies — Rule 14.6 is recognized by name in the
   representation layer, and encoded twice.**
   - **By name, in rank 1.** `type/form-variance.ts:150` `isFuture` compares
     `entity.declaration.name.text` with `wellKnown.future.name`. To do that, rank 1 now imports
     `compiler/program/program.ts`.
   - **Encoded twice.** `fitting/as-is.ts:75` `neverFutureInto` recognizes the same rule again,
     through `awaitedOf`, by entity.
   - **Read two ways.** Declaration variance is now read two ways:
     - the algebra and widening read `argumentVariances`, which carries `futureValue`;
     - `fit/parts.ts` `argumentsFit` reads the raw `varianceOf`.
   - **Root cause:** `Future` is a declaration, not a structural form, so its addition belongs in the
     per-declaration answer. The seam's `varianceOf` for `Future`'s entity is the place, and the
     program already knows that entity (`wellKnownType`).
   - **Benefit of moving it:** `argumentVariances` and the `futureValue` form kind go away. Today
     that kind means "same, plus one declaration's exception", which breaks "one representation per
     meaning".
   - **Cost if unfixed:** representation hard-codes a std declaration, and the next change to
     Rule 14.6 has three places to edit.

4. **Normalize at construction (AGENTS) — `substituteAny` bypasses `anyOf`.**
   - **Where:** `parts/substitution.ts:102` rebuilds an `any` type with `asWritten(mapParts(…))`,
     so it skips dropping implied constraints.
   - **Example:** with `Sub<X>` implying `Super<X>` (a supertrait), the type `any(Sub<T> & Super<Int>)` at `T = Int`
     gives `any(Sub<Int> & Super<Int>)`. `anyOf` would build `any(Sub<Int>)`. The two are
     equivalent, yet have two keys, so `sameNormalForm`, caches and `agreed` bindings (which require
     one normal form) disagree.
   - **Fix:** `substituteAny` ends in `anyOf(…)`, as unions, meets and differences end in theirs.

5. **One representation per meaning (AGENTS "no punning") — phase scope not done: the error type
   still has meanings 9 and 11.**
   - **Meaning 9:** `openWhileUnsolved` (`program-type-rules.ts:198`) still reads a rule's
     `errorType` as "its inputs hold open variables".
   - **Meaning 11:** `struct-keys.ts` `memberUnionOf` still returns `errorType` for "names one type,
     bounds nothing".
   - **Gap:** `phases.md` 4a assigns both, and nothing in the diff touches them.
   - **Fix:** do them, or move them explicitly to phase 7 in `plan.md`.

6. **Normalize at construction — the trusted constructor design 4.4 deleted came back under a new
   name.**
   - **What:** `identity/identity.ts` `coreUnionOf` builds a union by the core alone, with no merge
     by inclusion, and it is exported. That makes it `unionOfNormalized`'s contract ("members already
     merged") with no name saying so.
   - **Callers outside the algebra:** `inference/equal.ts:137`, `parts/type-parts.ts:89`
     (`unaliased`) and `optionalInner`. Each passes a subset of an already merged union, so each is
     correct today.
   - **What it invites:** `coreUnionOf([Box<"s">, Box<String>])` keeps both members, giving a key
     that `unionOf` never produces.
   - **Fix:**
     - Keep it for closing a recursive graph and for the algebra.
     - `equal.ts` has `equating.fitting`, so it can call `unionOf`.
     - For "remove members from a merged union", give the operation one named home, which design 4.4
       maps to `differenceOf`.

## QUALITY — filed as debt

1. Three "holds one value" predicates of different extent:
   - `algebra/descriptors.ts` `isOneValue`;
   - `type/primitives.ts` `hasOneValue`;
   - a local `isOneValue` in `access/names.ts`.

   The algebra's is representation, so its home is `type/primitives.ts` (the R4-3 pattern). → Q94
2. Function positions are walked by hand:
   - `usage-walk.ts` and `part-pairs.ts` each compute `result = parameters.length + (pack ? 1 : 0)`;
   - `fit/parts.ts` `functionFitsByParts` encodes direction by argument order beside
     `childVariances`.

   One positions helper in `form-variance.ts` would do. → Q95
3. `entersAny` (`fitting/fit/index.ts`) re-walks trait-objects' `meetsEach`: each member, each
   constraint, `constraintOn`, then `metInstantiation`. Only the predicate on the result differs.
   → Q96
4. An `any`'s traits are sorted at construction, so `any(Sized & Shows)` prints as
   `any(Shows & Sized)`, while a union keeps its written order and only its key is sorted. That is
   two rules for "a set inside a type". The banner of `test/computed/spelled-keys.test.ts` still
   lists the row this phase removed. → Q97
5. Q93 is not finished. Three inline collapses remain:
   - `algebra/index.ts:272` (`!== 'yes'`);
   - `fitting/join.ts:66` (`=== 'no'`);
   - `lowering/flow/operations.ts:137` (`!== 'no'`).

   The last two count "not yet" as yes, which has no named function, so Rule 2's search can't find
   them. (Already filed as Q93.)

## CORRECTNESS

1. **B126 is only partly fixed** (found by reading the code, not run).
   - `inference/equal.ts` `pairedByHead` pairs by head only when heads are unique in both unions.
     Members that share a head (two tuples, or two instances of one declaration) still pair by
     position.
   - Example:

     ```
     take<A, B>(s: Shared<(A, Int) | (String, B)>)
     ```

     This accepts `Shared<(Int, Int) | (String, Bool)>` and refuses the same type written
     `Shared<(String, Bool) | (Int, Int)>`.
   - Design 4.1 says the pairing by position goes. Matching each open member by `trial` (probes leave
     no state), unique match wins, removes order entirely, and is no larger than the heuristic.
2. **No evidence for the performance criterion.**
   - "At most 10% slower on the golden corpus, and no `budgetAnswer`" has only the untracked
     `test/perf-scratch.test.ts` behind it.
   - That file also fails Biome (`useExpect`, `noConsole`, format), so `npm run verify` is red while
     it sits in the worktree.
   - Report the numbers (main against branch, same machine), and delete the scratch file before
     committing.
3. The equivalent-tuples row (`(Int, String | Bool)` where `(Int, String) | (Int, Bool)` is
   expected) has no test. `test/unions/relations.test.ts` pins every other 4a row.
4. **Question, maybe load-bearing:** widening dropped the design's `origin`.
   - Design 4.3 has invariant parts widen for a value just built from literals. The code and the new
     §7.1 widen covariant positions only.
   - So `let s = Slot { v: sendableFn }` now stays `Slot<sendable fn()>`, and a later
     `s = Slot { v: plainFn }` is refused.
   - If that is intended, it is a simplification worth keeping. Say so in the design.

## Process

- All 9 commits use `wip:`/`wip(…)` subjects, and several mix structure with behaviour (B.5). Rewrite
  them as Angular one-liners before the merge.

## Root cause

- Findings 1, 3 and 6, and Q94, share one pattern. Where the design's single answer collided with a
  layout need (form against set), the code added a reader beside the design's unit instead of naming
  the split. That gives `optionalInner`, `unwrapped`, `join.presentPart` and `algebra.presentPart`;
  `neverFutureInto` beside `futureValue`; `coreUnionOf` beside `unionOf`; and `isOneValue` beside
  `hasOneValue`.
- The distinction itself is right: layout reads the form, verdicts read the set. It needs to be a
  rule with one name per side, as design 2.2 did for identity against equivalence, not a habit.
- Finding 2 is the same reflex applied to cycles: a local guard where the cause surfaced, instead of
  the one stand-in mechanism the entries tables provide.

## ARCHITECTURE DOC

Needs updates:
- the `fitting/` line: there is still no single `joinOf`, and the line should say so once finding 1
  lands;
- `type/` now imports `program/` (finding 3 removes that);
- `fitting/unwrapped.ts` joined the checker surface.

## Round 2

```
REVIEW: phase 4a, round 2 (diff 48bc03d4..a2d33f34, branch worktree-ta-p4a2)
VERDICT: changes required
```

Again, this is a second witness, not an instruction. Check each finding yourself.

The structure is now right. Two bounded correctness items block the merge, and both were measured.

### Round-1 findings

| # | Status |
| --- | --- |
| 1. Joins | **Resolved.** There is one `joinOf` (join.ts, six units) and one `widened(type, origin)`. Agreement, fillings, `??` and settling all call them, and `join.presentPart` is gone. `unwrapped.ts`' banner names the split between form and set, which addresses round 1's root cause. |
| 2. Cycles | **Partly resolved.** The met search now uses its table's stand-in. The variance probe is deferred to Q98, for a sound reason: a stand-in sticks once a cycle is found, so `Feed` would derive invariant. Q98 also has a better fix: remove the reach. `emptiness.ts` `traitsDecide` is unchanged, and its comment says it exists to avoid the same reach, so I appended it to Q98. |
| 3. Future recognized by name | **Resolved.** Future is now recognized by entity, through the `awaitedOf` seam, and rank 1 no longer imports `program/`. `neverFutureInto` reads `futureValue` from the table, and `fit/parts.ts` reads `argumentVariances`. Keeping `futureValue` as a form kind is fine now that one unit encodes it. |
| 4. `substituteAny` | **Resolved.** It ends in `anyOf`. |
| 5. Error-type meanings 9 and 11 | **Resolved.** Moved to phase 7 on main (phases.md §7). |
| 6. `coreUnionOf` | **Accepted.** `equal.ts` calls `unionOf`, and the banner now states the contract: the members of an already merged union, respelled or read apart. The remaining callers are safe under that contract. |
| C1. B126 | **Not fixed.** See correctness item 2 below. |
| C2. Performance evidence | **Resolved.** QA measured the corpus at −3.1% against main, with no `budgetAnswer`. The scratch file is gone. |
| C3. Equivalent tuples | **Resolved.** Moved to phase 6 on main. |
| C4. Widening origin | **Resolved.** Origins are back (`kept`, `joined`, `built`, `expected`). A built invariant part that no fit can take is filed as B147. |
| Process | **Resolved.** The commits are Angular one-liners. |
| Q93 | **Closed.** `isYes` and `isNo` exist, and no inline collapse remains. |

### QUALITY — must fix

None.

### QUALITY — filed as debt

1. **Contracts carry semantics, never premature layout (AGENTS).**
   - `wiring/body/facts/instantiated-fits.ts` `substitutedFit` patches the `Fit` a generic body recorded, after substitution.
   - Main already had one patch case (a union collapsing). 4a adds a second, `widerHolder`, for a member that Rule 4 merges into a wider one.
   - Each later normalization in the algebra that reshapes a union at instantiation will add another branch.
   - Fix: derive the instantiated fit by fitting the substituted types again. That needs the record to keep the value's type, and it removes both cases. → Q99
   - **Question (not run):** the patch applies only when the substituted conversion is `none`. A member that went in by another conversion and then merges into a wider holder keeps its old target. Check whether that case can happen.

### Nits (cheap to fix now; not filed)

1. **No double standards.** `fitting/part-pairs.ts:119` `collectionPairs` reads the raw `typeRules.varianceOf` and compares it with `'covariant'`. Every other reader of nominal arguments goes through `argumentVariances`. This brings back round-1 finding 3's "read two ways" in a new place.
2. **Simplicity.** In `access/optionals.ts`, `beside` and the `fitOf(right, inner)` check before it restate the join's own preference, where a given type holding the others wins.
   - `a ?? b` could be `joinOf([inner, right]) ?? inner`, with `whole` coming out as the optional join.
   - Check the spelling (`whole` against `optionalOf(inner)`) before collapsing it.
3. **DRY.** "Made optional when some may be `none`" is written twice: `join.ts` `optionalJoin` and `agreement.ts` `firstPresent`.
4. **Tracker.** The "next ids" line said Q98 and B144 while Q98 and B147 already existed. After filing Q99 I set it to Q100 and B148.

### CORRECTNESS

1. **The join's cost is cubic in a collection literal's items** (measured).
   - **Why:** `leastWrappedHolder` tests every candidate against every type, which is O(n²) fits per join. `decidedSoFar` takes the join again for each item (`literals.ts:84–85`, `:193`, `branches.ts:55`). So a literal of n items costs O(n³).
   - **Measured** on `const xs = [0, 1, …, n-1]`, same machine, base `48bc03d4` against HEAD:

     | n | Base | HEAD |
     | --- | --- | --- |
     | 100 | 9 ms | 182 ms |
     | 200 | 30 ms | 1,332 ms |
     | 400 | 103 ms | 10,862 ms |

     Each doubling of n multiplies HEAD's time by about 8. The corpus has no long literal, so the corpus bound did not catch this.
   - **Fix:** take each normal form as a candidate once. The n literals' widenings are all `Int`, so they make one candidate. The core's member normalization already dedups by key: reuse it rather than adding a helper. That brings the curve back to main's.
2. **B126 still pairs by position** (measured; QA's round 2 found the same).
   - **Why:** when a member has two partners, `pairedByShape` falls back to `given[index]`, which can hand out a member that a unique match already took.
   - **Example:** for `take<A, B>(s: Shared<A | Box<B>>)`, `Shared<Int | Box<Bool>>` passes while `Shared<Box<Bool> | Int>` gives 5001. The same happens with `Shared<Box<A> | Box<Array<B>>>` given `Box<String> | Box<Array<Int>>` written in either order.
   - **Fix:** pair by elimination.
     - Take the unique matches.
     - Remove their partners from the other members' lists, and repeat.
     - Only what is left pairs in order, and only with given members nothing took.

### Verification

- At `a2d33f34`, typecheck, Biome, dependency-cruiser and knip are clean.
- Suite: QA's `test:full` run had 18,469 passing and 2 failing, both QA's new tests, B126 among them.

### Root cause

Round 1's pattern is gone: there is one join and one widening, and `unwrapped.ts` names the split between form and set. What is left is local:
- "Taken over all types at once" was implemented as all-pairs over the inputs instead of over distinct types.
- Pairing by shape kept the old positional fallback instead of finishing the elimination.

Neither needs a new mechanism. Both fixes shrink code.

### ARCHITECTURE DOC

Still accurate:
- the `fitting/` line now says "the one join";
- `type/` no longer imports `program/`;
- `answers.ts` is on the checker surface in both the doc and dependency-cruiser.

## Round 3

```
REVIEW: phase 4a, round 3 (diff a2d33f34..7bbe9308; whole phase 48bc03d4..7bbe9308)
VERDICT: approve with debt
```

As before, this is a second witness. Check each item yourself.

### Round-2 items

| Item | Status |
| --- | --- |
| C1. Join cost | **Resolved** (measured). `distinctForms` reuses `distinctItems` with `sameNormalForm` and `typeKey`, so no new helper. On `const xs = [0, …, n-1]`, 400 items take 70 ms, below base's 103 ms (round 2: 10,862 ms), and 800 take 242 ms. |
| C2. B126 | **Resolved** (measured). `onlyPairing` keeps only the unique perfect matching. Both of round 2's programs now pass in either order. |
| Nit 1. part-pairs reads raw variance | **Resolved.** It reads `argumentVariances`. |
| Nit 2. `beside` | Not taken. It is optional. |
| Nit 3. Optional-when-none written twice | **Resolved.** One home, `besideNone`. |

Typecheck, Biome, dependency-cruiser and knip are clean at `7bbe9308`. `test/unions` and the inference and fitting tests pass: 19 files, 263 tests.

### QUALITY — must fix

None.

### QUALITY — filed as debt

None new. Q94–Q99 stand.

### CORRECTNESS

1. **When two pairings fit, the error is the wrong one** (measured). Filed as debt, → B148.
   - **Example:** for `fn first<A, B>(s: Shared<Box<A> | Box<B>>) -> Array<A>`, the call `first(s)` with `Shared<Box<Int> | Box<String>>` now gives 5001, "Expected …, found …", although the argument has exactly the declared shape.
   - **What it should be:** §8.1 says a parameter left with nothing "is a compile error that asks for the type arguments" (5100). `equal.ts`' own banner says "the type arguments are written". Writing `first<Int, String>(s)` works.
   - **Before this phase,** main paired by position and accepted the call, so the program changes from compiling to a misleading error.
   - **Suggested fix (No double standards):** treat it as §8.1 already treats an `any` that several instantiations relate to. It "gives nothing, and whether the value meets [the type] its type arguments settle to is judged once they are known". With several pairings, `equalUnion` would bind nothing instead of answering "no match", so 5100 follows on its own. Check that this doesn't loosen a fit judged before the arguments are known.
   - **Spec gap:** §8.1 states the rule for one union member holding variables, but not for several. Add a sentence for the unique-pairing rule beside the `any` one.

### Root cause

Nothing deeper is left. Both round-2 fixes went the simple way: reuse an existing helper, and replace a heuristic with an exact rule. Each shrank or held the code size.

### ARCHITECTURE DOC

Still accurate.

## Round 4

```
REVIEW: phase 4a, round 4 (diff 7bbe9308..32b93f30; whole phase 48bc03d4..32b93f30)
VERDICT: approve with debt
```

As before, this is a second witness. Check each item yourself.

### What changed

Commit `5fa51a80` answers the question I left under Q99 in round 2, which QA's round 3 confirmed as a failure:
- **The bug:** a member that entered by a conversion other than `none`, and that an instantiation then merges into a wider member, kept its old target.
- **The fix:** `Fit` gains an optional `mergedInto`. Lowering converts into it part by part, between the conversion and putting the value into the union.
- **Readers:** `reshapes`, `isExact` and `appliedFit` read the new field. No other reader of `.conversion` sees instantiated fits. The other one in lowering, `conversionEntry`, fits concrete types afresh.
- **Test:** the new one covers tupling, shape and parts.

At `32b93f30`, typecheck, Biome, dependency-cruiser and knip are clean. `test/unions`, lowering's `functions/` and the checker's `wiring/` pass: 15 files, 427 tests.

### QUALITY — must fix

None.

### QUALITY — filed as debt

1. **Contracts carry semantics, never premature layout; one representation per meaning (AGENTS). Updated Q99.**
   - **The patch now reaches the contract.** Q99's patch after substitution used to rewrite a fit with the fields `Fit` already had. Now `Fit`, which lowering reads, carries a slot that only an instantiation fills.
   - **Two encodings of one meaning.** "Convert part by part into T" can be written as `conversion: { kind: 'parts' }` or as `mergedInto`, and a fit may now chain both.
   - **It will grow.** The next reshape at instantiation needs another slot or another reader.
   - **The evidence that refitting works is already in lowering.** `fits/index.ts` `fitBetween` calls `checker.fitOf(from, to)` on concrete types for conversion entries. Fitting the instantiated value into the substituted union would delete `widerHolder`, `mergedInto` and the collapse branches together.
   - **Caveat, and why this stays debt:** a generic body is checked once (§8.1), so where a value could enter several members, the member the generic check chose is the semantics. A refit has to keep that choice: it can choose afresh only how the value is converted into that member. That is a design decision, not a one-line change.
   - The fix as written is correct, small and tested, so it doesn't block.

### CORRECTNESS

Nothing new. B148, where two pairings of a union's members give 5001 instead of 5100, stays open as debt.

### ARCHITECTURE DOC

Still accurate.

## Round 5

```
REVIEW: phase 4a, round 5 (diff f940380d..2f96ade5, after 4a merged into type-algebra)
VERDICT: approve
```

As before, this is a second witness. Check each item yourself.

### What changed

`efa48b22` closes Q95:
- **One positions reader.** `form-variance.ts` `formPositions` gives each position's type, role and variance.
- **No hand-computed result index.** `usage-walk.ts` and `part-pairs.ts` find a function's result by `role === 'result'`.
- **Direction from the table.** `fit/parts.ts` `functionFitsByParts` takes each parameter's direction from `parameterVariance` and `roleVariance`, not from argument order. Tuples and shapes go through `positionsFit` too.
- **Behaviour kept:**
  - Shape fields still pair by index, as the old `paired` did.
  - `argumentsFitAs` keeps the arity check that `sameItems` made.
  - A function result's future now relates its kind "as the future's declaration relates it" rather than by a hard-coded `invariant`. That is the same today, since `Future<T, K in Persistence>` is an extern with no marker, so both arguments are invariant. Now the table decides.

`0d537306` corrects the design and documentation:
- the design records the widening origins, the `let` simplification and `Fit.mergedInto`;
- `VariableBinding.join` stays, with a reason I checked: its caller is `inference/system.ts:325`, so it doesn't count against the "no deleted unit remains" criterion;
- the architecture doc names `mergedInto` and Q99;
- the reuse index lists the four accessors.

At `0d537306`, typecheck, Biome, dependency-cruiser and knip are clean. `test/unions`, `checker/types/**` and lowering's `functions/` pass: 49 files, 605 tests.

### QUALITY — must fix

None.

### QUALITY — filed as debt

None new. Q94, Q96–Q99 and B147–B148 stand.

### Nits (cheap; not filed)

1. **One reader per table.** In `part-pairs.ts`, the shape branch pairs fields by index inline, with a hard-coded `roleVariance('item')`. `formPositions(to)` with `directed` would do the same through the reader the banner names.
2. **The banner is incomplete.** `form-variance.ts`' banner lists `formPositions`, `childVariances` and `parameterVariance`, but `roleVariance` is exported and used as well.
3. **DRY.** The choice between `reference` and `parameter` is written twice, in `ownRoles` and in `parameterVariance`. One `parameterRole(byReference)` would serve both.

### CORRECTNESS

Nothing new.

### ARCHITECTURE DOC

Accurate, updated in this range.

### Addendum: `2f96ade5`

`2f96ade5` (0d537306..2f96ade5) resolves all three nits, with no behaviour change:
- **Nit 1:** the shape branch now iterates `formPositions(to)` and reads `fields[index]`. That gives the same pairs as before, over the shorter of the two lists.
- **Nit 2:** the banner names `roleVariance`.
- **Nit 3:** one `parameterRole` serves both `ownRoles` and `parameterVariance`.

At `2f96ade5`, typecheck, Biome, dependency-cruiser and knip are clean. `test/unions`, fitting, variance and lowering's `functions/` pass: 16 files, 221 tests. The verdict stands: approve.
