---
description: P2 spike — how annotation reads fold, re-roll and resolve opaque passes; read before changing annotation-reads lowering
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-21
last_updated: 2026-12-21
tags: [research, annotations, lowering, folding]
---

# P2 spike: annotation reads

Questions the plan asked, answered by running code (scratch programs, then
`src/compiler/lowering/flow/annotation-values.test.ts`).

- **Bounds check the call.** `A: { [_]: _ }`, `S: { [_]: _ }`, `K in keyof(S)` give 5134 for a
  non-struct `A` or `S` and 5131 for a non-key `K` with no new diagnostic. Cost: a `{ [_]: _ }`
  shape admits structs only, so enums are out (decided with the lead).
- **5144** (a type parameter named only where declared) fires on a body of `none`. Writing the body
  as a call of itself names every parameter and makes a function value of `annotation` right: the
  call inside is the computation at the instance's own type parameters.
- **Folding and re-rolling.** Constants differ by pass and instance through `constant` slot items
  (tables/folding/operands.ts), so annotation values need nothing new. But a `none` written by
  `noneOf` is not a constant: passes reading `none` and passes reading an annotation were not alike,
  so `columns<A>` and `columns<B>` stayed two entries. Writing every one-value member held in a
  union (`none`, a literal) as the union's constant, in `memberValue` (values/members/holdings.ts),
  folds them: one shared entry, each pass its own value.
- **Opaque pass.** The shape's "other fields" pass is only checked opaque; lowering writes each
  instance's concrete passes, so `K` is a literal there and the lookup is by name, as for a known
  struct. Covered by a `S: { x: Int, [_]: _ }` loop over two structs.
- **Declaration annotations naming `T`** are laid out with the declaration's substitution
  (`substitutionFor(typeParameters, arguments)`) passed to `constantValue`'s `concrete`; a field's
  name none (§5.5), so they take the empty substitution.
