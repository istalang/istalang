---
description: debts filed during visible-copies (proposal 25B) phases — read before planning P3b or the merge review
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-12
last_updated: 2026-12-12
tags: [debt, visible-copies, proposal-25b]
---

# Visible copies — debts

- [ ] P1a review: three place shapes now meet at `overlaps` — syntax `placePath` (`syntax/expressions/access/places.ts`), flow-IR `Place`, and overlap's own `OverlapPath<Root>` — with a converter from each planned (`placeIdentity` in `distinct-places.ts` now, `placePathOf` in P3b). Consider running the §4.5 assignment check over the flow-IR places the assignment already writes (`Place.site` gives the text), so `overlaps` reads flow-IR places only and `distinct-places.ts`'s syntax walk (`placeIdentity`, `stepName`) goes. Decide in P3b, when the second consumer lands.
- [ ] P2b review (pre-existing, moved into `type-facts/reach.ts`): `isUnknown` re-lists the opaque kinds that `isOpaque` (`types/type/computed-types.ts`) already owns, plus `any`, and drifts from it (omits `mapped`). Make it `isOpaque(type) || type.kind === 'any'`, or say why `mapped` is known here.
- [ ] P2b review: two callback mechanisms, one per grain. The `nodes` grain substitutes what a caller passes for a function parameter at each call (`analysis/calls/invocations.ts`); the `handles` grain keeps `withProducer`/`directCall`/`suppliesInvocation` and runs a callback as unseen code relying on separations (`analysis/unseen/`), since its cycle checks rest on that: substituting there turns 16 lifetimes findings, a cyclic-programs soundness case among them, into misses or other kinds. Unify by redesigning the `handles` grain's callback checks over invocations, as a task of its own (tech-lead's option A, 2026-12-12).
