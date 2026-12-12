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
- [ ] P2c review: the alias hint (5146) sits in the checker's catalog, but `alias-rewrites` emits it and `diagnoseModule` adds it beside `checkProgram(...).diagnosticsOf`, so the checker's own diagnostics lack a code its block declares. Consider having the checker emit it where a call resolves through `call.alias` (it already skips std), deleting `aliasHintsOf` and the extra line in `compile.ts`. Decide at the merge review.
