---
description: P19 narrowing — process, phases, waves and acceptance gates; read before forking or examining a narrowing phase
owner: compiler
status: done             # approved and completed 2026-11-26
applies_to: istalang
last_verified: 2026-11-26
last_updated: 2026-11-26
tags: [proposal-19, narrowing, planning]
---

# Narrowing plan

Contract: [proposal 19](../../../proposals/done/19-narrowing.md). Design: [design.md](design.md). Scope and
acceptance per phase: [phases.md](phases.md). Answers: [decisions.md](decisions.md).

**Process.** Six phases, each in its own worktree with a cold reviewer and QA (N0: reviewer only,
it changes no behaviour); merge review of the whole branch at the end. Narrowing touches every
name read in the checker, so every behavioural phase is examined (sensitivity, not size). N2a–N3
run in sequence: each extends the same forward facts and the same construct checks
(`match.ts`, `control.ts`, member access), so parallel branches would collide on them.

| Phase | After | Deliverable |
| --- | --- | --- |
| N0 | — | Pattern-walk heads cleaned (Q123), behaviour unchanged. |
| N1 | — | `??`, `?.`, `x?`, `!` on a provably present value warn (Rule 4). |
| N2a | N0, N1 | Forward facts contract; `is not`, conditions and chained comparisons on plain names, module constants, narrowed reads, hover. |
| N2b | N2a | Statement flow: exits, loops, `match`, filters, lambdas, `let` narrowing. |
| N2c | N2b | Stable `.` paths and tuple positions; decided-test diagnostics and the `else:` hint. |
| N3 | N2c | Variant fields (Rule 3) with calls, completion and hover. |

Waves: N0 ∥ N1 → N2a → N2b → N2c → N3.

**Gates.** Each phase: its phases.md acceptance, then `npm run verify` by the tech-lead. End:
every row of the proposal's behaviour table, `if`/`match` equivalence over generated values, one
perf measurement against the baseline, and spec, cheat sheet, P12's early-exit sentence, reuse
index and tracker updated.
