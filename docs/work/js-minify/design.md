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
| `liveness.ts` | `liveBefore`: registers read on some path after an instruction (backward solver over a `RegisterUses`) | pass, codegen (`unwinding.ts`) |
| `empty-registers.ts` | `emptyBefore`, `mayOwning` | pass (exact releases), codegen (catch, clears only) |
| `cfg.ts` (P3) | an adapter of `foundation/structures/graphs/`'s `reversePostorder`, `dominatorsOf`, `loopsOf` (headers and `reducible`) to `successorsOf`, as `controlFlowOf` | codegen (structurer) |

Per-instruction facts each have one home: successors `successorsOf`, reads and writes `operandsOf`,
ownership effects and `mayPanic` the effects table (`definition/instructions/effects.ts`). The pass
derives its one `RegisterUses` from `operandsOf` and memoizes it with its liveness by the immutable
code entry; it keeps no third read/write classification.

## Editing code — one primitive in `definition/`

Every transformation edits a code entry through one module beside `references.ts`'s `renumbered`,
which already walks every register and label reference:
- `withoutInstructions(code, deleted)`: deletes positions, remapping every label (labels are
  positions), the debug spans, and frame `parkedAt` labels in step;
  a label at a deleted instruction moves to the next kept position, sound only because every
  deletable instruction (dead code, a jump to the next) falls through;
- `withRegisters(code, mapping)`: renames and renumbers registers, register entries in step.
No transformation remaps a label, span or register by hand.

## `compiler/optimizer/` — the pass

`optimize(definition: Definition): Definition`, per code entry, deterministic. `index.ts` is the
coordinator: it runs a fixed list of transformations to a fixpoint and alone knows their order;
each transformation is one module that takes a code entry and its analyses and returns a code
entry, knowing nothing of its neighbours.

| Transformation | Does |
|---|---|
| exact releases | drops from `letGo`/`releasing` every register `emptyBefore` says no path owns (the rule's one home: codegen no longer filters let-gos) |
| coalescing | a copy or move out of a register dead after it becomes the register itself, either way (source renamed to destination, or destination to source), only between registers of the same `RegisterEntry` type and `borrowed` flag |
| dead code | removes an instruction whose result is never read, that may not panic (`mayPanic`), and whose definition and release reach no disposable |
| threading | retargets a jump to a jump; removes a `jump` instruction to the next instruction (the rule's one home: lowering no longer elides them) |
| compaction | renumbers registers densely in first-use order (the rule's one home: lowering's `DroppedCode` keeps no register half); instructions are never reordered, so labels change only through deletion |

Invariants every transformation keeps (tests run the verifier after the pass):
- **Valid in, valid out.** The verifier passes on the result; every `letGo` marked `lastUse` stays
  true.
- **Observable releases stay put.** A definition or release of a register whose type reaches a
  disposable (`reachesDisposable`) is never deleted or reordered: disposal order is semantics.
- **Barriers.** Lend and transient registers (`lendRegistersOf`, `transientRegistersOf`) are never
  renamed, coalesced or dropped; `rebound`, `contextConstant` and `park` are barriers no code
  moves across. A `given` jump is never retargeted (traces find a body's start from it).
- **Parameters an entry owns** (`ownsParameters`) start every analysis as owned.

Tests build through it: `compile.test-kit.ts` lowers and optimizes, so behaviour tests run what
ships; one equivalence sweep alone runs unoptimized code, against the optimized.

## Plain values

`lifetimeOf(type) === 'plain'` means the register owns nothing. The verifier's `owningIn`
excludes plain registers; lowering's writer emits no `letGo`, `releasing` entry or `hold` for
them. Codegen keeps only the spelling of a plain copy (a bare assignment); its plain let-go and
hold filtering goes. The pass coalesces plain copies like any other.

## Codegen's control flow

`codegen/` prints, it decides nothing the Definition or the analyses don't say.
- A non-frame code entry whose CFG is reducible prints structured: blocks in dominator-tree order,
  a loop per loop-forest header, two-way branches as `if`/`else`, `switch` instructions as JS
  `switch`, other edges as labeled `break`/`continue` (the "Beyond Relooper" stackifier scheme).
- A frame entry (it parks, so it resumes by `pc`) and an irreducible CFG keep
  `for (;;) switch (pc)`.
- **Edges have one seam.** Every control printer (`jump`, `branch`, `switch`, the taken edges of
  `contextConstant` and `rebound`) writes an edge through `codegen/control/edges.ts` (`to`, `away`, `branch`, `dispatch`), never `pc = …` itself.
  The switch form's implementation writes `pc = target; continue`, or nothing when the target is
  the next instruction (codegen's fallthrough, a printing rule distinct from the pass's removal of
  `jump` instructions); the structured form's writes the `break`/`continue` its nesting gives, or
  nothing. Printers don't know which form they print in.
- Debug information is unchanged in content: one line per instruction, the same frame facts.

## Ownership of shared files

| File | Owner | Others |
|---|---|---|
| `codegen/entry.ts` printing, `codegen/control/` (edge seam `edges.ts`) | P3 (merged) | P2 removes only the let-go use of `emptyBefore` |
| `codegen/instructions/holders.ts` | P1 (plain filtering), then P2 (let-go filter) | P3 none |
| `src/live/release-size.test.ts` limits | tech-lead after each merge | each phase lowers them on its own branch |
| `foundation/structures/graphs/`, `lowering/flow/layout.ts` | P3 | — |
| `lowering/flow/writer.ts`, `lowering/functions/code/written-code.ts` | P1 (plain), then P2 (jumps, `DroppedCode`) | — |
