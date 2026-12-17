---
description: final state of the implements-clause task (proposal 29) — the codec walk over the value walk, the clause's syntax and check, trait and shape expansion, todo/@BlocksRelease and the release gate, the missing-members query and fix; read before building or examining an implements-clause phase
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

## 1. The codec walk over the value walk (P1)

- **Today:** the value walk (`types/traits/derived/`, `value-walk.ts`) is one walk with two views:
  held (sendability, inertness, relevance; reads `@Holds`) and handled (data kinds; written field
  types and every extern type argument, ignoring `@Holds`, since a native may hand back a value its
  handle only watches: `WeakRef<T>`'s `deref`, proposal 8 Rule 2). Those differences are deliberate
  and stay. The codec walk (`rules/boundary/codec-parts.ts`, `json-forms.ts`) lists struct, enum,
  tuple and anonymous fields a second time; four readers compose "tethered" each; `sendabilityAt`
  answers a site-dependent question outside the cache.
- **After:** the codec walk reads the value walk's per-kind listing of parts (`partsByKind`) and
  keeps only its own judging of each part through conformance and its fixed rules (unions,
  functions, handles, tags). One `tethered` predicate, called by every reader. `sendabilityAt` is
  replaced by substituting a stand-in that holds nothing for a parameter meeting every bound, then
  asking the cached path.
- Differences between readers are settled only where a spec sentence decides them, one behavioural
  commit each after the structural one; others go to the human.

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
  `conditionWitnesses(argument, condition, goals)`, the core split out of `argumentWitnesses`
  (`resolution/conformance/parameter-bounds.ts`); `argumentWitnesses` keeps what only a parameter
  has (the mark check, `notOneMember`'s wording) and calls the core. It reports what that path
  reports, at the failing part's span.
- **Shape refusals** sit beside the check, on a small table keyed by declaration kind: enum, shared
  or extern struct.
- **Clause-only errors** 5955–5957 are in the checker's declarations catalog.
- **Meaning-neutral.** Nothing outside this rule reads the clause, so removing a clause can't change
  another result.

## 3. Trait and shape expansion (P4)

- **Syntax.** Trait and shape heads gain an optional `extends` node: a condition limited to named
  traits (a trait) or named shapes (a shape).
- **Expansion at construction.** Conditions have one constructor, `conditionOf(parts, rules)`
  (`types/conditions/condition/`). A named trait or shape with an `extends` is expanded there into
  `A & B & own`, transitively, through a `TypeRules` entry giving a declaration's parts, memoized per
  declaration and substituted for its type arguments (`extends Convertible<String>`). Every reader
  of a condition (implication, `any` normalization, object safety, witness search, `@OnUnmet`, P5's
  query) sees the parts without knowing of `extends`, so implication needs no new edge. The written
  name stays on the bound as display, for printing and hover. A cycle is reported once, at the
  `extends` (5959), and expands to the parts before it. If construction-time expansion proves
  impossible (resolution order), P4 stops and reports why before reading-side expansion is
  considered.
- **Docs.** `architecture.md`'s description of conditions says named traits and shapes are expanded
  at construction; `trait-implication.ts`'s banner no longer says traits declare no supertraits.
- **Shape check.** A shape's expansion merges entries and `[_]`. An unmeetable combination is judged
  by §8.5's emptiness check, run on the declaration and reported at the `extends` (5960).

## 4. `todo` and the release gate (P3)

- **Prelude declarations.** `struct BlocksRelease` and `@Warn{…} @BlocksRelease fn todo() -> Never`,
  in `.ista`.
- **Placement.** A row in the annotation placement table (`rules/annotations/placements.ts`): on a
  function or trait requirement only, and only beside `@Warn` (5958).
- **The warning.** `warnedFunction` (5915) takes `blocksRelease` as a third argument, resolved
  through function aliases as its message already is; no new `Diagnostic` field.
- **The release gate.** `ista build --release` (`cli/commands/build.ts`) fails if any 5915 of the
  compiled program, packages included, has it, read through the catalog's `argumentsOf`, listing
  each use. The checker itself is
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
  - stubs after the declaration, each with a `todo()` body, printed by `signatureOf`
    (`editor/language-service/signatures/`), which today prints a declaration's own syntax and
    gains a substitution (`Self`, the trait's arguments) and extra leading type parameters with
    their conditions, so hover and stubs share one printer, spelling names as the target module
    sees them;
  - fields at the end of the struct body;
  - imports for the types the stubs name, through a new unit, `editor/language-service/imports/`
    (`importEditsFor(module, names)`: the edits adding each name not yet visible), which completion
    can reuse; `editor/` has none today.

## Unchanged

- **`Encodable` and `Decodable`.** They keep their hardcoded implication of `Sendable` and the host
  boundary's site rule (`UseSite.toHost`).
- **`where`.** Left to proposal 30.
