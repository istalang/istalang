---
description: debts js-minify made or found, one line each, ticked when paid — read before finishing a js-minify phase or the task
owner: js-minify
status: active
applies_to: istalang
last_verified: 2026-12-14
last_updated: 2026-12-14
tags: [debts, js-minify]
---

# js-minify — debts

- [x] Found (P3), on main before the task, fixed on main by visible-copies P8: `src/codegen/panicking-kinds.test.ts:129` sorts strings with `toSorted()` and no compare, which biome's `useArraySortCompare` refuses, so `npm run lint` fails on main.
- [x] Found (P3 QA), paid in P3 (a choice's arms entered once nest under it, and past a depth the entry jumps through `pc`): `codegen/control/structured.ts` nests one labeled block per extra child of a dominator, so a `switch` with N targets each entered once nests N−1 deep: debug-build text grows quadratically from the indentation (N=1000: 3 MB of lines for one entry) and V8 refuses to parse it between 2,500 and 3,000 (`RangeError: Maximum call stack size exceeded`), where the `pc` form took any N. Repro: a code entry `[switch targets 1..3000, then 3000 returns]` through `structuredBody` and `new Function`. Fall back to jumping above a nesting depth, or cap it.
