---
description: debts the visible-copies reviews filed — read before closing a visible-copies phase or the merge review
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-13
last_updated: 2026-12-13
tags: [visible-copies, debts]
---

# Visible copies — debts

- [ ] P1c review: `Writes` mixes how writes behave (`copiesEveryWrite`, `copied`) with a commit-time audit flag (`audits`), and `commits.ts` reads that flag back through `run.lifetimes.writes`, so `Lifetimes` carries a flag it never reads. Rename the bag to say it is the run's holder test mode, or give the audit its own seam on `HostBinding` (`src/runtime/run/holders/lifetimes/index.ts`, `src/runtime/host/instances/commits.ts`).
- [ ] P1c review: there are three ways a value from outside becomes held. `resident.ts` has `receivedIn` (copy, then `adopt`), `remote-calls.ts` calls `adopt(crossing(…))` inline, `programs.ts` adopts a start's JSON arguments, and `arrivals.ts` copies and leaves the holding to `Settler`'s fresh-node adoption. Pick one owner (receiver or settler) for "a value crossing in is held by what receives it".
- [ ] P1c review: `adopt`'s `handedOver.indexOf` per part is O(parts × removed). Nothing in the std hits it today, since `splice` gives nothing back. Use a `Set` once a native both removes many items and returns many.
