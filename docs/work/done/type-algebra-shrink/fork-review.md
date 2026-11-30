---
description: Shared baseline, phase boundaries and review findings for the type-algebra shrink. Read with the plan before forking a phase or examining its diff.
owner: compiler
status: active
applies_to: checker, lowering
last_verified: 2026-11-23
last_updated: 2026-11-23
tags: [type-algebra, plan-review, verification]
---

# Review for phase forks

The six phases use `type-algebra` at `ce74b76a` as their behavioral reference. That commit includes proposal 21 and the type-consumers work. The revised plan and ledger give the phase numbers. The F1–F15 review and the five-row table in verification describe the earlier 402-line proposal. B188 and B189 have separate correctness decisions. The closed/open witness binder is conditional. [Plan](plan.md) · [Ledger](ledger.md) · [Earlier alternatives](findings.md)

## Findings for execution

- **Freeze the replay inputs.** Phase 3 requires the 20,000 matrix analyses and 82 source programs. Phase 4 requires the 6,850 recursive roots and 144 alias programs. The original seeds and construction rules were recovered during checkpoint preparation. Run each generator against the baseline and candidate and compare ordered observations per input. The integer experiment already specifies enough to reproduce all 16,256 cases. [Replay inputs](verification.md#recovered-replay-inputs)
- **Phase 2 needs more than one owner in a combined key domain.** The baseline checks `fn both<S is struct { x: Int }, T is struct { y: Int }>(s: S, t: T, v: S & T): ()`. Asking for the keys of `v` with `x` and `y` excluded returns two symbolic members. One belongs to `S`, the other to `T`. Both belong to the combined domain. The first does not belong to the second. A loop may visit their union in one symbolic pass. Keep both owners and their exclusions in the row contract used by phase 3. [Row design](systems.md#record-fields-and-symbolic-key-sets) · [Meet key collection](../../../../src/compiler/checker/types/traits/fields/field-types.ts) · [Key-domain inclusion](../../../src/compiler/checker/types/traits/struct-keys.ts)
- **Phase 5 needs two assertions for B190.** Checking the source reproducer gives 5101 and names the witness result `(Int, Bool)`. The internal failed exact match also leaves `T = Int` in the baseline. The plan asks for partial-binding parity, while the systems document calls for separating diagnostic evidence from committed bindings. Specify the expected live state after failure and the evidence available to conformance independently. Applying rollback alone would turn 5101 into 5100. [Phase 5](plan.md) · [Probe and conformance diagnostic](verification.md#new-source-level-findings)
- **Phase 6 has a lifetime client before instantiation.** While checking a generic body, an undecided conversion into an `any` records the source type so the eventual caller can check its witnesses. A concrete-only decomposition cannot produce that observation yet. Preserve the symbolic case in lifetime analysis and share the decomposition for known fits. Check both the generic summary’s effect at its call site and the concrete conversion after replaying the chosen union arm. [Conversion design](systems.md#structural-type-comparison-and-implicit-conversion) · [Lifetime dispatch](../../../src/compiler/checker/rules/lifetimes/dispatch.ts) · [Generic witness tests](../../../../src/compiler/checker/rules/lifetimes/witnesses.test.ts)

## What counts as parity

Start with phase 1. It must preserve an inhabited `Float` with no literal sample. Phases 2, 4 and 5 can then proceed independently. Merge the row contract before phase 3 and the structural comparison contract before phase 6. Phase 3 removes the algebra’s intermediate `Taken` tree. The pattern walk already has its own `Take`, from which it derives coverage and a matrix row. Patterns own guards and the order of missing examples. Phase 4 preserves both canonical identity and written alias spelling, including a phantom argument whose substitution changes only the spelling. Inference owns candidate order and mutation. Fitting describes selected child conversions, and lowering derives concrete representation. [Systems](systems.md) · [Kernel](kernel.md) · [Consumer boundaries](consumers.md)

Compare each input’s answers, budget behavior, diagnostic text and spans, chosen witnesses and relevant ordered dependency reads. Compare fresh, reused and edited programs at integration. Each phase runs `npm run verify` before commit and reports its net production TypeScript change across `src/` against its actual parent. The disjoint ranges total 3,573 core lines on the baseline, with 1,002 forecast net lines saved. Each landed phase must show an actual reduction. [Measurement rules](verification.md#what-was-measured) · [Counted ranges](ledger.md#counted-ranges)

Baseline checks repeated for this review covered all 16,256 integer clauses, the two-owner row and the B190 source diagnostic. The field-law, recursive-type and lifetime-witness suites passed 22 tests with one skipped.
