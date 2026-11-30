---
description: phase review of flaky-debt P3 (a)+(b), completion R1–R7 — read before fixing its findings or merging P3
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky-debt, completion, review]
---

# P3 (a)+(b) review: completion R1–R7

REVIEW: phase (a)+(b), diff `c24f52b14..3514652f9` (range-diff matches the original `670041387..e53a87541`)
VERDICT: changes required (two small product defects in R1's new `for` offer, one stale name)

This is a second opinion, not a ruling. Check each point yourself and decide.

Overall the work is well-cut. R3 (`callOfCallee`), R4 (`stops`), and R5's shared `insideReportedError`
reuse what already existed. The listed/joined fact split is a real cleanup and not a special case.
Failures now print the site, not a seed. The flaws are in R1's new `for` gate. I checked them in a
scratch worktree at `e53a87541`.

## QUALITY — must fix

1. **Step back / Readability: the `for` gate uses the wrong question** at
   `places/literal-field.ts` `literalItems`: `comprehends && fields.length > 0 && invoked`.
   `MapLiteral` has already returned earlier in `offerLiteralFields`, so the literal here is already
   a struct literal. That leaves `fields.length > 0` asking "are the fields known?" instead of "is
   this a struct?". Probed:
   - `struct{‸}` and `struct{id, ‸}` with no expected type offer **nothing**. That is the spec's own
     form (§5.2, §10.5, cheat sheet: `struct{id, for k, v in ...rest: …}`).
   - Fix: drop the `fields.length > 0` from the `for` gate. The leading `...` has the same gate,
     and `struct{...q}` is valid too (pre-existing, same one-token fix).
   - Cost if unfixed: R1 ships without the most common place a comprehension is written.

2. **Correctness of the same gate: `for` is offered after a comprehension.**
   `Pair{for k, v in ...q: [k]: v, ‸}` offers `first, second, for`. `endsItems` checks only position.
   Nothing may follow a comprehension (§10.5, `structComprehensionLast`).
   - Fix: count a `StructComprehension` among the other items the way the `Spread` check does
     (`items.some(each => each !== item && (Spread || StructComprehension))`). This is one predicate,
     not a new branch.
   - Offering fields there is pre-existing. One "an item may still follow" test would cover both.

3. **E (rename when semantics change): `Joins` no longer means joins.** In
   `wiring/body/facts/joined-body.ts`, `Joins = JoinedReads & ListedReads`. `joinedOf(…, reads: Joins)`
   then splits it back into `joins` and `lists`.
   - Fix: rename the type to say "how tools read each fact" (e.g. `ToolReads`), and the parameter
     with it.
   - Cost: the next fact added reads "joins" and gets a `joined` entry when it needed `listed`.

4. **No double standards / DRY: there are two shapes for a literal's item-starting words.** `for` now
   comes from `grammar-words.ts` through `wordCandidates`. The `...` beside it is still a hand-made
   `{ name: '...', subject: { kind: 'keyword' } }`, and the parser's `spreadOpener` lives in
   `parser/grammar/parts/spreads.ts`.
   - Research R1 asked for both words to come from one list. Move `spreadOpener` beside
     `structComprehensionOpener` and build both candidates the same way.
   - Small, and right next to code this diff already touched.

## QUALITY — filed as debt

1. Completion decides "the access target is a type" two ways: syntax first (`qualifiedPath`), then
   the checker (`writtenTypeOf`). `writtenTypeOf` is joined across passes, while value receivers are
   now listed per pass and intersected. → **B220**
2. `name?.span.start ?? offset` is spelled in about 10 completion modules (this diff adds 2). It
   should be one derived `Cursor` member. → **B221**

## CORRECTNESS

1. Question, not a defect: `Pair{first: 1, second: 2, ‸}` offers only `for`. A comprehension there
   can only give fields twice (§10.5: a compile error) unless it loops over an empty struct. For a
   named struct with every field given, should `for` be left out? `@json.JsonName{"n", ‸}` → `['for']`
   in `annotation.test.ts` pins the same case.
2. Nit: in `grammar/index.test.ts` `takes`, `misplacedIn(text)` re-parses the unchanged site text
   once for every word tried. Compute it once per site; this is a `slowTestTimeout` test.
3. Nit: the B169 example row (`generics/invalid-local-uses.ista`, `xs.push`) passes because the site
   is skipped as inside a reported error. That pins the oracle's rule, which is right for B169. A
   name saying so would stop a reader from taking it for a product check.
4. Nit: comment wrap. `member.test.ts` `unresolvedOffers` TSDoc has a line well past the width, and
   the `places/member.ts` banner was re-wrapped unevenly ("…or before / braces").

Acceptance: I did not re-run the whole-site sweeps (that is QA's job). The untracked
`zz-sweep-*.test.ts` in the worktree suggest they were run. Put the counts in the implementer's
report, and delete those files before committing.

## Root cause

The four must-fix items share one cause. R1 bolted a second item-starting word onto
`literalItems`, whose "where may this item stand" rules were already spread out as separate
booleans and proxies: `startsItems`, `fields.length > 0`, a hand-made spread, and now `comprehends`.
The rule itself is simple: the spec's item order is *spread first, fields, comprehension last, a map
has neither*. Write that order once, as "what may still stand at this item, given the items around
it". Then `...`, `for` and the fields all fall out of it, and both gate defects above disappear
without new cases. The `Joins` naming is the same habit on the checker side: the meaning was widened
but the name was not.

## ARCHITECTURE DOC

Still accurate. `docs/reuse/` was updated for `typesOf`/`listed`. Tracker: the B64 row still gives the
pre-fix counts (39 docs/110 names). R2, R3, R6 and R7 are now fixed, so restate it as what phase (c)
still owes: the sliced sweep and the speed.
