---
status: done
---
PHASE p3b — done

SHIPPED:
- **Elements are places.** Flow IR `Part` gains `{kind: 'element', key}` for an `Array`'s or `Map`'s element (`elementSlotOf`, well-known.ts, the one rule: no `Range` key, no user or type-parameter container). The builder no longer copies in or writes back for them; `enterPlace` has no write-back at all.
- **No place:** `&` through any other container's element, or an assignment opening an unbounded node through it, is 5311; a write-back assignment opening nothing stays.
- **The lend rule** (`checker/rules/lends/`, run per module beside lifetimes):
  - overlap of a call's `&` places by path, or through may-alias handles (5308/5309, K2 `overlaps` via `placePathOf`);
  - no lend to an async call (5307), or to a `&` parameter a callee passes on to one (5315);
  - no closure the call is given or calls may write the lent root or a handle that may hold it (5312);
  - the callee's summary may write no handle that may hold it, nor reassign its global (5313/5314);
  - a callee lending its `&` parameter to a function input is checked at callers against the function passed (5316).
- **Lend facts are summary fields** (nodes grain): `lendsToAsync` and `lendsToCalls` (`analysis/calls/lends.ts`, composed by substitution like any field). Closure writes come from each closure's own summary (`Lifetimes.closureSummaryOf`, `Analysis.closures`). Shared helpers: `valuesWrittenBy`, `givesFuture` (surface/flow/flow-graph.ts); `parameterFilledBy`, `isLentPlace` (rules/flow/passed-places.ts).
- **Lowering:** an `&` with an element step is `lend`/`endLend` at the place's span; other places are a plain `reference`, natives and code alike (the `native` copy-in flag is gone). Element steps appear in load/store paths and element reads.
- **Liveness:** `lifeEndsOf` covers lends, since a lent place's root and key are uses at the call (test added).
- **Docs:** spec §7.3 (with evaluation order) and §10.2; definition.md rows; architecture.md `rules/lends/`; the reuse index.
- **Corpus:** `element-references` now reads "3 5 5"; new `lend-order.ista`; QA's `lend-copies.ista`. Copy-in cases that are now errors were taken out of `part-writes`, `copies` and `self-insertion`, and `invalid-element-overlap` expectations were updated.

DEVIATED:
- **Handle values (no element step) aren't lent at run time** (K6 as amended). The checker still applies rule 7 to them. A missed write lands in the handle's cell, which the reference is rooted at.
- **A narrowed `any` member** (lowering's switched location) is still copied into a cell and written back: a reference can't express its per-access switch.
- **Lend facts went into the lifetimes `Summary`** (P2b's area), as the tech-lead approved. The parallel solver was deleted.
- **Diagnostics 5307–5309 were reworded;** 5311–5316 are new.
- **`relations.ts` is listed as a contract** in tsm.json: the four relations module is read by the lend rule now, the copy demands later.
- **The P1a place-shapes debt is decided, not unified:** §4.5 stays syntactic, since it runs before any flow exists. The reason is in distinct-places.ts's banner, and the row is removed.

PLAN IMPACT:
- P4a reads `summaryAt(call).lendsToAsync`/`lendsToCalls` and `Lifetimes.closureSummaryOf`.
- Requirement calls (witnesses) and stored function values are not checked by the summary-based lend rules; P2d/P4a's substitution is where they get checked. The runtime end check catches element misses meanwhile.
- P3c and P4a: QA's `lend-copies.ista` pins by-value copies around lends.
- Merged P3a commits `de90e60cf` and `631646d39` into this branch, with the tech-lead's OK.

DEFERRED: lends through witnesses or stored function values → P4a (above).

DEBT FILED: none new. The reviewer's two nits were fixed in code.

QA: "P3b re-exam at dbf972bcf: approve (recorded). Both violations fixed: my closure/handle probes now give 5312, the sweep passes (2414), and the checker, runtime-compiled and validation suites pass (910). My lend-copies corpus test and the lends.test.ts pins pass." First run: fail. Closures writing through a captured or passed handle went unreported, and the golden panic frame had moved (14:10 to 14:3).

REVIEW: "p3b re-review of dbf972bcf: APPROVE. Closure writes now come from the nodes-grain summaries (writes, plus captures reassigned or opened). The flow walkers are gone, and a missing summary fails safe (anything). No open findings." Earlier rounds asked for changes:
- lend facts in a second solver instead of the Summary;
- flow helpers duplicated;
- two homes for the slot rule;
- the debt removed without a recorded decision;
- closure writes walked by hand.

RISK:
- The conservative closure check flags any closure that may write a handle of a may-alias type, whether or not the callee runs it during the lend.
- `isLentPlace` treats handle values as lent, so an async call is refused a `&h->x` that was legal through the copy-in.
