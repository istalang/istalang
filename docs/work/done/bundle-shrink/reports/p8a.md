---
status: done
---
PHASE p8a — done
SHIPPED:      One instance key, one slot shape (plan.md § P8a, dola's merge-review items 1, 2, 6, 8, 9, 10).
              - 4bad11f15: `InstanceReference` is `{kind:'entry', function} | {kind:'instance', dictionary}`
                (tables, `instance` items `{kind:'instance', instance}`, transients, snapshot); the runtime calls one
                through `Run.callInstance` → `callValue` (`Run.call` gone, arity invariant stated); `Instances` keeps
                entry closures and the dictionaries' (`ofEntry`, `ofDictionaries`, compiled code's `I`); transients
                keyed by instance. Every slot-able operand is `orSlot(fixed)` with a tagged `{kind:'slot', slot, pass?}`,
                one test `isSlot`, one reader each in operands (`slotUse`), codegen (`operandRead`), validation
                (`inInstance`). Code operands: entry | instance | own | slot; codegen derives a fixed instance's entry
                (`instanceEntry`) and a slot's common entry (`slotEntryOf`) for direct calls. Parked location: one rule
                in traces.ts (`instructionLocation`). `dependency-layers.mjs` codegen → definition only. Splits:
                folding/sharing.ts (Sharing, MemberScope, PassItem, allAlike), codegen/instructions/holders.ts.
                Formats: Definition 18, run tables 3, snapshot 4. Docs: architecture.md, definition.md (history v17,
                v18; Run tables link), codegen.md, runtime.md, reuse docs; stale build.ts banner and snapshot comment.
              - a9ec1401a: validation refuses a closure whose entry isn't its dictionary's; finding 2 (isSlot everywhere).
              - 9892f157c: review debts paid (InstanceRead a union; orSlot refuses a slot-tagged fixed form; tracedOf in
                waiting.ts, where cohesion places it).
              - ac06f5be3 (QA): src/definition/instance-reference.test.ts.
DEVIATED:     Closure values keep `{function, dictionary?}` as their call layout (lead's decision A), persisted too:
              making Definition constants / snapshot closures carry the reference needs the dictionaries table inside the
              value codec, too wide here. Held by validation; definition.md states it. `instanceRunning` and the
              closure renamer in `Renumbering.instance` remain as that layout's price.
              The reference walk walks an optional as its inner schema (it flattened `instanceReference.optional()`,
              losing its identity, so types' `dispose`/`encoder` went unrenamed).
PLAN IMPACT:  none (P8b merged first; rebased: `classSlots` yields tagged slot reads, sharedExtern uses `isSlot`).
DEFERRED:     none
DEBT FILED:   none open (debts.md P8a items paid)
QA:           kime: "VERDICT: pass VIOLATIONS None." Uncovered per kime: snapshot transient shape tested only
              indirectly; version history read as ambiguous (it is definition.md's "Version 18 …" paragraph).
REVIEW:       mida, round 1: "VERDICT: changes required" — F1 closure values keep the two-field instance (converters,
              disagreement unvalidated); F2 `typeof … === 'number'` slot tests in operands.ts, `slotUse(unknown)`;
              3 debts filed. Round 2 (a9ec1401a): "approve. F1 resolved per the lead decision … F2 fixed."
              Round 3 (9892f157c): "approve. All 3 debts are paid cleanly".
RISK:         Direct calls of unshared entries no longer pass an explicit `undefined` closure (same JS). Release
              bytes not re-measured (release-size test passes).
