---
description: plan of field-annotations — leading-only annotations, then the annotation intrinsic and interface annotations in parallel
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-21
last_updated: 2026-12-21
tags: [plan, annotations, orm, interface]
---

# field-annotations

## Process

P1 first: a small syntax change that rewrites the trailing annotations both later phases' tests
would otherwise copy, plus, as its own structural commit, the shared checker query (design.md
"Shared checker query") both later phases read, so the contract exists before the fork. Then P2 and
P3 in parallel, each in its own worktree: P2 is checker and lowering, P3 the interface writer; they
share only that query and spec §5.5, where P2 owns the `annotation`/`TypeName` paragraphs and P3 the
"read by tools" paragraph. P2 opens with a spike, as P3 already has research. Every phase gets a
cold reviewer and QA: all three change language or published-format rules. Merge review is mandatory
(parallel phases). P4, added after the merge review, is sequential after P2 (same code). Target state: [design.md](design.md); raw research:
[research/interface-annotations.md](research/interface-annotations.md).

## P1 · Annotations lead

Build design.md §1 and the shared checker query. Structural commit first: `ofDeclarationOf`, with
existing type → declaration hand-walks moved onto it (field lookups already through `ofField` stay).
Then: the parser refuses a trailing annotation with a diagnostic suggesting the leading form and
stops merging `trailing` into the annotated item (`parser/grammar/layout`); the formatter's trailing
branch (`formatter/layout/bodies.ts` `annotated`) is deleted and fields laid out as design.md §1 says; every trailing use in `src/`, `test/`,
`examples/` and `docs/spec/` is rewritten. §5.5 and the cheat sheet updated.

Criteria: a field, variant field, constant and a statement with a trailing `@Waypoint` each report
the new diagnostic at the annotation; the same annotations leading are accepted and mean the same;
the formatter writes each field annotation on its own line above its field, with an empty line
before an annotated field that has a field before it, breaking a one-line braced struct and a
variant's parenthesised fields that hold one, and moving a same-line leading annotation above; `rg` finds no trailing annotation in the repo's `.ista`
sources or spec examples; the query returns what the hand-walks returned (existing JSON and layout
tests stay green).

## P2 · Reading annotations in Istalang

First step, a spike recorded in `research/p2-spike.md`: how a constant that differs by instance
survives folding (`lowering/tables/folding`, dictionaries), re-roll alignment
(`flow/field-loops/aligned.ts`), and the "other fields" pass of a shape-conditioned loop, where `K`
is opaque at check time. Then build design.md §2: the prelude's two `annotation` overloads and
`TypeName`, checker validation and a new `Computation` beside `typeValue`, decided in lowering, spec
§5.5, §11.2, §19 and `docs/reuse/`.

Criteria (conformance tests under §5.5): in `for K in keyof User`, `annotation<Column, User, K>()`
gives each field's value or `none`, and a re-rolled loop gives the same; the same through a
shape-conditioned `S` instantiated at two structs; `annotation<Table, User>()` and
`annotation<TypeName, User>()` give the declaration's; a user annotation naming `T` on `Box<T>`
answers at two instances, folded and not; anonymous struct answers `none`; non-struct `A`, non-key
`K`, non-struct `S` and a written `@TypeName` are errors; a trait witness reading it dispatches
correctly through `any(T)`.

## P3 · Annotations in the interface

Build design.md §3: the `annotations` map read through the shared query, `JsonField` keeping its
member, one described-annotation seam for externs, constants and declarations (indexed in
`docs/reuse/`), the widened leaves anchor, the fixpoint over `types`, spec §17.3, §5.5,
`docs/arch/boundary.md`.

Criteria (`program-interface.test.ts`): a field annotation, a generic one (`@References<User>`)
included, appears under its declaration and JSON key; a `@JsonSkip` field's under `skipped` by its
name, apart from `fields` (a `@JsonName` equal to a skipped field's name is already 5907); an annotation type whose
own fields are annotated appears too (fixpoint); a variant field's; a struct declaration's naming
`T`; an interface whose only annotations are on fields builds; a function in a field annotation that
is no start is a build problem; schemas still validate (`program-interface-schemas.test.ts`).
## P4 · Enum declarations and constant reads

Added after the merge review, on the human's decision: an enum declaration takes annotations as a
struct's does, read through `ofDeclarationOf`, the interface's `declaration` and the two-parameter
`annotation` (`TypeName` included); and `annotation` with concrete type arguments is a compile-time
value (§5.1). design.md §2, §3; spec §5.1, §5.5, §17.3. Follows P2's reopen, as it changes the same
checker and lowering code.

Criteria: `@Table("status") enum Status {…}` is accepted and appears under the enum's
`declaration` in the interface; `annotation<Table, Status>()` and `annotation<TypeName, Status>()`
give its value and `TypeName{"Status"}`; the three-parameter form on an enum stays an error;
`const t = annotation<Table, User>()` and the same for an absent annotation (`none`) compile and
read their values; a `const` whose type arguments are not concrete stays an error.
