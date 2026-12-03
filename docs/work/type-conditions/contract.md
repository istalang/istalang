---
description: the condition model and seams every type-conditions phase codes against (Condition, check, implication, trait record, conversion, printer, syntax nodes) and file ownership between phases 2a and 3 — read before implementing any phase or amending the model
owner: tech-lead
status: draft
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [type-conditions, plan, contract, proposal-22]
---

# Contract: the condition model

Phase 1a builds this model, and 1b the syntax half. Their names follow §8.5's vocabulary. The field
names below are indicative and 1a may refine them; the semantics are fixed. Once a phase lands,
`docs/arch/architecture.md` records the model. Amendments go to the tech-lead, never to another
phase.

## Checker model (1a)

```ts
/** P22 Rule 2: met when any alternative is (`or`, a union condition). Normalized at construction:
 *  alternatives deduplicated and sorted, each one memoized by its key; the only constructor. */
interface Condition { readonly alternatives: readonly Conjunction[]; readonly key: string }

/** `and` / `&` of relations on one subject. */
interface Conjunction {
  readonly member?: Type                 // in U: exactly one member
  readonly within?: Type                 // inclusion; several meet into one
  readonly exactly?: Type                // identity
  readonly forms: readonly TypeForm[]    // `Box<Comparable>`: a head with a condition per argument,
                                         // read by its variance (Rule 3, nested bare types)
  readonly traits: readonly TraitBound[]
  readonly shapes: readonly Shape[]
}
interface TypeForm  { readonly head: TypeHead; readonly arguments: readonly Condition[] }
interface Shape     { readonly entries: readonly ShapeEntry[]; readonly others?: Condition;
                      readonly key: string }               // `[_]` is `others`
interface ShapeEntry { readonly field: string; readonly condition: Condition }   // on S["field"]
interface TraitBound { readonly trait: TraitRecord; readonly arguments: readonly Type[] }
interface TraitRecord {
  readonly name: string                  // messages
  readonly key: string                   // identity, persisted table keys
  readonly typeParameters: readonly TypeParameter[]
  readonly requirements: readonly Requirement[]   // functions, getters, statics, associated types
  readonly home: ModuleId | undefined    // undefined: converted, met only beside the type
}

type Verdict =
  | { readonly kind: 'holds'; readonly witnesses: Witnesses }
  | { readonly kind: 'fails'; readonly shortfall: Shortfall }
  | { readonly kind: 'pending' }         // waits on an instantiation
```

- **`meets(subject: Type, condition: Condition, search: Search): Verdict`** is the only check. It is
  pure: callers report from the shortfall or ignore it, with no mode flags. A shape entry is judged
  by the same check on `S["field"]`.
- **`implies(given: Condition, needed: Condition): Answer`** is the single home of Rule 3's chain.
  Trait implication, entry implication and the "known constraints" dispatches go through it.
- **`upperBoundOf(condition): Type`** is what a body knows about an opaque subject. Emptiness and
  `S[K]`'s bound both read it.
- **`conditionText(condition): string`** is the one printer, used by messages and hover.
- **`traitOf(given: StructTypeOrShape): TraitRecord | ConversionRefusal`** (body in phase 3; 1a
  declares it and returns a refusal for every input). It is memoized by key.
  `ConversionRefusal = { kind: 'stores-through-arrow' | 'entry-gives-no-type' | 'entry-built-from-self'; entry? }`.
- **Witnesses:** a stored field meets a getter requirement as a witness entry of its own, beside
  calls. `conform`, `instantiationsMet` and lowering read that entry.

## Syntax model (1b)

- **One binder node** for type parameters, associated types and `infer`, carrying an optional
  `condition: ConditionNode` and a default. **One condition node**: an `or` of `and`s of parts, each
  part a relation (`extends`, `within`, `in`, `exactly`, or bare) over an operand.
- **One parse function** reads it after every subject. In 1b it parses today's spellings only.
- **The resolver** (1a) is the only reader that turns condition nodes into a `Condition`.

## Ownership, 2a ∥ 3

- **Phase 3** owns:
  - the trait record's requirements, getter requirements and `parseTraitMember`;
  - the formatter's trait printers;
  - `required-members`, `object-safety`, and the witness and trait-object files in
    `resolution/conformance/` and `met-instantiations/`;
  - lowering's `trait-objects` and `required-fields`;
  - `traitOf`'s body and the converted trait's persisted key (`docs/arch/definition.md`, `formats/`);
  - these rules: trait arguments by variance and the closest witness; a shape implying every trait its
    conversion meets (its case in `implies`); `any(X & Y)` over shapes and struct types.
- **Phase 2a** owns the rest of the parser, binder, checker and `scripts/rewrite`, plus these rules:
  conditions over types, shapes and entries; a union in a trait argument being one type (Rule 6);
  inference; type match.
- **Shared file:** 1a splits `meets` into one file per seam, the condition side (2a) and the witness
  side (3), so the two never edit the same file.
- **Merging:** the first of 2a and 3 to finish fast-forwards the branch, and the other rebases. The
  tech-lead runs the `any({ … })` end-to-end tests after both have merged.
