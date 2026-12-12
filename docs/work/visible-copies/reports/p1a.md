---
status: done
---
PHASE p1a — done
SHIPPED:
- K1: `usesOf` (now with write and release positions), `lastUsesOf`, `heldReads`/`borrowsOf`/`readFactsOf` and `lifeEndsOf` live in `checker/surface/flow/` (uses.ts, held-reads.ts, liveness.ts). Lowering's writer and the lifetimes analysis read them; the lifetimes analysis' own `lastUsesOf` and lowering's `reads/` folder are gone. `ReadFacts` is `{ reachable, mayChange }`, derived from the flow IR and the signature's `&` parameters (`referenceParameters`, moved beside the flow graph), never from registers.
- K2: `overlaps(first, second, mayAlias) → 'none' | 'may' | 'must'` over `OverlapPath<Root>` (`checker/surface/flow/place-overlap.ts`); `distinct-places.ts` asks it for `must`.
- K3: `type-reach.ts` is `type-facts/relations.ts`, with `typeRelations(checker, { isUnbounded })` giving `contains`, `mayShare`, `reaches`, `mayAlias`. The old handle-reach predicates are renamed `mayHoldOne`/`mayReachOne`. `Summary`'s fields are one table in summary.ts; `emptySummary`, `summaryOf`, `sameSummary`, `joinedSummaries` and `mappedSummary` derive from it. `TypeFacts.tracked` (wired to relevance) is the seam the analysis follows values by (`Nodes.isTracked`); each former relevance site was classified: reporting a cycle (`BodyAnalysis.#reachesDisposable`) and whether a native or a release can run code over caller handles (`invocation.ts`) ask `Nodes.reachesDisposable`, the rest ask `isTracked`.
- Docs: architecture.md homes, definition.md's held-read text (it claimed natives given values alone run no code; they do), reuse index lines.
DEVIATED:
- K1's `livesUntil(flow, variable)` is `lifeEndsOf(flow, facts) → Map<variable, LifeEnd[]>`: whole-flow, since borrows decide liveness and are found once per flow; an end is `after` a position or on an `edge` into a block the variable is dead entering.
- `overlaps` returns three answers over its own `OverlapPath`, not a boolean over flow-IR `Place`: an assignment reports only `must` (keys known only when running never count, as before); a lend will reject `may` too.
- The flow-IR adapter for `overlaps` (`placePathOf`) isn't shipped: nothing read it yet, and knip refuses an unused export. P3b writes it beside its lend rule (Part → step: named field or tuple element, `element` for keys, items and variant fields, `behind`, and no step for a union member, a downcast or an optional's value).
- K3's relations are a factory, `typeRelations(checker, { isUnbounded })`.
- Summary composition: `joinedSummaries`, `mappedSummary(summary, { input, type })` and `mappedFields` live in summary.ts, from its fields' table; `instantiated`/`boundBy` are `analysis/calls/composition.ts`; `composedEffects` is private to `analysis/unseen/separation.ts`.
PLAN IMPACT:
- P2a reads `lifeEndsOf(flow, readFactsOf(flow, checker, references))` once per flow; a cell variable's closures aren't seen by it.
- contracts.md still states K1–K3's old shapes (above); P2a/P2b/P3b briefs read it.
- P2b widens `TypeFacts.tracked` (facts.ts; every tracking site already asks it, every reporting site relevance) and the `relevance` pruning inside `handleReachOf`'s fold, which still asks `ownRelevance`. `relations.reaches` is that fold.
- P3b adds `placePathOf` and calls `overlaps` with a `mayAlias` from `typeRelations`.
- `typeRelations`'s `isUnbounded` is a seam with no production wiring yet (P1b's `@UnboundedSize`).
DEFERRED: none
DEBT FILED: docs/work/visible-copies/debts.md — three place shapes meet at `overlaps`; decide in P3b whether §4.5 runs over flow-IR places
QA: not run (planned: structural, existing tests cover)
REVIEW: sule — first pass "changes required" (6 must-fix: tracked vs reporting sites, `instantiated` re-stating field mappings, identity-keyed borrows memo, stale names, `PlaceStep`/`PlacePath` name clash, banner overclaim; 2 debts); re-review of 786809941: "approve (recorded). All 6 must-fix items resolved; mayHoldOne/mayAlias grain recorded as a decision in relations.ts banner instead of debt — fine." Left for the tech-lead: contracts.md:24 and plan.md:112,174 still say `livesUntil(flow, variable)`; K2/K3 shapes likewise.
RISK: `mayShare`'s type comparison is conservative (a function, union or structural type matches anything); P4a's demands may over-ask where unions of collections meet.
