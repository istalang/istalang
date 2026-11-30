---
description: phase review of flaky-debt P5a (checker totality: B204, B197, B35, B193) — read before fixing P5a or merging it with P1
owner: reviewer
status: done
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky, checker, review]
---

# P5a phase review

```
REVIEW: phase P5a (670041387..0d9ead7c4)
VERDICT: changes required
```

This is a second opinion, not an instruction. Check each finding yourself and decide.

Ran: `check-totality.test.ts` and `summary.test.ts`, 13/13 green. The 20 000-run acceptance is QA's.

## QUALITY — must fix

1. **Plan contract and no double standards.** `Computation.#fitted` adds a second "already explained → `unknown`"
   branch (`if (body.misfitAt(node)) return unknown`, `rules/computation/index.ts:125`). The plan's
   contract says: "P5a's misfit step feeds that branch, never a second one". P1's branch
   (`worktree-flaky-p1`) is `typeOf(node)?.kind === 'error' → unknown` in `#own`. After both merge, the
   rule "a mistake already reported is silent" lives in `#own` and also in `#fitted`, as two
   predicates. **Fix:** one guard at the top of `of`, `explained(node)` = error type or misfit at
   the site. That also skips computing `#own` for a value that is thrown away anyway. Settle with P1
   which partition owns the line.
   *Cost if unfixed:* the third kind of "already reported" (for example P5b's cycles) adds a third branch.

2. **One representation per meaning (AGENTS), half applied.** The pun WS4 was meant to remove still
   exists, and a misfit now has three representations:
   - `reportedFit` and `fitWritten` return `undefined` for a misfit;
   - the record stores `'misfit'`;
   - the facts surface keeps `fitsAt → []`, which still means both "keeps its layout" and "did not
     fit", plus a side query `misfitAt`.

   Every `fitsAt` reader must remember to ask `misfitAt` as well (Local reasoning). Only computation's
   `#fitted` does. `flow-builder.ts:126`, `flow/build/expressions/control.ts:271` and
   `computation/index.ts:282` (`isExactItems`) still read a misfit as exact. The assignment path
   (`writtenFits`) drops the misfit and records nothing, unlike `fit`, which records it.
   **Fix, simplest form:** export `RecordedFit = FitStep | 'misfit'` from `surface/body/checked-fit.ts`.
   `reportedFit` returns it, `fit` stores it as returned (no `?? 'misfit'`), and one fact returns it,
   so consumers dispatch and the compiler makes each one decide. That deletes `misfitAt` and the
   `undefined` meaning. If keeping `fitsAt` as is really is the intended trade-off, then at least
   `fitsAt`'s TSDoc ("none where it keeps its layout") is now false and must say so.
   *Cost if unfixed:* the next crash of the B35 kind is in flow or in a spread, and nothing guides
   whoever fixes it.

3. **DRY.** `sameBy` (`summaries/summary.ts:181–185`) re-implements `sameItems` from
   `foundation/structures/equality.ts`, and drops its `first === second` fast path. Use
   `sameBy = (key) => sameItems((a, b) => key(a) === key(b))`, or `sameItems(sameInput)` for inputs,
   which is how `lifetimes.ts:96` already compares them. Today one comparison is written two ways.

4. **AGENTS: every file opens with a banner.** `summary.test.ts` has none.

5. **The test does not reach the code it guards.** The `summary.test.ts` property only generates
   untyped inputs (`parameter`, `capture`, `cell`, `self`, `watched`). The new code is in the typed
   inputs (`global`, `invocation` and `path` in `exactInputKey`) and in `always`, `conversions` and
   `gives`. B197's oscillation was in `leaks` holding a `global`. Add those kinds to the arbitrary.
   The research also asked for permutations: `fc.shuffledSubarray` or a shuffle beats `reverse()`.

## QUALITY — file as debt

Not written to `tracker.md`: parallel partitions would collide on B-numbers. The tech-lead should file these.

1. **DRY.** The identity of a summary item now has two homes at different precision.
   `effectKey`, `relationKey` and `requirementKey` in `summary.ts` use `exactInputKey`. The analysis
   builds its own coarser keys with `inputKey`: effects and relations in `analysis/summarize.ts:116`
   and `:196`, requirements in `analysis/body.ts:313`. Now that `summaryOf` canonicalizes, those
   pre-dedupe maps can probably go (push to arrays, let `summaryOf` dedupe). That is less code and
   one home.
2. **Contain complexity.** B197 regresses as a synchronous hang. Vitest's timeout cannot interrupt
   a synchronous loop, so the B197 row would hang the run rather than fail it. `#analyzeGroup`'s
   `for (;;)` still rests unstated on summaries being canonical (research §7). A bound on rounds
   (finite lattice) turning into `unreachable` with the group named would make a regression a
   failure. Raise this as a question; it is not a defect.
3. **Nit.** `corpusTexts` is now defined in both `check.test.ts` and `check-totality.test.ts`.
   Fold it into P4's selector contract with `modules`. B35's original text is a separate `it` beside
   the `it.each` of the other reproducers; it could be a row.

## CORRECTNESS

Nothing beyond finding 2's latent readers. The new keys keep the old equality: `sameNormalFormSpelled`
is equality of `spelledKey`. Separators can't collide: union keys are `|<…>` and literal keys are
JSON-quoted. Routing open non-nominal types through the table with an `[]` stand-in removes M3's
re-entrancy as designed.

## ARCHITECTURE DOC

Needs updates:
- `architecture.md`, check row, `CheckedBody` facts: add the misfit fact, in whatever shape finding 2 settles on.
- `docs/reuse/types-and-fitting.md:73` (`fitsAt`): say how a misfit reads.

## Root cause

WS4 was carried out as "add a query" instead of "change the type". The record got its own variant,
but the published surface (`fitsAt`) kept the punned shape. So the fix moved the burden of telling
the two cases apart onto every reader, instead of letting the type checker force it.

The same instinct, a local patch beside a contract rather than through it, produced finding 1: a
guard placed where the crash was, not in the one branch the plan reserved.

Out of scope, for awareness only: `root-goals.ts:125` still has the `running → search afresh`
pattern that M3 named as the defect for proposals.

## Re-check of the amended HEAD (46a17396e)

```
VERDICT: approve with debt
```

This is a second opinion; check it yourself. Ran `check-totality.test.ts` and `summary.test.ts`: 13/13 green.

| # | Status |
| --- | --- |
| 1 | **Addressed for this phase.** The misfit guard now sits at the top of `Computation.of`, the single place to put it. P1's error-type guard is still in `#own`. **At merge:** fold it into the same `of` guard so one branch covers both cases, as the plan contract requires. This is a merge-review item. |
| 2 | **Partly.** A misfit now has one representation, `RecordedFit = FitStep \| 'misfit'` (`checked-fit.ts`), from `reportedFit` through `fitWritten` into the records. `fitsAt` keeps the pun, now stated in its TSDoc and in both docs. That is the fallback I accepted. Remaining debt is below. |
| 3 | **Fixed.** `sameBy` is built on `sameItems`. |
| 4 | **Fixed.** The test file has a banner. |
| 5 | **Fixed, with a nit.** The property now generates invocation and path inputs, `always` and `gives`, and shuffles with repeats. It still never generates `conversions` or `global` inputs. A `global` takes the same `exactInputKey` branch as an invocation, so the gap is small. |
| Architecture doc | **Updated:** `architecture.md` and `types-and-fitting.md` now cover the misfit. |

**Debt for the tech-lead to file:**
- `fitsAt` still returns `[]` for a misfit, and three readers take that as "exact": the flow builder `converted`, `flow/build/expressions/control.ts:271`, and computation's `isExactItems` at line 282 of `computation/index.ts`. There is no crash today. Next step: one fact returning `RecordedFit`, so every reader has to handle the misfit case.
- The earlier debt items 1–3 stand: the analysis keeps coarse keys beside `summary.ts`'s; a B197 regression would hang the run rather than fail it; `corpusTexts` is defined twice.

## Re-check of the debt follow-ups (16abd5577..27c9d92fc)

```
VERDICT: approve with debt, with one question to answer before merge
```

This is a second opinion; check it yourself.

| Follow-up | Status |
| --- | --- |
| (1) `fitsAt` returns `SiteFit`, `misfitAt` gone | **Resolved.** One representation, and every reader dispatches on it (flow builder, nullish, spread, `#fitted`). `#alreadyReported` is now the single "already explained" guard, covering P1's error type and the misfit, so my earlier finding 1 is closed too. |
| (2) analysis keyed by the summary identities | **Resolved, with Q1 below.** |
| (3) root goals answered by a stand-in | **Accepted.** This was the out-of-scope note in my first review. I probed a recursive alias (`type L = Array<L>` against a generic `Show` witness) and a recursive struct with `==` on `fee91e775~1` and on HEAD: the diagnostics are identical (5114, 5001). The new banner states the rule. Only the full checker suite can show it changes nothing else: `npm run verify` on `flaky-debt` after merge. |
| (4) bounded group rounds | **Resolved.** A regression now fails naming the group instead of hanging. The limit and its reason are in the constant's TSDoc. |
| (5) parser placeholder | **Resolved.** One `parseUnnamedValue` now serves both openers, and the `named === undefined` fork inside `parseBlockValue` is gone. |

**Q1 (B.5, behaviour change inside a `refactor` commit), 0fdd31888.** The analysis's maps used to key types by
identity (`facts.keyOf`, which is `typeKey`). They now key by spelling (`spelledKey`), so three things change:
- `require` merges two requirements only when their `valueType`s are spelled alike (`sameNormalFormSpelled`), where before they had to be the same type. One type written through an alias in one place and directly in another now widens to "require of any value", which is more conservative and may reject programs that were accepted.
- `holderType` is part of the requirement place key by spelling.
- `cycleKey` now includes `sources`, which the analysis's old key left out.

The summary itself is right to compare by spelling (early cutoff must notice a spelling change). Whether two
written types are the same *type* is a different question. **Ask:** was the switch to spelling in the
`valueType` merge intended? If not, compare by `typeKey` there and keep `requirementPlaceKey` for the
identity of the item only. Either way, the commit is not a pure refactor, so its type or message should say so.

**Nit.** `spread`'s `fitted !== 'misfit'` is dead after `#alreadyReported(spread)`. TypeScript needs the
narrowing, but `#fitted` handles the same impossible case with `unreachable`, so the two disagree. Use one form.

## Re-check of Q1 (215fc1166)

```
VERDICT: approve
```

- **Q1: resolved.** `require` now compares `valueType` by `typeKey` again, and its TSDoc says why (identity, not spelling).
  Keying `holderType` and the cycle `sources` by spelling is the intended identity of a summary item; I accept it.
- **Nit: clarified, not blocking.** The `#alreadyReported(spread)` guard is live, and that matches your example.
  The nit was about the later `fitted !== 'misfit'` in `isExactItems`: by that line the guard has already
  returned for a misfit, so that clause is always true. It is kept only to narrow the type, whereas `#fitted`
  narrows the same case with `unreachable`. Aligning the two is optional.

This is a second opinion; check it yourself.

## Re-check: totality on `Int?.run(3)` and `xs.push(xs)` (f4179c722, 0cf5f863a)

```
VERDICT: approve
```

- **f4179c722, occurs check.** Placed in `BoundStore.add`, the one place every bound enters, so it is checked
  on the way in rather than per caller. The banner and `#agree`'s TSDoc now say "is the parameter" instead of
  "mentions" it, which is accurate. Taking `index > 0` out of `conflictingUses` matches its new banner line.
  I probed self-referencing locals (`x = x ?? 1`, `xs = xs.concat([1])`, `t = t + 1`,
  `p = (p, 1)`, `q.push(q[0])`) on `f4179c722~1` and on HEAD: the diagnostics are identical. No valid
  program I tried newly fails.
- **0cf5f863a.** It reuses `accessOwner`, so `callee-reads` now asks for the owner the same way `member-access`,
  `named-functions` and `calls` do. That removes a reader that disagreed with the others. Good.
- **Nit, pre-existing.** `indexedNamed` (`named-types.ts:118`) repeats `isOptional ? undefined :
  namedType(target)`, the same rule as `accessOwner` but for `Index`. Widening `accessOwner` to
  `MemberAccess | Index` would leave the rule one home.

Ran `check-totality.test.ts` and `types/inference/**`: 203/203 green. This is a second opinion; check it yourself.
