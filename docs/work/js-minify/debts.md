---
description: debts js-minify made or found, one line each — read before closing the task
owner: js-minify
status: active
last_updated: 2026-12-14
---

# Debts

- [x] `src/codegen/panicking-kinds.test.ts:129` fails `lint/suspicious/useArraySortCompare` on main (`1dc605941`, visible-copies): `npm run lint` is red before any js-minify change. Found by P1; fixed on main by visible-copies P8 (`84d88d2c4`).
- [x] `definition/analysis/empty-registers.ts`: `mayOwning`/`emptyBefore` know nothing of plain registers (a written plain register "may own"), while `owningIn` says it owns nothing; `emptyBefore` is valid "of an owning register only" by prose, and its test dropped the borrowed case instead of pinning the new answer. Unused today (let-gos name owning registers only); before P2 reads either for anything but let-go registers, make the lattice skip non-owning registers. Found by P1 review. Paid in P1: `emptyBefore` takes `owning` and calls no non-owning register empty (test pins a borrowed and a plain one); `mayOwning`'s banner says it follows every register and its readers filter by `owningIn`.
- [x] Found (P3 QA), paid in P3 (a choice's arms entered once nest under it, and past a depth the entry jumps through `pc`): `codegen/control/structured.ts` nests one labeled block per extra child of a dominator, so a `switch` with N targets each entered once nests N−1 deep: debug-build text grows quadratically from the indentation (N=1000: 3 MB of lines for one entry) and V8 refuses to parse it between 2,500 and 3,000 (`RangeError: Maximum call stack size exceeded`), where the `pc` form took any N. Repro: a code entry `[switch targets 1..3000, then 3000 returns]` through `structuredBody` and `new Function`. Fall back to jumping above a nesting depth, or cap it.
- [x] `compiler/lowering/functions/code/last-use-moves.ts` `#borrowsOf` walks borrow chains on its own (a map it keeps as code is written, before any `CodeFunction` exists), beside `definition/analysis/borrows.ts` `borrowSources`/`ownersOf`, which both verifiers and the optimizer (`EntryFacts.borrowsFrom`) read since P2 moved it there: one rule, two walkers. Found by P2 review (pre-existing in lowering, visible-copies); unifying needs `borrowSources` over written code, so it waits for the lead. Paid in P4: `LastUseMoves` notes and walks through `borrows.ts` (`noteBorrow`, `borrowsFrom`), the optimizer's `EntryFacts.borrowsFrom` is the same predicate.
