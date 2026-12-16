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

- `ConstantForm` gains `{ kind: 'any', type: AnyType, member: Type, value: ConstantForm }`: the
  `any` type, the concrete type of the value it holds, and that value. Like `member`, one form per
  meaning; never a `member` punned onto an `any` type.
- `convertedForm`'s `any` conversion builds it (today undefined → 5026). `split` stays refused.
- Every exhaustive consumer of `ConstantForm` handles it: `typesIn` (the any type and the
  member), `partsOf` (`[value]`), `formSemantics` and `sameForm` (same concrete type, then parts),
  `formAt` and the flow's constant reads.
- Annotations: the annotation walk refuses an `any` form with the annotation diagnostic, stating
  the reason above. One rule, at the annotation's walk, not in `convertedForm`.

## Lowering

- `constantValue` maps an `any` form to `variantValue(anyIndex, variant, [value])`, the variant
  read through `TypeTable.anyVariant` (literal members held as their base, as at run time).
- That read happens while the entry reading the constant is written, so it is noted
  (`variantsRead`) and the entry is written again once the `any` type grows: the constant it
  interns is final with it.
- The Definition holds only the constants its final entries reference: a value interned by an
  entry's earlier writing, never referenced at the end, is not in it. So the Definition stays
  independent of lowering order (`lowering-order.test.ts`, the sweep's `stdReuse` row).
- `docs/reuse/lowering-and-ir.md`'s `any` rule names the one allowed place: a constant value
  interned by the entry being written, through `anyVariant`.

## Export (`--const`)

Shape (`definition/formats/interface.ts`), beside the existing fields:
```
constant = { type, schema, value, annotations, locations, concrete }
concrete = Record<pointer, { type: KeyType, schema }>   # one per `any` part
```
- `value` is unchanged in kind: an `any` part is written as its concrete type's codec writes it,
  through the walk's existing cases; no tag in the JSON.
- `concrete[pointer]` comes from the same `typed(type, 'write')` as the root's, so the concrete
  named types land in `types.write` and the host follows `$ref`s.
- In a write schema an `any(T)` part is `{}`: the static type says nothing, `concrete` does.
- A concrete type no codec writes fails the build where it is written, as any other part does.
- Spec §17.3's `--const` paragraph and `docs/arch/boundary.md` "Program interface" say so.

```json
"value": {"title":"Home","children":[{"label":"Days"}]},
"concrete": {"/children/0": {"type": "/pkg/main.Stat", "schema": {"$ref": "#/$defs/~1pkg~1main.Stat"}}}
```

## Out of scope

`any` values in annotations: a todo item proposed to the human.
