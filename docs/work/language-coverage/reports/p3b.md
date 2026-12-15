---
description: P3b report — declarations and functions (ch 05–06) covered, their TS language tests moved into the conformance tree
owner: tech-lead
status: done
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [report, language-coverage, p3b]
---
PHASE p3b — done
SHIPPED:      All 47 p3b-owned TS files, plus `declared-values.test.ts` (`typeof`, §5.2, added on main after
              the ownership list; row added to research/test-ownership.md), have their language-level
              cases in the tree: ch05–06 sections, and new files in the sections of other chapters a
              moved case states (04/01, 07/01, 07/04, 08/01, 08/02, 09/02, 11/03, 13/01, 17/02, 18/00).
              Cases moved into the file already holding their rule (P1a's files merged, duplicates
              dropped). TS keeps only checker-API probes, hover, messages' wording, tree shapes and
              fast-check properties. Every thin/missing coverage-map row of ch05–06 is covered, but
              §5.3 #7 (an edit), §6.1 #14 (a panic's frame) and §6.1 #3 (ch14), which the tree can't
              state; §6.1 #21 is ch17's, §5.4 #5 is p3d's getter-requirements file. Peer ports
              (`#@ from:`): rust functional-struct-update, closures/return, argument-suggestions; go
              closure/loopvar; ts enums. Ch05/06 codes all covered or listed with an owner.
DEVIATED:     The overload-choice table's declaration-order check stays a fast-check property in
              choice.test.ts, shuffling the conformance module's items (review finding), rather than
              cases written out per order.
PLAN IMPACT:  - uncovered-codes.ts / uncovered-sections.ts: lines other phases' groups held that p3b's
                moved cases now cover were deleted in place (lead's rule #93827): p3a 2001 2002 2006
                2010 2013 2014 2019 2024 2025 2039 2043 2044 2046 2060 2080 2081 2141–2145 2310 5010
                5019 5027 5031, section 04/01; p3c 5223 5224 5225 5230 5712 5754, section 07/04; p3d
                5882; p3e 5606 5609 5641 5645 5646 5648 5649 5690–5693, section 09/02; p3f 5423–5425
                5431 5432; p3g 4001 4006–4012 4013 4014 4018–4020; p3h 5915 5917 (drop p3h's re-add).
              - New runner slice test/conformance/09-marks-1.test.ts (identical to every chapter's).
              - Ten codes in the ch06 group are other chapters' rules, each line naming its owner
                (5126 p3f, 5127 5136 5137 5141 5142 5380 5381 p3d, 5128 5140 p3a); debts.md has the line.
              - A `.test.ista` holding markers is a checked test module (used for §13.1, §18 cases).
DEFERRED:     none
DEBT FILED:   - [ ] uncovered-codes.ts ch06 group's ten misfiled codes (reviewer, debts.md).
BUGS FILED:   B500 — a caller still reading what it passes to a `mut` parameter its callee changes gets
              no copy demand (§6.1, §7.2 want 5230); a test build panics at the callee's write.
              invalid-mut-parameter-copies.ista (`#@ known-bug`, `#~?`).
QA:           VERDICT: pass. VIOLATIONS None. E2E TESTS ADDED None. Checked: ch05/06/07/09/13/18 runners
              and harness ratchets pass; tsc, biome clean; 33 touched TS files pass (one,
              proposal-20-behaviour's old property, hit 20 s at load ~115, unchanged by the diff); B500
              reproduced against §6.1/§7.2; every removed TS assertion's code is a marker in the tree
              (but 1217/1000, values, and 5146, a hint); thin/missing rows spot-checked covered; ch05/06
              ratchet groups hold only reasoned entries. UNCOVERED: a line-by-line spec audit of all new
              files (sampled); §6.4 #13 `Pick{…}` row (no §6.3 rule; ch08's); slow-tier run modes (lead's
              verify). Observation: p3b removed lines from other chapters' groups, which the ratchet
              forces; expect merge conflicts with p3a, p3c, p3e, p3g, p3h. ROOT CAUSES none.
              Recheck: pass, recorded. Finding: the merge (4925ec0da) dropped the variant block-form
              marker (5139, `const v: Verdict = Rejected:` + body); QA restored it as
              05-declarations/03-enums/invalid-variant-blocks.ista (2ddd4a157), checked to fail on a
              wrong code; folded into invalid-calls.ista on the reviewer's nit (b70eb7593), approved. Other marker-count drops are cases moved, not lost.
REVIEW:       First pass, changes required: (1) overload-choice.ista unrolled the order permutations by
              hand (582 lines) — fix: each case once, order independence a generator/property; (2) moved
              files sat beside P1a's in p3b's own sections, with exact duplicates (`[a twice(1)]` 5642,
              `Ok{42}` 5139) and overlapping rules — fix: sort cases into the files holding their rule.
              Filed as debt: the ten misfiled ch06 codes. Nits: helper naming, split paths in TS
              banners. Root causes: the move was done source-first, not rule-first; a generator was
              ported literally. Recheck 1: approve, nit (itemsOf re-parsed with a regex; use the
              parser). Recheck 2: changes — spanIn gives a function its header only, so the property
              tested nothing; use extentIn, and guard that the items in declared order report what the
              module does. Recheck 3 (ac7aa4c86): approve. Recheck 4 (2ddd4a157): approve,
              nit: fold the block cases into invalid-calls.ista (done). Recheck 5 (b70eb7593): approve.
RISK:         Merge conflicts on uncovered-codes.ts hunks with other P3 branches. The formatter round
              trip treats `-> struct { … }` vs `{ … }` as a tree change, so write the canonical form.
              proposal-20-behaviour's fast-check property is slow under load.
