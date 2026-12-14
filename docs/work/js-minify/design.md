---
description: the final shape js-minify builds — definition/analysis/, the compiler/optimizer pass and its invariants, plain values owning nothing, codegen's structured control flow — read before building or examining a js-minify phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-14
last_updated: 2026-12-14
tags: [design, optimizer, codegen, lifetimes]
---

# JS minify — design

## Pipeline

```
checked program ─lower─▶ Definition ─optimize─▶ Definition ─codegen─▶ JS module
```

`compiler/compile.ts`, the coordinator, calls `optimize` on what each lowering entry returns. The
optimized Definition is the program: it is what is encoded, hashed, deployed and built, so debug
and release builds stay one program of one hash, and snapshots only ever pin post-pass registers
and labels. The Definition's shape and format version are unchanged.

## `definition/analysis/` — Definition-level dataflow, one home

Landed by visible-copies, except `cfg.ts` (P3):

| Module | Gives | Read by |
|---|---|---|
| `forward.ts` | `forwardAnalysis` (forward solver), `owningIn` | verifier, pass, codegen |
| `liveness.ts` | `liveBefore`: registers read on some path after an instruction (backward solver) | pass (coalescing, dead code, compaction), codegen (`unwinding.ts`) |
| `empty-registers.ts` | `emptyBefore`, `mayOwning` | pass (exact let-gos), codegen (catch, clears) |
| `cfg.ts` (P3) | dominators, loop forest, `reducible`, over `successorsOf` and `foundation/structures/graphs/` | codegen (structurer) |

Per-instruction facts stay in one table, `definition/instructions/effects.ts`: `effectOf`
(ownership effect) and `mayPanic`. The pass reads that table; it keeps no second classification.
Successors have one home, `successorsOf` (`instructions/instruction.ts`). Each analysis is memoized
by its immutable code entry.

## `compiler/optimizer/` — the pass

`optimize(definition: Definition): Definition`, per code entry, deterministic. `index.ts` is the
coordinator: it runs a fixed list of transformations to a fixpoint and alone knows their order;
each transformation is one module that takes a code entry and its analyses and returns a code
entry, knowing nothing of its neighbours.

| Transformation | Does |
|---|---|
| exact releases | drops from `letGo`/`releasing` every register `emptyBefore` says no path owns |
| coalescing | a copy or move out of a register dead after it becomes the register itself, both ways (source renamed to destination, destination to source) |
| dead code | removes an instruction whose result is never read, that may not panic (`mayPanic`), and whose definition and release reach no disposable |
| threading | retargets a jump to a jump; removes a jump to the next instruction (this rule's one home) |
| compaction | renumbers registers and labels densely, in first-use order |

Invariants every transformation keeps (tests run the verifier after the pass):
- **Valid in, valid out.** The verifier passes on the result; every `letGo` marked `lastUse` stays
  true.
- **Observable releases stay put.** A definition or release of a register whose type reaches a
  disposable (`reachesDisposable`) is never deleted or reordered: disposal order is semantics.
- **Barriers.** Lend and transient registers (`lendRegistersOf`, `transientRegistersOf`) are never
  renamed, coalesced or dropped; `rebound`, `contextConstant` and `park` are barriers no code
  moves across. A `given` jump is never retargeted (traces find a body's start from it).
- **Debug spans stay parallel** to instructions: deleting an instruction deletes its span.
- **Parameters an entry owns** (`ownsParameters`) start every analysis as owned.

## Plain values

`lifetimeOf(type) === 'plain'` means the register owns nothing. The verifier's `owningIn`
excludes plain registers; lowering's writer emits no `letGo`, `releasing` entry or `hold` for
them; the pass coalesces plain copies like any other. One rule, held by the verifier, lowering
and codegen alike, where today the verifier tracks plain registers that codegen ignores.

## Codegen's control flow

`codegen/` prints, it decides nothing the Definition or the analyses don't say.
- A non-frame code entry whose CFG is reducible prints structured: blocks in dominator-tree order,
  a loop per loop-forest header, two-way branches as `if`/`else`, `switch` instructions as JS
  `switch`, other edges as labeled `break`/`continue` (the "Beyond Relooper" stackifier scheme).
- A frame entry (it parks, so it resumes by `pc`) and an irreducible CFG keep
  `for (;;) switch (pc)`.
- Debug information is unchanged in content: one line per instruction, the same frame facts.
