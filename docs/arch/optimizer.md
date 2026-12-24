---
description: the optimizer pass between lowering and codegen — where it runs, its transformations, the one way code is edited, and the invariants every transformation keeps; read before changing src/compiler/optimizer, adding a transformation, or relying on what the compiled Definition looks like
owner: toolchain
status: active
applies_to: src/compiler/optimizer
last_verified: 2026-12-15
last_updated: 2026-12-16
tags: [optimizer, compiler, definition, lifetimes]
---

# Optimizer

`optimize(definition) → Definition` (`compiler/optimizer/index.ts`) runs on every Definition the
compiler gives, after `lowerStarts` and `lowerTests` (`compiler/compile.ts`, the
coordinator), before it is encoded and hashed. The optimized Definition is the program: debug and
release builds of one program share one hash, and snapshots only ever pin optimized registers and
labels. Its shape and format are lowering's; only its code is smaller. Tests build through it
(`compile.test-kit.ts`); the sweep's `plainBuild` and `otherBuild` rows alone run unoptimized code, against
the optimized.

## Shape

- **One coordinator.** `index.ts` runs a fixed list of transformations (`transformations/`) per code entry to a
  fixpoint, then compacts registers; it alone knows their order. Each transformation is one module
  taking a code entry and its facts and returning a code entry, knowing nothing of its neighbours.
- **Facts are derived, never kept** (`entry-facts.ts`): owning and observable registers and borrow
  chains, per version of the entry, over its register facts (`definition/analysis/register-facts.ts`:
  reads and writes, `operandsOf`'s and `writtenGoingOn`, pinned registers, writers, labels, what is
  live after each instruction and what each write meets live), which codegen's release register
  names read too, so a merge and a shared name rest on one set of rules; and over the effects table
  (`definition/instructions/effects.ts`: ownership effects, `mayPanic`, `isPure`).
- **One way to edit code** (`definition/tables/code-edits.ts`): `editedCode` replaces, deletes or
  adds instructions with every label and debug span in step; `withRegisters` renames registers. A
  label at a deleted instruction lands on the next kept one, sound because every deletable
  instruction falls through or no path reaches it. No transformation remaps by hand.
- **Optimized once per content in a process** (`shared-entries.ts`): an entry's code and the types
  it reaches, renumbered in the order a walk meets their references, key a bounded cache of what the
  pass edits (registers, instructions, spans), so the std entries every program reaches are
  optimized once. Sound because optimizing commutes with renumbering, a property the tests hold.
- **The pass is the one home** of exact releases (codegen prints a let-go as written) and of
  removing a jump to the next instruction (lowering writes every jump). Lowering's dropped code
  declares none of its registers (`DroppedCode.registersLeft`): folding compares instances by it,
  in lowering, before the pass, so that normalization stays lowering's.

## Invariants every transformation keeps

- **Valid in, valid out.** The verifier (ownership, lends, assignment) passes on the result, and
  every `letGo` marked `lastUse` stays true.
- **Observable releases stay put.** A definition or release of a register whose type may reach a
  disposable (`reachesDisposable`) is never deleted or moved: disposal order is semantics.
- **Pinned registers are untouched:** lend and transient registers, what a write that may not
  happen (`taken`) or a `park` writes, and what the instruction a `given` skips to writes, whose
  position traces read as a body's start (`codegen/program-debug.ts`). No release moves across a
  label.
- **Parameters an entry owns** (`ownsParameters`) start every analysis as owned.
- **Deterministic and settled:** each entry is optimized alone, so order changes nothing, and
  optimizing an optimized Definition changes nothing.
- **Blind to numbering:** a result depends on what an entry's references name, never on the
  numbers its tables give them, so a renumbered entry optimizes to the renumbered result.

Adding a transformation: `docs/reuse/lowering-and-ir.md`, "Add an optimization".
