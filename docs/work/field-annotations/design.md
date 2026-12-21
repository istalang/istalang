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
trailing form (`userId: Int @JsonName{"user_id"}`) is a compile error (2147) at the annotation,
suggesting the leading form. No other placement rule changes. The rule has one
home: the parser reports a trailing annotation and keeps no trailing form in the tree; the
formatter's trailing branch is deleted.

**Formatting fields.** `ista fmt` writes each annotation of a field (a struct's or a variant's) on its
own line directly above the field, and an empty line between an annotated field and the field
before it, if any. A field list holding an annotated field is therefore never written on one line:
a one-line braced struct or a variant's parenthesised fields holding one are laid out one field per
line. A same-line leading annotation in source (`@JsonName{"Mid"} mid: Int`) is accepted and moved
above by the formatter.

```ista
@Table{"users"}
struct User:
    @PrimaryKey
    id: Int

    @Column{"email_address"}
    email: String
```

## Shared checker query (built in P1, read by P2 and P3)

`AnnotationQueries` (`compiler/checker/surface/declared/checked-annotation.ts`, implemented in
`rules/annotations/index.ts`) gains the one type-keyed lookup both readers need, so neither walks
type → declaration → place by hand:

```ts
/** The annotations written on a struct or enum type's declaration, as declared (its type parameters unsubstituted). */
ofDeclarationOf(type: NominalType): readonly CheckedAnnotation[];
```

A field's annotations stay read through the existing `ofField(field: FieldMember)` alone: P2 reaches
the member through the declared type's fields, P3 through `JsonField.member`. `TypeName` is never
among them: it is the intrinsic's alone (§2). Indexed in `docs/reuse/modules-and-names.md`.

## 2. Reading annotations in Istalang: `annotation`

The prelude declares two overloads, told apart by their number of type parameters (§6.3), and a
struct the compiler attaches:

```ista
fn annotation<A: { [_]: _ }, S: { [_]: _ }, K in keyof(S)>() -> A?: annotation<A, S, K>()
fn annotation<A: { [_]: _ }, S>() -> A?: annotation<A, S>()
struct TypeName { name: String }
```

- **`A`** is a struct type, the annotation asked for. In the three-parameter form **`S`** is a
  struct type (declared or anonymous) or a type parameter with a shape condition, and **`K`** a key
  of `S`, typically a field loop's `for K in keyof S`; anything else is an unmet condition of the
  call (5134, 5131). In the two-parameter form `S` is any type (P4): a struct's or an enum's
  declaration answers, so `annotation<Table, Status>()` and `annotation<TypeName, Status>()` read
  an enum's; a type no declaration makes answers `none`, so generic code asks of any `T`.
- **The result** is the annotation of type `A` on the field `K` of `S` (three parameters) or on the
  declaration of `S` (two), or `none` where it has none. A match is type identity after the
  declaration's own type arguments are substituted: `@Tag<T>` on `Box<T>` answers
  `annotation<Tag<Int>, Box<Int>>()`. Anonymous and mapped struct types carry no annotations:
  every query on one is `none`.
- **Decided in one place,** `annotationForm` (`checker/surface/declared/annotations/annotation-answers.ts`),
  once the types are concrete: by lowering for code, and by the constant walk for a `const`.
- **Checked, then decided once, in lowering.** The checker validates `A`, `S`, `K` and types the
  call `A?` in every pass, deciding nothing about the value. It emits one `compute` with a new
  `Computation` kind beside `typeValue` (`checker/surface/flow/flow-ir.ts`), carrying `A`, `S` and
  `K`. Lowering decides it where `typeValue` is decided (`lowering/flow/operations.ts` `computed`),
  from the substituted types (`writer.typeOf`), through the existing annotation-value path
  (`lowering/tables/constants.ts` `annotationValues`/`constantValue`): the matched annotation as a
  constant, or `none`. No native, no run-time lookup, no Definition format change; a re-rolled field
  loop and a folded instance read a per-pass or per-instance constant as they read any operand they
  differ in.
- **Recognised as `clone` is,** through a `wellKnown` entry. Its body is a call of itself, which
  the flow builder turns into the computation at its own type parameters, so a function value of
  `annotation` gives what a call would, and its type parameters are named in its body (no 5144).
  No extern, so no native key.
- **`none` is `noneOf`'s,** which writes a one-value member held in a union (`none`, a literal)
  as the union's constant (`memberValue`), so passes and instances reading `none` fold with those
  reading an annotation, as every `none` folds with a constant.
- **`TypeName`** is the intrinsic's alone, never in `AnnotationQueries`: a two-parameter query for
  `TypeName` is answered from the declaration's name, stored nowhere: `annotation<TypeName, S>()` is
  `TypeName{"User"}`, the declaration's own name, no module, no type arguments (`Box<Int>` gives
  `"Box"`). Writing `@TypeName` is a compile error. Anonymous struct types have none.
- **A compile-time value** (built in P4): a call of `annotation` with concrete type arguments is
  admitted where §5.1 asks for one, so `const t = annotation<Table, User>()` is a constant.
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
    "skipped": { "cache": [ … ] },
    "variants": { "Rejected": { "fields": { "by": [ … ] } } }
  }
}
```

- **Keyed by declaration** (`KeyType` name, no arguments): a field's annotations have one value
  across instances (§5.5). A struct declaration's may name its type parameters: written with each as
  a `parameter` KeyType, once per declaration.
- **Which declarations:** every struct and enum `types` (read or write) mentions, walked to a
  fixpoint and read last, as `types` is: describing an annotation writes its type and type arguments
  into `types.write`, whose own annotations then belong here. One with no annotation is absent.
- **One meaning per key:** `fields` is keyed by JSON key, lining up with `properties`; a `@JsonSkip`
  field, having no key, goes in `skipped`, keyed by its source name. Read through `ofDeclarationOf`
  and `ofField`, so `TypeName` never appears.
- Each annotation is `{type, schema, value}` as externs' are; its type's schema lands in
  `types.write`.
- A function inside a field or declaration annotation must be a listed start, else a build problem
  (the extern rule).
- **One seam for described annotations** (indexed in `docs/reuse/`), used by externs, constants and
  declarations: no third copy of the walk-describe-fill path. The leaves program's anchor is widened
  so an interface whose only annotations are on fields still fills its leaves.
- `JsonField` keeps its `FieldMember`, so the schema writer reaches a field's annotations.
- An enum declaration takes annotations as a struct's does (built in P4), so its `declaration`
  is filled. Enum variants themselves stay unannotatable. Interface format version stays 1 (no released
  instances).

## Spec and docs touched

§5.5 (placement, `annotation`, `TypeName`, interface), §11.2 (cross-reference), §17.3 (interface),
§19 prelude listing, the cheat sheet, `docs/arch/boundary.md` "Program interface", and `docs/reuse/`
(modules-and-names: the intrinsic).