---
status: done
---
PHASE p2a — done
SHIPPED:      Fold after lowering (`lowering/tables/folding/`). Every instance is lowered concretely as before. The fold pass then groups each declaration's instances and their lambdas into classes. A class's shape is its entry with name and body left out, each register as [representation, borrowed], and its foldable operands blanked. Classes are refined until the closures they make fall in one class. Each differing operand becomes a slot in one dictionary per instance:
              - `constant`: the constant
              - `struct`/`variant`/`newCell`: the type id
              - `variant`: the variant number
              - `switch`: the order of targets
              - `closure`/`call`: the dictionary (fixed, the running entry's `own`, or a slot), or for differing callees the callee's instance
              Starts, purpose-named functions and rebindable entries (so every test build) don't fold.
              Definition v11:
              - `dictionaries` table; slot operands; `ClosureOf.dictionary`.
              - Instance references `{function, dictionary?}` for a type's `dispose`/encoder and a start's `encode`.
              - Validation checks each slot's item kind, and holds every dictionary's type/variant/order item to the register's representation and parts (`perInstance`).
              Runtime and codegen:
              - `Dictionaries` gives `D` (items) and `I` (instance closures). A shared entry's prologue reads `const d = D[cl.dictionary]`. A direct call passes `I[n]`, `d[k]` or `cl`.
              - Transients are keyed by (function, dictionary, register).
              - A cell keeps its type entry (`disposing`), as a resource does, and both dispose through one `disposeAs`.
              Snapshot v3: a transient's dictionary, the cell's `disposing`, and the encoder as an `InstanceReference`.
              Removed: stencils, `TypeTable.representationOf`, `holdsStandIn`, checker parametricity (`parameterReadsOf`, `rules/parametricity/`, program-parametricity), `mockedFunctions`, prelude `@_Parametric` and the stand-ins.
              Docs updated: spec §8.1 "Compiled per instantiation"; definition.md (Generics row, Typed registers, Dictionaries section, Names, v11); codegen.md; runtime.md; architecture.md; docs/reuse.
              Measured on supplierForm (`npm run bench -- src/live/form-builder.bench.ts`), P0 → P2a:
              - code entries: 1383 → 772
              - reached JS: 1,667,276 → 915,876 B (−45%)
              - minified: 819,054 → 458,637 B (−44%)
              - min+brotli: 56,115 → 50,922 B (−9%)
              - built module: 4,036,520 → 2,421,607 B (−40%); its brotli: 434,539 → 353,341 B (−19%)
              - generic code entries: 973 / 1,376,824 B → 362 / 626,440 B
              The two rules, as zara asked:
              - representation rule (shipped): 772 code entries, 915,876 B reached JS
              - lifetime-class rule: 712 entries, 821,354 B, measured by the P2a scratch experiment only; not built
              Change p50 against P0's 0.771 ms:
              - 0.685 ms at 81495d52e (0.89×)
              - 0.739 ms after the review fixes (0.96×)
              Both are within run-to-run noise, and well under the 1.5× gate.
              Largest groups left unfolded (entries the same declaration still has, by bytes):
              - views.build: 31 entries, 173,619 B
              - model.read: 28, 75,021 B
              - model.seen: 19, 44,210 B
              - model.List.make: 14, 37,367 B
              - json._toJson: 23, 29,483 B
              - model.Group.make: 11, 25,522 B
              - json._fromJson: 8, 23,681 B
              - model.setJson: 7, 12,803 B
              - json.Optional.fromJson: 3, 11,605 B
              - prelude._cursor: 12, 11,480 B
              - json.toJson: 12, 8,830 B
              Their code differs structurally per type: type reads (field loops, unions, codecs), which is P2b/P2c's scope.
DEVIATED:     1. Instance references are a `{function, dictionary?}` table reference, not a closure constant (design.md §2, Contracts row). Dictionaries are a Definition table of their own, not constants. Runtime state and the snapshot hold the reference too; it becomes a closure only when called.
              2. Transients are keyed by (function, dictionary, register), not by the closure (design.md §6).
              3. `parameterReadsOf` and the checker's parametricity were deleted, not kept as the "why it doesn't fold" query (design.md §3): folding never reads them, so they were dead.
              4. `mockedFunctions` and `@_Parametric` were deleted too.
              5. Closure `==` ignores the dictionary: `body` already equates instances, and a dictionary is a function of its instance.
              6. A shared entry's name spells `_` where its members' names differ (`/pkg/main.wrap<_>`).
              7. Test builds never fold: every entry is rebindable there.
PLAN IMPACT:  design.md §2, §3, §6 and the Contracts "Instance reference" row, and plan.md § P2a ("closure constants", "transients keyed by the closure"), describe the replaced model. They need the lead's edit before P2b is re-scoped (reviewer round 2).
              Later phases add slot kinds in two places: `folding/operands.ts` `foldables` and `DictionaryItem`. A shared register's type is one member's, so a reader that needs the instance's type reads the slot (`builtTypeOf`).
              P3's witness tables extend the snapshot, which now persists `InstanceReference`.
DEFERRED:     none
DEBT FILED:   Q221 (a shared entry's name is spelled by re-parsing its members' names); Q222 (no fold-on/off differential sweep). Q220 and P54 closed: their subjects were removed.
QA:           zeli: "VERDICT: pass. I recorded `herd verdict p2a approve`. VIOLATIONS: None. I probed these through shared entries, each equal to the concrete build: `==`, printing, `json.encode`/`decode` and `any` trait objects; map keys, enum variants and function-value equality; disposal order of shared structs; transients per instance across snapshots. E2E TESTS ADDED: in `src/compiler/lowering/tables/folding/folding.test.ts`. Map keys, `any(Shown)` conversion and the JSON encode/decode round-trip of values built in a shared entry equal the concrete ones. Function values of one body are `==` across instances, and different captures keep them apart. A disposable held in a shared entry is disposed in reverse creation order, with `Lease` and `Other` folded into `wrap<_>`. An async transient stays per instance (outcome 212, not 211 or 222) across three separate runtime restores from the snapshot, with `tally<_>` folded. UNCOVERED: change p50 (dev's report item); `npm run lint` (ESLint JSON env failure, so depcruise wasn't checked); full e2e suite not run per QA rule."
REVIEW:       noza, round 1: "VERDICT: changes required". The items were:
              1. Register types mean two things in a shared entry, and validation doesn't hold slot items to the register's type.
              2. Two instance shapes: `InstanceReference` in the Definition, closure values in runtime and snapshot.
              3. DRY: "the built type" read in 5 places, and 3 hand-rolled stringifications (use `encodeJson`).
              4. Stale docs: design.md, architecture.md:501, tracker P54.
              Round 2: "VERDICT: approve with debt. Resolved: register-type contract (perInstance validation, 4 tests); one instance shape (InstanceReference everywhere; cells keep their type like extern objects, one `disposeAs`); `builtTypeOf` one home, `encodeJson` everywhere; architecture.md and P54 fixed. Still open (doc, lead-owned, before P2b's re-scope): design.md §3/§2/Contracts row/§6 and plan.md § P2a describe the replaced model. Nit: `newCell` with a slot `type` has no part check." The nit is applied: `newCell` is checked as `struct` is, with a test.
RISK:         Folding's correctness rests on the `foldables` table listing every operand whose meaning differs per instance (Q222). A new instruction operand naming a type, constant or function must join that table or be part of the shape; otherwise it folds wrongly. depcruise wasn't run by QA; I ran it (clean). The test/examples FormBuilder tsc failure is environmental: the worktree has no node_modules/typescript.
