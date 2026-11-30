---
description: Proposed cross-feature refactors and acceptance criteria for concentrating Istalang’s type algebra. Read before selecting an implementation phase.
owner: compiler
status: done             # integrated at b0b5024d0
applies_to: checker, lowering
last_verified: 2026-11-23
last_updated: 2026-11-23
tags: [type-algebra, refactoring, plan]
---

# Concentrate the type algebra

**Approved for execution on 2026-11-23.** The goal is one implementation per language rule, fewer production lines, and parity with `type-algebra` at `ce74b76a`. Six phases have a working estimate of **1,002 net production lines removed**, with a budgeted range of **654–1,344**. The [cost ledger](ledger.md) charges for each new abstraction, adapter and retained exception. Its ranges are disjoint.

Use independent baseline-versus-candidate comparisons for each replacement. Start with primitive sets. The declaration/row, recursive-identity and structural-comparison work can then proceed in separate worktrees against frozen baseline fixtures. Integrate rows before patterns so record selectors can use the row contract, and comparison before conversion so the chosen-fit contract has one owner. Check every merge cold and run independent QA on interactions, including revisions. This process allows parallel work while preserving diagnostic and search order at the joins.

| Phase | Contract and falsifiable acceptance criterion | Expected net LOC |
|---|---|---:|
| 1. Primitive domains | One finite/cofinite implementation serves primitive emptiness and exact samples. Replay all 16,256 integer clauses, the other primitive bases, and the descriptor and solver budget boundaries. | −110 |
| 2. Record rows | Replace separate named/remainder reconstructions with a lazy row and ordered declaration projections. Match every concrete lookup and exclusion in the baseline probe, then compare open and mapped reads, writes, defaults, trait shortfalls, editor origins and field-loop pass order. | −267 |
| 3. Patterns | Resolve each head once, derive narrowed members and cover, and prepare matrix rows directly. Remove the intermediate constructor-selection tree. Replay the 20,000 matrix analyses and 82 source programs, then compare checked paths, diagnostics, witnesses and runtime results for actual selectors. | −234 |
| 4. Recursive types | Refine recursive term classes once before singleton redirects and use labelled components for alias cycles. Match the 6,850-root identity observations, 144 alias programs, and cold versus edited results. Measure deep-chain time and memory against baseline. | −78 |
| 5. Matching and inference | Pair structural children once, retaining the named union search strategies and ordered bound propagation. Replay the 8,100 type pairs, candidate order, packs, qualifiers, partial bindings, chosen overloads and diagnostics. Preserve the conformance evidence demonstrated in B190. | −153 |
| 6. Instantiation and conversion | One concrete decomposition supplies lowering, constants and lifetimes. Typed fact slots share substitution. Compare chosen generic arm, refitted steps, layout, witness order, constants, emitted Definition and runtime results on recursive, pack, map, host and collapsing-union fixtures. | −160 |

**Conditional follow-up.** Closed witness proof and open trait enumeration could share their binder for another **38–113** lines, working estimate **75**. B189 demonstrates an existing acceptance difference. Price and approve this separately once its desired behavior is settled. A whole-engine Boolean decision graph remains an experiment because budget answers and source-specific witness text still need their own algorithms.

Before each commit run `npm run verify` and record old lines, additions, deletions and measured net against the phase parent. Land a shrink only when it reduces production LOC and passes its differential checks. Compare the integrated branch against the baseline with fresh, warm and edited programs. Compiler behavior changes go through the [tracker](../../tracker.md).

[Review for phase forks](fork-review.md) · [System designs and examples](systems.md) · [Algebra and recursion experiments](kernel.md) · [Baseline, reproducers and parity checks](verification.md) · [Consumer inventory](consumers.md) · [Earlier local alternatives](findings.md)
