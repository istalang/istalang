---
description: debts js-minify made or found, one line each — read before closing the task
owner: js-minify
status: active
last_updated: 2026-12-14
---

# Debts

- [ ] `src/codegen/panicking-kinds.test.ts:129` fails `lint/suspicious/useArraySortCompare` on main (`1dc605941`, visible-copies): `npm run lint` is red before any js-minify change. Found by P1; old debt, for the human to place.
- [ ] `examples/FormBuilder/src/sample.test.ts` fails 3 of 3 on main (`1dc605941`): the released forms throw `TypeError: Cannot read properties of undefined (reading '0')` at a closure entry's prologue reading `D[cl.dictionary]` (`o=eo[n.dictionary]`, then `o[0]`). Same on js-minify P1's base and branch. Found by P1; old debt, for the human to place.
