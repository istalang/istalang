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
would otherwise copy. Then P2 and P3 in parallel, each in its own worktree: P2 is checker and
lowering, P3 the interface writer; they share only the checker's existing `annotations` queries and
spec §5.5, where P2 owns the `annotation`/`TypeName` paragraphs and P3 the "read by tools"
paragraph. Every phase gets a cold reviewer and QA: all three change language or published-format
rules. Merge review is mandatory (parallel phases). Target state: [design.md](design.md); raw
research: [research/interface-annotations.md](research/interface-annotations.md).

## P1 · Annotations lead

Build design.md §1: the parser refuses a trailing annotation with a diagnostic suggesting the
leading form, `ista fmt` writes leading ones, every trailing use in `src/`, `test/`, `examples/` and
`docs/spec/` is rewritten. §5.5 and the cheat sheet updated.

Criteria: a field, variant field and constant with a trailing annotation each report the new
diagnostic at the annotation; the same annotations leading are accepted and mean the same; the
formatter round-trips leading annotations; `rg` finds no trailing annotation in the repo's `.ista`
sources or spec examples.

## P2 · Reading annotations in Istalang

Build design.md §2: the prelude's two `annotation` overloads and `TypeName`, checker resolution and
errors, lowering to a per-pass constant, spec §5.5, §11.2, §19 and `docs/reuse/`.

Criteria (conformance tests under §5.5): in `for K in keyof User`, `annotation<Column, User, K>()`
gives each field's value or `none`, and a re-rolled loop gives the same; the same through a
shape-conditioned `S` instantiated at two structs; `annotation<Table, User>()` and
`annotation<TypeName, User>()` give the declaration's; `@Holds<T>` answers at an instance;
anonymous struct answers `none`; non-struct `A`, non-key `K`, non-struct `S` and a written
`@TypeName` are errors; a trait witness reading it dispatches correctly through `any(T)`.

## P3 · Annotations in the interface

Build design.md §3: the `annotations` map, `JsonField` keeping its member, one described-annotation
seam for externs, constants and declarations, the widened leaves anchor, spec §17.3, §5.5,
`docs/arch/boundary.md`.

Criteria (`program-interface.test.ts`): a field annotation, a generic one (`@References<User>`)
included, appears under its declaration and JSON key; a `@JsonSkip` field's under its name; a
variant field's; a struct declaration's naming `T`; an interface whose only annotations are on fields
builds; a function in a field annotation that is no start is a build problem; schemas still validate
(`program-interface-schemas.test.ts`).
