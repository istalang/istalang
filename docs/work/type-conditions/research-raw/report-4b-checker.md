---
description: phase 4b scout report, checker: trait identity, any(), witness results, object safety, getters — read before implementing converted traits or changing trait identity
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-04
last_updated: 2026-12-04
tags: [type-conditions, research, traits]
---

## Brief

Why: I'm implementing "converted traits" in the Istalang compiler (repo /Users/arash/Projects/istalang/.claude/worktrees/tc-phase4, TypeScript). Today a trait bound `TraitBound { trait: TraitDeclaration; arguments }` (src/compiler/checker/types/type/index.ts) always names a declared `trait`. I must add a second variant: a trait converted from a struct type or a shape (no declaration; its requirements are only getters `fn get x(self: Self) -> U`, one per field; keyed by the shape's key), so `any(Point)` holds any type with `.x`/`.y`. To plan that I need a precise map of everything that reads a TraitBound's declaration. Return evidence (paths with line numbers, short quotes, signatures), not conclusions; say "not found" explicitly.

Map, under src/compiler/checker and src/compiler/syntax:
1. Every read of `TraitBound.trait` / `constraint.trait` / `bound.trait` (and of a `TraitDeclaration` reached from a bound) outside types/traits/trait-record.ts: group by what is read (name, typeParameters, members/body, span, module/home via bindings, identity as a map key, `Self` key in ParameterKey, variance of the trait's parameters, defaults). For each group list the files. Note which go through a helper (e.g. a `traitName`, `moduleOf`) vs reading the node directly.
2. `ParameterKey` and how `Self` of a trait is keyed (find the type and every constructor of a Self key).
3. How a written `any(X)` is resolved today: the resolver function, what happens when X names a struct type, a type alias, or a trait; the existing diagnostics for "not a trait" in `any(…)` (codes and catalog file). Also `any(A & B)`.
4. The trait record: src/compiler/checker/types/traits/trait-record.ts and types/type/trait-record.ts — how it is built from the declaration (requiredFunctions, getters from trait fields), memoization key.
5. Where a witness's result type is compared to the required one (function requirements and getter requirements): the exact-vs-inclusion comparison, file and function names (look in resolution/conformance/witnesses/, meetings.ts, getterRequirementWitness).
6. Object safety (`objectUnsafety`): where it is, what it checks, its diagnostics.
7. Trait implication `traitImplies` / `surelyImplies` / `traitsImply`: where, and how it walks supertraits/members.
8. Whether the parser accepts `fn get x(self: Self) -> U` inside a `trait` body today (search parser + syntax for 'get' getters in traits and trait member parsing), and how a trait field `x: T` is parsed (FieldDeclaration in a trait).
While tracing, also flag duplication, mirrored data, or two ways of doing one thing you pass.

## Report (at 705718063)

I found 60+ places that read a bound's declaration, spread across about 40 files. About 20 sites read `bound.trait.name.text` directly, and only `condition-text.ts` has a name helper. Identity, `Self` keying, spans and module lookup all rely on `TraitDeclaration` being a syntax node. A trait declares no supertraits.

Paths below are relative to `/Users/arash/Projects/istalang/.claude/worktrees/tc-phase4/src/compiler/checker/` unless marked otherwise.

## 0. The type

`types/type/index.ts:98-101`:
```ts
export interface TraitBound { readonly trait: TraitDeclaration; readonly arguments: readonly Type[]; }
```
- `AnyType.constraints: readonly TraitBound[]` is at :104-107.
- The helpers are `anyOfTrait(constraint)` (:110) and `soleConstraint(through)` (:115).
- Other places that hold a `TraitBound`:
  - `types/type/conditions/conditions.ts:28` (`Conjunction.traits`) and :61 (`ConditionPart {kind:'trait'; bound}`)
  - `types/type/conditions/shortfalls.ts:26,52,61,63,90,95,99`
  - `surface/calls/call-requirements.ts:20`
  - `surface/fields/checked-field.ts:28` (`RequiredField.constraint`)
  - `types/fitting/met-instantiation.ts:15-26`

## 1. Reads of `.trait` outside `types/traits/trait-record.ts`

**(a) Name, `trait.name.text`. Read directly at every site except one:**
- `types/traits/constraints/any-types.ts:38` (`const name = constraint.trait.name.text`)
- `types/text/type-text.ts:287-295` (`constraintText`: `parameterizedText(trait.name.text, …)`)
- `resolution/conformance/witnesses/meetings.ts:68`
- `resolution/conformance/witnesses/witness-outcomes.ts:273` (`endlessAt`)
- `resolution/applying/applied-call.ts:315`
- `constructs/declarations/functions/witness-overlaps.ts:71`
- `resolution/conformance/trait-objects.ts:66`, in an unreachable message
- `types/algebra/keys.ts:43` (`trait: (trait) => placed(trait.name.text, trait)`, which also reads `trait.span`)
- The one helper is `types/text/condition-text.ts:155` (`function traitName(bound) { return bound.trait.name.text; }`). It is private to that file and used at :88, 111, 112, 137, 139, 140.
- `constraintText` is reused at `surface/calls/witness-closing.ts:232`, `wiring/body/reported-fits.ts:93` and `resolution/conformance/met-instantiations/index.ts:115`.
- Outside scope: `lowering/synthesized/trait-objects.ts:136` (`first.trait.name`) and :170 (`getter.declaration.name.span`).

**(b) Type parameters, `trait.typeParameters`:**
- `types/traits/constraints/index.ts:153`: `constraintSubstitution` calls `substitutionFor(constraint.trait.typeParameters, …)`. Most readers go through this helper.
- `types/traits/conditions/known.ts:330-333`: `selfConstraint` filters `trait.typeParameters` by `kind === 'TypeBinder'`.
- `constructs/declarations/functions/witness-overlaps.ts:102-105` builds the same self constraint through `typeParametersOf(...)`. That is two ways of doing one thing.
- `resolution/conformance/union-traits.ts:181` (`traitAsCalled`, which reads defaults)
- `resolution/conformance/met-instantiations/index.ts:179, 242, 308`
- `types/written/type-arguments.ts:45-75` (`typeArgumentsFor`): arity, defaults, and `if (self !== undefined && declaration.kind === 'TraitDeclaration') substitution.set(declaration, self)`
- `contexts/diagnostic-about.ts:52-65` (`subjectOf(declaration, typeArguments, self)` maps parameter names plus `'Self'`), called at `meetings.ts:69`.

**(c) Members and body**

Through the record (`checker.traitRecordOf(...)` plus `requirementsOf`, `getterNamed`, `positionOf`, `witnessedRequirements`):
- `types/traits/object-safety.ts:40`
- `types/traits/conditions/known.ts:268-271, 314`
- `types/traits/fields/field-reads.ts:62, 155`
- `resolution/conformance/witnesses/meetings.ts:91`
- `resolution/conformance/shortfalls/associated-types.ts:32`
- `resolution/conformance/met-instantiations/index.ts:273`
- `resolution/conformance/trait-objects.ts:62`
- `resolution/conformance/parameter-bounds.ts:151`
- `wiring/program/program-type-rules.ts:354`

Directly on syntax, through `requiredFunctions(trait)`, defined at `constraints/index.ts:145` as `trait.members.filter(kind==='FunctionDeclaration')`:
- `types/traits/derived/disposable.ts:20`
- `types/traits/object-safety.ts:52`
- `resolution/conformance/known-requirements.ts:43, 51, 68`
- `resolution/conformance/union-traits.ts:163`
- `resolution/conformance/met-instantiations/index.ts:264`
- `resolution/conformance/witnesses/meetings.ts:56` (`requiredOf` uses `indexOf`)
- `resolution/conformance/witnesses/declared-witness.ts:67`
- `constructs/declarations/expansion/functions.ts:118, 179`
- `constructs/declarations/functions/witness-overlaps.ts:96`

This is two ways of reading the functions: the record's banner says function order "is `requiredFunctions`'", and many readers skip the record.

**(d) Span.** `types/algebra/keys.ts:43` (`placed(…, trait)` reads `node.span.segment.kind` and `span.from`) and `:63-66` (`parameterName`, `'name' in declaration`, for a `Self` key). The getter's declaration node is also used as a span: `field-reads.ts:84` (`node: getter.declaration`).

**(e) Module or home, via `checker.moduleOf(trait)`:**
- `types/traits/trait-record.ts:50`, to resolve field types
- `types/traits/fields/field-reads.ts:85` (`declared.module`)
- `resolution/choosing/candidates.ts:267` (`fieldGetterCandidates` → `besideTypesOrTrait(checker, checker.moduleOf(trait), name, [type])`)
- Function witnesses use the required function's module instead (`candidates.ts:246`, `home = checker.moduleOf(required)`).
- Lowering, outside scope: `lowering/synthesized/trait-objects.ts:156`.

**(f) Identity as a key or equality.** The `.trait === .trait` comparisons:
- `types/identity/identity.ts:31` (`sameConstraint`)
- `types/fitting/fit/paired-parts.ts:51` (`sameTrait`)
- `types/traits/trait-implication.ts:67`
- `types/traits/constraints/any-types.ts:39`
- `resolution/conformance/met-instantiations/index.ts:208`
- `types/text/type-text.ts:149` (`new Set(...map(({trait})=>trait))`)

String keys spell a constraint in four separate places (duplication):
- `types/identity/type-keys.ts:228-233` (`spelling.trait(trait)`)
- `types/identity/type-keys.ts:384-390` (`identityOf(trait)`)
- `types/conditions/condition/keys.ts:49` (`typeKeys.identityOf(trait.trait)`)
- `resolution/conformance/witnesses/witness-outcomes.ts:319` (`constraintKey`)

Other keys and tables:
- `IdentitySpelling.trait: (trait: TraitDeclaration) => string` (`type-keys.ts:130`) has three implementations: `type-keys.ts:260`, `algebra/keys.ts:43`, and `lowering/tables/keys/names.ts:95,122`.
- `wiring/program/program-type-rules.ts:302` keys the proposed table as `` `${spelledKey(type)} ${keys.identityOf(trait)}` ``.
- The trait-record table is keyed by the declaration object (see section 4).

**(g) `Self` as a `ParameterKey`.** The trait declaration is itself the key; see section 2 for every constructor. Readers that use it:
- `types/type/type-children.ts:190-193` (`boundParameters`: `constraints.map((c) => c.trait)`)
- `types/parts/substitution.ts:114` (`substituteAny` deletes `trait` from the outer map)
- `types/text/type-text.ts:288-289` (`isOwnSelf`: `type.declaration === trait`)
- `types/text/type-text.ts:402-404` (`keyedText`: `case 'TraitDeclaration': return selfType`)
- `object-safety.ts:38, 48`
- `known.ts:324` (`of.declaration.kind === 'TraitDeclaration'`)
- `marks/function-kinds.ts:96-100`
- `met-instantiations/index.ts:335` (`defaultsToSelf`: `written.declaration === trait`)

**(h) Variance of the trait's parameters**
- `fitting.varianceOf(...)` / `typeRules.varianceOf(...)` is called at:
  - `types/fitting/fit/index.ts:310`
  - `types/traits/trait-implication.ts:65`
  - `types/inference/system/relating/relate.ts:397`
  - `met-instantiations/index.ts:130, 186`
- It is typed by `VariedDeclaration` at `types/type/type-rules.ts:92`.
- A trait counts as derived (`types/variance/variance.ts:99-106`, `isDerived`).
- Its parts come from the record (`wiring/program/program-type-rules.ts:353-380`): a function is covariant with an invariant receiver, a getter is `given(requirement.result)`, and an associated type is invariant.
- `variance/variance.ts:265` (`derivedHeld`) and `variance/usage-walk.ts:52` walk `{trait, arguments}`.

**(i) Defaults**
- `types/written/type-arguments.ts:62-66` (`defaultArgument`)
- `union-traits.ts:176-193` (`traitAsCalled`)
- `met-instantiations/index.ts:327-336` (`defaultsToSelf`)

**(j) Well-known identity.** `types/type/well-known.ts:81-88` (`isWellKnownTrait(checker, trait, declaration)` returns `entity.declaration === trait`). Callers:
- `trait-implication.ts:104, 107, 116, 148`
- `derived/data-kind.ts:77`
- `conformance/derived/derived-traits.ts:98-108` (`derivationOf`, called at `conformance.ts:235`)

Builders that construct a declared bound:
- `constraints/index.ts:46` (`wellKnownConstraint`)
- `derived/kind-bounds.ts:95, 129-136`
- `default-witness.ts:31`

**(k) Rebuilding `{trait: x.trait, arguments}`:**
- `types/parts/substitution.ts:183-186, 204`
- `types/conditions/condition/index.ts:105-108`
- `met-instantiations/index.ts:134, 316`
- `union-traits.ts:192`

**(l) The `'trait' in` discriminator.** `witness-outcomes.ts:309` tells a bound from a shape with `'trait' in goal ? constraintKey(...) : shapeKeyedBy(...)`. If a converted variant has no `trait` property, this test breaks.

## 2. `ParameterKey` and the `Self` key

`types/type/index.ts:260-266`:
```ts
export type ParameterKey = TypeBinder | TraitDeclaration | FieldHeader | RestPattern | TypeAliasDeclaration | DefaultBody;
```
The comment at :252 says it is keyed by "its declaration, a trait standing for its `Self`, …".

Every constructor of a `Self` key:
- `parameterType(trait)` (:413), called at:
  - `object-safety.ts:37`
  - `substitution.ts:200` (`traitAsAny`)
  - `union-traits.ts:178, 208`
  - `written/names/entity-types.ts:43` (`case 'self': return parameterType(entity.trait)`)
  - `type-parameters/conditions/resolve.ts:225` (`{kind:'associated', of: parameterType(trait), …}`)
  - `selfOf: parameterType`, used for `any` and for entries and cases: `constraints/index.ts:76` and `resolve.ts:113, 126`
- Map entries that use the trait as the key:
  - `constraints/index.ts:152` (`[constraint.trait, constrained]`)
  - `substitution.ts:191` (`constraintOn`)
  - `known.ts:373` (`onSubject`, the same logic as `constraintOn`: a duplicate)
  - `met-instantiations/index.ts:248, 260` (hand-built `[trait, found]` maps, which duplicate `constraintSubstitution`)
  - `type-arguments.ts:60`
- Binder side: `binder/entities/types.ts:60-73` (`SelfEntity {kind:'self'; module; trait}`, memoized per trait).

## 3. How a written `any(X)` resolves today

- **Parse.** `parser/grammar/parts/types/any-types.ts:37` (`parseCalledAnyType`) produces `AnyType{form:'call', traits}`. A bare `any X & Y` is parsed at `parser/grammar/types.ts:313-319`. The node is defined at `syntax/types/any-types.ts:14-17` (`traits: readonly TypeNode[]`).
  - `any(A & B)` is read by `parseJoined`, the same reader as after `is`, so it is a list of traits.
  - `any(A, B)` is reported and read as `A & B`.
  - A union inside `any` reports 2057 `unionInsideAny`.
  - Struct braces in `any({…})` report 2036 `structConstraintAfterAny` ("'any' takes traits; a struct constraint … stands only after 'is'"). `traitOnly` then substitutes `parser.placeholder()`, a `Missing` node.
- **Check.** The call chain:
  1. `types/written/resolve-type.ts:354` (`writtenAny`): a bare `any` is split at the first non-trait (`written/any-grouping.ts:22`, `anyGroupingOf` uses binder `namesTrait`).
  2. `checker.anyTypeOf` (`wiring/program/program-checker.ts:323-329`).
  3. `types/traits/constraints/any-types.ts:25` (`resolveAnyType`).
  4. `resolveAnyConstraints` (`constraints/index.ts:67`).
  5. `resolveConstraint` (:98-142).
- **What `X` may be.** In `resolveConstraint`:
  - A non-`NamedType` reports 5102 (:108-110).
  - An unresolved name is silent (:114).
  - Otherwise `if (members.length > 0 || !namesTrait(entity))` reports `checkerDiagnostics.notTrait(node.span, keyword)` (:118-120).
  - So a struct type, an enum, an extern, a type alias or a type parameter all get 5102. No path converts a struct type or a shape.
  - `namesTrait` is defined at `binder/entities/index.ts:89-93`.
- **Unverified:** the `Missing` placeholder left after 2036 would reach the `node.kind !== 'NamedType'` branch and may report 5102 as well. I did not check whether reporting filters it.
- **Diagnostics:**
  - 5102 `notTrait` ("Only a trait can follow '${keyword}'.") is in `diagnostics/calls.ts:24-27`.
  - 5150 `notObjectSafe` and 5151 `repeatedTrait` are in `diagnostics/trait-objects.ts:8-16`.
  - Parser 2036 and 2057 are in `parser/diagnostics.ts:269, 284`.
  - Tests: `check-totality.test.ts:99` (`any(Named.Tagged)` → 5102) and `types/written/type-operators.test.ts:59`.
- **`any(A & B)` in `resolveAnyType` (:31-50):** each constraint gets the repeated check (`each.trait === constraint.trait`) and `objectUnsafety`. The result is `anyOf(constraints, typeRules)` (`algebra/index.ts:225-239`), which dedupes by `sameConstraint`, sorts by key, and drops any constraint the others imply (`traitImplies`).
- **After `is`.** `constructs/declarations/type-parameters/conditions/resolve.ts:150-167`: braces become a `Shape` (`shapeWritten` / `resolveShape`); anything else goes to `resolveConstraint` with `keyword:'is'`.

## 4. The trait record

- **Contract:** `types/type/trait-record.ts:22-49`. A `TraitRecord {requirements}` holds `FunctionRequirement{name, declaration: FunctionDeclaration}`, `GetterRequirement{name, result: Type, declaration: FieldDeclaration}` and `AssociatedRequirement{name, declaration: RequiredAssociatedType}`. The comment says a getter's `declaration` is "for tools and spans, never for rules". It is still used as a node and span at `field-reads.ts:84` and `lowering/synthesized/trait-objects.ts:170`.
- **Build:** `types/traits/trait-record.ts:33-62` (`resolveTraitRecord`):
  - functions come from `requiredFunctions(trait)`
  - getters come from `trait.members` of kind `FieldDeclaration`, with `result: checker.resolveType(checker.moduleOf(trait), member.type)`
  - associated types come from `RequiredAssociatedType`
  - the order is functions, getters, associated
- **Memoization:** `traitRecordsOf` (:24-30) is `checker.entries.table({name:'trait records', compute:(trait: TraitDeclaration)=>…})`, keyed by the declaration object. It is wired at `program-checker.ts:198` and typed at `contexts/context.ts:254` (`traitRecordOf: (trait: TraitDeclaration) => TraitRecord`).
- **Readers:** `requirementsOf` (:65), `witnessedRequirements` (:79), `positionOf` (:92), `getterNamed` (:103) and `getterResultFor(checker, constraint, getter, constrained)` (:108-119, which substitutes with `constraintSubstitution`).

## 5. Where a witness's result is compared to the required one

All of these are exact; I found no inclusion comparison.
- **Function witness, and a getter met by a declared getter function:** `resolution/conformance/conformance.ts:438-468` (`witnessChosen`):
  ```ts
  if (!(mentionsError(required) || sameNormalForm(result, required))) { return { kind: 'wrongResult', required, given: result }; }
  ```
  - Before that, open parameters are inferred with `inference.withTentativeEquality(chosen.result(), signature.result(), …)`.
  - It is reached from `functionWitness` (:385) / `witnessOf` (:419), and from `getterWitness` (:403) via `chooseFieldGetter` (`witnesses/declared-witness.ts:183-198`, signature from `fieldGetterSignature`, :169-177).
- **Getter met by a stored field:** `witnesses/meetings.ts:111-131` (`getterRequirementWitness`):
  ```ts
  return sameNormalForm(held.member.type, result) ? { kind: 'field', field: name } : lacking();
  ```
- **The `wrongResult` path:** `meetings.ts:151-157` builds the shortfall `wrongResult`, worded at `types/text/condition-text.ts:113`.
- **Proposing instantiations:** `met-instantiations/index.ts:273-288` uses `bindingsOf` → `inference.matchExactly(declared, given)` (`met-instantiations/witness-bindings.ts:49-58`).
- **Bound fit (not results):** `constraintFits` (`fitting/fit/index.ts:304-315`) uses variance.

## 6. Object safety

- **Where:** `types/traits/object-safety.ts:32-59` (`objectUnsafety(checker, constraint): string | undefined`).
- **What it checks:**
  - It builds `self = parameterType(trait)` and `mentionsSelf = openKeysIn(type).includes(trait)`.
  - For each getter: "its field 'x' has a type built from Self".
  - For each required function (`functionUnsafety`, :70-92): "is static" (`owner !== undefined`), "doesn't take Self first", "takes Self after its receiver", "gives a type built from Self", "is of a mark built from Self".
- **Callers:** only `constraints/any-types.ts:43`, which reports 5150. It is also worded in `condition-text.ts:139`.

## 7. Trait implication

- `traitsImply(checker, given, needed): Answer` is at `types/traits/trait-implication.ts:56-78`. It checks, in order:
  - `constraintsImply` (:30-48): `sameConstraint`, then Sendable/Inert ordering, then `DataKind` marks. All of these go through `isWellKnownTrait`.
  - `witnessedForAll` (:85-92): builds `{kind:'any', constraints: given}` and asks `fitting.metInstantiation`.
  - Variance: for each `given` with the same trait (`each.trait === needed.trait`), `relatedAt` on each argument.
- **No supertraits:** the banner at :6-7 says "Traits declare no supertraits, so this is all one implies of another." It walks no members.
- **Wiring:** `program-type-rules.ts:231` (`traitImplies: (given, needed) => traitsImply(checker, given, needed)`), typed at `type-rules.ts:116`.
- **Users:**
  - `surelyImplies` (`types/conditions/implication.ts:83-89`, private, `mustHold(rules.traitImplies(...), 'fails')`), called from `partsImplied` (:74-80)
  - `algebra/index.ts:234` (`anyOf`)
  - `algebra/emptiness/emptiness.ts:266` (`#anysEmpty`)

## 8. Parser: a `get` getter and a field inside a trait

- **Trait members:** `parser/grammar/declarations/type-declarations.ts:274-280` (`parseTraitMember`): a function head goes to `parseFunction(parser,'trait')`, `type` goes to `parseRequiredAssociatedType`, and anything else goes to `parseField`.
- **`fn get x(self: Self) -> U` in a trait is parsed but reported.** In `parser/grammar/declarations/functions.ts`:
  - `formOf('trait')` gives `'requirement'` (:84-89).
  - `parseGetterWord` (:96-100) accepts `get` before an identifier.
  - `misplacedGetterIn` returns `'requirement'` (:103-111).
  - The parser reports 2081 `misplacedGetter` (`parser/diagnostics.ts:309-312`): "A trait requires a field, which a getter meets, never a getter: write 'name: Type' (§8.2)." (text at :15-17).
  - The node is kept with `isGetter: true` (:67).
  - In the checker, `requiredFunctions` would list it as a plain function requirement, not a getter. No code maps `isGetter` to `GetterRequirement`; `isGetter` is read in the checker only at `candidates.ts:217-218`, `places.ts:89`, `declarations.ts:130`, `member-names.ts:33`, `alias-signatures.ts:28` and `disposal.ts:185`.
- **Field `x: T` in a trait:** `parser/grammar/parts/types/structs.ts:52-58` (`parseField`) returns `{kind:'FieldDeclaration', span, name, type}` and reports a default with `misplacedFieldDefault`. The node is defined at `syntax/types/structs.ts:29-32`. `TraitMember` is `FunctionDeclaration | FieldDeclaration | RequiredAssociatedType` (`syntax/declarations/type-declarations.ts:28`).

## Duplication and two ways of doing one thing

1. A constraint key is spelled in four places (1f).
2. `Self` substitution is done by the helper `constraintSubstitution` / `constraintOn` and also by hand in `known.ts:373` (`onSubject`) and `met-instantiations/index.ts:247-261`.
3. A self constraint is built two ways: `known.ts:330-333` vs `witness-overlaps.ts:102-105`.
4. Function requirements are read through the record in some places and through `requiredFunctions(trait)` syntax in about 12 others (1c).
5. The trait name has one private helper (`condition-text.ts:155`), and about 8 other sites read `.trait.name.text` directly.
6. `'trait' in goal` (`witness-outcomes.ts:309`) is a structural discriminator that depends on the field name.
7. `Shape` (`types/type/conditions/conditions.ts:45-50`) holds `entries: {field, condition: Condition}[]` and a `key: string`. A converted getter needs a result type, and an entry gives a condition, not a type.

Docs for the feature itself are in `docs/work/type-conditions/` at the repo root: `proposal-review-ruvoge-2.md` (`any(Point)` N8, around line 215) and `proposal-review-done-2.md:2` ("getter requirements by inclusion").
