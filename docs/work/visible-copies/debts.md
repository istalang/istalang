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

- [ ] P1c review: `Writes` mixes how writes behave (`copiesEveryWrite`, `copied`) with a commit-time audit flag (`audits`), and `commits.ts` reads that flag back through `run.lifetimes.writes`, so `Lifetimes` carries a flag it never reads. Rename the bag to say it is the run's holder test mode, or give the audit its own seam on `HostBinding` (`src/runtime/run/holders/lifetimes/index.ts`, `src/runtime/host/instances/commits.ts`).
- [ ] P1c review: there are three ways a value from outside becomes held. `resident.ts` has `receivedIn` (copy, then `adopt`), `remote-calls.ts` calls `adopt(crossing(…))` inline, `programs.ts` adopts a start's JSON arguments, and `arrivals.ts` copies and leaves the holding to `Settler`'s fresh-node adoption. Pick one owner (receiver or settler) for "a value crossing in is held by what receives it".
- [ ] P1c review: `adopt`'s `handedOver.indexOf` per part is O(parts × removed). Nothing in the std hits it today, since `splice` gives nothing back. Use a `Set` once a native both removes many items and returns many.
- [ ] P2b review (pre-existing, moved into `type-facts/reach.ts`): `isUnknown` re-lists the opaque kinds that `isOpaque` (`types/type/computed-types.ts`) already owns, plus `any`, and drifts from it (omits `mapped`). Make it `isOpaque(type) || type.kind === 'any'`, or say why `mapped` is known here.
- [ ] P2b review: two callback mechanisms, one per grain. The `nodes` grain substitutes what a caller passes for a function parameter at each call (`analysis/calls/invocations.ts`); the `handles` grain keeps `withProducer`/`directCall`/`suppliesInvocation` and runs a callback as unseen code relying on separations (`analysis/unseen/`), since its cycle checks rest on that: substituting there turns 16 lifetimes findings, a cyclic-programs soundness case among them, into misses or other kinds. Unify by redesigning the `handles` grain's callback checks over invocations, as a task of its own (tech-lead's option A, 2026-12-12).
- [ ] P2a: exact counting slows FormBuilder's supplier-form change. Its p50 (`src/live/form-builder.bench.ts`) is 0.785 ms before P1c (`fd19fb8b6`), 1.014 ms with P1c merged (`d2914248a`), and 1.02–1.05 ms with P2a. Per change, P2a makes ~8.1k let-go calls and ~6.1k holds, and walks ~4.9k parts on release; P1c makes ~7.4k let-go calls and ~5.9k holds. The cost is a hold on every allocation and a release walk on every death (`runtime/run/holders/lifetimes/`), which the sticky mark never paid. Moves at last use barely change it. Candidates:
  - skip the release walk of a node that no shared part hangs below;
  - count a node as held by its builder at birth, with no separate `hold` call;
  - batch let-gos, or skip the call on a register already empty (~3% faster, +22 KB release module, measured).
- [ ] P3a: a map written in place forgets its key table. `Lifetimes.owned` calls `ValueSemantics.forget`, which drops a map's hash and its table, so the next lookup hashes every key again: each `setEntry` through a native, and now each write through a lent map element (`m[k].push(x)`, an element step), costs O(n), and a loop of them O(n²). A value replaced in place keeps every key, and `setEntryInPlace`/`deleteEntryInPlace` keep or drop the table themselves, so `owned` could drop only the hash (`foundation/language/values/index.ts`, `runtime/run/holders/lifetimes/index.ts`).
- [ ] P1a review: three place shapes now meet at `overlaps` — syntax `placePath` (`syntax/expressions/access/places.ts`), flow-IR `Place`, and overlap's own `OverlapPath<Root>` — with a converter from each planned (`placeIdentity` in `distinct-places.ts` now, `placePathOf` in P3b). Consider running the §4.5 assignment check over the flow-IR places the assignment already writes (`Place.site` gives the text), so `overlaps` reads flow-IR places only and `distinct-places.ts`'s syntax walk (`placeIdentity`, `stepName`) goes. Decide in P3b, when the second consumer lands.
- [ ] P2c review: the alias hint (5146) sits in the checker's catalog, but `alias-rewrites` emits it and `diagnoseModule` adds it beside `checkProgram(...).diagnosticsOf`, so the checker's own diagnostics lack a code its block declares. Consider having the checker emit it where a call resolves through `call.alias` (it already skips std), deleting `aliasHintsOf` and the extra line in `compile.ts`. Decide at the merge review.
