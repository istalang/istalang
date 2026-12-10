---
status: done
---
PHASE p8b — done
SHIPPED:      6fbf20185 (plan.md § P8b, merge review items 3, 4, 5, 7, writer.ts ≤ 400):
              - Re-rolling as a pure step: written code is append-only; a run-time loop is written after its
                passes and `CodeWriter.drop` records the passes' range and the later passes' registers;
                `finish` leaves them out and renumbers registers (`DroppedCode`, functions/written-code.ts).
                `#keepFirstPass`, `CodeWriter.truncate`, `VariableRegisters.forget` and the asFirst remap of
                writer state are gone. A let-go of a dropped register is nothing; any other read is `unreachable`.
              - One shape function: `shapeOf` (folding/classes.ts) for classes and passes; `heldAlike` gone
                (memberOf's register table carries each pass's own entries into it).
              - `classSlots` (folding/index.ts): one memo'd slot policy for code and `sharedExtern`, `allAlike` for both.
              - `VariableRegisters` owns its key (typeKey injected; `declare`/`registerOf` take `{type, scope?}`).
              - writer.ts 399 lines; tsm.json: folding/unfolded.ts a unit (UnfoldedCode stays beside its schema).
              Measured: release module 510,226 B raw / 57,171 B brotli, byte-identical to P7 (same sha1).
              Sweep (slow, 6 slices, 2096 tests), lowering/live/codegen/definition quick tests, typecheck, biome ci,
              depcruise, cohesion, citations, knip: pass.
DEVIATED:     sharedExtern shares `classSlots`, not the whole `Sharing` (externs have no registers/instances);
              identical signature columns now share one slot.
PLAN IMPACT:  P8a rebase: folding/index.ts `sharedExtern`/`classEntry` and the `{kind:'slot', ...}` signature slot,
              aligned.ts imports from folding/operands.ts. writer.ts is at 399: its next growth needs a split.
DEFERRED:     none
DEBT FILED:   none (review nit `placedAt` is Q230's punning)
QA:           skipped (lead's brief): structural, covered by the fold-on/off sweep, supplier-folding and field-loop-bodies tests.
REVIEW:       nivu: "VERDICT: approve … QUALITY: must fix none. … NIT aligned.ts: the new `placedAt` is a third way of
              reading "the label id a Written places", next to `placedLabels` and `entersInside` … ROOT CAUSE / DESIGN
              The fix goes to the cause. The rollback existed only because truncation reused register and code numbers,
              which forced every by-register map to be remapped. With an append-only log plus a derived "kept" view at
              finish, that whole class of bug can't happen."
RISK:         `shapeOf` per pass encodes the whole register table (passes × registers); fine for supplierForm, watch
              compile time on entries with very many registers and passes.
