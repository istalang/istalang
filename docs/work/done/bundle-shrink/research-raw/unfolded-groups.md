---
description: why supplierForm's largest generic declarations still have many entries after P2a's folding, by cause, with evidence and byte estimates — read before scoping or implementing P2b–P4
owner: tech-lead
status: active
applies_to: compiler/lowering/tables/folding
last_verified: 2026-12-09
last_updated: 2026-12-09
tags: [research, folding, dictionaries]
---

# Unfolded groups after P2a

Brief: for `supplierForm`, classify why the 11 largest declarations' entries stay apart after
folding. Method: lowering's input to `folded()` dumped by a Node loader hook, class
computation re-run in Python with one cause relaxed at a time (it reproduces the bench's
counts exactly). Bytes: raw emitted JS of each class's largest member (estimates). Line
refs: `examples/FormBuilder/forms/views.ista`, `model.ista`, `src/stdlib/json/json.ista`,
`src/stdlib/prelude/prelude.ista`.

Causes: **f** register representation (legit under the rule); **a** field loop unrolled per
type; **b** `T?` flattening, so its layout depends on `T`; **d** derived codec per-type code;
**e** `keyof` literal union to `String`; **g** a closure's target didn't fold, so its caller
splits; **h** a field loop's variable gets a fresh register only when the pass's type
changes (register numbers drift); **vf** `variantField.variant` not in `foldables`;
**c** trait call to a different callee shape: **not found**.

## Per declaration

- **views.build** 31 (99 instances). f 3 (views:133 `_maybe(self.value) ?? none`, Bool/String/Int/Float vs inPlace); vf 1 (views:133/173, `None`'s slot moves with the union's spelling); b 2 (`.draw` `switch [22,29]` vs `[22,22,40]` vs `[22,22,22,46]`); g 6 (`build` identical in all 12, splits through `draw`); a 1 (views:342, 179 vs 225 instr); e 1 (views:339 `tag.seen()` → `String?`). Steps f→25, vf→23, b→19, a→18, e→17.
- **model.read** 28 (40). a 5 (model:134 struct field loop, 29…374 instr); f 11; h 2 (`struct.fields [13,25,37,48]` vs `[13,25,36,48]`); b 2 (Field.read model:83/86 re-tag switch); vf 1; a+e 1 (Variant.read model:339/344). Steps 28→17→16→14→6.
- **model.seen** 19 (40). a 5 (model:128); f 4; h 2; a+e 1 (model:325/329); b 1 (Hidden.seen model:386: `variant` wrap vs `move` by whether `N.Seen` is optional). Steps 19→15→13→6.
- **model.List.make** 14 (30). vf 4 (model:209/221/229/246, `None` at index 0 or 1 in `Array<X>?`); f 3; g 3; b 1 (model:228 `x` wrapped or not). Steps 14→10→8→6→5.
- **json._toJson** 23 (39). d 15 (`synthesized/boundary/encoder.ts`, instruction count follows the type's structure); f 7 (json:70). 23→16.
- **model.Group.make** 11 (14). a ≈5, b ≈3 (model:123 `S[K].make(graph, data?.[K])`: unrolled, per-field `variant` wrap); f 2. 11→9→1.
- **json._fromJson** 8 (18). d 7 (`decoder.ts`). 8→1.
- **model.setJson** 7 (12). f 4 (model:99); b 2 (model:100 `Entry{value: v}` widening literal-union `T` to `T?` re-tags). 7→3→1.
- **json.Optional.fromJson** 3 (4). f 2 (json:176). 3→1.
- **prelude._cursor** 12 (170). f 5 (`.next` prelude:1020); g 5 (`_cursor` identical in all 85). 12→7→2.
- **json.toJson** 12 (34). f 7 (json:117/123); vf 1; b 2 (json:121/123 `switch [1,7]`/`[1,7,7]`/`[1,7,7,7]`). 12→5→4→2.

## Totals (168 entries, ≈451 KB raw; 43 if one entry per source function)

| Cause | Entries | ≈Bytes |
|---|---|---|
| f representation | 56 | 107 KB (primitives 16/50 KB; reference kinds JS holds alike 22/23 KB) |
| a field loops | 18 | 62 KB |
| b `T?` flattening (+e) | 13 (+3) | 49 KB |
| d codecs | 22 | 37 KB |
| vf | 8 (5 alone) | 30 KB (12 KB alone) |
| h register drift | 4 | 9 KB |
| g closure refinement | 14 alone | 24 KB alone |

Cheap wins: a closure's target from a slot as calls already take it (−14 entries, −24 KB,
and the refinement fixpoint goes); `variantField.variant` foldable (−5, −12 KB); one register
per field-loop pass (−4, −9 KB).

## Folding code quality (passed on the way)

1. Sentinel `-1` as a function id (`index.ts` `[own = -1]`, `instances.ts` `[shared = -1]`).
2. `variant`'s number folds, `variantField.variant` doesn't: a double standard.
3. A call takes a differing callee from a slot, a closure must name one entry: the
   refinement fixpoint in `classes.ts` exists only for that.
4. `unsharedOf` collects references through a side-effecting `renumbered` callback, as
   `referencesIn` in `reached.test-kit.ts` does: one production reference walk belongs in
   `definition/`.
5. `typeNaming` hand-lists where a type names a function, bypassing a schema walk.
6. `naming()` reuses `sharedOf` with a one-member sharing and `slot: unreachable` as a renamer.
7. `index.ts`: `functionKeys: []` built to be destructured away; `own_` naming.
8. `classes.ts` `entry.body ?? index`: undefined `body` punned as "family root".
9. `alike()` re-encodes JSON per comparison.
