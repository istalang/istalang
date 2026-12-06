---
description: tech-lead decisions and row rewrites during tracker sweep 2 — apply to tracker.md when the sweep merges
owner: tech-lead
status: active
applies_to: docs/work/tracker.md
last_verified: 2026-12-06
last_updated: 2026-12-06
tags: [tracker, sweep, decisions]
---

# Decisions

- B240 closed by design: the checker skips std modules on every compile (+2.4 s per run otherwise); `std-modules.test.ts` is the gate.
- B202: option A (conservative) chosen, then found not sweep-sized. Rewrite the row to its root cause: a closure capturing only a `WeakRef` has relevance `no`, so its node is never tracked and no requirement/share check sees it at `store(n, …)`; only the producer replay catches the direct case. Needs a fact "may give what a watching handle gives" (type-reach, Nodes, FlowState) or watched captures counted in relevance (too broad: sendability, runtime counting). Size big.
- B237 closed by design: both codes follow §5.3 (bare variant with fields → 5109; qualified generic function value → 5503), and both messages name the fix.
- B180 stale (veme): every case declares and resolves at 49c0a353d.
- B178 → human (spec §6.3 overlap rule); asked 2026-12-06, recommended keep spec and close.
- types skips → rewrite rows with kera's findings and resize: F18 medium (groups through the algebra root), F22 (per-narrowed-key read design), F29 medium (+60, checker+lowering+runtime test), Q144 medium (head-matches verdict from `headedTake`), Q149 medium (per-pass part read record), B100/B101 medium (lazy per-field layout read), B243 medium (`widenedChildren` vs `within` bound: needs a declared-condition seam in TypeRules).
- Filed by kera: `pairedParts`/`hasPairedParts`/`equalParts` list structural heads three times; one kind table in paired-parts.ts.
