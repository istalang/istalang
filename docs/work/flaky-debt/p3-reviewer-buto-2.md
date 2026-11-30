---
description: round-2 review of flaky-debt P3 (round-1 fixes plus phase (c), B64 as a sweep) — read before merging P3
owner: reviewer
status: active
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
