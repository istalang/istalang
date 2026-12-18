---
description: kit-checker-gaps design, Type match and conditions (P2d, `checker/types/algebra`, `resolution/type-matches`, patterns) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Type match and conditions (P2d, `checker/types/algebra`, `resolution/type-matches`, patterns)

- **T7 · B100 + B101 (`research/b100-b101-field-reads.md`).** One field of a layout typed without the
  rest: names and positions from the declaration (`namedFieldsOf`), a field's type from its
  per-field entry (as `fieldNamed` reads it). `x->f` reads `f` behind the handle through it, the
  dereference's whole type computed only where `*x` is read whole (its recorded type keeps its
  meaning for lowering, lifetimes and narrowing wherever it is recorded); a struct pattern types
  only the fields it names, and exhaustiveness asks a field's type only where it splits on it.
  Built first as the seam (refactor), then the two fixes; it lands, and is released, before the
  phase's other bullets. `b100`, `b101` check.
- **T1 · B139 (D14).** An unreduced type `match` is known by the union of its cases' types, each
  `infer` at its bound, for fitting and member/template lookup: `openBoundOf`'s `knownCasesOf`
  (`wiring/program/program-type-rules.ts`) gains the `match` case, its case types read without
  on-demand resolution, a recursive case bounded as unbounded (deterministic). **[spec] §4.6**
  replaces "opaque and equal only to the same alias" with the bound. Repros `b139`–`b139d` check.
- **T2 · B902, Qp4d-1 (D21) (`resolution/type-matches`).** Root-cause first for B902: an `and` case
  matches when each part matches, bindings unioned (`infer-beside-fixed-and`). Qp4d-1: a top-level
  union case holding `infer` beside fixed members is an error by extending 5892 (which refuses
  `exactly U` for the same distribution reason), with its `match (T,)` hint; no new code. **[spec]
  §4.6** says so.
- **T3 · B170 (D15), B176 (one emptiness reading).** A written meet empty for every instantiation is
  reported at the type, `Int & String` included (D15: `U & { y: String }` under `U: { x: Int }` is
  empty, struct types being exact, §8.5), through the emptiness algebra
  (`types/algebra/emptiness`), suggesting the meet that holds (`U & { x: Int, y: String }`). A meet
  that instantiation empties keeps its written spelling (`aliasedAs {kind: 'operator'}`), so B176
  reports `Expected Int & (Int,), found Int`, never `Never`. Breaks: such parameters become errors.
- **T4 · B242 (D20).** A mapped entry over a member parameter is 5135 at `[P in K]`
  (`types/written/keys/key-types.ts` `isKey`'s member-parameter branch reports instead of yielding
  the error type).
- **T5 · B257, B700 (patterns).** Open-part coverage folds a complete literal set of a finite base
  (`Bool`, a literal union) into the base (B257: `case true`/`case false` then `case Bool` warns
  5401 as over `Int | Bool`). A pattern's named type is resolved, and 5416 reported, in one place
  before selection by member (B700: `taking/parts.ts`'s `genericAliasPattern` runs before
  `walk/selecting/downcasts.ts` rules the case out).
- **T6 · B600.** A spread in a struct literal reads a shape-constrained parameter's fields through
  its shape (`S["x"]`, §8.6), the write rule then deciding (5840 under `x: Int`): `update-copy`
  checks where the shape allows it.
