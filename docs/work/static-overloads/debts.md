---
description: debts static-overloads made or found — read before merging static-overloads
owner: tech-lead
status: active
applies_to: istalang
last_updated: 2026-12-17
tags: [debt, static-overloads]
---

# static-overloads — debts

- [x] **→ human (left on main, lead on autopilot: decisions.md)** Found on main (10d0fb071, formatter): `src/formatter/layout/lists.ts` has 11
  exports, so `npm run cohesion` (and verify) fails on main with "1 wide file"; unrelated to this
  task.
- [x] **→ human as a todo proposal (decisions.md)** (p1 review) Three overload discriminators remain: entry keys by position in the
  overload set, caller keys and start keys by signature. Position keys re-key every later sibling
  when an overload is inserted (durability). Key every overload by its signature, one
  discriminator; its own plan (Definition keys, snapshots). Decided out of scope in decisions.md
  ("Overloads stay keyed by position") but not yet in `docs/work/tracker.md`.
