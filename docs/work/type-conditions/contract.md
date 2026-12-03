---
description: shared contract between type-conditions phases 2 (conditions) and 3 (traits) — file ownership and the interfaces each codes against; read before implementing phase 2 or 3, or amending their boundary
owner: tech-lead
status: draft
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [type-conditions, plan, contract, proposal-22]
---

# Contract: phase 2 ∥ phase 3

Phase 1 makes the interfaces; `docs/arch/architecture.md` then names them, and the names below are
settled there. Amendments go to the tech-lead, never to the other phase.

**Interfaces.**
- *Shape record* (phase 1's renamed `StructConstraintModel`). Phase 2 extends its entries (relation per
  entry: `within`, `extends`, `exactly`, nested shape). Phase 3 reads it read-only, in its conversion.
- *Trait record* (phase 1). Phase 3 adds `traitOf(structTypeOrShape) → trait record`, memoized by normal
  form, plus getter requirements. Phase 2 calls `traitOf` where a trait is expected and a struct type or
  shape is given (bare operand, `extends` part). Until phase 3 merges, phase 2 reports such a use with
  an existing "not a trait" diagnostic.
- *Satisfaction check* (phase 1). Phase 2 owns the condition side: member union, `within`/`exactly`,
  shapes, joins. Phase 3 owns the witness side: `conform`, witness choice, result inclusion, the
  stored-field witness.

**Ownership.**
- Phase 3: `parseTraitMember`; the formatter's trait printers; `required-members.ts`,
  `object-safety.ts`, `resolution/conformance/` witness and trait-object files; lowering `trait-objects`
  and `required-fields`; spec §8.2, §8.3, §4.2 (trait sentence), §5.4, §10.2.
- Phase 2: every other parser, binder, formatter, editor, checker and spec file P22 touches;
  `scripts/rewrite`. Its migration leaves trait fields alone.

**Merging.** The first phase to finish fast-forwards the branch; the second rebases on it. The tech-lead
runs the `any({ … })` end-to-end tests after both have merged.
