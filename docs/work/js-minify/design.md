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

Landed by visible-copies, except `cfg.ts` (P3) and `borrows.ts`, moved from `validation/` (P2):

| Module | Gives | Read by |
|---|---|---|
| `forward.ts` | `forwardAnalysis` (forward solver), `owningIn` | verifier, pass, codegen |
| `liveness.ts` | `liveBefore`: registers read on some path after an instruction (backward solver over a `RegisterUses`) | pass, codegen (`unwinding.ts`) |
| `empty-registers.ts` | `emptyBefore`, `mayOwning` | pass (exact releases), codegen (catch, clears only) |
| `borrows.ts` | `borrowSources`, `ownersOf`: what a borrowed register borrows from, at any depth | verifiers, pass (early releases) |
| `cfg.ts` (P3) | an adapter of `foundation/structures/graphs/`'s `reversePostorder`, `dominatorsOf`, `loopsOf` (headers and `reducible`) to `successorsOf`, as `controlFlowOf` | codegen (structurer) |

Per-instruction facts each have one home: successors `successorsOf`, reads and writes `operandsOf`,
ownership effects and `mayPanic` the effects table (`definition/instructions/effects.ts`). The pass
derives its one `RegisterUses` from `operandsOf` and memoizes it with its liveness by the immutable
code entry; it keeps no third read/write classification.

## Editing code — one primitive in `definition/tables/code-edits.ts`

Every transformation edits a code entry through one module, over `references.ts`'s `renumbered`,
which already walks every register and label reference:
- `editedCode(code, edit)`: each instruction replaced by what `edit` gives, none (deleted), itself,
  or several (added before it); every label (a position), and the debug spans, in step. A label at
  a replaced instruction lands on the first it gives; one at a deleted instruction on the next one
  kept, sound only because every deletable instruction falls through (a jump to the next, dead
  code) or no path reaches it. A frame's `parkedAt` is a `park`'s position, runtime state the pass
  never meets: it runs before the Definition is hashed, so before any frame exists.
- `withRegisters(code, rename, registers?)`: renames registers, the table given anew.
No transformation remaps a label, span or register by hand.

## `compiler/optimizer/` — the pass

`optimize(definition: Definition): Definition`, per code entry, deterministic. `index.ts` is the
coordinator: it runs a fixed list of transformations to a fixpoint and alone knows their order;
each transformation is one module that takes a code entry and its facts (`entry-facts.ts`: owning,
pinned and observable registers, liveness, writers, labels, borrow chains, all derived per version
of the entry) and returns a code entry, knowing nothing of its neighbours. Which registers an
instruction reads, writes and lets go of is `operandsOf`'s and `effectOf`'s; whether it is pure
(writes only from what it reads and moves, raises no panic, calls nothing) is the effects table's
`isPure`.

| Transformation | Does |
|---|---|
| unreachable code | removes what no path from the entry reaches, such as let-gos after a `return`'s jump |
| exact releases | drops from `letGo`/`releasing` every register `emptyBefore` says no path owns (the rule's one home: codegen prints a let-go as it stands) |
| early releases | `s = make(…); letGo d; d = move s`, only let-gos between and no label: the let-go of `d` moves above the make, unless the make reads `d` or a borrow of it, so the two registers coalesce |
| coalescing | a copy or move between registers never live apart (no write of one where the other is live after, a let-go counting as a read) becomes one register, the other merged into it, a parameter or capture always kept; only between registers declared alike (type and `borrowed`) |
| dead code | removes a pure instruction whose register it alone writes and nothing reads but a let-go, letting go of what it moved in; never where a value may reach a disposable |
| threading | retargets a label naming a `jump` to that jump's target; removes a `jump` to the next instruction (the rule's one home: lowering writes every jump) |
| compaction | after the fixpoint, renumbers registers densely: parameters and captures first, then in the order the code first names them; one nothing names goes. Instructions are never reordered, so labels change only through edits |

**Lowering's dropped code declares none of its registers** (`written-code.ts`
`DroppedCode.registersLeft`), a normalization folding compares instances by: instances whose field
loops dropped different passes fold as one only if neither declares the dropped registers, and
folding runs in lowering, before the pass. The pass compacts what its own edits free. Folding after
optimizing, which would let compaction own both, was dropped by the human: nothing folds
differently, at about +5% compile time and an optimizer seam into lowering
(`research/folding-after-optimize.md`).

Invariants every transformation keeps (tests run the verifier after the pass):
- **Valid in, valid out.** The verifier passes on the result; every `letGo` marked `lastUse` stays
  true.
- **Observable releases stay put.** A definition or release of a register whose type reaches a
  disposable (`reachesDisposable`) is never deleted or moved: disposal order is semantics. Moving a
  release earlier (early releases, dead code's let-go of what it moved in) is otherwise unseen.
- **Pinned registers.** Lend and transient registers, what a write that may not happen (`taken`)
  or a `park` writes, and what the instruction a `given` skips to writes, are never renamed,
  merged or deleted: traces find a body's start from the `given`'s target, which keeps its target
  and its instruction. No release moves across a label.
- **Parameters an entry owns** (`ownsParameters`) start every analysis as owned.

Tests build through it: `compile.test-kit.ts` lowers and optimizes, so behaviour tests run what
ships; the sweep's `optimizing` row alone runs unoptimized code, programs and suites, against the
optimized.

## Plain values

`lifetimeOf(type) === 'plain'` means the register owns nothing. A register's class is one
function's (`registerClassOf`: owning, borrowed, transient or plain), which the verifier dispatches
on and `owningIn` reads; lowering's writer emits no `letGo`, `releasing` entry or `hold` for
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
