---
description: target state of field-annotations — leading-only annotations, the annotation<A, S[, K]>() intrinsic with TypeName, and annotations in the program interface; read before building or examining a phase of this task
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-21
last_updated: 2026-12-21
tags: [design, annotations, orm, interface]
---

# field-annotations: design

Goal: an ORM, written in Istalang, reads its schema off annotated structs (§2), and a host-side
migrator reads the same annotations off the built program's interface (§3). Both read the values the
checker already computes for each declaration; neither adds a second copy of annotation rules.

## 1. Annotations stand before what they annotate

An annotation stands on the line of its declaration **before** it, or on its own line above it. The
trailing form (`userId: Int @JsonName{"user_id"}`) is a compile error naming the declaration it would
annotate and suggesting the leading form; `ista fmt` writes annotations of a field or variant field on
their own lines above it, as it already does for others. No other placement rule changes.

```ista
@Table{"users"}
struct User:
    @PrimaryKey
    id: Int
    @Column{"email_address"}
    email: String
```

## 2. Reading annotations in Istalang: `annotation`

The prelude declares two overloads, told apart by their number of type parameters (§6.3), and a
struct the compiler attaches:

```ista
fn annotation<A, S, K>() -> A?     # K: a key of S (keyof S), spelled as §8.1 spells a key bound
fn annotation<A, S>() -> A?
struct TypeName { name: String }
```

- **`A`** is a struct type, the annotation asked for. **`S`** is a struct type (declared or
  anonymous) or a type parameter with a shape condition; the two-parameter form also takes an enum
  type. **`K`** is a key of `S`, typically a field loop's `for K in keyof S`. Anything else is a
  compile error at the call (annotations catalog).
- **The result** is the annotation of type `A` on the field `K` of `S` (three parameters) or on the
  declaration of `S` (two), or `none` where it has none. A match is type identity after the
  declaration's own type arguments are substituted: `@Holds<T>` on `Slot<T>` answers
  `annotation<Holds<Int>, Slot<Int>>()`. Anonymous and mapped struct types carry no annotations: every
  query on one is `none`.
- **Compile-time.** The call is a constant: decided per field loop pass where `S` is known, per
  instantiation where `S` is a shape-conditioned parameter. Its type is `A?` in every pass. No
  native, no run-time lookup, no Definition format change; a re-rolled field loop reads a per-pass
  constant as it reads any operand passes differ in.
- **`TypeName`** is attached by the compiler to every declared struct and enum, derived where a query
  asks for it and stored nowhere: `annotation<TypeName, S>()` is `TypeName{"User"}`, the declaration's
  own name, no module, no type arguments (`Box<Int>` gives `"Box"`). Writing `@TypeName` is a compile
  error. Anonymous struct types have none.
- **Run-time dispatch** (`any(T)`) goes through a trait requirement whose witness, declared beside
  each type, calls `annotation` at its own type (spec §8.2 coherence). Conformance for every struct
  meeting a shape at once stays future work (§21).

## 3. Annotations in the program interface

`ista build --interface` writes a top-level `annotations` map beside `types`, so a host-side tool
reads a declaration's and its fields' annotations.

```json
"annotations": {
  "/pkg/main.User": {
    "declaration": [ { "type": …, "schema": …, "value": … } ],
    "fields": { "user_id": [ … ] },
    "variants": { "Rejected": { "fields": { "by": [ … ] } } }
  }
}
```

- **Keyed by declaration** (`KeyType` name, no arguments): a field's annotations have one value across
  instances (§5.5). A struct declaration's may name its type parameters: written with each as a
  `parameter` KeyType, once per declaration.
- **Which declarations:** every struct and enum `types` (read or write) mentions; one with no
  annotation is absent. Fields keyed by JSON key, lining up with `properties`; a `@JsonSkip` field by
  its name, having no key. `TypeName` is not written (the key names the declaration).
- Each annotation is `{type, schema, value}` as externs' are; its type's schema lands in `types.write`.
- A function inside a field or declaration annotation must be a listed start, else a build problem
  (the extern rule).
- **One seam for described annotations**, used by externs, constants and declarations: no third copy
  of the walk-describe-fill path. The leaves program's anchor is widened so an interface whose only
  annotations are on fields still fills its leaves.
- `JsonField` keeps its `FieldMember`, so the schema writer reaches a field's annotations.
- Enum variants themselves stay unannotatable. Interface format version stays 1 (no released
  instances).

## Spec and docs touched

§5.5 (placement, `annotation`, `TypeName`, interface), §11.2 (cross-reference), §17.3 (interface),
§19 prelude listing, the cheat sheet, `docs/arch/boundary.md` "Program interface", and
`docs/reuse/` (modules-and-names: the intrinsic).
