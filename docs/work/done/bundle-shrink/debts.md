# Bundle shrink — debts

- [x] P8a review: `orSlot` is a plain `z.union`, so a fixed form with `kind: 'slot'` would be read as a slot by `isSlot` with no error at schema definition (the old `discriminatedUnion` threw); assert it once in `orSlot` (`src/definition/tables/dictionaries.ts`).
- [x] P8a review: `InstanceRead` puns "no closure" as the string `'undefined'` and an unknown entry as `entry: undefined`, forcing `{ ...instance, entry: instance.entry }` in `callLine`; make it a union of a known entry and a closure-only read (`src/codegen/instructions/dictionary-reads.ts`, `calls.ts`).
- [x] P8a review: `tracedOf({ tables, code: program })` in `Run` builds an object only to destructure it; take `(tables, debug)` or keep the literal (`src/runtime/run/compiled/traces.ts`).
- [x] P8a review (ac06f5be3): `definition.test.ts` "holds no instance naming an entry and a dictionary at once" is now covered by `instance-reference.test.ts` (every holder × `both`); delete it, and move the `orSlot` slot-tagged refusal test into that file's operand `describe`. Consider placing the file beside its module (`src/definition/tables/instance-reference.test.ts`).
