---
description: final state of the implements-clause task (proposal 29) — the shared parts view, the clause's syntax and check, trait and shape expansion, todo/@BlocksRelease and the release gate, the missing-members query and fix; read before building or examining an implements-clause phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-17
last_updated: 2026-12-17
tags: [design, implements-clause, proposal-29, traits, shapes]
---

# Design: the `implements` clause

What the toolchain looks like once proposal 29 lands. Language behaviour is the proposal's; this
file is the shape of the code that carries it. Paths are folders or entry modules, never private
names, except where the research names today's code being replaced.

## 1. One parts view (P1)

- **Today:** three walks list a type's parts. Sendability and inertness use `heldView`
  (`types/traits/derived/`), data kinds use `handledView` (`types/properties/value-kinds.ts`), and
  JSON uses `partsOf` and `#formsByKind` (`rules/boundary/`). They disagree on extern parts: kinds
  ignore `@Holds`. The "tethered" rule is assembled in four places, and `sendabilityAt` is a second,
  uncached path.
- **After:** one function gives a type's parts for one question, memoized on the type. Each part is
  tagged with its role (field, variant field, element, member, held argument, meet side), so a
  reader skips the roles it doesn't count. Where `@Holds` stands it is read the same way by every
  property; kinds read written field types through the same view.
- **Its readers** fold the parts:
  - sendability and inertness take the union of `Send` levels;
  - relevance takes the maximum;
  - kinds take the union of kinds;
  - JSON judges each part through conformance and adds its own fixed rules (unions, functions,
    handles, tags).
- **"Tethered"** (a `shared struct`, `extern shared` or `extern live`) is one predicate in one home,
  which the four readers call.
- **Drifts** between the per-kind tables over the same question are settled once. Each settled case
  is listed in P1's report. The seven per-kind tables otherwise stay as they are: each answers its
  own question.

## 2. The clause (P2)

- **Syntax.** A type declaration's head gains an optional `implements` node holding one condition
  (the condition parser's own node), read by the struct, enum, shared and extern struct parsers,
  which share one head-parts parser. The formatter prints it through the shared type-declaration
  head doc.
- **Binding.** The condition binds in the scope of the head's type parameters, as their own
  conditions do.
- **Own instance.** One helper gives a declaration's type at its own type parameters, replacing the
  seven sites that build `nominalType(entity, params.map(parameterType))`.
- **The check** is a checker rule under `constructs/declarations/`, in its own file. It runs once
  per clause and judges the own instance against the clause's condition through
  `argumentWitnesses` (`resolution/conformance/parameter-bounds.ts`), with its `parameter` made
  optional because a clause bounds no parameter. It reports what that path reports, at the failing
  part's span.
- **Shape refusals** sit beside the check, on a small table keyed by declaration kind: enum, shared
  or extern struct.
- **Clause-only errors** 5955–5957 are in the checker's declarations catalog.
- **Meaning-neutral.** Nothing outside this rule reads the clause, so removing a clause can't change
  another result.

## 3. Trait and shape expansion (P4)

- **Syntax.** Trait and shape heads gain an optional `extends` node: a condition limited to named
  traits (a trait) or named shapes (a shape).
- **Expansion.** `partsOfCondition(declaration)` (name indicative) gives a named trait's or shape's
  condition as `A & B & own`, transitively. It is memoized on the declaration, and a cycle is
  reported once, at the `extends` (5959).
- **Its readers.** Every condition reader goes through it rather than reading a trait as one atom:
  the trait record (`types/traits/trait-record.ts`), implication (`trait-implication.ts`, whose
  banner "Traits declare no supertraits" is rewritten), `any` normalization and object safety,
  witness search, `@OnUnmet` subject resolution, and P5's query.
- **What is kept.** A bound keeps its written name for printing and hover. The expansion feeds only
  meeting and implication.
- **Shape check.** A shape's expansion merges entries and `[_]`. An unmeetable combination is judged
  by §8.5's emptiness check, run on the declaration and reported at the `extends` (5960).

## 4. `todo` and the release gate (P3)

- **Prelude declarations.** `struct BlocksRelease` and `@Warn{…} @BlocksRelease fn todo() -> Never`,
  in `.ista`.
- **Placement.** A row in the annotation placement table (`rules/annotations/placements.ts`): on a
  function or trait requirement only, and only beside `@Warn` (5958).
- **The warning.** The 5915 diagnostic carries `blocksRelease: true` in its data, resolved through
  function aliases as its message already is.
- **The release gate.** `ista build --release` (`cli/commands/build.ts`) fails if any diagnostic of
  the compiled program, packages included, carries the flag, listing each use. The checker itself is
  mode-free.

## 5. Missing members (P5)

- **Query.** `missingMembers(program, declaration)` (name indicative) is in the checker's public
  surface beside the clause check, sharing its judgment. It returns every requirement the clause's
  type lacks, after expansion. Each item is either:
  - **a function**: the requirement with `Self` and the trait's arguments substituted, and its
    owning trait;
  - **a shape field**: its name and its one type, or `none` when the entry is a condition.

  Mismatched or ambiguous witnesses and missing associated types are not items.
- **Fix.** A provider under `editor/language-service/quick-fixes/` turns the items into edits:
  - stubs after the declaration, printed through hover's signature path
    (`hover/hover-code.ts`: `signatureOf` and `formatTextWithin`), each with a `todo()` body;
  - fields at the end of the struct body;
  - imports for the types the stubs name, through the existing import-edit unit, or one made
    reusable if none is.

## Unchanged

- **`Encodable` and `Decodable`.** They keep their hardcoded implication of `Sendable` and the host
  boundary's site rule (`UseSite.toHost`).
- **`where`.** Left to proposal 30.
