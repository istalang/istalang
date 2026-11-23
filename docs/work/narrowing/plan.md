---
description: WIP implementation sequence and acceptance criteria for P19. Read alongside the earlier narrowing research before finalizing release scope.
owner: compiler
status: draft
applies_to: istalang
last_verified: 2026-11-23
last_updated: 2026-11-23
tags: [proposal-19, narrowing, planning]
---

# Narrowing plan

**Work in progress.** Resume with the [design and open questions](design.md#open-questions), the [research and baseline probes](research.md), the [decision history](decisions.md) and [proposal 19](../../proposals/19-narrowing.md). The implementation sequence and release criteria still need approval.

## Candidate phases

| Phase | After | Deliverable and acceptance |
| --- | --- | --- |
| N0 | Baseline | Clean up pattern heads (Q123). Ordered dependency reads, witnesses, bindings and diagnostics match the baseline after a cross-module edit. |
| D1 | Baseline | External dependency delivered by P6 Rule 11. Optional postfix `?` returns the present member or exits with `none` through a compatible enclosing result. Existing Result propagation passes. |
| N1 | D1 | One warning policy for redundant optional operations. A fallback with effects never runs for a present operand. Optional and Result propagation take their correct exits. |
| N2a | N0, N1 | Establish the narrowing fact contract and deliver `is not` and boolean narrowing on plain names. Execution agrees with equivalent `match` arms, including a postponed capture. |
| N2b | N2a | Extend regions through normal completion, labelled exits, loops, guard and filter scopes. The surviving route proves both values present after a disjunctive early return. |
| N2c | N2a | Stable stored paths, tuple positions and decided-test diagnostics. A getter fails the stability control, a stored position narrows, and a final-`elif` hint preserves effects and bindings. |
| N3 | N2b, N2c | Variant facts and use-site tooling. A proven variant exposes read-only payload fields for the subject and its alias. Completion loses the field after an edit invalidates the proof. |

The reviewed five-wave sequence starts N0 and D1 together, followed by N1, then N2a, then N2b and N2c together, and finally N3. The reviewers’ four-wave alternative starts N2a after N0 while N1 follows D1 and integrates N1 before testing a newly narrowed `x ?? fallback`. P6 delivers D1. The distinction between P19 fork and integration dependencies remains open. P19 needs only the existing stored-read and tuple-position operations.

Each approved phase gets a separate worktree, a cold Claude QA and reviewer, and `npm run verify` before its commit. Review the integrated P19 tree and run source and runtime examples against the checkpoint. The [phase briefs](phases.md) specify candidate tests, including fresh and edited compiler and editor results. Finalization includes integrating the P6 propagation commit, agreed behavior changes in P19, and the affected spec chapters, guide and tracker.
