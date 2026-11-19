---
description: raw output of the research scout for proposal 6 rules 13, 15, 16, 17: enum constants, a pattern over a constant, JSON defaults, `_` fields — read before implementing those rules; probed on main at 4d93595d, verify against current code
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-11-20
tags: [proposal-6, research, familiar-forms, raw]
---

# Research scout: rules 13, 15, 16, 17: enum constants, a pattern over a constant, JSON defaults, `_` fields

Unedited output of a research agent run while planning (model: sonnet). Its brief follows,
then its report. The digest is `../research.md`. Where they disagree, `../decisions.md` wins.

## Brief

Goal: estimate the implementation work for Rules 13 (enum values in top-level constants and annotations), 15 (a bare pattern name over a top-level constant is a compile error), 16 (JSON decoding fills defaults; `@JsonSkip` reads back the default) and 17 (`_` fields private to their type's module, keys included) of `docs/proposals/6-familiar-forms.md` in the Istalang toolchain repo (/Users/arash/Projects/istalang). Read those rules, implementation note 5, their behaviour-table rows, spec-change lines and decisions (14, 17, 18, 19). The spec is `docs/spec/` (NOT yet edited). Orientation: `AGENTS.md`, `src/compiler/AGENTS.md`, `docs/arch/architecture.md` (outline with `rg -n '^#+ '` first), `docs/reuse/modules-and-names.md`, `docs/reuse/values-and-equality.md` (outline first). Open findings: `docs/review/spec-review-2026-11-19.md` (Rule 17 vs JSON, P12 named rests and `_` fields).

For EACH rule return evidence, not prose:
1. Current state: (13) how top-level constants are computed at compile time and why an enum variant call is error 5026; how annotations' arguments are evaluated. (15) how bare pattern names bind and where the binder sees what they shadow. (16) the derived JSON decoder (where, generated code or runtime), how struct literals compute left-out defaults (one place?), `@JsonSkip`, `default()`. (17) how `_` top-level names are kept private (one rule's home), every place a field is named (access, literal, pattern, place, keyed index, `keyof` literals) and whether they share one resolution point. Paths + symbols.
2. Touch points: every file that must change, incl. spec and tests; count repo `.ista` usages that would break (patterns binding over constants, `_` fields named across modules).
3. Machinery to reuse so no second implementation is written; duplication/missing seams passed.
4. Size: rough new+changed LOC, tag S (<100) / M (100–400) / L (400–1200) / XL (>1200), and what dominates.
5. Dependencies: on other rules (Rule 20 literal-typed consts, Rule 1 narrowing, Rule 3) and shared units between these four.
6. Risks: anything making the proposal text wrong or unimplementable, with evidence. Probe current behaviour with `node dist/cli/main.js check|run <file>` on files under /private/tmp/claude-501/scratch-p6g/.

Read-only on the repo. Prefer `rg`; for TS symbol queries the `tsm` CLI (ts-refactor skill) works. Report under 800 words.

## Report

**Rule 17 is the cross-cutting rule, and Rule 16 needs one new piece of machinery.** Probes were run with `node dist/cli/main.js` on files in `/private/tmp/claude-501/scratch-p6g/`. Sizes are estimates.

## Rule 13: enum values in constants

**Current state**
- One walk decides and computes every const and annotation argument: `computeConstant` in `src/compiler/checker/rules/computation/index.ts` (the `Computation` class). `src/compiler/checker/constructs/declarations/constants.ts:182` and `src/compiler/checker/rules/annotations/index.ts:#value` both call it, so one change covers both.
- A variant call is an ordinary `Call` node. `#own` has no `Call` case, so it falls to `default: refused(node)` and reports 5026. A bare or qualified unit variant goes `Identifier` or `MemberAccess` to `#namedTypeValue`, which refuses an enum type. `#struct` also refuses any `EnumDeclaration` type.
- Probe: `Source.Local`, `Source.Git(url:"u")` and `["/x": Source.Git(url:"u", ref:"v1")]` each give 5026 at their expression.
- `ConstantForm` (`checker/surface/constant-form.ts`) has no variant kind, only `member`, which is for a value put into a union.
- The runtime `Value` already has `{kind:'variant', type, variant, fields}`, built today in `lowering/tables/constants.ts:constantValue`'s `member` case.

**Touch points**
- `constant-form.ts`: new `variant` kind, plus `typesIn`, `formSemantics.sameHead`, `sameHeads` and `partsOf`.
- `computation/index.ts`: a `Call` case and a unit-variant case.
- `lowering/tables/constants.ts`: one case.
- Spec §5.1, the tests, and `docs/reuse`.

**Reuse**
- Detect the variant with `calledVariant` and `variantNamedIn` (`checker/surface/named-variants.ts`) and take arguments from `checked.resolved` and `binding`.
- Default arguments reuse the existing `#default` and `#defaultValue`: `call.function` is the variant's `FieldsFunction` and the defaults machinery is shared.
- A rest field or a named rest should be refused.

**Size:** S–M, about 150 lines. It is a new form kind plus the call walk. No repo `.ista` breaks.

## Rule 15: a bare pattern name over a top-level constant

**Current state**
- `binder/constructs/patterns.ts`, `NamePattern`: a bare name binds when `bindsInPattern(name)` (not PascalCase) or when `bindings.declaration` is set (declaration or loop targets). Otherwise it resolves as a reference.
- Case and `is` patterns have `declaration === undefined`, so that is the discriminator. The binding's own `define` never looks at what it shadows.
- `binding.scope` is the pattern's outer scope. Local names resolve there immediately with `scope.lookup`. Imports and prelude names resolve only at link time, in `binder/link/index.ts` (`#resolveFree`, `isTopLevel(entity)`).
- Probe: `const limit = 3` with `match n: case limit: 1` gives no error, only warning 5401 on the next case.

**Touch points**
- `patterns.ts` records the probe.
- A `LocalResult` list and a link-time check, plus a new diagnostic in `binder/diagnostics.ts` (4xxx).
- Tests and spec §11.3.

**Reuse**
- The free-name channel (`local.free`, `scope.lookup`) and `Linker.isTopLevel`.
- A probe must not record or define anything.

**Size:** S, about 80 lines. Heuristic grep found 0 same-file const-over-pattern uses in the 455 `.ista` files. Imported-const cases are not detectable without the implementation. Inline `.ista` in `*.test.ts` is unchecked.

## Rule 16: decoding fills defaults

**Current state**
- The decoder is lowering-synthesized IR, not source: `lowering/synthesized/boundary/decoder.ts`, `Decoder.#field`. It calls `code.struct(type, values)` with every field decoded.
- A missing field is `none` only if `optional` (from `optionalInner`) is set; otherwise it fails. A `@JsonSkip` field calls `field.skipped`, which is `default()` through `json.skippedDefaultOf` (`checker/rules/boundary/json-forms.ts:152`).
- Left-out defaults have one home: the fields-function prologue (`lowering/functions/frame-variables.ts`, via `inDefaults`). A call passes the static `Argument {kind:'omitted'}` and codegen tests `given: reg !== undefined` (`codegen/instructions.ts:312`).
- The checker's `FieldSource {kind:'default'}` and `#default` in computation are the compile-time twin.
- Probe: `struct C { a: Int, retries: Int? = 3 }` parsed from `{"a":1}` reads `none` today; the proposal wants `3`.

**The cost.** Omission is static per call site. A decoder needs presence decided at run time. The options are:
- a new runtime-omitted argument or instruction, touching the `definition/` schema, `codegen` and lifetimes (my pick);
- 2^k call sites;
- a separate per-field default entry, which would also be a refactor of the prologue.

Implementation note 5's "through the one place" is therefore not free.

**Touch points**
- `decoder.ts`: switch to a fields-function call for the struct and the variant constructor.
- `JsonField`/`json-forms.ts` `#field` (needs "has default"), and the `codecHelpers` entry plus a presence helper in `json.ista` and `natives.ts`.
- `annotations/placements.ts` `jsonSkip`: `isDefault` receives only a type, so it needs the field node.
- The `skippedWithoutDefault` message, and `test/corpus/boundary/json-read.ista` and `invalid-annotations.ista`.
- `docs/arch/boundary.md`, spec §17.4 and §5.2.

**Size:** L (low end), about 350–450 lines. The runtime-omission mechanism dominates.

## Rule 17: `_` fields private to their type's module

**Current state**
- Top-level `_` privacy lives in `binder/module/module-scope.ts:218` (`privates` vs `exports`, via `isPrivate`) and `binder/link/exported.ts:exportedTo`, which allows test modules through `isTestModule`. It reports 4010.
- Fields have no check. Probe: `p17/main.ista` naming `Box{_x:5}`, `b._x`, `b["_x"]`, `const Box{_x} = b`, `keyof Box = "_x"` and a variant `A(_n: q)` across modules gives 0 errors.
- Field-naming sites do not share one resolution point:
  - member access: `resolution/choosing/member-meaning.ts:membersNamed`, via `fieldOf`;
  - literal items: `constructs/expressions/structs/literal-fields/`;
  - patterns: `constructs/patterns/walk/kinds/{struct-fields,variant-calls}.ts`, plus the `lookup/denotations` pattern cases;
  - variant call named arguments: `lookup/denotations/index.ts` and the call binding;
  - keys: `lookup/key-denotations.ts`, `types/traits/struct-keys.ts`, `known-constraints.ts`, and the `keyOwnerOf` seam for string literals;
  - keyed `x._k`: `resolution/choosing/keyed-indexes.ts`;
  - completion: `lookup/members.ts`.
- `FieldMember.declared.module` already gives the field's module, so the predicate is easy.

**Touch points:** a shared predicate and a `privateField` diagnostic, about 8 call sites, completion filtering, `exportedTo` refactored onto the same test-module rule, the spec sections listed in the proposal, and property tests.

**Reuse:** `isPrivate`, `isTestModule` and `declared.module`.

**Breakage:** 14 `_` field names exist in the repo, and 0 are named from another module. The `_serving` hit in `prelude.ista` is a function call. Inline test `.ista` is unchecked.

**Size:** M–L, about 300–450 lines. The number of sites dominates.

## Dependencies
- **Rule 20:** touches the same `constant-form.ts` and `computation/index.ts` as Rule 13, so expect merge conflicts. Rule 13 does not depend on it.
- **Rules 1 and 3:** no dependency on any of the four.
- **Rules 16 and 17:** share the notion that outside a module, a `_` field is reached only through its default and through decoding.
- **Rules 13 and 16:** both reuse the defaults machinery.
- **Rule 13:** P18's manifest needs it.

## Risks
1. Rule 16: "after the fields present" is not what the prologue does. It computes defaults in declaration order. Defaults only see earlier fields, so the result is equal, but an `Err` in a later present field would arrive before any default runs.
2. Rule 16: "None if its type holds `None`" is broader than today's `optionalInner`, which covers only a `T?` shape. Such a type is not defined in the text.
3. Rule 17: trait-declared fields (`known-fields.ts`, `fieldOf` through constraints) have no stated privacy.
4. Rule 17: P12 named rests make shapes with `_` fields that no module covers (review §3). The JSON `_secret` probe in the review is not a conflict, since keys read from JSON are data, not written names.
5. Rule 17: `if k == "_x"` inside a field loop is a written key outside the module and so becomes an error, as the proposal says.
6. Rule 13: bare `Local` (chosen by expected type) needs `chosenVariantOf`, which the `Identifier` case in `computation/index.ts` does not read today.
