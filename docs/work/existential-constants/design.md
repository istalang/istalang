---
description: final state of existential-constants — `any(Trait)` values in top-level constants, through checker, lowering and the `--const` export
status: active
last_updated: 2026-12-16
---
# Design: `any(Trait)` values in constants

Human-approved defaults: top-level constants only (annotations keep refusing `any`); the export's
JSON stays the codecs' JSON, each existential part's concrete type recorded beside it.
Raw research: `research/p28-interface.md` (item 6, Q4, Q7 option C).

## Language (spec)

§5.1: a top-level `const` may also hold a value converted into an `any` type, when the value it
converts is one compile time computes. An annotation (§5.5) may not: its value is kept in the type
or function it annotates, which is laid out before every type an `any` holds is known. Its
diagnostic says so.

```ista
const home = Card<Did>{title: "Home", children: [Stat{label: "Days"}]}
fn main(): for c in home.children: c.render()   # runs as if built at run time
```

## Checker

- `ConstantForm` gains `{ kind: 'any', holder: AnyType, member: Type, value: ConstantForm }`, and
  the existing `member` form's `union` field becomes `holder` too: two kinds (no punning), one field
  naming, so every consumer treating them alike shares one arm (`case 'member': case 'any':`):
  `typesIn`, `partsOf`, `dataOf` (reads the held value), `formSemantics.sameHead`, `sameHeads`, the
  export walk.
- **Built in one place** (`convertedForm`'s `any` case, today undefined → 5026), mirroring the
  runtime's rule (`lowering/values/into-any.ts`):
  - from another `any`: its held value rewrapped in the target (same `member`, same `value`);
  - from a union's `member` form: its value, converted from that member;
  - from a concrete type: that value, a literal held as its base (`heldInAny`).
  So `member` is always the held type: never `any`, never a union, a literal's base. Lowering
  and the export read it and add no rule of their own. A part-by-part conversion
  (`Array<any(A)>` → `Array<any(B)>`) reaches this case per element. `split` stays refused.
- `constant-form.ts` exports one traversal of a form's parts (`partsOf` plus map entries);
  `sameForm` uses it, and so does the annotation refusal. No third hand recursion; `typesIn` is no
  substitute (a struct type may name `any` while holding no `any` value).
- Annotations: an annotation's form holding an `any` part (found by that traversal) fails with the
  annotation diagnostic, stating the reason above.

## Lowering

- `constantValue` maps an `any` form to `variantValue(anyIndex, variant, [value])`, the variant
  read through `TypeTable.anyVariant` for the form's `member`.
- That read happens while the entry reading the constant is written, so it is noted
  (`variantsRead`) and the entry is written again once the `any` type grows: the constant it
  interns is final with it.
- **A Definition holds only the constants it references.** One prune in `definition/`, found by
  `references.ts`'s existing schema walk (the one renumbering already uses, which sees dictionary
  `constant` items), drops every constant nothing references and renumbers the rest. It runs in
  `orderedByKeys` (lowering/tables/keys/key-order.ts) and after the optimizer, whose dead-code
  removal of `constant` instructions leaves unreferenced constants today. No per-entry bookkeeping
  in `TableRequests`, no second walk. So a value an entry interned in an earlier writing is gone,
  and the Definition is independent of lowering order (`lowering-order.test.ts`, the sweep's
  `stdReuse` row). `docs/arch/definition.md` "Names" states it and where it is enforced.
- `docs/reuse/lowering-and-ir.md`'s `any` rule names the one allowed place: a constant value
  interned by the entry being written, through `anyVariant`.

## Export (`--const`)

Shape (`definition/formats/interface.ts`), beside the existing fields:
```
constant = { type, schema, value, annotations, locations, held }
held     = Record<pointer, { type: KeyType, schema }>   # one per `any` part
```
- `value` is unchanged in kind: an `any` part is written as its concrete type's codec writes it,
  through the walk's existing cases; no tag in the JSON.
- `held[pointer]` is the form's `member`, built by the same `typed(type, 'write')` as the root's,
  so the held named types land in `types.write` and the host follows `$ref`s. Named `held`, the
  codebase's word (`HeldVariant.held`, `heldInAny`); lowering's `concrete` means "laid out after
  instantiation".
- In a write schema an `any(T)` part is `{}`: the static type says nothing, `held` does. This
  already holds (`JsonSchemas.schemaOf` falls back to `anything`): a test, no special case.
- A concrete type no codec writes fails the build where it is written, as any other part does.
- Spec §17.3's `--const` paragraph and `docs/arch/boundary.md` "Program interface" say so.

```json
"value": {"title":"Home","children":[{"label":"Days"}]},
"held": {"/children/0": {"type": "/pkg/main.Stat", "schema": {"$ref": "#/$defs/~1pkg~1main.Stat"}}}
```

## Out of scope

`any` values in annotations: a todo item proposed to the human.
