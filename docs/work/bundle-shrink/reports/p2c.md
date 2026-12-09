---
status: done
---
PHASE p2c — done
SHIPPED:      Structural (4fba2802f validation parts as a folder; b50cc7b61 folding test kit).
              Behavioural (35916c23e, e657ffa6b), Definition v15:
              - `intoUnion {dst, src, placement, type?}`: every value put into a union is one instruction; placement `itself` | `member` (variant) | `members` (per source variant: a variant, `{literalIn}` its base's, or null ruled out) | a slot (`placement` dictionary item, tables/placement.ts). Lowering: `placedIn` (members/holdings.ts); `membersIn`/`remapped` read one `destinationOf`; the switch fallback stays only for members converted on the way in (any narrowed, base into literal).
              - `literalOf {dst, src}`: a literal union as its base reads the literal its enum variant states (`variants[].literal`, types.ts); the `base` fit emits it (functions/fits/index.ts).
              - Switch folding: blanked/shared targets are the distinct ones, `order` maps each variant, so 2- and 3-member unions share one switch.
              - Checker: `instantiatedFits` keeps a step into a union the instantiation collapsed (`T` into `T?` at `T = X?`) as `into` with no conversion, so lowering emits `intoUnion itself` (Hidden.seen).
              - Codegen: `itself` a move, `member` the inline variant; runtime `intoUnion` helper only for `members`/slot placements; `literalOf` helper; P6b's baked dictionaries write placement items.
              - Validation: placements' variants, field arity, literals, inline count vs source union; `literalOf` only of literal unions.
              Measured on supplierForm vs bundle-shrink 0e030ed8e: code entries 745 → 735; reached JS 876,373 → 812,277 B; minified 436,911 → 404,914 B; min+brotli 50,409 → 49,017 B; built module 2,105,762 → 1,980,795 B. views.build 25 → 23, model.read 28 → 27, model.seen 19 → 18, model.setJson 7 → 6, json.toJson 11 → 10, model.List.make 8 → 7. Change p50 0.810 (base) → 0.79–0.81 ms. Ceilings added for read/seen/setJson, others lowered, codeCeiling 735.
DEVIATED:     Spec unchanged. A union's enum variants state their literal (types.ts) and a `literalOf` instruction exists: needed so a keyof union read as String is alike across member counts.
PLAN IMPACT:  Slot kinds now include `placement`. Definition v15 (P6b took v14). Remaining draw/read/seen splits are register representation (Bool/Int/String/Float/struct vs literal union) or field-loop length (P2d).
DEFERRED:     none
DEBT FILED:   Q226 (validation of per-instance switch order / slot placement needs each instance's register types).
QA:           p2c QA verdict: pass (herd verdict p2c approve recorded). Added src/compiler/lowering/tables/folding/optional-layouts.test.ts (T? case-binding, widen, T?? over 2/3-member unions; fails on base 26fe24d2a, passes on tip; committed in wip dd82fca63). Verified: folding tests, supplier ceilings, src/compiler+definition+codegen+runtime/run+live suites (10158 pass), test/sweep incl. fold differential, typecheck, format v15. Not run: test:full. Note: no per-decl ceilings for views.draw/Field.read/Hidden.seen in supplier-folding; I checked pairs by instruction diff only and found no split caused purely by member count (remaining are representation or P2d field loops).
REVIEW:       P2c re-review @ e657ffa6b: APPROVE. Validate on your own; second witness only.
              1 accepted: destinationOf is the one classification; remapped reads it for runs. Nit, not blocking: remapped each still asks holdingOf/narrowedInto itself instead of switching on the destination.
              2 accepted: the reason holds (one caller, tsm flags it misplaced in members/); reuse line and members banner are true.
              3 accepted: itself is a move, member the inline variant via variantOf/builtType; the helper only for members/slot. Bench numbers settle the perf concern.
              Q226 rewording is accurate (inline placements now checked; per-instance types out of reach). intoUnionAlways TSDoc now states the fact.
              Folding, validation/parts and supplier-folding tests green here (58/58). verdict recorded.
              (First pass: changes required — duplicated member classification, asBase placement, per-call helper on hot paths; all answered in e657ffa6b.)
RISK:         The `intoUnionAlways` checker step is what keeps collapsed `T?` alike; a new fit path skipping `instantiatedFits` would split those again (supplier ceilings catch it).
