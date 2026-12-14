---
description: debts js-minify made or found, one line each — read before closing the task
owner: js-minify
status: active
last_updated: 2026-12-14
---

# Debts

- [x] `src/codegen/panicking-kinds.test.ts:129` fails `lint/suspicious/useArraySortCompare` on main (`1dc605941`, visible-copies): `npm run lint` is red before any js-minify change. Found by P1; fixed on main by visible-copies P8 (`84d88d2c4`).
- [x] `definition/analysis/empty-registers.ts`: `mayOwning`/`emptyBefore` know nothing of plain registers (a written plain register "may own"), while `owningIn` says it owns nothing; `emptyBefore` is valid "of an owning register only" by prose, and its test dropped the borrowed case instead of pinning the new answer. Unused today (let-gos name owning registers only); before P2 reads either for anything but let-go registers, make the lattice skip non-owning registers. Found by P1 review. Paid in P1: `emptyBefore` takes `owning` and calls no non-owning register empty (test pins a borrowed and a plain one); `mayOwning`'s banner says it follows every register and its readers filter by `owningIn`.
