---
description: debts the visible-copies reviews filed — read before planning P3b, closing a visible-copies phase or the merge review
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-13
last_updated: 2026-12-13
tags: [debt, visible-copies, proposal-25b]
---

# Visible copies — debts

- [ ] P1a review: three place shapes now meet at `overlaps` — syntax `placePath` (`syntax/expressions/access/places.ts`), flow-IR `Place`, and overlap's own `OverlapPath<Root>` — with a converter from each planned (`placeIdentity` in `distinct-places.ts` now, `placePathOf` in P3b). Consider running the §4.5 assignment check over the flow-IR places the assignment already writes (`Place.site` gives the text), so `overlaps` reads flow-IR places only and `distinct-places.ts`'s syntax walk (`placeIdentity`, `stepName`) goes. Decide in P3b, when the second consumer lands.
- [ ] P1c review: `Writes` mixes how writes behave (`copiesEveryWrite`, `copied`) with a commit-time audit flag (`audits`), and `commits.ts` reads that flag back through `run.lifetimes.writes`, so `Lifetimes` carries a flag it never reads. Rename the bag to say it is the run's holder test mode, or give the audit its own seam on `HostBinding` (`src/runtime/run/holders/lifetimes/index.ts`, `src/runtime/host/instances/commits.ts`).
- [ ] P1c review: there are three ways a value from outside becomes held. `resident.ts` has `receivedIn` (copy, then `adopt`), `remote-calls.ts` calls `adopt(crossing(…))` inline, `programs.ts` adopts a start's JSON arguments, and `arrivals.ts` copies and leaves the holding to `Settler`'s fresh-node adoption. Pick one owner (receiver or settler) for "a value crossing in is held by what receives it".
- [ ] P1c review: `adopt`'s `handedOver.indexOf` per part is O(parts × removed). Nothing in the std hits it today, since `splice` gives nothing back. Use a `Set` once a native both removes many items and returns many.
