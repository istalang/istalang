---
description: tech-lead decisions and row rewrites during tracker sweep 2 — apply to tracker.md when the sweep merges
owner: tech-lead
status: archived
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
- B178 closed by design (human 2026-12-06): keep §6.3 — overlapping unions declare cleanly, only an ambiguous call reports (5003).
- types skips → rewrite rows with kera's findings and resize: F18 medium (groups through the algebra root), F22 (per-narrowed-key read design), F29 medium (+60, checker+lowering+runtime test), Q144 medium (head-matches verdict from `headedTake`), Q149 medium (per-pass part read record), B100/B101 medium (lazy per-field layout read), B243 medium (`widenedChildren` vs `within` bound: needs a declared-condition seam in TypeRules).
- Filed by kera: `pairedParts`/`hasPairedParts`/`equalParts` list structural heads three times; one kind table in paired-parts.ts.
- B87 skipped (C): broader hole — unseen code (requirement call on a type parameter, unknown callback) may return a global the body never names; summaries can't say "may not reach any global". Options: A pseudo-input "any global" (60–80 lines, rejects common ista-const app state), B requirement-result summaries (generic half only). Design question for the human; row text from gabi's report.
- Filed by kera: B166 follow-up (open part: `case true`,`case false` then `case Bool` not flagged unreachable); B110 follow-up (`h[k].inner()` over differently-typed fields still 5214: member lookup should ask each candidate by name through declaring traits).
- runtime skips: P17 (pre-pass ~1%, unmeasurable; scanner pairing must roll back on slash-goal re-reads) → rewrite/cancel; P30 (proposed lever unsound: equal answer, different notes) → rewrite: needs per-entry notes version.
- Filed by zomu: docs/arch has 10 stale citations (join npm run citations once fixed); reach.ts finds outcome codec via checker.json.codecOf while lowering has outcomeCodecCall — same knowledge, two layers.
- lifetimes (gabi): B202 and B87 row texts in gabi's report hcom #29309. Filed: B86 follow-up (holder both named and unnamed part: `if c: s->value else: valueOf(s)` misses unnamed branch); B103 follow-up (leftBy empty stand-in on call cycles, no known miss); DRY witnessesOf (dispatch.ts) vs dispatchedWitnesses (witness-closing.ts) share member walk; lifetimes tests time out at 20 s under load.
- calls (veme): Q178 skipped — premise wrong (settling by defaults leaves prelude `dispose<T,K>` at `Future<Int, Never>` open, extra 5609s); rewrite/close. Filed: B182 side effect `(1,).m()` on a &self method now 5214 instead of 5210.
- editor (poke): P14 partly done (trigger tokens), keep row for tokens on SyntaxTree; P15 not small (lazy resolve, item model split, ~8 test files); P16 after P15 (gives only where expected type exists); F14 medium (checker probe "implicit call R resolves for T" + expectation kind); Q33 needs a place of arbitrary exact type, > 80 lines. Filed: callee with inferred result whose body has an error (`pass` → 4000) makes a lambda argument fail to fit (spurious 5001, `m` error type).
- correctness (rale) filed: readHeld/heldSteps encode Holding twice (needs place-borrow instr); field-loop others pass (S & T)[K] opaque without §5.2 bound; B172 follow-up — pending for unknown any traits loses 5422 on a type with no `take` (needs existential trait check).
- runtime filed (zomu): type extern/resource payloads so every integer is a bigint by construction (branded payload made only by exactIntegers and the codec; normalizing at Resource breaks #byPayload).
- runtime APPROVED (mozi). At final merge, once no agent pushes: fold d399fa648 into 255d56873 (Q55) so verify passes per commit. Q55 row stays open for the spec-prose-signature half.
- lifetimes filed (gabi): calleeClosure longer cycles (f↔g) answer only own items; ReductionRequirements recursive generic fn answers [] (by reading). conditions.test.ts 'suggests in for an optional union' (5400 vs 5880) fails on pre-partition base — check at verify.
- calls: B182 row 2nd half (tuple `(1,0).m()` with nested one-element-tuple conversion, 5214 vs 5001) → fold into B185.
- types (zire) filed: a 400-literal-case match on a type-parameter subject checks in ~54 s (same match on String ~4 s); pre-existing, not a sweep regression.
- merge review debt filed: B10 warning through every UseSite (seeksWitness, judging, replayed made) — a recorded-effects channel would grow code (57 report sites), revisit before more UseSite hooks.
- merge review debt filed: componentIn walks reachability+SCC per declaration, O(n²) over a chain of generic callees; needs one shared Tarjan pass (measured-later P row).
- merge review: keyedRead as loadAt would copy; joins the readHeld/heldSteps place-borrow row.
