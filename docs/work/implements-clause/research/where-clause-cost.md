---
description: research for proposal 29 (review finding 4) — evidence-based cost of the `implements` clause and of a head `where` clause (conditional conformance), with the code paths each reuses, the risks, and duplication found while tracing
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-17
last_updated: 2026-12-17
tags: [research, proposal-29, implements, where, conformance, cost]
---

# Cost of `implements` and of a head `where` clause

Paths are under `src/compiler/` unless they start with `src/`, `test/` or `.vscode/`. All findings
were read at `f768a0405`.

## 1. Parsing heads and conditions

**Heads.** `parser/grammar/declarations/type-declarations.ts`:
- `parseStructFrom` (struct and shared struct) does `parseHead`, then `parseTypeName` (name plus
  `parseTypeParameters`), then `parseMembers`.
- `parseEnum`, `parseTrait`, `parseShape` and `parseTypeAlias` go through `parseTypeHead`, which is
  `parseTypeName`.
- `parseExternStruct` (`declarations/externs.ts`) has its own copy: `parser.identifier` then
  `parseTypeParameters`.
- `parseMembers` takes `:` (a block), `{` (braces on one line), or nothing (a docstring below).

So a clause fits into 3 parse sites (struct and shared, enum, extern), between `parseTypeName` and
`parseMembers`.

**Type parameters.** `declarations/type-parameters.ts` `parseTypeParameters` calls
`parseDelimited('<', parseTypeBinder({kind:'parameter'}))`.

**Conditions.** `parts/types/conditions.ts` is "the one reader of what a subject must meet and the
one reader of a declared subject":
- `parseCondition`: alternatives are joined by `or`, and `parseConjunction` joins terms by `and`.
- A bare part's operand is a type, so `&` and `|` stay inside it: "an operand is a type, so `&` and
  `|` stay in it and the checker reads them part by part".
- `parseTypeBinder(parser, site)` reads the name, then `parseBinderCondition`: after `:`, or starting
  with a relation keyword.
- The `'plain'` site already refuses variance, `...` and a default (`isParameter` is false).

**Syntax and binding.**
- `syntax/declarations/binders.ts` defines `TypeBinder { variance, isPack, name, condition:
  ConditionNode|undefined, defaultType, isImplicit }`.
- `StructOf<Kind>` (`syntax/declarations/structs.ts`), `ExternStructDeclaration` and
  `EnumDeclaration` (`type-declarations.ts`) each hold `typeParameters: TypeParameters`.
- Binding is in `binder/constructs/declarations.ts`: `typeParameterScope` calls `defineTypeParameters`
  in a nested scope. In `binder/constructs/types.ts`, `bindTypeBinder` binds the condition and the
  default through `bindCondition` (not exported) and `bindParts`.

**`implements C`** reuses `parseCondition` as-is: `implements Hashable & Encodable` is one bare part
whose operand is the `&` type.

**Can `where T: C and U: D` reuse the condition parser as-is? No.** `and` is the condition's own
conjunction (`parseConjunction` / `eatContinuing(parser, 'and')`). In `T: C and U: D`, `T`'s
condition would read `C and U` as two bare parts and then stop at a stray `: D`. The options:
- **Comma-separated binders**, `where T: C, U: D`, reuse `parseTypeBinder(parser, {kind:'plain'})`
  unchanged in a small `,` loop. `parseDelimited` needs brackets, so the loop is about 10 lines.
  `,` isn't an item separator at module or block level ("`;` (statements and the module's
  declarations)"), so it is safe in a head.
- Making `parseConjunction` stop at `and <name> :` would be a special case in the shared reader.
  Rejected.

**Ambiguity found (a), affects the proposal's own text.** `{` starts a type in prefix position
(`parser/grammar/types.ts:67` `'{': parseStructType`), and the clause allows an inline shape.
- `struct P implements Stringable & { x: Int }` reads `{ x: Int }` as an inline shape in the clause,
  not as the one-line brace body.
- `struct P implements { price: Float }` is the same.

The fix is to forbid inline shapes in the clause or require them in parentheses, or to forbid the
brace body after a clause. A `where` condition has the same problem (`where T: { x: Int }`).
Nothing else in the head grammar is ambiguous: `Name {` doesn't continue a named type, and the
body's `:` ends a condition.

## 2. The environment a generic body is checked under

There is no environment object. A type parameter's conditions are stored per binder, program-wide.
- A type parameter is `TypeParameterType { kind:'parameter', declaration: ParameterKey, memberOf?,
  meeting? }` (`checker/types/type/index.ts:364`). Its key (`ParameterKey`) is the `TypeBinder` node
  itself, or one of `NestedCondition | Trait | ConvertedParameter | ShapeDeclaration | … |
  DefaultBody`.
- What it meets is answered by `knownOf` (`checker/types/traits/conditions/known.ts`), through
  `parameterCondition` and then `writtenConditionOf`. That calls `checker.conditionOf(binder, stage)`
  (or `nestedConditionOf` for a `NestedCondition` key), and conjoins `type.meeting` at stage
  `'whole'`.
- `checker.conditionOf` comes from `wiring/program/program-checker.ts:359` and goes to the
  `Conditions` class (`checker/constructs/declarations/conditions/index.ts`). That class holds
  `EntryTable`s keyed by `TypeBinder`, and resolves each condition once with
  `resolveBinderCondition` (`conditions/resolve.ts`). There, `subjectOf` is `parameterType(binder)`,
  and an `InferType` site conjoins an `impliedCondition`, which is a precedent for adding conditions
  per site.
- The binder's module comes from `binder/module/module-bindings.ts` `itemDeclarations`, which lists
  each item's type parameters. A binder missing from that list resolves to `unconstrained` without
  any diagnostic (`Conditions.#resolved`: `module === undefined → unconstrained`).

**Per declaration?** Per binder, and so per declaration only in the sense that each declaration
owns its binders.
- A struct's type parameters don't reach its "methods": they are free functions that re-declare
  their own (`fn hash<T: …>(self: Box<T>)`), and "a generic body is checked once" under its own
  binders.
- So a head `where` changes **no body's** environment. It changes exactly one judgment: the clause
  check. This is the main reason `where` is cheap.

**Checking under the declaration's parameters plus extra conditions, without mutation.** Since
conditions are keyed by binder in memo tables, extra conditions need a type of a **different
identity** standing for `T`. There are 3 existing mechanisms:
1. **`TypeParameterType.meeting`**, carried by the type. It is set only by
   `asWrittenInMatch` (`checker/types/written/matches/written-matches.ts:108`, a struct case's
   subject). It is part of the type key (`type-keys/structure.ts:164`,
   ``'${identity}${ranging}@${meeting.key}``), so memos and root goals keep it apart: no mutation.
   - **Gap:** function-requiring traits don't see it. The witness candidates a type parameter
     brings come from its **binder**: `requirementHoldersIn` (`resolution/choosing/candidates.ts:360`)
     collects `openKeysIn(type).filter(kind === 'TypeBinder')`. Then `requirementsOn` and
     `traitBoundRequirements` (`resolution/conformance/known-requirements.ts`) rebuild
     `parameterType(on)` without `meeting`.
   - So `T@{Stringable}` is known to meet `Stringable` (`knownOf`), but has no `toString`
     candidate.
   - A key caveat: `typeKey` with `positions` (`type-keys/keys.ts:41`, `parameterKeyOf`) drops
     `meeting`.
2. **`UseSite.meetingEveryBound`**, carried by the site (`checker/contexts/use-site.ts`; used only by
   `constructs/declarations/functions/clashes.ts:171`). The listed parameters are taken to meet
   *every* bound, and root goals are keyed by it (`root-goals.ts` `KeptGoals.found`). This would
   make any clause pass, so it can't be used for `where`.
3. **A distinct binder.** A real `TypeBinder` node for the where-entry, whose condition the
   `Conditions` store resolves (head binder's condition ∧ written). It is then a full type parameter
   for every reader: `knownOf`, `requirementsOn`, candidates, sendability, codecs. Nothing is
   mutated, and root goals stay apart through the binder's identity.

## 3. Judging a bound, and the derived traits

**`argumentWitnesses`** (`resolution/conformance/parameter-bounds.ts:69`) takes
`(argument, {parameter: TypeBinder, condition}, goals: ArgumentGoals)`.
- It is called from noted checks (`constructs/declarations/noted-checks/index.ts:127`), from
  `settling/instantiated.ts:55` and from `choosing/found-bounds.ts:47`.
- It calls `meets(argument, condition, goals.asking)`. An `unmetTrait` is reported through
  `goals.witnesses`, which gives 5101 worded by `@OnUnmet`. Any other shortfall is reported as
  `unmetCondition`, 5134.
- `parameter` is used only by `isMarkParameter` (the mark check) and by `reportNotOneMember` (an
  `in U` bound). Neither applies to a clause made only of traits and shapes.

So the clause reuses it once `ParameterBounds.parameter` becomes optional (a few lines), with
`goals = rootGoalsAt(useSite(checker, module, partSpan))` (`witnesses/root-goals.ts`), exactly as
the noted check does.
- **(a)** `Box<T: Equatable> implements X` judges `argument = own instance` against the resolved
  clause. The instance is `nominalType(entity, typeParametersOf(...).map(parameterType))`, built as
  `rules/kinds/data-kinds.ts:212` `checkDeclaredKinds` builds it. The clause is resolved with
  `resolveCondition(readingIn(checker, module, { selfOf: () => own }), node)`
  (`conditions/reading.ts:84`, `conditions/site-reading.ts`). `T` is opaque and has its declared
  bounds. **Directly reusable.**
- **(b)** The same call, with the substitution head binder → where binder applied to the instance
  and to the clause condition. **Reusable directly only with mechanism 3.**
  - With mechanism 1 (`meeting`), `Sendable`, `Inert` and `DataKind` would pass correctly.
  - But `Encodable`, `Decodable` and any trait that requires functions would wrongly fail: the
    parameter's codec form is `formless` (`rules/boundary/json-forms.ts:245`), and its witness has
    to come from a requirement candidate, which is binder-keyed.

**Where derived traits are decided for a struct with a field of type `T`**
(`resolution/conformance/derived/derived-traits.ts`, `derivations` table):
- **Sendable and Inert:** `unsendable` and `uninert` call `checker.sendabilityOf(type)`, which is
  `sendabilityOfValues` (`types/traits/derived/sendability.ts`). That folds the held parts, so a
  field `T` is a `parameter` part whose own sendability is `constrainedSendability`, which is
  `impliedSendability(knownTraitsOf(part))`. **It consults `T`'s conditions** (binder plus
  `meeting`).
- **DataKind:** `lackedKind` goes to `marksMeeting(guaranteedBy(knownOf(type)))`
  (`types/traits/derived/data-kind.ts:62`). **It consults them.**
- **Encodable and Decodable:** `codecDerivation` checks `lacking`, which is `unsendable`, then
  `json.derivedOf`. Each part is judged by `partMissing` (`rules/boundary/codec-parts.ts`), which
  calls `search.trait(T, Encodable)` and then `conform(T, …)`. `T`'s `encode` is a
  requirement candidate from **`T`'s binder**. So it consults the binder's conditions, but not
  `meeting`.

So `struct Box<T> { v: T } implements Sendable` fails for every `T` without `where`, as review
finding 4 says. `Box<T: Sendable>` works, but it narrows every use.

## 4. Existing conditional conformance and conditional members

- **There is no declared conditional conformance**, because conformance is structural. Witnesses
  are free functions, and a generic witness with its own bounds is already conditional:
  `fn toString<U: Stringable>(self: Box<U>)` makes `Box<X>` meet `Stringable` exactly when `X` does.
  Candidates' bounds are judged by `candidateBoundGoals` (`conformance/conformance.ts:244`).
- **Derived traits** are conditional by construction: a fold over fields.
- **Conditional members** in the Rust/Swift sense (`impl<T: C> Box<T> { fn m }`) are the same thing:
  a free function with a bounded parameter.
- So `where` **duplicates nothing**. It asserts at the declaration what instantiation already
  decides.
- It should reuse the binder machinery (mechanism 3). It should not add a 4th "assume" mechanism
  next to the binder conditions, `meeting` and `meetingEveryBound`, which would be a double standard.
- The closest precedent for a declaration-site judgment over the own instance is
  `checkDeclaredKinds` (`rules/kinds/data-kinds.ts:201`).

## 5. Formatter and editor touch points

**Formatter.**
- `src/formatter/declarations.ts`: one shared `typeDeclarationDoc` prints `head + named(name,
  typeParameters) + members` for struct, shared, extern, enum, trait and shape. The clause is one
  slot there: `[' implements ', printer.print(condition)]`, plus `' where '` + `join(', ', binders)`.
- The `Condition` and `TypeBinder` printers exist already (`TypeBinder:` at about line 218,
  `conditionAfterName`).
- Children are found from node fields (`syntax/tree/traversal.ts` banner), so comment placement
  needs no change.
- A new node *kind* would need an entry in the exhaustive `Printers<DeclarationKind>` table. Fields
  holding existing kinds (`ConditionNode`, `TypeBinder[]`) need none.

**Semantic tokens.** `src/editor/language-service/semantic-tokens/`.
- A contextual word "the tree holds no name for is acting as a keyword there" (`semantic-tokens.ts`
  banner), so `implements` and `where` get keyword tokens for free once they are in
  `contextualWords` (`syntax/tokens/words/keywords.ts`).
- A where-entry `TypeBinder` gets `typeParameter` (`name-types.ts:83`).
- Trait names in the clause are classified as in any condition.

**VS Code grammar.**
- `test/vscode-grammar.test.ts` only holds *keywords*, modifiers and primitives to the scanner. A
  contextual word doesn't fail it.
- Add a `contextual` pattern for `implements` and `where` after a struct or enum head
  (`.vscode/extensions/ista/syntaxes/ista.tmLanguage.json`), with a test in the style of the
  "`shape` before a declared name" one.

**Hover and go-to-definition.** The binder records the `NamedType`s inside a condition
(`bindCondition` → `bindType`), so both work on trait names for free.

**Editor: the where-binder's name.** `src/editor/language-service/reading/declaring-node.ts:72`
lists `TypeBinder` among `declaringKinds`, so a where-entry binder would read as a new declaration.
Rename and references would then split head `T` from the `where` `T`. This needs a special case, or
the binder recording the name as a reference to the head binder.

**Completion (optional).** Offering `implements` after a head needs a grammar position
(`editor/language-service/completion/places/grammar/position.ts`). It is not required.

## 6. Estimate

### (a) `implements` without `where`

| Area | Files | New lines (prod) |
| --- | --- | --- |
| Syntax: `implements: ConditionNode \| undefined` on `StructOf`, `ExternStructDeclaration`, `EnumDeclaration` (or one `Implementing` mixin) | `syntax/declarations/structs.ts`, `type-declarations.ts` | 10–15 |
| Word: `implements` in `contextualWords` | `syntax/tokens/words/keywords.ts` | 1 |
| Parser: `parseImplements` (atWord → `parseCondition`) at 3 sites | `parser/grammar/declarations/type-declarations.ts`, `externs.ts` | 15–20 |
| Binder: bind the clause's condition in the type-parameter scope (export `bindCondition` or walk) | `binder/constructs/declarations.ts`, `types.ts` | 5–10 |
| Checker: new unit `constructs/declarations/implements.ts`: own instance, resolve the clause (`readingIn`, `selfOf: own`), refuse `in`/`within`/`exactly` parts and shape on enum, split `&` operands for per-part spans, `argumentWitnesses` per part | new file + `declarations.ts` (383 lines, so a new unit is needed) | 100–150 |
| `ParameterBounds.parameter` optional | `resolution/conformance/parameter-bounds.ts` | 5 |
| Diagnostics: non-trait part, shape on enum (2 codes) | `checker/diagnostics/conditions.ts` | 15–20 |
| Formatter slot | `src/formatter/declarations.ts` | 5–10 |
| VS Code grammar pattern | `.vscode/.../ista.tmLanguage.json` | 5–10 |
| Spec §2.2, §5.2, §5.3, §8.2; `docs/reuse` lines | docs | 30–50 (docs) |
| Tests: parser/heads, formatter, conformance (`test/conformance/` §8.2: met, unmet 5101, shape 5134, shape on enum, non-trait part, generic with own bound, `@OnUnmet` wording), grammar test | 5–7 test files | 250–350 (tests) |

The total is about **12–16 files, 170–250 production lines, 250–350 test lines**. This excludes
`todo`, `blocksRelease`, the stub quick fix and `extends` on traits and shapes, each of which is a
cost of its own.

**Risks (a):**
- The inline-shape/brace-body ambiguity (section 1).
- Per-part reporting. `A & B` is one operand type, so the check has to split the written operand to
  report "at the condition's part it fails". A whole-clause span is simpler.
- An unmet shape is 5134, not 5101 (review finding 5). The editor fix must ask the checker, not
  key on the code.
- The own-instance construction is duplicated already (see below). A 7th copy would be a DRY hit, so
  extract it first.

### (b) What `where` adds, through mechanism 3 (where-entries are `TypeBinder`s)

| Area | Files | New lines (prod) |
| --- | --- | --- |
| Syntax: `where: readonly TypeBinder[]` beside the clause (better: one `ImplementsClause { condition, where }` node, so `where` can't exist without `implements`; that is a new kind and costs a printer and handlers) | syntax | 10–20 |
| Word `where`; parser `,` loop of `parseTypeBinder({kind:'plain'})` after the clause | keywords, type-declarations | 15–20 |
| Binder: resolve each entry's name to a head type parameter (report unknown or duplicate: 2 binder diagnostics), record it as a reference to the head binder, bind its condition | `binder/constructs/declarations.ts`, `binder/diagnostics.ts` | 30–40 |
| `itemDeclarations` lists where-binders (else `moduleOf` is undefined and the condition is silently unconstrained) | `binder/module/module-bindings.ts` | 2–5 |
| `resolveBinderCondition`: a where-site branch conjoining the head binder's condition, with head→where substitution so entries naming each other (`where T: Convertible<U>, U: Sendable`) agree | `conditions/resolve.ts` (287 lines) | 20–30 |
| The check: substitute head→where binders in the own instance and the clause | `implements.ts` | 10–15 |
| Editor: a where-binder isn't a declaring name (rename/refs) | `editor/language-service/reading/declaring-node.ts` (+ navigation tests) | 10–20 |
| Formatter `where` slot | `src/formatter/declarations.ts` | 5 |
| Spec (a `where` paragraph in §8.2) | docs | 15–25 |
| Tests: conformance (Sendable, Encodable, Stringable via generic witness, cross-entry reference, unknown name, duplicate), parser, formatter, rename | 4–5 test files | 150–250 |

The delta is about **6–9 more files (mostly the same files as (a)), 100–160 production lines,
150–250 test lines**.

**Risks (b):**
- **`TypeBinder` is assumed to be a declared parameter in about 33 files** that dispatch on
  `'TypeBinder'` (`grep -rl "'TypeBinder'" src`). Known misreads a where-binder would hit:
  - `checker/types/fitting/member-arguments.ts` `declaringOf`, which walks up to the enclosing
    generic declaration (wording only).
  - `editor/.../declaring-node.ts` (rename and references).
  - `module-bindings.ts` `itemDeclarations` (silent `unconstrained`).

  An audit of the rest is needed; most of them dispatch on `ParameterKey` kinds and are unaffected.
- **Don't take the cheaper `meeting` route.** It is about 40% less code: no new binders and no
  editor special cases. But it is **silently wrong** for function-requiring traits, including
  Encodable and Decodable, because of the requirement-holder gap in section 2. Making it right means
  re-keying `Requirement.origin.on` from `TypeBinder` to the parameter type, which touches
  candidates, `known-requirements.ts` and the trait-bound member numbering. That is larger than
  mechanism 3.
- **One clause, one `where`:** per-trait conditions (`Sendable where T: Sendable` beside `Stringable
  where T: Stringable`) can't be expressed. Either allow several clauses, or accept the limit.
- **Brace ambiguity:** `where T: { x: Int }` has the same problem as in (a).

**Bottom line.** `where` is a bounded addition of about 60% of (a)'s production size. No body
environment, lowering or runtime changes, because only the clause check reads it. The real risk is
in auditing `TypeBinder` consumers, not in the judge: `argumentWitnesses`, `meets`, the root goals,
sendability and codecs all work unchanged once the where-entry is a real binder.

## Duplication, missing seams and dead code found while tracing

1. **The own instance of a declaration is built 7 times**:
   `nominalType(entity, typeParametersOf(…).map(parameterType))` in
   - `rules/kinds/data-kinds.ts:212`
   - `types/properties/value-kinds.ts:67`
   - `resolution/conformance/met-instantiations/index.ts:171`
   - `constructs/agreement/shared-instances.ts:121`
   - `lookup/denotations/named.ts:115`
   - `surface/fields/named-variants.ts:142`
   - `constructs/declarations/functions/signatures.ts:378` (variants)

   Extract one `ownInstanceOf(entity)` before adding the clause check.
2. **`isGenericDeclaration` is duplicated.** `checker/types/fitting/member-arguments.ts:130-157`
   redeclares `GenericDeclaration`, `genericKinds` and `isGenericDeclaration` from
   `syntax/declarations/binders.ts:62-87`, and leaves out `ShapeDeclaration`.
   `noted-checks/reduction-requirements.ts:265` reuses the *name* for a different meaning ("has
   type parameters"), which is a pun.
3. **Missing seam: requirements read binders, not types.** `knownOf` honours
   `TypeParameterType.meeting`, but `requirementHoldersIn` and `requirementsOn` rebuild
   `parameterType(binder)` and drop it. Today `meeting` is set only when a case pattern has a shape,
   but the whole pattern is carried, traits included. So a case subject's known traits and its
   requirement candidates can disagree. This is latent, since case types aren't bodies. The same
   filter (`kind === 'TypeBinder'`) also skips `NestedCondition`-keyed parameters; their trait
   requirements were not verified.
4. **A positional key drops `meeting`.** `parameterKeyOf` (`type-keys/structure.ts:159`) returns
   `$position` before adding `@meeting`, so two parameters that differ only in `meeting` collide
   under positional keys. Whether any positional-key caller sees `meeting` types was not verified.
5. **`parseExternStruct` repeats `parseTypeName`** (`externs.ts`: `identifier` + `parseTypeParameters`)
   instead of reusing it. That makes a 3rd site to touch for any head clause; `parseTypeName` is
   private to `type-declarations.ts`. Exporting `parseTypeName`, or a head-tail helper that also
   reads clauses, gives one site.
6. **Three "assume a condition" mechanisms**: binder conditions, `TypeParameterType.meeting` and
   `UseSite.meetingEveryBound`. They are not duplicates (each has a distinct use), but `where` must
   pick binders and must not add a 4th.
