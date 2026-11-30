---
description: phase review of flaky-debt P3 (a)+(b), completion R1–R7 — read before fixing its findings or merging P3
owner: reviewer
status: done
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
---
description: round-2 review of flaky-debt P3 (round-1 fixes plus phase (c), B64 as a sweep) — read before merging P3
owner: reviewer
status: done
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky-debt, completion, review]
---

# P3 round 2: fixes and phase (c)

REVIEW: phase (a)+(b) fixes and (c); new diff `3514652f9..ba7080be5`, partition `c24f52b14..ba7080be5`
VERDICT: approve with debt

This is a second opinion, not a ruling. Check each point yourself and decide.

## Round-1 findings

| # | Finding | State |
| --- | --- | --- |
| 1 | `for` gated on known fields; `struct{‸}` offered nothing | fixed: an anonymous literal gets its openers; test added |
| 2 | `for` offered after a comprehension | fixed: nothing is offered after one, in braces or indented; tests added |
| 3 | `Joins` misnamed | fixed: `ToolReads` |
| 4 | Two shapes for item openers | fixed: `spreadOpener` and `structComprehensionOpener` each sit beside their node; one `wordCandidates` path |
| Q1 | `for` offered when every field is given | resolved: nothing is offered (`left.length > 0 \|\| anonymous`) |
| debt B221 | `name?.span.start ?? offset` repeated | fixed: `writingStart(cursor)`, one home. Row correctly never committed |
| debt B220 | type target read two ways | narrowed: `writtenTypesOf` is now listed per pass, so type and value targets share one per-pass shape (`offeredByEvery`). The syntax-versus-checker split stays filed as B220 (reworded, kept) |
| nits | `misplacedIn` re-parse, B169 row name, comment wraps | all fixed |

`itemOpeners` now states the §5.2 order once: spread first, fields, comprehension last. That is the
root-cause fix asked for, not more cases added.

## Phase (c): B64 as a sweep

`completion-corpus.sweep.ts` follows the `test/slices.ts` convention. It deals by name, not by
document, so the prelude spreads across the slices, and runs each slice under `slowTestTimeout`.
`completion.test.ts` keeps only the trigger tests, and the B64 tracker row is removed. The dead
`describe.skip` and its biome-ignore are gone.

Run (2 workers, shared machine): every changed test file plus all 10 slices, **18 files,
3861 tests, 0 failures**, 544 s wall in total, slower than the 2–3 min quoted while other partitions
were running.

## QUALITY — must fix

None.

## QUALITY — filed as debt

1. B220 stays open, as reworded.

## CORRECTNESS / nits (fix if you are already in the file)

1. **DRY (tests): one oracle rule now has two homes.** The sweep's `selectedByTypes` ("a pattern
   head given type arguments selects among a union's instances, so it isn't offered") restates
   `pattern.test.ts`'s `typed` site field. Both read `patternHead(…).typeArguments.length > 0`. One
   test-kit predicate beside `insideReportedError` would serve both.
2. **Simplification:** the sweep's `isHeadedPattern` lists the same three kinds that `patternHead`
   already switches on. It exists only to narrow `SyntaxNode` to a `Pattern`. If narrowing is
   needed, a type guard next to `patternHead` in `syntax/patterns/readings.ts` keeps the kind list in
   one place.

## Root cause

Nothing new. The round-1 cause, item placement spread out as separate booleans, is gone.

## ARCHITECTURE DOC

Still accurate. `docs/reuse/syntax-and-trees.md` was updated for the opener moves, and `tsm.json`
dropped the stale `spreads.ts` entry.

I did not run `npm run verify`, which the acceptance criteria require. Confirm it in the merge.
---
description: round-3 review of flaky-debt P3 (B220 paid, `for` restricted to indented values after LSP scenario failures) — read before merging P3
owner: reviewer
status: done
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky-debt, completion, review]
---

# P3 round 3: B220 and the brace scenarios

REVIEW: diff `1f1b323c4..10e3a762f` (3 commits)
VERDICT: approve with debt. Two one-line fixes are below. One product question goes to the user.

This is a second opinion, not a ruling. Check each point yourself and decide.

## What changed

- **B220 paid.** `namedType` now records every type it names. The three checker readers (member
  access, calls, named functions) ask it before their entity early-returns. Completion reads the
  checker's record first, `Pair` and `S[K]` alike, per pass. The syntax denotation is used only
  where no body holds the head: a namespace, or a type or a pattern. That is one reading per place.
  The tracker row is removed.
- **`for` is offered only at an indented value's last entry.** Braces never offer it. This fixes
  LI-05 (`exact: ['second']`) and TR-07/TR-07b (the invoked list equals the trigger list).

Run (2 workers): completion, hover, every LSP completion test (scenarios, protocol, all 10 B64
slices), and checker `access/`, `calls/`, `written/names/`, `lookup/`. **54 files, 5007 passed,
2 expected-fail, 0 failures.** I checked the other readers of written-type records: lowering's
`writtenTypeOf` is a different function over extern constants, and `data-kinds` and `signatures`
read type nodes. Only denotations and hover see the new records on identifiers, so a type's name
before `.` now has a type for hover too.

## QUALITY — must fix (one line each)

1. **DRY: `indexedNamed` now records its key twice.**
   (`checker/types/written/names/named-types.ts`)
   - `namedType(context, node.index)` now records the key itself, and every branch that returns a
     type records. That makes the following `context.recordWritten(node.index, key)` redundant.
   - Delete it, or the next change to how a key is recorded has two places to keep in step.
2. **Readability: the banner states a rule the code doesn't follow.** `literal-field.ts`
   `itemOpeners` says "Braces take no keyword: after their `{` or `,` the list is the fields", but
   braces still offer `...` at the first item (`index.test.ts` pins it).
   - Say what is true: braces take no `for`, because LI-02 and LI-05 pin the list after a `,` to
     exactly the fields, and TR-07 needs the invoked and trigger lists to match.

## QUALITY — filed as debt

1. Three checker readers must call `namedType` before `entityOf` only so the record isn't skipped.
   The same comment appears three times. A fourth reader in the old order would silently leave tools
   without the type. → **B225**

## Product question for the user (not a code defect)

The spec's main form of a struct comprehension is in braces: `struct{id, for k, v in ...rest: …}`
(§5.2, §10.5, cheat sheet). After this change completion never offers `for` there. The block comes
from the LSP scenarios, which were written before the comprehension had an offer:
- LI-01 lists "Not: keywords", yet `...` is already offered after `{`.
- LI-02 and LI-05 require exactly the fields after `,`.

There are two consistent choices:
- (a) Keep it as is, and add a note to LI-02 that braces offer no `for`.
- (b) Amend LI-02 and LI-05 to allow `for` at the last item, and offer it there on both invoked and
  trigger requests. TR-07 holds either way.

This is the user's or the PM's decision.

## CORRECTNESS

1. Question: inside a body, a type head the checker recorded nothing for (code it never reached)
   now gets no members, where the syntax fallback used to answer. All 10 corpus slices pass, so I
   found no such site. Note it in case one appears.

## ARCHITECTURE DOC

Still accurate.
