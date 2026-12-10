---
status: done
---
PHASE p2d — done
SHIPPED:      Structural (2e7ca6b99 a pass's code stands alone, labels resolved at finish; c37b0d939 a pass's
              blocks laid out together, its `?`/return exits among them).
              Behavioural (0270335c4, 202d7f58a, d419b5162, 3e03908fe), Definition v16:
              - In an instance of a generic declaration, a field loop whose passes align (read as the first's:
                own registers and labels canonicalized, registers held alike, foldable operands blanked) runs
                at run time: the first pass's code once per field, a counter register, every slot-able operand
                read from a `passes` item at the counter (`{slot, pass}`), alike or not, so 1-field and
                N-field structs of one representation lower the same code (`Sharing.alike`: a class's
                `allAlike`, a loop's passes never). Nested loops align once the inner ones run at run time.
              - Comprehensions: one `make` past the loop → `blankStruct` + a `store` per pass at a `field`
                item; `structMade` stores the literal fields (`storeFields`).
              - Definition: `passes`/`field` items, `slotRead.pass`, `blankStruct`, `structField.field` and a
                place step's field from a slot; validation checks pass slots (kind, equal counts per counter).
                Codegen: `d[k][rN]`, `passes` baked as arrays in `dictionaryTableLines`.
              - Own items stay off the Definition: lowering's `unfoldedFunction` (folding/unfolded.ts) carries
                them to `folded`, which puts them first in each instance's dictionary.
              - Entries run with no closure (starts, suites) keep loops unrolled (`LoopHost.instantiated`).
              - Fixed on the way: P2c's `intoUnion` fold of an operand already read by pass.
              Measured on supplierForm vs bundle-shrink 8b173894e (P2c): code entries 735 → 709; reached JS
              812,277 → 755,853 B; minified 404,914 → 384,002 B; min+brotli 49,017 → 47,336 B; built module
              1,980,795 → 1,858,833 B. views.build 23 → 22, model.read 27 → 24, model.seen 18 → 11,
              Group.make 11 → 9. Change p50 0.781 ms (P0 0.771). Ceilings lowered (Group.make added),
              codeCeiling 709. Representation-tuple check: grouping every reached entry by (declaration,
              instruction count, registers' representation + borrowing) finds no two field-loop entries alike;
              the only alike groups are overloads (distinct declarations) and scope/derive (no field loop,
              pre-existing).
DEVIATED:     Every slot-able operand of a run-time loop reads by pass, not only those differing: without it
              {x:Int} and {x,y,z:Int}, or {Foo,Foo,Foo} and {Foo,Foo,Bar}, split (the acceptance's "per
              representation tuple"). Run-time loops only in instances of generic declarations: a suite holding
              a field loop crashed folding (an entry run with no closure has no dictionary).
PLAN IMPACT:  Definition v16 (P2c took v15). Slot kinds now include `field` and `passes`; a slot operand may carry
              `pass`. P4 (codecs) can lean on run-time field loops for per-field codec code.
DEFERRED:     none
DEBT FILED:   Q227 (slot-read fields not range-checked, loop count vs passes items), Q228 (comprehension recognised
              from lowered shape, handed over via `comprehendedInto`).
QA:           VERDICT: pass. VIOLATIONS: None. Folding acceptance: same<S: {[_]: Foo|Bar}> over {Foo,Foo,Bar},
              {Foo,Bar,Bar}, {Bar,Foo,Foo} folds to one entry (main.same<_>), and the three instances' values are
              correct. Field-loop suites pass unchanged. Supplier ceilings pass, reached total 709: views.build 22,
              model.read 24, model.Group.make 9, model.seen 11. npm test 518/519 files green, the one failure
              test/examples.test.ts FormBuilder tsc --strict (MODULE_NOT_FOUND, worktree has no
              node_modules/typescript, as P2a/P2b). Typecheck, biome, depcruise, cohesion clean. Format v16. Not
              run: verify, test:full, test:std. E2E added: field-loop-bodies.test.ts (heap values per pass, a
              closure over a pass variable, await in a pass, nested loops over structs of different field counts
              incl. empty, return out of a nested pass, same Foo|Bar values). UNCOVERED: "one entry per
              representation tuple" only through ceilings, not exhaustively; snapshot restore mid-pass; FormBuilder
              tsc --strict (environment).
REVIEW:       Re-review @ 3e03908fe: APPROVE. 1. items: fixed (unfoldedFunction keeps them off every persisted
              schema; classEntry strips them). 2. rollback: fixed (#keepFirstPass one owner; the reason for not
              compacting at finish holds). 3. pass key: fixed (layout.ts owns passKey/chainsOf). Measurements and the
              representation-tuple grouping answer both questions. nit (optional): unfolded.ts picks externFunction by
              position — not taken: a swapped union gives two `code` branches, which zod's discriminatedUnion refuses
              at module load, so it can't swap silently. Debt stays filed: Q227, Q228.
              (First pass: changes required — items in the persisted schema, rollback spread over three owners, pass
              key spelled twice; nit scopeOf memo; all answered in 3e03908fe.)
RISK:         Writer state keyed by register or block must join `FlowWriter.#keepFirstPass`. Every operand of a
              run-time loop reads by pass, so a fixed callee becomes a dictionary call per pass (p50 held). A biome
              error in src/live/built-tables.test.ts predates p2d (0e030ed8e).
