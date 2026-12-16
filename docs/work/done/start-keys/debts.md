---
description: debts the start-keys reviews filed, each with the phase that pays it before the task merges — read before reopening P1 or merging start-keys
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [debt, start-keys, starts, keyOf]
---

# Start keys — debts

- [x] **→ p1** (paid in P1: std code taking a known function's key throws in `key-of-starts.ts`, `std-reuse.ts`'s banner states why) P1 review: rule 1 (`listKeyOfStart`, `lowering/flow/key-of-starts.ts`) lists a start as a side effect of lowering a body, but `StdReuse` (`lowering/tables/std/std-reuse.ts`) numbers a std-only entry another program kept without lowering it. A std entry whose body takes `runtime.keyOf` of a function known at the call would list that start only in the first program lowered over the std, so a build's starts would depend on what was lowered before it. No std code does this today (`runtime.ista` calls `_keyOf` on a parameter). Close it by either refusing to keep an entry that listed a start, or having a kept entry carry the starts it lists. Pin today's state with a test or a `std-reuse.ts` banner line.
