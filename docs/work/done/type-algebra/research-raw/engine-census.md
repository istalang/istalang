---
description: census of the checker's type representation, relations, joins, properties, kind switches and their callers on 2026-11-20 — read before refactoring them onto the proposal 21 engine
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, research]
---

# Engine census: what proposal 21 replaces

This is a census, not a design. It extends `relations-deep.md`, `forms-deep.md` and `properties-deep.md`, and does not restate their findings. Section 7 lists where this census contradicts them.

**Method.**

- **References.** Counted with the TS language service (`tsm refs`, run in one process over every target), at commit `9677c976`, with a clean tree.
  - A *ref* is an identifier reference that is not the declaration, an import or an export. That is a call site or a value passed, so one line may hold two refs.
  - *Non-test* leaves out `*.test.ts`, `*.test-kit.ts` and `*.sweep.ts`.
  - For an interface member (`Checker.fitOf`, `Fitting.meetsAny`, `TypeRules.keysOf`), the refs are those of the property symbol. Object-literal implementations are listed apart, as "implemented at".
  - Calls made through a destructured view the language service does not tie to the symbol are not followed. The one known case is `VariableBinding.join`, noted where it appears.
- **Folders.** Caller lists are grouped by folder.
  - `checker/…` means `src/compiler/checker/…`, and other folders are given relative to `src/`.
  - `C/` in a path is `src/compiler/checker/`.
- **Lines.**
  - A module's *lines* are `wc -l`.
  - A unit's *impl lines* is the span `tsm block` reports, with its TSDoc included.
- **Fan-in.** The number of distinct non-test files importing a module, type-only imports included, as dependency-cruiser counts them.
  - The fan-in columns are `files / value / outside checker / tests`.
  - *Value* counts files with at least one value import.
  - *Outside checker* counts non-test importers outside `src/compiler/checker/`.
  - *Tests* counts test files.
- **Kind switches.** Found by a ts-morph pass: every `switch (x.kind)` whose operand's static type is made only of the `Type` interfaces (`types/type/index.ts`, `types/type/computed-types.ts`). The ad-hoc kind tests in §4 are found the same way, as `x.kind === '…'` and `x.kind !== '…'`.

## 0. Headlines

- **Size.** `src/compiler/checker/types/` holds 83 non-test modules and 14,597 lines:
  - `inference/` 15 files, 3,463 lines;
  - `type/` 13, 2,145;
  - `written/` 10, 1,854;
  - `traits/` 12, 1,715;
  - `identity/` 7, 1,581;
  - `fitting/` 7, 1,124;
  - `parts/` 4, 753;
  - `properties/` 6, 743;
  - `unions/` 6, 735;
  - `variance/` 3, 484.

  The relation code outside `types/` is mostly in `resolution/conformance/trait-objects.ts` (224), `rules/agreement.ts` (259) and the wiring, `wiring/program/program-type-rules.ts` (327).
- **Biggest modules.** Raw lines, with code lines in parentheses. Biome passes every one.
  - `fitting/fit/index.ts` 530 (323)
  - `inference/infer.ts` 501 (303)
  - `written/resolve-type.ts` 449 (339)
  - `traits/known-constraints.ts` 445 (332)
  - `inference/system.ts` 444 (322)
  - `identity/type-keys.ts` 434 (273)
  - `identity/recursive-terms.ts` 432 (326)
  - `inference/bounds.ts` 430 (282)
  - `inference/settle.ts` 427 (293)
- **Highest fan-in modules.** Non-test importing files:
  - `type/index.ts` 336 (61 of them outside the checker);
  - `type/primitives.ts` 153;
  - `parts/substitution.ts` 80;
  - `type/type-text.ts` 78;
  - `type/computed-types.ts` 65;
  - `parts/type-parts.ts` 60;
  - `identity/identity.ts` 56;
  - `unions/unions.ts` 48;
  - `type/well-known.ts` 45;
  - `fitting/fit/index.ts` 44.
- **Highest fan-in units.** Non-test refs, and the folders they come from:

  | unit | refs | folders |
  |---|---|---|
  | `errorType` | 177 | 36 |
  | `typeText` | 173 | 41 |
  | `substitute` | 113 | 31 |
  | `sameType` | 104 | 30 |
  | `membersOf` | 59 | 25 |
  | `typeKeys.typeKey` | 54 | 18 |
  | `parametersIn` | 49 | 17 |
  | `unfolded` | 47 | 23 |
  | `isPrimitive` | 46 | 23 |
  | `sameTypeSpelled` | 39 | 11 |
  | `typeChildren` | 38 | 8 |
  | `Checker.fitOf` | 36 | 22 |
- **Relation callers.** Non-test refs. The fan-in is narrow: most relations have 1–7 callers, and only identity, fit and union construction are wide.

  | group | units (refs) |
  |---|---|
  | identity | `sameType` 104; `sameTypeSpelled` 39; `sameConstraint` 8; `sameMark` 4; `sameStructConstraint` 3; `UnfoldingPairs` 12 (5 folders, lowering and lifetimes included) |
  | assignability | `isAssignable` 7; `isAssignableInvariantly` 3, all in `fit/index.ts`; `functionFits` 4; `kindAdmits` 4; `sendFits` 1 |
  | fit | `fitOf` 7 direct plus `Checker.fitOf` 36 (22 folders); `holds` 3; `matchConversion` 2; `fitsByParts` 2; `argumentsFitAs` 3; `constraintFits` 2; `partPairs` 2; `resultFitBetween` 5 (4 of them in lowering) |
  | inference | `equalTypes` 10, all in inference and 9 of them self-recursion; `relatedAsIs` 1; `orderedAsIs` 2; `convertsIntoAny` 1; `takesShape` 3 |
  | traits | `meetsAny` 1 (wired), reached as `Fitting.meetsAny` 4; `absorbs` 1 (wired), reached as `TypeRules.absorbs` 3; `mayHold` through `TraitObjects.mayHold` 2; `holdingMember` 2; `constraintsImply` 1; `marksAllowedBy` 4; `associatedMemberUnion` 1 |
  | members and keys | `isOneMember` 5; `Fitting.memberUnionOf` 27 (13 folders); `isKeyWithin` 6; `keysOf` 3 direct, `TypeRules.keysOf` 10 |
  | `==` | `comparable` 3; `fitEqualSides` 3; `decidedEquality` 3 |
  | joins | `commonType` 3; `rebuiltAgreement` 1; `joinedLower` 1; `QualifierOrder.join` 3; `unionOf` 20 (11 folders) |
  | unions | `unionOfNormalized` 8; `normalizedMembers` 2; `mergedLiterals` 1; `baseOf` 30; `optionalInner` 10; `presentType` 6; `presentPart` 4 |
  | difference | `withoutMembers` 1; `remainingType` 1; `leftOf` 2 |
- **Kind dispatch.**
  - There are 32 `switch`es over `Type['kind']` in 24 files, and **no `Handlers` table over `Type`** anywhere in `src`.
  - Only 11 switches are exhaustive by type (`const unhandled: never` default). The other 21 take a `default` silently.
  - There are 605 ad-hoc `.kind === / !==` tests on `Type` operands in 181 non-test files.

## 1. Representation and construction

Five folders hold the representation: `type/`, `identity/`, `parts/`, `variance/` and `written/`. The tables below give each module's size, fan-in, what it does in ten words or fewer, and its marks (constructor, key, cache, substitution, reduction). Unit-level reference counts follow in §1.7.

### 1.1 `types/type/`

| module | lines | fan-in (files / value / outside checker / tests) | does | marks |
|---|---|---|---|---|
| `type/alias-uses.ts` | 71 | 14 / 8 / 1 / 0 | Spelling a type was written through: alias, associated, keys | alias attach (`aliasedAs`; never on `error`); unchanged → same object (`mapAliasUse`) |
| `type/computed-types.ts` | 172 | 65 / 53 / 7 / 3 | Computed type forms, opacity predicates, pure recursive unfolding | reduction forms (associated, field, keys, mapped, match); `unfolded`/`unfoldRecursive` |
| `type/field-defaults.ts` | 14 | 2 / 2 / 0 / 0 | Whether a field declares a default |  |
| `type/field-order.ts` | 47 | 9 / 9 / 1 / 0 | Name-order field layout; values placed by field name | field-order normalization (`inFieldOrder`, used by `shapeType`) |
| `type/function-kinds.ts` | 253 | 30 / 30 / 7 / 5 | Marks of code: function marks, mark variables, admission | relation `kindAdmits` (mark order) |
| `type/function-types.ts` | 374 | 40 / 30 / 3 / 5 | Function-type constructor, packs, the function relation, results | ctor normalizes: `functionType` flattens a pack bound to a tuple, `Unit` pack → none, else `pack: errorType`; branded; relation combinator `functionFits`; `resultFitOf`, `sendFits` |
| `type/index.ts` | 348 | 336 / 54 / 61 / 22 | The `Type` union; nominal, shape, key-parameter constructors | ctors: `nominalType` (entity-kind check only), `shapeType` (sorts fields by name), `keyParameter` (sets `within`) |
| `type/mark-orders.ts` | 107 | 15 / 11 / 0 / 1 | `Mark` and `Sendability` qualifier orders; mark identity | orders `below`/`join`/`bottom`; `sameMark` (a second identity, for marks) |
| `type/primitives.ts` | 78 | 153 / 153 / 21 / 21 | Primitive constants, tuples, literal, mark and send literals | ctor normalizes: `tupleType` (`()` → `Unit`); `primitiveType` fresh object; `literalType` none |
| `type/struct-constraint.ts` | 132 | 14 / 6 / 0 / 0 | Struct-constraint model: substitute, compare (spelled), print | substitution (`substituteStructConstraint`); equality spelled only |
| `type/type-rules.ts` | 61 | 28 / 0 / 0 / 2 | Seam: program rules `types/` needs (absorb, reductions) | seam interface only (value fan-in 0) |
| `type/type-text.ts` | 364 | 78 / 78 / 9 / 20 | Types spelled for messages and tools | module state `printing` (Set) |
| `type/well-known.ts` | 124 | 45 / 45 / 13 / 2 | Recognize and build well-known types by entity |  |

Exports, one line each:

- `type/alias-uses.ts`
  - `interface DeclaredAliasUse { … }`
  - `interface AssociatedUse { … }`
  - `type AliasUse = DeclaredAliasUse | AssociatedUse | KeysUse;`
  - `type RecursiveLabel = DeclaredAliasUse | AssociatedUse;`
  - `function aliasedAs<Aliased extends Type>(type: Aliased, alias: AliasUse): Aliased;`
  - `function mapAliasUse<Use extends AliasUse>(use: Use, map: (type: Type) => Type): Use;`
- `type/computed-types.ts`
  - `interface AssociatedOfType extends WrittenThrough { … }`
  - `function ownAssociatedType(owner: NominalType, name: string): AssociatedType | undefined;`
  - `interface FieldOfType extends WrittenThrough { … }`
  - `interface KeysType extends WrittenThrough { … }`
  - `interface MappedType extends WrittenThrough { … }`
  - `interface MatchType extends WrittenThrough { … }`
  - `type MappedParts = Omit<MappedType, 'kind' | 'alias'>;`
  - `type ComputedType = AssociatedOfType | FieldOfType | KeysType | MappedType | MatchType;`
  - `function isComputed(type: Type): type is ComputedType;`
  - `function formDecidedBy(type: ComputedType): Type;`
  - `function isOpaque(type: Type): type is TypeParameterType | ComputedType;`
  - `interface RecursiveType extends WrittenThrough { … }`
  - `interface RecursiveGraph { … }`
  - `function unfoldRecursive(type: RecursiveType): Type;`
  - `function unfolded(type: Type): Type;`
  - `function isMatchAlias(declaration: AliasDeclaration): boolean;`
- `type/field-defaults.ts`
  - `function declaresDefault(field: FieldMember | undefined): boolean;`
- `type/field-order.ts`
  - `function inFieldOrder<Named extends { readonly name: string; }>(fields: readonly Named[]): readonly Named[];`
  - `function laidOut<Value>(fields: readonly { readonly name: string; }[], named: ReadonlyMap<string, Value>): Value[];`
  - `function namedValues<Value>(fields: readonly { readonly name: string; }[], values: readonly Value[]): ReadonlyMap<string, Value>;`
- `type/function-kinds.ts`
  - `const simpleMark: Type;`
  - `function isSimpleMark(mark: Type): boolean;`
  - `type KindLookup = Pick<Checker, 'kindOf'>;`
  - `function kindAdmits(code: Type, callee: Type, same: (expected: Type, found: Type) => boolean): boolean;`
  - `function persistenceOf(kind: Type): Persistence | undefined;`
  - `function writtenKindOf(qualifiers: FunctionQualifiers): Type | undefined;`
  - `function kindOfFunction(lookup: KindLookup, declaration: FunctionDeclaration): Type;`
  - `function functionKindOf(names: KindNames, declaration: FunctionDeclaration): Type;`
  - `function namedMarkOf(names: Pick<KindNames, "moduleOf" | "resolveType" | "fitting" | "inputs">, declaration: FunctionDeclaration): Type | undefined;`
  - `function kindHolderName(lookup: Pick<CheckerContext, "moduleOf" | "inputs">, parameter: TypeParameter): string;`
  - `function isOneKind(lookup: QualifierLookup, kind: Type): boolean;`
  - `function isMarkVariable(lookup: QualifierLookup, type: Type): boolean;`
  - `interface QualifierLookup { … }`
  - `function isMarkParameter(lookup: QualifierLookup, parameter: TypeParameter): boolean;`
  - `function standsForOneKind(lookup: QualifierLookup, parameter: TypeParameter): boolean;`
- `type/function-types.ts`
  - `const plainSend: Type;`
  - `const inertSend: Type;`
  - `const sendableSend: Type;`
  - `function sendOf(qualifiers: FunctionQualifiers): Type;`
  - `function isSendableFunction(type: FunctionType): boolean;`
  - `function modifiersOf({ send, mark }: FunctionType): Modifiers;`
  - `function sendFits(given: Type, expected: Type, same: (expected: Type, given: Type) => boolean): boolean;`
  - `function functionType({ pack, ...parts }: FunctionParts): FunctionType;`
  - `function fnType([args, result, mark, send]: readonly Type[], byReference: readonly boolean[]): FunctionType;`
  - `type RestSlot = { readonly kind: 'array'; readonly item: Type } | { readonly kind: 'pack' };`
  - `const packRestSlot: RestSlot;`
  - `function isPack(type: Type): type is TypeParameterType;`
  - `function fillsPack(type: Type): boolean;`
  - `function takesNothing(type: Type): type is FunctionType;`
  - `interface FunctionRelation { … }`
  - `function functionFits(declared: FunctionType, given: FunctionType, { parts, results, marks, sends }: FunctionRelation): boolean;`
  - `interface AwaitedType { … }`
  - `interface Futures { … }`
  - `type ResultFit = { readonly kind: 'value' } | { readonly kind: 'resolved' | 'awaited'; readonly value: Type; readonly into: Type };`
  - `function resultFitOf(given: Type, expected: Type, fits: (given: Type, expected: Type) => boolean, futures: Pick<Futures, "awaitedOf">): ResultFit | undefined;`
  - `function resolvedInto(given: Type, expected: Type, { awaitedOf }: Pick<Futures, "awaitedOf">): Type | undefined;`
  - `function madeAsync(type: FunctionType, futures: Futures, mode: Type): FunctionType | undefined;`
  - `function headResult({ futureOf }: Pick<Futures, "futureOf">, head: FunctionQualifiers, kind: Type | (() => Type), value: Type): Type;`
- `type/index.ts`
  - `interface WrittenThrough { … }`
  - `interface PrimitiveType extends WrittenThrough { … }`
  - `type NominalDeclaration = DeclaredStruct | EnumDeclaration | ExternStructDeclaration;`
  - `type NominalEntity = TypeEntity & { readonly declaration: NominalDeclaration };`
  - `interface Constraint { … }`
  - `interface AnyType extends WrittenThrough { … }`
  - `interface NominalType extends WrittenThrough { … }`
  - `function isNominalEntity(entity: TypeEntity): entity is NominalEntity;`
  - `function nominalType(entity: TypeEntity, typeArguments: readonly Type[]): NominalType;`
  - `interface TupleType extends WrittenThrough { … }`
  - `interface FieldMember { … }`
  - `interface AnonymousStructType extends WrittenThrough { … }`
  - `interface RecursiveUse { … }`
  - `function shapeType(origin: AnonymousStructType["origin"], fields: readonly FieldMember[]): AnonymousStructType;`
  - `interface ParameterSlot { … }`
  - `interface FunctionType extends WrittenThrough { … }`
  - `type PackType = TypeParameterType | ErrorType;`
  - `type ParameterKey = TypeParameter | TraitDeclaration | FieldHeader | RestPattern | …`
  - `interface Placeholder { … }`
  - `interface TypeParameterType extends WrittenThrough { … }`
  - `function keyParameter(declaration: ParameterKey, keys: Type): TypeParameterType;`
  - `function namesOneType(type: Type): boolean;`
  - `type UnreducedUse = { readonly use: RecursiveUse; readonly cause: 'unmatched' | 'itself' } | { readonly use: RecursiveUse; readonly cause: 'holdsItself'; readonly field: string } | { readonly use: AssociatedUse; readonly cause: 'expandsItself' };`
  - `interface ErrorType extends WrittenThrough { … }`
  - `type LiteralValue = bigint | string | boolean;`
  - `interface LiteralType extends WrittenThrough { … }`
  - `interface UnionType extends WrittenThrough { … }`
  - `type StructValueType = NominalType | AnonymousStructType;`
  - `type Type = PrimitiveType | NominalType | AnonymousStructType | TupleType | …`
  - `function membersOf(type: Type): readonly Type[];`
- `type/mark-orders.ts`
  - `interface QualifierOrder { … }`
  - `interface QualifierParameter { … }`
  - `function aboveBottom(types: readonly Type[], bottom: Type, same: Same): readonly Type[];`
  - `const markOrder: QualifierOrder;`
  - `const sendabilityOrder: QualifierOrder;`
  - `function sameMark(first: Type, second: Type): boolean;`
- `type/primitives.ts`
  - `function primitiveType(name: PrimitiveName): PrimitiveType;`
  - `const intType: PrimitiveType;`
  - `const floatType: PrimitiveType;`
  - `const boolType: PrimitiveType;`
  - `const stringType: PrimitiveType;`
  - `const unitType: PrimitiveType;`
  - `const neverType: PrimitiveType;`
  - `const noneType: PrimitiveType;`
  - `const errorType: ErrorType;`
  - `function expectsError(expected: Type | undefined): boolean;`
  - `function isPrimitive(type: Type, name: PrimitiveName): boolean;`
  - `function tupleType(elements: readonly Type[]): Type;`
  - `function tupleElements(type: Type): readonly Type[] | undefined;`
  - `function literalType(value: LiteralValue): LiteralType;`
  - `function literalText(value: LiteralValue): string;`
  - `function markType(mark: Mark): Type;`
  - `function sendType(sendability: Sendability): Type;`
- `type/struct-constraint.ts`
  - `interface StructConstraintModel { … }`
  - `interface ConstraintSet { … }`
  - `interface AssociatedBounds extends ConstraintSet { … }`
  - `type EntryRule = { readonly kind: 'type'; readonly type: Type } | ({ readonly kind: 'meets' } & ConstraintSet);`
  - `function substituteStructConstraint(model: StructConstraintModel, substitution: Substitution, rules: TypeRules): StructConstraintModel;`
  - `function parametersInStructConstraint(model: StructConstraintModel): readonly ParameterKey[];`
  - `function sameStructConstraint(first: StructConstraintModel, second: StructConstraintModel): boolean;`
  - `function structConstraintText(model: StructConstraintModel): string;`
  - `function constraintSetText({ traits, structs }: ConstraintSet): string;`
- `type/type-rules.ts`
  - `interface TypeRules { … }`
- `type/type-text.ts`
  - `function typeTextsTogether(types: readonly Type[]): readonly string[];`
  - `function writtenAndNamedText(type: Type): string;`
  - `function typeText(given: Type): string;`
  - `function functionTypeParts(type: FunctionType): { readonly head: string; readonly parameters: readonly string[]; readonly tail: string; };`
  - `function slotText({ type, reference }: ParameterSlot): string;`
  - `function constraintText({ trait, arguments: typeArguments }: Constraint): string;`
  - `function parameterText(type: TypeParameterType): string;`
  - `function spellingText(alias: AliasUse): string;`
- `type/well-known.ts`
  - `function wellKnownArguments(checker: Pick<Checker, "wellKnownType">, declaration: WellKnownDeclaration, type: Type): readonly Type[] | undefined;`
  - `function wellKnownOf(checker: Pick<Checker, "wellKnownType">, declaration: WellKnownDeclaration, typeArguments?: readonly Type[]): Type;`
  - `function cellTypeOf(checker: Pick<Checker, "wellKnownType">, type: Type): NominalType;`
  - `function futureOf(checker: Pick<Checker, "wellKnownType">, value: Type, mode: Type): Type;`
  - `function awaitedOf(checker: Pick<Checker, "wellKnownType">, type: Type): AwaitedType | undefined;`
  - `function resolvedThrough(checker: Pick<Checker, "wellKnownType">, type: Type): AwaitedType | undefined;`
  - `function outcomeOf(checker: Pick<Checker, "wellKnownType">, type: Type): Type;`
  - `function futuresOf(checker: Pick<Checker, "wellKnownType">): Futures;`
  - `function arrayOf(checker: Pick<Checker, "wellKnownType">, element: Type): Type;`
  - `function arrayElement(checker: Pick<Checker, "wellKnownType">, type: Type): Type | undefined;`
  - `function isWellKnownTrait(checker: CheckerContext, trait: TraitDeclaration, declaration: WellKnownDeclaration): boolean;`

### 1.2 `types/identity/`

| module | lines | fan-in (files / value / outside checker / tests) | does | marks |
|---|---|---|---|---|
| `identity/folding.ts` | 42 | 4 / 4 / 2 / 0 | Fold a type into the labelled recursive type equal to it | spelling normalization (key unchanged); applied by `unionOf`, `withoutMembers`, `typeText`, lowering |
| `identity/identity.ts` | 120 | 56 / 56 / 7 / 14 | `sameType` by key; the two assignability relations | identity = key equality; relations `isAssignable`, `isAssignableInvariantly` |
| `identity/recursive-terms.ts` | 432 | 2 / 2 / 0 / 1 | Minimized term graph and canonical key of recursion | canonical key; renormalizes unions while keying (`absorbs: () => false`) |
| `identity/recursive-types.ts` | 377 | 3 / 3 / 0 / 1 | `closeRecursive`, the one recursive-graph constructor; `mapRecursive` | ctor normalizes: minimizes the graph, reduces computed types on nodes (≤ 256 terms) |
| `identity/term-signatures.ts` | 134 | 1 / 1 / 0 / 0 | Partition-refinement ranks for term graphs |  |
| `identity/type-keys.ts` | 434 | 22 / 18 / 2 / 14 | Type keys: identity, spelled, lowering-spelled; their caches | interning: `identities` WeakMap + counter; `memo` caches `ownKeys`, `canonicalKeys` (per graph per pre-key), `spelledKeys`, `spelledGraphs` |
| `identity/unfolding-pairs.ts` | 42 | 8 / 5 / 1 / 0 | Coinductive guard relating two types as they unfold | active pair set cleared in `finally` |

Exports, one line each:

- `identity/folding.ts`
  - `function folded(type: Type): Type;`
- `identity/identity.ts`
  - `function sameType(first: Type, second: Type): boolean;`
  - `function sameConstraint(first: Constraint, second: Constraint): boolean;`
  - `function isAssignable(source: Type, target: Type, futures: Pick<Futures, "awaitedOf">): boolean;`
  - `function isAssignableInvariantly(source: Type, target: Type, futures: Pick<Futures, "awaitedOf">): boolean;`
- `identity/recursive-terms.ts`
  - `type Slot = { readonly kind: 'leaf'; readonly type: Type; readonly key: string } | { readonly kind: 'term'; readonly term: number };`
  - `class TermGraph { … }`
  - `function unionKeyOf(memberKeys: readonly string[]): string;`
  - `function canonicalKey(type: Type, leafKey: (type: Type) => string, spell: TermSource["spell"]): string;`
- `identity/recursive-types.ts`
  - `function closeRecursive(group: RecursiveGroup): readonly Type[];`
  - `function mapRecursive(type: RecursiveType, map: (part: Type) => Type, rules: TypeRules): Type;`
- `identity/term-signatures.ts`
  - `type Signature = readonly (number | string)[];`
  - `function compareSignatures(first: Signature, second: Signature): number;`
  - `function refinedRanks(graph: Refinable): number[];`
- `identity/type-keys.ts`
  - `interface TypeKeys { … }`
  - `type ShapeKey = '{${string}' | '~[${string}';`
  - `interface IdentitySpelling { … }`
  - `const typeKeys: TypeKeys;`
- `identity/unfolding-pairs.ts`
  - `class UnfoldingPairs { … }`

### 1.3 `types/parts/`

| module | lines | fan-in (files / value / outside checker / tests) | does | marks |
|---|---|---|---|---|
| `parts/computed-reduction.ts` | 48 | 2 / 2 / 0 / 0 | Hand each computed kind to its `TypeRules` reduction | reduction dispatch (the one place) |
| `parts/substitution.ts` | 162 | 80 / 70 / 13 / 6 | Substitution: build, apply to types, `any`, constraints | substitution; renormalizes through `mapChildren` |
| `parts/type-children.ts` | 261 | 15 / 15 / 0 / 1 | One-level children, rebuild from children, graph parts | `memo` caches `graphPartsOf`, `recursionHeld`; rebuild switch #2 (`withTypeChildren`) |
| `parts/type-parts.ts` | 282 | 60 / 60 / 2 / 6 | Walks finding parameters, nominals, `any`, computed; `mapChildren` | `memo` caches `unaliasedTypes`, `mentionedParameters`, `mentionedAnyTypes`, `mentionedComputed`; `mapChildren` rebuilds union → `unionOf`, recursive → `mapRecursive`, computed → `reducedComputed`; rebuild switch #1 (`partsMapped`); spelled equality |

Exports, one line each:

- `parts/computed-reduction.ts`
  - `function reducedComputed(type: ComputedType, map: (child: Type) => Type, rules: TypeRules): Type;`
  - `function mappedParts(type: MappedParts, map: (child: Type) => Type): MappedParts;`
- `parts/substitution.ts`
  - `type Substitution = ReadonlyMap<ParameterKey, Type>;`
  - `const noSubstitution: Substitution;`
  - `function substitutionFor(parameters: TypeParameters, typeArguments: readonly Type[]): Substitution;`
  - `function substitute(type: Type, substitution: Substitution, rules: TypeRules): Type;`
  - `function substituteAny(type: AnyType, substitution: Substitution, rules: TypeRules): AnyType;`
  - `function substituteKept<Kept extends Exclude<Type, TypeParameterType | UnionType | RecursiveType | ComputedType>>(type: Kept, substitution: Substitution, rules: TypeRules): Kept;`
  - `function substituteConstraint(constraint: Constraint, substitution: Substitution, rules: TypeRules): Constraint;`
  - `function constraintOn(constraint: Constraint, type: Type, rules: TypeRules): Constraint;`
- `parts/type-children.ts`
  - `function typeChildren(type: Type): readonly Type[];`
  - `function withTypeChildren(type: Type, children: readonly Type[]): Type;`
  - `function graphParts(graph: RecursiveGraph): readonly Type[];`
  - `function graphPlaceOf(type: Type, graph: RecursiveGraph, bound: ReadonlySet<ParameterKey>): "part" | "node" | "bound" | "built";`
  - `function boundWithin(type: Type, bound: ReadonlySet<ParameterKey>): ReadonlySet<ParameterKey>;`
  - `function boundParameters(type: Type): readonly ParameterKey[];`
  - `function namesNodeOf(type: Type, graph: RecursiveGraph): boolean;`
  - `function holdsRecursion(type: Type): boolean;`
  - `function isLeafType(type: Type): boolean;`
- `parts/type-parts.ts`
  - `function sameTypeSpelled(first: Type, second: Type): boolean;`
  - `function sameConstraintSpelled(first: Constraint, second: Constraint): boolean;`
  - `function unaliased<Written extends Exclude<Type, UnionType>>(type: Written): Written;`
  - `function unaliased(type: Type): Type;`
  - `function parametersIn(type: Type): readonly ParameterKey[];`
  - `function nominalsIn(type: Type): readonly NominalType[];`
  - `function anyTypesIn(type: Type): readonly AnyType[];`
  - `function computedTypesIn(type: Type): readonly ComputedType[];`
  - `function isKnown(type: Type): boolean;`
  - `function mentionsError(type: Type): boolean;`
  - `function errorIn(type: Type): ErrorType | undefined;`
  - `function mapChildren(type: Type, map: (child: Type) => Type, rules: TypeRules): Type;`
  - `function mapParts<Mapped extends Exclude<Type, UnionType | RecursiveType>>(type: Mapped, map: (child: Type) => Type): Mapped;`

### 1.4 `types/variance/`

| module | lines | fan-in (files / value / outside checker / tests) | does | marks |
|---|---|---|---|---|
| `variance/lattice.ts` | 46 | 6 / 2 / 0 / 1 | Usage lattice: join, flip, compose |  |
| `variance/usage-walk.ts` | 131 | 1 / 1 / 0 / 0 | Walk a declaration noting where parameters are met | variance encoding #1 of 5 |
| `variance/variance.ts` | 307 | 3 / 2 / 0 / 1 | Per-declaration variance: SCC fixpoint, written, handles | kept per declaration in the `variances` entry table (wiring) |

Exports, one line each:

- `variance/lattice.ts`
  - `type Variance = 'covariant' | 'contravariant' | 'invariant';`
  - `type Usage = 'unused' | Variance;`
  - `function joined(first: Usage, second: Usage): Usage;`
  - `function composed(outer: Variance, inner: Usage): Usage;`
  - `function flipped<Seen extends Usage>(usage: Seen): (typeof flips)[Seen];`
- `variance/usage-walk.ts`
  - `class UsageWalk { … }`
- `variance/variance.ts`
  - `interface HeldPart { … }`
  - `type VariedDeclaration = NominalDeclaration | TypeAliasDeclaration | TraitDeclaration;`
  - `type DerivedDeclaration = StructDeclaration | EnumDeclaration | TypeAliasDeclaration | TraitDeclaration;`
  - `const markerVariances: { readonly gives: "covariant"; readonly takes: "contravariant"; };`
  - `function varianceOf(declaration: VariedDeclaration, reading: VarianceReading): readonly Variance[];`
  - `function isDerived(declaration: VariedDeclaration): declaration is DerivedDeclaration;`

### 1.5 `types/written/`

| module | lines | fan-in (files / value / outside checker / tests) | does | marks |
|---|---|---|---|---|
| `written/declared-fields.ts` | 123 | 4 / 4 / 0 / 0 | Resolve declared fields of structs, enums, shapes, traits |  |
| `written/key-types.ts` | 181 | 6 / 6 / 0 / 0 | Written `keyof`, `S[K]`, `{…}` through `TypeRules` | builds through `TypeRules` (`keysOf`, `fieldType`, `mappedType`) |
| `written/named-paths.ts` | 35 | 2 / 2 / 0 / 0 | Split a named type's path, one home |  |
| `written/named-types.ts` | 240 | 19 / 17 / 2 / 0 | What a value-position name names: type, owner, variant |  |
| `written/pattern-types.ts` | 359 | 10 / 10 / 2 / 0 | Types and union members a pattern names or selects |  |
| `written/resolve-type.ts` | 449 | 23 / 23 / 0 / 0 | Type node → `Type`, one handler per node kind | `Handlers<Resolution, TypeNode, [], Type>` table; `parameterType` ctor |
| `written/type-arguments.ts` | 129 | 8 / 8 / 0 / 0 | Type arguments: defaults filled, constraint checks noted | argument-count normalization for written nominals |
| `written/type-match.ts` | 169 | 10 / 6 / 0 / 0 | Type `match` model; `matchUse` constructor; `aliasInstance` | ctor `matchUse` (only builder of `match`); `aliasInstance` substitutes an alias |
| `written/written-matches.ts` | 131 | 1 / 1 / 0 / 0 | Match uses as written: unreduced uses, `infer`, case patterns | raw `parameter` literal + `{...type, meeting}` spread |
| `written/written.ts` | 38 | 4 / 4 / 0 / 0 | Where a type is written; the report seam |  |

Exports, one line each:

- `written/declared-fields.ts`
  - `type FieldOwner = DeclaredStruct | EnumDeclaration | StructType | TraitDeclaration;`
  - `function declaredFieldOf(checker: CheckerContext, module: ModuleId, owner: FieldOwner, node: Field): FieldMember | undefined;`
  - `function declaredFields(checker: CheckerContext, module: ModuleId, fields: readonly (Field | Invalid)[], { defaults, resolve }?: FieldResolution): readonly FieldMember[];`
  - `function validFields<Written extends Field>(fields: readonly (Written | Invalid)[]): readonly Written[];`
  - `function declaredField(checker: CheckerContext, module: ModuleId, { field, index }: PositionedField, { defaults, resolve }?: FieldResolution): FieldMember;`
- `written/key-types.ts`
  - `function keysWritten(written: Written, node: TypeNode, owner: Type): Type;`
  - `function fieldWritten(written: Written, node: IndexedType, owner: Type, key: Type): Type;`
  - `function structWritten(written: Written, node: StructType, resolve: (node: TypeNode) => Type): Type;`
  - `function keysOwner(fitting: Pick<Fitting, "memberUnionOf">, type: Type | undefined): Type | undefined;`
  - `function givenKeysOwner(fitting: Fitting, declared: Type, substitution: Substitution): Type | undefined;`
- `written/named-paths.ts`
  - `function namedPathOf(bindings: Bindings, module: ModuleId, node: NamedType): NamedPath;`
- `written/named-types.ts`
  - `type Aliases = Pick<Checker, 'aliasedType' | 'typeRules' | 'wellKnownEntity'>;`
  - `function nominalEntityOf(checker: Pick<Checker, "bindings" | "moduleOf">, declaration: NominalDeclaration): NominalEntity;`
  - `function entityType(checker: Aliases, entity: Entity | undefined): Type | undefined;`
  - `type StaticOwner = NominalDeclaration | PrimitiveName | ShapeKey | typeof optionalOwner;`
  - `function staticOwnerOf(type: Type | undefined): StaticOwner | undefined;`
  - `function declaredOwnerOf(checker: Pick<Checker, "aliasedType" | "typeRules" | "bindings" | "wellKnownEntity">, module: ModuleId, declaration: FunctionDeclaration): StaticOwner | undefined;`
  - `function namedType(context: Naming, node: Expression): Type | undefined;`
  - `function nameNodeOf(node: Expression): Identifier | undefined;`
  - `function chooseVariant(context: VariantChoosing, at: { readonly span: AnchoredSpan; readonly name: Identifier; }, naming: VariantNaming, expected: Type | undefined): { enum: EnumDeclaration; variant: Variant; } | undefined;`
  - `function fieldlessStructOf(checker: Pick<CheckerContext, "declaredFieldsOf">, entity: Entity): StructDeclaration | undefined;`
- `written/pattern-types.ts`
  - `type GenericDeclaration = NominalDeclaration;`
  - `type PatternType = { readonly kind: 'type'; readonly type: Type }`
  - `function patternTypeOf(checker: Aliases, entity: Entity): PatternType;`
  - `function downcastTargetOf(checker: Pick<Checker, "aliasedType" | "typeRules" | "traitObjects" | "wellKnownEntity">, entity: Entity, from: AnyType): DowncastTarget;`
  - `function namesOwnType(checker: Aliases, entity: Entity, type: Type): boolean;`
  - `function membersNamed(checker: MemberNaming, entity: Entity, members: readonly Type[]): readonly Type[];`
  - `function variantOwners(checker: Pick<Checker, "variantsOf">, members: readonly Type[], name: string): readonly Type[];`
  - `function membersOfType(checker: Pick<Checker, "traitObjects">, type: Type, members: readonly Type[]): readonly Type[];`
  - `function instancesNamed(checker: Aliases, entity: Entity, named: readonly Type[], given: readonly Type[]): readonly Type[] | undefined;`
  - `function variantEnums(entity: Entity, owners: readonly Type[]): readonly GenericDeclaration[];`
  - `function literalMembers(members: readonly Type[], literal: Type, checker: Pick<Checker, "traitObjects">): readonly Type[];`
  - `function kindMembers(checker: Pick<Checker, "wellKnownType" | "typeRules">, pattern: PatternKind, members: readonly Type[]): readonly Type[];`
- `written/resolve-type.ts`
  - `function resolveTypeNode(checker: CheckerContext, module: ModuleId, node: TypeNode): Type;`
  - `function resolveInPass(checker: CheckerContext, module: ModuleId, node: TypeNode, pass: PassResolution): Type;`
  - `function resolveClosing(checker: CheckerContext, module: ModuleId, node: TypeNode, group: ClosingGroup): Type;`
  - `function parameterType(declaration: ParameterKey): Type;`
  - `function typeOfEntity(checker: Pick<CheckerContext, "aliasedType" | "typeRules" | "wellKnownEntity">, entity: Entity, typeArgumentsOf: (declaration: NominalDeclaration | TypeAliasDeclaration) => readonly Type[] | undefined, byReference?: readonly boolean[]): Type | undefined;`
- `written/type-arguments.ts`
  - `function typeArgumentsFor(where: Written, { at, declaration, types: written, self }: ArgumentList): readonly Type[] | undefined;`
  - `function defaultArgument(checker: CheckerContext, declaration: GenericDeclaration, parameter: TypeParameter, earlier: ReadonlyMap<ParameterKey, Type>): Type;`
  - `function constrainArguments(checker: CheckerContext, module: ModuleId, list: ArgumentList): void;`
  - `function noteConstraints(checker: CheckerContext, module: ModuleId, { at, declaration, types: typeArguments }: ArgumentList): void;`
- `written/type-match.ts`
  - `interface TypeMatchForm { … }`
  - `interface CaseForm { … }`
  - `type CasePatternForm = { readonly kind: 'any' } | { readonly kind: 'type'; readonly type: Type } | { readonly kind: 'struct'; readonly constraint: StructConstraintModel };`
  - `interface InferVariable { … }`
  - `interface TypeMatchQueries { … }`
  - `function matchUse(declaration: TypeAliasDeclaration, typeArguments: readonly Type[]): MatchType;`
  - `function matchUse(declaration: AssociatedType, typeArguments: readonly Type[], owner: NominalEntity | undefined): MatchType;`
  - `function labelOf(use: MatchType): RecursiveLabel | undefined;`
  - `function aliasInstance(declaration: AliasDeclaration, aliased: Type, substitution: Substitution, rules: TypeRules): Type;`
  - `function structCaseOf(tree: SyntaxTree, node: SyntaxNode): { readonly node: TypeCase; readonly alias: AliasDeclaration; } | undefined;`
  - `function rebuilt(type: Type, rules: TypeRules): Type;`
- `written/written-matches.ts`
  - `function unreducedUse(written: Written, node: NamedType, entity: Entity, argumentsFor: (declaration: NominalDeclaration | TypeAliasDeclaration) => readonly Type[] | undefined): Type | undefined;`
  - `function unreducedAssociated(written: Written, owner: Type, name: Identifier): Type | undefined;`
  - `function asWrittenInMatch(written: Written, node: NamedType, type: Type | undefined): Type | undefined;`
  - `function inCasePattern(written: Written, node: SyntaxNode): boolean;`
  - `function inferWritten(written: Written, node: InferType): Type;`
- `written/written.ts`
  - `interface Written { … }`
  - `interface PassResolution { … }`
  - `function reportWritten(written: Written, diagnostic: Diagnostic<AnchoredSpan>): void;`

Members of the classes and key interfaces above:

- `TypeKeys`:
  - `identityOf(object)`
  - `typeKey(type, positions?)`
  - `shapeKey(type)`
  - `structureKey(type, partKey)`
  - `keyWith(type, spelling: IdentitySpelling, partKey)`
  - `spelledKey(type)`

  It is exported as the singleton `typeKeys`.
- `UnfoldingPairs.relate<Result>(first, second, holds, relate)`.
- `TermGraph`:
  - `slotOf`, `bodySlot`, `resolved`;
  - `classOf`, `typeOf`, `partsOf`;
  - `minimize`, `canonicalKey`.
- `UsageWalk`: `usages`, and `walk(type, at)`.

### 1.6 Marks across the five folders

**Constructors and what each normalizes.** Raw construction sites are in `forms-deep.md` §1 and §5.3.

| constructor | home | normalizes | does not |
|---|---|---|---|
| `primitiveType`, `intType` … `noneType`, `errorType` | `type/primitives.ts` | nothing (a fresh object per `primitiveType` call) | — |
| `tupleType` | `type/primitives.ts` | `()` → `Unit` | 3 raw tuple sites |
| `literalType`, `markType`, `sendType` | `type/primitives.ts` | nothing | — |
| `nominalType` | `type/index.ts` | checks the entity's kind only | argument count (left to `typeArgumentsFor`; a missing argument becomes `errorType` in `substitutionFor`) |
| `shapeType` | `type/index.ts` | fields in name order (`inFieldOrder`) | duplicate names |
| `keyParameter`, `parameterType` | `type/index.ts`, `written/resolve-type.ts` | `keyParameter` sets `within` | 7 raw parameter literals and 2 spreads |
| `functionType` (branded), `fnType` | `type/function-types.ts` | flattens a pack bound to a tuple, `Unit` pack → none, other non-pack → `pack: errorType` | `mark` and `send` membership |
| `unionOf(members, rules)` | `unions/unions.ts` | flattens, then `normalizedMembers` (error wins; dedupe by key; drop `Never`; `mergedLiterals`; `any` absorption), then `folded` | merging `keys` into `String`, subtypes |
| `unionOfNormalized` | `unions/unions.ts` | nothing (trusts its caller) | — |
| `optionalOf` | `unions/unions.ts` | `unionOf([t, None])` | — |
| `closeRecursive` | `identity/recursive-types.ts` | minimizes the graph, reduces computed types over its nodes, at most 256 terms | — |
| `matchUse` | `written/type-match.ts` | nothing (the only builder of `match`) | — |
| `aliasedAs` | `type/alias-uses.ts` | attaches an alias, never to `error` | — |
| `any` | none | — | 3 raw sites (`traits/any-types.ts:46`, `traits/constraints.ts:164`, `resolution/conformance/union-traits.ts:136`) |
| computed kinds | the `TypeRules` reductions, wired in `wiring/program/program-type-rules.ts` | reduced when their parts are known | opaque raw forms in the rules and in `openWhileUnsolved` |

**Identity keys and interning.** These are module-level state.

- `identity/type-keys.ts`:
  - `identities` (WeakMap plus a counter): object → number.
  - `memo` caches: `ownKeys` (Type), `canonicalKeys` (per graph, then per pre-key), `spelledKeys` (Type), `spelledGraphs` (graph).
- `identity/recursive-terms.ts` builds the canonical key of a type holding recursion, and normalizes unions again with `absorbs: () => false`.
- `inference/variables.ts` keeps `twins` and `standing`, `memo` over WeakMaps, which give a variable its identity.
- `type/type-text.ts` keeps `printing` (a Set).

**Memo caches.** All of them use `memo` from `foundation/structures/memo.ts`, over WeakMaps keyed by the type object.

- `parts/type-children.ts`: `graphPartsOf` (graph) and `recursionHeld` (Type).
- `parts/type-parts.ts`:
  - `unaliasedTypes`;
  - `mentionedParameters` (`parametersIn`);
  - `mentionedAnyTypes` (`anyTypesIn`);
  - `mentionedComputed` (`computedTypesIn`).
- `inference/variable-bounds.ts`: `mentions`.
- `inference/system.ts`: one `RevisionMemo` (`#fixed`).
- Program-wide answers are entry tables (`checker.entries.table`), not `memo`:

  | table | key | cycle stand-in |
  |---|---|---|
  | `absorbed members` | `JSON [typeKey(target), typeKey(member)]` | `false` |
  | `associated types` | `spelledKey(of).name` | `errorType` |
  | `variances` | the declaration | — |
  | `met instantiations` | — | — |
  | `proposed instantiations` | — | — |
  | `lifetime relevance` | `typeKey` | — |
  | `disposals`, `dispose candidates`, `dispose kinds` | spelled | — |
  | kinds tables | — | — |

  The first five are in `program-type-rules.ts`, `lifetime relevance` is in `rules/lifetimes/facts.ts`, the disposal tables are in `program-disposals.ts`, and the kinds tables are in `program-kinds.ts`.
  - `TypeRules.fieldType`, `TypeRules.keysOf` and `TypeRules.mappedType` keep no entry. Each calls its rule (through `openWhileUnsolved` for the first two).
  - `matchType` goes through `TypeMatchReductions`.

**Substitution.**

- `parts/substitution.ts`: `substitute` dispatches on an associated alias, `parameter`, `any` and `mapped`, and sends everything else to `mapChildren`. It has 113 non-test refs in 31 folders.
- `mapChildren` (`parts/type-parts.ts`) rebuilds a union through `unionOf`, a recursive type through `mapRecursive` and a computed type through `reducedComputed`, and every other type through `mapParts`.
- There are two rebuild switches: `partsMapped` (`type-parts.ts`) and `withPartsTaken`/`withListedParts` (`type-children.ts`, used by `closeRecursive` through `withTypeChildren`, which has 1 ref).
- `substituteStructConstraint` (`type/struct-constraint.ts`) and `aliasInstance` (`written/type-match.ts`, 5 refs) substitute too.

**Alias and computed-type reduction.**

- `parts/computed-reduction.ts` `reducedComputed` is the one place each computed kind meets its rule. It has 2 refs: `type-parts.ts:193` and `recursive-types.ts:186`.
- The rules are the `TypeRules` members, built in `program-type-rules.ts` `programTypeRules`:

  | form | rule | home | through |
  |---|---|---|---|
  | `keyof` | `keysOf` | `traits/struct-keys.ts` | `openWhileUnsolved`, on `unfolded(of)` |
  | `S[K]` | `fieldTypeOf` | `traits/struct-keys.ts` | `openWhileUnsolved`, on `unfolded(of)` |
  | `T.X` | `associatedTypeOf` | `traits/known-constraints.ts` | the `associated types` entry while nothing expands |
  | mapped | `mappedTypeOf` | `traits/struct-keys.ts` | — |
  | type `match` | `TypeMatchReductions.reduce` | `resolution/type-matches/type-matches.ts` | — |
- `Fitting` is `TypeRules` plus `Futures` plus `varianceOf`, `meetsAny`, `metInstantiation`, `proposedInstantiations`, `shapeOf`, `qualifierOf` and `memberUnionOf`. It is built once in the same function (`program-type-rules.ts:150`).

### 1.7 Unit-level references (representation units)

Non-test refs of the most-used representation units:

| unit | defined | impl lines | non-test refs | folders | test refs |
|---|---|---|---|---|---|
| `errorType` | `C/types/type/primitives.ts:31` | 1 | 177 | 36 | 9 |
| `typeText` | `C/types/type/type-text.ts:107` | 56 | 173 | 41 | 39 |
| `substitute` | `C/types/parts/substitution.ts:53` | 27 | 113 | 31 | 5 |
| `sameType` | `C/types/identity/identity.ts:26` | 4 | 104 | 30 | 39 |
| `membersOf` | `C/types/type/index.ts:346` | 4 | 59 | 25 | 2 |
| `typeKeys.typeKey` | `C/types/identity/type-keys.ts:93` | 2 | 54 | 18 | 55 |
| `parametersIn` | `C/types/parts/type-parts.ts:98` | 19 | 49 | 17 | 3 |
| `unfolded` | `C/types/type/computed-types.ts:165` | 7 | 47 | 23 | 0 |
| `isPrimitive` | `C/types/type/primitives.ts:43` | 3 | 46 | 23 | 0 |
| `sameTypeSpelled` | `C/types/parts/type-parts.ts:52` | 9 | 39 | 11 | 4 |
| `typeChildren` | `C/types/parts/type-children.ts:30` | 45 | 38 | 8 | 0 |
| `Checker.fitOf` | `C/check.ts:204` | 5 | 36 | 22 | 2 |
| `parameterType` | `C/types/written/resolve-type.ts:161` | 4 | 32 | 14 | 0 |
| `literalType` | `C/types/type/primitives.ts:61` | 4 | 31 | 14 | 11 |
| `baseOf` | `C/types/unions/union-members.ts:37` | 10 | 30 | 13 | 0 |
| `Fitting.memberUnionOf` | `C/types/fitting/fit/index.ts:126` | 6 | 27 | 13 | 0 |
| `unitType` | `C/types/type/primitives.ts:25` | 1 | 26 | 13 | 4 |
| `neverType` | `C/types/type/primitives.ts:27` | 1 | 25 | 13 | 6 |
| `substitutionFor` | `C/types/parts/substitution.ts:41` | 14 | 23 | 14 | 7 |
| `wellKnownArguments` | `C/types/type/well-known.ts:24` | 15 | 22 | 15 | 1 |
| `isOpaque` | `C/types/type/computed-types.ts:125` | 6 | 20 | 8 | 1 |
| `unionOf` | `C/types/unions/unions.ts:46` | 8 | 20 | 11 | 3 |
| `arrayElement` | `C/types/type/well-known.ts:109` | 7 | 16 | 11 | 0 |
| `isComputed` | `C/types/type/computed-types.ts:104` | 10 | 15 | 9 | 0 |
| `functionType` | `C/types/type/function-types.ts:102` | 8 | 14 | 10 | 8 |
| `tupleElements` | `C/types/type/primitives.ts:53` | 7 | 13 | 9 | 0 |
| `holdsRecursion` | `C/types/parts/type-children.ts:248` | 13 | 12 | 3 | 1 |
| `isPack` | `C/types/type/function-types.ts:149` | 8 | 12 | 8 | 0 |
| `primitiveType` | `C/types/type/primitives.ts:13` | 4 | 12 | 4 | 0 |
| `nominalType` | `C/types/type/index.ts:122` | 10 | 11 | 9 | 0 |
| `unaliased` | `C/types/parts/type-parts.ts:73` | 24 | 11 | 4 | 3 |
| `constraintOn` | `C/types/parts/substitution.ts:160` | 4 | 11 | 4 | 0 |
| `awaitedOf` | `C/types/type/well-known.ts:69` | 12 | 11 | 9 | 0 |
| `unfoldRecursive` | `C/types/type/computed-types.ts:157` | 4 | 10 | 8 | 2 |
| `noneType` | `C/types/type/primitives.ts:29` | 1 | 10 | 6 | 10 |
| `substituteConstraint` | `C/types/parts/substitution.ts:148` | 11 | 9 | 7 | 0 |
| `aliasedAs` | `C/types/type/alias-uses.ts:56` | 4 | 9 | 4 | 0 |
| `markType` | `C/types/type/primitives.ts:71` | 4 | 9 | 7 | 4 |
| `substituteAny` | `C/types/parts/substitution.ts:100` | 17 | 8 | 4 | 0 |
| `isNominalEntity` | `C/types/type/index.ts:108` | 10 | 8 | 8 | 0 |
| `tupleType` | `C/types/type/primitives.ts:48` | 4 | 8 | 7 | 6 |
| `arrayOf` | `C/types/type/well-known.ts:104` | 4 | 8 | 3 | 0 |
| `mentionsError` | `C/types/parts/type-parts.ts:141` | 4 | 7 | 5 | 0 |
| `inFieldOrder` | `C/types/type/field-order.ts:16` | 10 | 7 | 5 | 0 |
| `folded` | `C/types/identity/folding.ts:14` | 16 | 5 | 4 | 0 |
| `mapChildren` | `C/types/parts/type-parts.ts:166` | 11 | 5 | 4 | 0 |
| `aliasInstance` | `C/types/written/type-match.ts:126` | 17 | 5 | 3 | 0 |
| `shapeType` | `C/types/type/index.ts:164` | 7 | 5 | 4 | 8 |
| `matchUse` | `C/types/written/type-match.ts:91` | 21 | 4 | 2 | 0 |
| `keyParameter` | `C/types/type/index.ts:252` | 7 | 4 | 4 | 0 |
| `closeRecursive` | `C/types/identity/recursive-types.ts:62` | 4 | 3 | 3 | 1 |
| `reducedComputed` | `C/types/parts/computed-reduction.ts:15` | 26 | 2 | 2 | 0 |
| `mapRecursive` | `C/types/identity/recursive-types.ts:321` | 50 | 1 | 1 | 0 |
| `withTypeChildren` | `C/types/parts/type-children.ts:81` | 15 | 1 | 1 | 0 |
| `varianceOf` | `C/types/variance/variance.ts:87` | 13 | 1 | 1 | 0 |

## 2. Relations, joins, unions, differences

Names follow `relations-deep.md` §3. The real exported names are:

| relations-deep calls it | real name |
|---|---|
| "inference matching" | `matchConversion` with inference's leaves `relatedAsIs`, `orderedAsIs`, `convertsIntoAny` (`inference/relate.ts`), plugged in by `CallSystem` (`inference/system.ts:143–149`, `:402`) |
| "tupled/untupled" | the private `singleConversion` (`fit/index.ts:431`) |
| `remainingType` / `leftOf` | `remainingType` (`constructs/patterns/exhaustiveness/remaining.ts`), `leftOf` (`constructs/patterns/walk/members.ts`) |
| difference inside unions | the private `withoutMembers` (`unions/unions.ts:66`), behind `optionalInner` |
| lowering's `holdsNone` | not a function: a local `const` at `src/compiler/lowering/flow/operations.ts:135` |

**Lowering's `holdsNone`.** The local `const` is `type.kind === 'union' || type.kind === 'any' || isPrimitive(type, 'None')`. It is read once, in `constantOf`, to decide whether a `null` constant is `none`. It answers "may hold `none`" beside `presentType`, which the reuse index names as that question's one home.

**The fitting rules literal.** The literal `{...fitting, exact: isAssignable(…), same: isAssignableInvariantly(…)}` stands at `fit/index.ts:182–183` (`fitOf`), `:422–423` (`intoSeveral`) and `:493–494` (`constraintFits`). These are the only refs of `isAssignableInvariantly`, and 3 of the 7 of `isAssignable`.

### Summary table

Every unit in this section, with its defining site, implementation lines and refs:

| unit | defined | impl lines | non-test refs | folders | test refs |
|---|---|---|---|---|---|
| `sameType` | `C/types/identity/identity.ts:26` | 4 | 104 | 30 | 39 |
| `sameConstraint` | `C/types/identity/identity.ts:31` | 4 | 8 | 5 | 0 |
| `sameTypeSpelled` | `C/types/parts/type-parts.ts:52` | 9 | 39 | 11 | 4 |
| `sameConstraintSpelled` | `C/types/parts/type-parts.ts:60` | 9 | 3 | 2 | 0 |
| `sameStructConstraint` | `C/types/type/struct-constraint.ts:88` | 25 | 3 | 2 | 0 |
| `sameMark` | `C/types/type/mark-orders.ts:94` | 19 | 4 | 2 | 0 |
| `typeKeys.typeKey` | `C/types/identity/type-keys.ts:93` | 2 | 54 | 18 | 55 |
| `typeKeys.spelledKey` | `C/types/identity/type-keys.ts:111` | 2 | 11 | 6 | 4 |
| `typeKeys.keyWith` | `C/types/identity/type-keys.ts:105` | 9 | 2 | 1 | 0 |
| `typeKeys.identityOf` | `C/types/identity/type-keys.ts:91` | 2 | 7 | 5 | 1 |
| `UnfoldingPairs` | `C/types/identity/unfolding-pairs.ts:15` | 29 | 12 | 5 | 0 |
| `UnfoldingPairs.relate` | `C/types/identity/unfolding-pairs.ts:22` | 24 | 5 | 5 | 0 |
| `isAssignable` | `C/types/identity/identity.ts:40` | 15 | 7 | 4 | 0 |
| `isAssignableInvariantly` | `C/types/identity/identity.ts:56` | 12 | 3 | 1 | 0 |
| `assignableWith(private)` | `C/types/identity/identity.ts:64` | 21 | 2 | 1 | 0 |
| `neverFutureFits` | `C/types/identity/identity.ts:90` | 18 | 1 | 1 | 0 |
| `resultAssignable` | `C/types/identity/identity.ts:110` | 16 | 1 | 1 | 0 |
| `functionFits` | `C/types/type/function-types.ts:255` | 16 | 4 | 3 | 1 |
| `resultFitOf` | `C/types/type/function-types.ts:298` | 29 | 2 | 2 | 0 |
| `sendFits` | `C/types/type/function-types.ts:80` | 11 | 1 | 1 | 0 |
| `kindAdmits` | `C/types/type/function-kinds.ts:63` | 12 | 4 | 4 | 0 |
| `markOrder` | `C/types/type/mark-orders.ts:64` | 10 | 8 | 5 | 1 |
| `sendabilityOrder` | `C/types/type/mark-orders.ts:78` | 14 | 6 | 4 | 1 |
| `QualifierOrder.below` | `C/types/type/mark-orders.ts:27` | 2 | 9 | 4 | 1 |
| `QualifierOrder.join` | `C/types/type/mark-orders.ts:29` | 2 | 3 | 3 | 1 |
| `fitOf` | `C/types/fitting/fit/index.ts:179` | 8 | 7 | 3 | 14 |
| `Checker.fitOf` | `C/check.ts:204` | 5 | 36 | 22 | 2 |
| `matchConversion` | `C/types/fitting/fit/index.ts:191` | 11 | 2 | 2 | 0 |
| `holds` | `C/types/fitting/holds.ts:14` | 4 | 3 | 2 | 0 |
| `constraintFits` | `C/types/fitting/fit/index.ts:490` | 16 | 2 | 1 | 0 |
| `argumentsFitAs` | `C/types/fitting/fit/parts.ts:81` | 20 | 3 | 2 | 0 |
| `fitsByParts` | `C/types/fitting/fit/parts.ts:48` | 26 | 2 | 2 | 0 |
| `functionFitsByParts` | `C/types/fitting/fit/parts.ts:127` | 29 | 1 | 1 | 0 |
| `exactFit` | `C/types/fitting/fit/index.ts:110` | 2 | 4 | 3 | 0 |
| `isExact` | `C/types/fitting/fit/index.ts:504` | 4 | 7 | 6 | 0 |
| `reshapes` | `C/types/fitting/fit/index.ts:458` | 8 | 1 | 1 | 0 |
| `singleElement` | `C/types/fitting/fit/index.ts:449` | 4 | 3 | 2 | 0 |
| `misfitOf` | `C/types/fitting/fit/index.ts:509` | 13 | 4 | 4 | 0 |
| `typeMismatchOf` | `C/types/fitting/fit/index.ts:523` | 9 | 4 | 3 | 0 |
| `Fitting.shapeOf` | `C/types/fitting/fit/index.ts:120` | 1 | 3 | 2 | 0 |
| `Fitting.varianceOf` | `C/types/fitting/fit/index.ts:134` | 2 | 6 | 4 | 1 |
| `Fitting.qualifierOf` | `C/types/fitting/fit/index.ts:132` | 6 | 7 | 3 | 0 |
| `matched` | `C/types/fitting/fit/index.ts:226` | 6 | 3 | 1 | 0 |
| `retuples` | `C/types/fitting/fit/index.ts:221` | 4 | 1 | 1 | 0 |
| `ownConversion` | `C/types/fitting/fit/index.ts:233` | 23 | 1 | 1 | 0 |
| `convertedInto` | `C/types/fitting/fit/index.ts:292` | 26 | 3 | 1 | 0 |
| `asyncFitOf` | `C/types/fitting/fit/index.ts:475` | 15 | 1 | 1 | 0 |
| `singleConversion` | `C/types/fitting/fit/index.ts:435` | 16 | 1 | 1 | 0 |
| `intoOneMember` | `C/types/fitting/fit/index.ts:260` | 15 | 1 | 1 | 0 |
| `ownMember` | `C/types/fitting/fit/index.ts:391` | 13 | 3 | 1 | 0 |
| `membersConverting` | `C/types/fitting/fit/index.ts:405` | 11 | 2 | 1 | 0 |
| `memberParameterFit` | `C/types/fitting/fit/index.ts:277` | 18 | 1 | 1 | 0 |
| `membersConverted` | `C/types/fitting/fit/index.ts:334` | 11 | 2 | 1 | 0 |
| `intoAnyMember` | `C/types/fitting/fit/index.ts:356` | 13 | 1 | 1 | 0 |
| `intoMember` | `C/types/fitting/fit/index.ts:371` | 12 | 1 | 1 | 0 |
| `intoSeveral` | `C/types/fitting/fit/index.ts:416` | 18 | 1 | 1 | 0 |
| `partPairs` | `C/types/fitting/part-pairs.ts:31` | 20 | 2 | 2 | 0 |
| `resultFitBetween` | `C/types/fitting/part-pairs.ts:52` | 12 | 5 | 2 | 0 |
| `relatedAsIs` | `C/types/inference/relate.ts:62` | 34 | 1 | 1 | 0 |
| `orderedAsIs` | `C/types/inference/relate.ts:120` | 26 | 2 | 1 | 0 |
| `convertsIntoAny` | `C/types/inference/relate.ts:269` | 10 | 1 | 1 | 0 |
| `relate.intoUnionHolding` | `C/types/inference/relate.ts:158` | 30 | 1 | 1 | 0 |
| `relate.fromUnionHolding` | `C/types/inference/relate.ts:187` | 15 | 1 | 1 | 0 |
| `relate.intoOneMember` | `C/types/inference/relate.ts:203` | 15 | 1 | 1 | 0 |
| `relate.relatedByParts` | `C/types/inference/relate.ts:215` | 22 | 1 | 1 | 0 |
| `relate.relatedThroughProposed` | `C/types/inference/relate.ts:282` | 25 | 2 | 1 | 0 |
| `equalTypes` | `C/types/inference/equal.ts:42` | 37 | 10 | 1 | 0 |
| `equalParts` | `C/types/inference/equal.ts:80` | 40 | 1 | 1 | 0 |
| `equalUnion` | `C/types/inference/equal.ts:121` | 25 | 1 | 1 | 0 |
| `givesNothing` | `C/types/inference/equal.ts:174` | 7 | 2 | 1 | 0 |
| `takesShape` | `C/types/inference/system-reading.ts:185` | 8 | 3 | 2 | 0 |
| `shapeTaking` | `C/types/inference/system-reading.ts:194` | 13 | 2 | 1 | 0 |
| `fillingOf` | `C/types/inference/fillings.ts:35` | 28 | 1 | 1 | 0 |
| `meetsAny` | `C/resolution/conformance/trait-objects.ts:49` | 8 | 1 | 1 | 0 |
| `Fitting.meetsAny` | `C/types/fitting/fit/index.ts:119` | 1 | 4 | 2 | 0 |
| `absorbs` | `C/resolution/conformance/trait-objects.ts:58` | 5 | 1 | 1 | 0 |
| `TypeRules.absorbs` | `C/types/type/type-rules.ts:28` | 5 | 3 | 2 | 0 |
| `absorbingMember` | `C/types/unions/union-members.ts:127` | 19 | 4 | 3 | 0 |
| `mayHold(private)` | `C/resolution/conformance/trait-objects.ts:151` | 13 | 2 | 1 | 0 |
| `TraitObjects.mayHold` | `C/check.ts:326` | 6 | 2 | 2 | 0 |
| `TraitObjects.holdingMember` | `C/check.ts:331` | 5 | 2 | 2 | 0 |
| `reportUnmet` | `C/resolution/conformance/trait-objects.ts:82` | 30 | 2 | 2 | 0 |
| `Fitting.metInstantiation` | `C/types/fitting/fit/index.ts:139` | 5 | 5 | 2 | 0 |
| `constraintsImply` | `C/types/traits/constraint-implication.ts:28` | 23 | 1 | 1 | 0 |
| `impliedSendability` | `C/types/traits/constraint-implication.ts:49` | 7 | 2 | 1 | 0 |
| `marksAllowedBy` | `C/types/traits/constraint-implication.ts:77` | 19 | 4 | 1 | 0 |
| `rulesImply` | `C/types/traits/known-constraints.ts:374` | 18 | 2 | 2 | 0 |
| `commonRules(private)` | `C/types/traits/known-constraints.ts:343` | 31 | 1 | 1 | 0 |
| `associatedMemberUnion` | `C/types/traits/member-bounds.ts:18` | 22 | 1 | 1 | 0 |
| `isOneMember` | `C/types/fitting/member-arguments.ts:21` | 14 | 5 | 3 | 0 |
| `standsForMember` | `C/types/fitting/member-arguments.ts:43` | 33 | 1 | 1 | 0 |
| `Fitting.memberUnionOf` | `C/types/fitting/fit/index.ts:126` | 6 | 27 | 13 | 0 |
| `isKeyWithin` | `C/types/traits/struct-keys.ts:179` | 25 | 6 | 3 | 0 |
| `keysOf(struct-keys)` | `C/types/traits/struct-keys.ts:71` | 34 | 3 | 3 | 0 |
| `TypeRules.keysOf` | `C/types/type/type-rules.ts:45` | 6 | 10 | 7 | 0 |
| `TypeRules.isKeyOf` | `C/types/type/type-rules.ts:60` | 2 | 1 | 1 | 0 |
| `fieldTypeOf` | `C/types/traits/struct-keys.ts:207` | 36 | 4 | 3 | 0 |
| `comparable` | `C/types/unions/equality.ts:43` | 12 | 3 | 2 | 0 |
| `comparableAsMembers` | `C/types/unions/equality.ts:70` | 18 | 1 | 1 | 0 |
| `isLiteralLike` | `C/types/unions/equality.ts:58` | 7 | 2 | 1 | 0 |
| `fitEqualSides` | `C/types/unions/equality.ts:97` | 23 | 3 | 2 | 0 |
| `decidedEquality` | `C/types/unions/equality.ts:122` | 26 | 3 | 2 | 0 |
| `literalsOf` | `C/types/unions/equality.ts:167` | 21 | 1 | 1 | 0 |
| `isKnown(equality)` | `C/types/unions/equality.ts:145` | 4 | 3 | 3 | 0 |
| `isKnown(type-parts)` | `C/types/parts/type-parts.ts:136` | 4 | 7 | 2 | 0 |
| `commonType` | `C/types/unions/common-type.ts:29` | 7 | 3 | 3 | 1 |
| `presentJoin` | `C/types/unions/common-type.ts:103` | 8 | 2 | 1 | 0 |
| `firstHolder` | `C/types/unions/common-type.ts:108` | 3 | 2 | 1 | 0 |
| `optionalJoin` | `C/types/unions/common-type.ts:116` | 12 | 1 | 1 | 0 |
| `orWidened` | `C/types/unions/common-type.ts:40` | 17 | 1 | 1 | 0 |
| `joinWidened` | `C/types/unions/common-type.ts:73` | 13 | 4 | 2 | 0 |
| `withinOptional` | `C/types/unions/common-type.ts:86` | 16 | 2 | 2 | 0 |
| `optionalOver` | `C/types/unions/common-type.ts:63` | 5 | 3 | 2 | 0 |
| `presentPart` | `C/types/unions/common-type.ts:58` | 7 | 4 | 2 | 0 |
| `rebuiltAgreement(private)` | `C/rules/agreement.ts:134` | 9 | 1 | 1 | 0 |
| `wholeWidened` | `C/rules/agreement.ts:146` | 12 | 1 | 1 | 0 |
| `insideWidened(private)` | `C/rules/agreement.ts:158` | 15 | 3 | 1 | 0 |
| `deeplyWidened(private)` | `C/rules/agreement.ts:169` | 3 | 2 | 1 | 0 |
| `joinedLower` | `C/types/inference/fillings.ts:63` | 26 | 1 | 1 | 0 |
| `VariableBinding.join` | `C/types/inference/binding.ts:107` | 19 | 0 | 0 | 0 |
| `widened` | `C/types/unions/widening.ts:32` | 8 | 3 | 3 | 0 |
| `plainFunctionsWidened` | `C/types/unions/widening.ts:37` | 7 | 3 | 2 | 0 |
| `unionOf` | `C/types/unions/unions.ts:46` | 8 | 20 | 11 | 3 |
| `unionOfNormalized` | `C/types/unions/unions.ts:61` | 8 | 8 | 5 | 0 |
| `normalizedMembers` | `C/types/unions/union-members.ts:59` | 22 | 2 | 2 | 0 |
| `distinctMembers` | `C/types/unions/union-members.ts:79` | 15 | 1 | 1 | 0 |
| `mergedLiterals(private)` | `C/types/unions/union-members.ts:98` | 27 | 1 | 1 | 0 |
| `baseOf` | `C/types/unions/union-members.ts:37` | 10 | 30 | 13 | 0 |
| `literalBase` | `C/types/unions/union-members.ts:22` | 11 | 4 | 1 | 0 |
| `literalsBase` | `C/types/unions/unions.ts:153` | 14 | 3 | 2 | 0 |
| `literalOrBase` | `C/types/unions/unions.ts:134` | 20 | 7 | 4 | 0 |
| `writtenLiteral` | `C/types/unions/unions.ts:120` | 11 | 10 | 10 | 0 |
| `hasMember` | `C/types/unions/unions.ts:74` | 5 | 9 | 6 | 0 |
| `hasOneValue` | `C/types/unions/unions.ts:112` | 4 | 10 | 6 | 0 |
| `membersOf` | `C/types/type/index.ts:346` | 4 | 59 | 25 | 2 |
| `optionalOf` | `C/types/unions/unions.ts:80` | 4 | 4 | 3 | 6 |
| `optionalInner` | `C/types/unions/unions.ts:87` | 8 | 10 | 7 | 2 |
| `presentType` | `C/types/unions/unions.ts:100` | 17 | 6 | 4 | 0 |
| `withoutMembers(private)` | `C/types/unions/unions.ts:67` | 6 | 1 | 1 | 0 |
| `remainingType` | `C/constructs/patterns/exhaustiveness/remaining.ts:18` | 19 | 1 | 1 | 0 |
| `leftOf` | `C/constructs/patterns/walk/members.ts:116` | 16 | 2 | 2 | 0 |

### Callers, unit by unit

Each entry gives the signature, then every non-test ref, grouped by folder, with a count per folder.

### 2.1 Identity and the equalities

- **`sameType`** · `C/types/identity/identity.ts:26` · 4 lines · **104** non-test refs in 30 folders, 39 test refs
  - `function sameType(first: Type, second: Type): boolean`
  - checker/constructs/closures (2): lambdas.ts:116, nested-types.ts:60
  - checker/constructs/declarations (1): type-parameters.ts:249
  - checker/constructs/declarations/functions (1): clashes.ts:232
  - checker/constructs/expressions/control (3): await.ts:81, await.ts:102, await.ts:120
  - checker/constructs/expressions/structs (3): struct-comprehensions.ts:260, struct-comprehensions.ts:280, struct-comprehensions.ts:340
  - checker/constructs/patterns/walk (4): members.ts:160, members.ts:166, named-members.ts:50, selections.ts:170
  - checker/constructs/patterns/walk/kinds (3): alternatives.ts:39, alternatives.ts:73, references.ts:80
  - checker/resolution/applying (2): call-kinds.ts:115, call-kinds.ts:184
  - checker/resolution/conformance (6): conformance.ts:433, declared-witness.ts:174, declared-witness.ts:175, meetings.ts:68, shortfalls.ts:199, union-traits.ts:183
  - checker/resolution/conformance/met-instantiations (2): index.ts:214, witness-bindings.ts:72
  - checker/resolution/type-matches (5): type-match-patterns.ts:138, type-match-patterns.ts:197, type-match-patterns.ts:211, type-match-patterns.ts:214, type-match-patterns.ts:267
  - checker/rules/boundary (1): json-forms.ts:342
  - checker/rules/disposal (1): disposal.ts:181
  - checker/rules/expansion (1): type-matches.ts:188
  - checker/rules/kinds (1): signature-kinds.ts:127
  - checker/surface (3): constant-form.ts:169, constant-form.ts:169, constant-form.ts:180
  - checker/types/fitting/fit (1): index.ts:208
  - checker/types/identity (9): identity.ts:32, identity.ts:46, identity.ts:47, identity.ts:61, identity.ts:61, identity.ts:74, identity.ts:79, identity.ts:101, unfolding-pairs.ts:28
  - checker/types/inference (19): binding.ts:64, binding.ts:116, equal.ts:72, equal.ts:116, equal.ts:126, equal.ts:129, fillings.ts:83, relate.ts:128, relate.ts:133, relate.ts:136, relate.ts:165, relate.ts:193, relate.ts:224, relate.ts:229, relate.ts:291, settle.ts:293, settle.ts:311, system-reading.ts:106, system.ts:339
  - checker/types/properties (2): value-kinds.ts:102, value-kinds.ts:305
  - checker/types/traits (8): constraint-implication.ts:38, constraint-implication.ts:45, constraint-implication.ts:89, constraints.ts:163, data-kind.ts:99, known-constraints.ts:351, sendability.ts:62, sendability.ts:97
  - checker/types/unions (3): equality.ts:45, equality.ts:46, widening.ts:41
  - checker/types/written (6): pattern-types.ts:113, pattern-types.ts:198, pattern-types.ts:208, pattern-types.ts:227, pattern-types.ts:300, pattern-types.ts:305
  - checker/wiring/body/facts (3): index.ts:175, instantiation.ts:291, pass-joins.ts:112
  - checker/wiring/program (1): program-type-rules.ts:266
  - compiler/lowering/functions/fits (1): parts.ts:74
  - compiler/lowering/tables/type-table (1): index.ts:198
  - compiler/lowering/values (1): into-any.ts:24
  - compiler/lowering/values/members (9): holdings.ts:53, holdings.ts:53, index.ts:63, index.ts:91, index.ts:124, index.ts:139, index.ts:215, tests.ts:41, tests.ts:102
  - editor/language-service/completion/presentation (1): presenting.ts:159
- **`sameConstraint`** · `C/types/identity/identity.ts:31` · 4 lines · **8** non-test refs in 5 folders, 0 test refs
  - `function sameConstraint(first: Constraint, second: Constraint): boolean`
  - checker/resolution/conformance (1): trait-objects.ts:216
  - checker/resolution/conformance/met-instantiations (1): index.ts:214
  - checker/types/fitting/fit (1): index.ts:497
  - checker/types/traits (2): constraint-implication.ts:33, known-constraints.ts:363
  - checker/wiring/program (3): program-type-rules.ts:266, program-type-rules.ts:273, program-type-rules.ts:275
- **`sameTypeSpelled`** · `C/types/parts/type-parts.ts:52` · 9 lines · **39** non-test refs in 11 folders, 4 test refs
  - `function sameTypeSpelled(first: Type, second: Type): boolean`
  - checker/constructs/declarations (3): constants.ts:67, constants.ts:76, context-constants.ts:53
  - checker/constructs/declarations/aliases (3): index.ts:65, index.ts:82, recursive-bodies.ts:55
  - checker/constructs/declarations/functions (4): functions.ts:44, functions.ts:78, parameters.ts:85, parameters.ts:91
  - checker/constructs/declarations/layout (2): index.ts:64, index.ts:70
  - checker/resolution/type-matches (1): reduction-requirements.ts:94
  - checker/rules/annotations (1): index.ts:84
  - checker/rules/lifetimes (12): input.ts:44, input.ts:49, summary.ts:166, summary.ts:167, summary.ts:168, summary.ts:169, summary.ts:175, summary.ts:178, summary.ts:181, summary.ts:181, summary.ts:356, summary.ts:401
  - checker/surface (3): constant-form.ts:210, constant-form.ts:220, constant-form.ts:221
  - checker/types/parts (1): type-parts.ts:62
  - checker/types/type (1): struct-constraint.ts:97
  - checker/wiring/program (8): program-disposals.ts:40, program-kinds.ts:32, program-kinds.ts:38, program-kinds.ts:39, program-kinds.ts:45, program-kinds.ts:51, program-resolved-types.ts:22, program-type-rules.ts:120
- **`sameConstraintSpelled`** · `C/types/parts/type-parts.ts:60` · 9 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function sameConstraintSpelled(first: Constraint, second: Constraint): boolean`
  - checker/constructs/declarations (2): type-parameters.ts:91, type-parameters.ts:252
  - checker/types/type (1): struct-constraint.ts:101
- **`sameStructConstraint`** · `C/types/type/struct-constraint.ts:88` · 25 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function sameStructConstraint(first: StructConstraintModel, second: StructConstraintModel): boolean`
  - checker/constructs/declarations (2): type-parameters.ts:104, type-parameters.ts:253
  - checker/types/type (1): struct-constraint.ts:102
- **`sameMark`** · `C/types/type/mark-orders.ts:94` · 19 lines · **4** non-test refs in 2 folders, 0 test refs
  - `function sameMark(first: Type, second: Type): boolean`
  - checker/rules (1): testing.ts:214
  - checker/types/type (3): function-kinds.ts:83, mark-orders.ts:102, type-text.ts:233
- **`typeKeys.typeKey`** · `C/types/identity/type-keys.ts:93` · 2 lines · **54** non-test refs in 18 folders, 55 test refs · implemented at `C/types/identity/type-keys.ts:429`
  - `(property) TypeKeys.typeKey: (type: Type, positions?: ReadonlyMap<ParameterKey, number>) => string`
  - checker/constructs/patterns/exhaustiveness (1): shapes.ts:124
  - checker/resolution/choosing (2): candidates.ts:438, candidates.ts:440
  - checker/resolution/conformance (1): witness-outcomes.ts:317
  - checker/resolution/type-matches (4): reduction-requirements.ts:114, type-matches.ts:141, type-matches.ts:179, type-matches.ts:193
  - checker/rules/lifetimes (4): facts.ts:35, lifetimes.ts:173, type-reach.ts:89, type-reach.ts:197
  - checker/rules/parametricity (1): opaque-types.ts:68
  - checker/surface (1): reach.ts:106
  - checker/types/identity (10): folding.ts:18, folding.ts:21, identity.ts:27, identity.ts:27, recursive-types.ts:80, recursive-types.ts:120, recursive-types.ts:123, recursive-types.ts:142, unfolding-pairs.ts:31, unfolding-pairs.ts:31
  - checker/types/properties (4): finiteness.ts:74, finiteness.ts:123, finiteness.ts:123, type-cycle.ts:24
  - checker/types/traits (5): known-constraints.ts:219, struct-keys.ts:189, struct-keys.ts:189, struct-keys.ts:195, struct-keys.ts:195
  - checker/types/unions (7): unions.ts:38, unions.ts:68, unions.ts:69, unions.ts:75, unions.ts:76, unions.ts:159, unions.ts:159
  - checker/types/written (1): named-types.ts:96
  - checker/wiring/program (4): program-kinds.ts:56, program-kinds.ts:57, program-type-rules.ts:125, program-type-rules.ts:125
  - compiler/lowering/flow (3): hold-lists.ts:26, variables.ts:87, variables.ts:97
  - compiler/lowering/functions (1): frame-variables.ts:241
  - compiler/lowering/tables (2): names.ts:86, names.ts:115
  - compiler/lowering/tables/type-table (2): layouts.ts:208, layouts.ts:209
  - scripts/profile (1): toolchain.ts:118
- **`typeKeys.spelledKey`** · `C/types/identity/type-keys.ts:111` · 2 lines · **11** non-test refs in 6 folders, 4 test refs · implemented at `C/types/identity/type-keys.ts:433`
  - `(property) TypeKeys.spelledKey: (type: Type) => string`
  - checker/constructs/declarations (1): type-parameters.ts:216
  - checker/resolution/conformance (1): root-goals.ts:42
  - checker/resolution/type-matches (2): type-matches.ts:163, type-matches.ts:166
  - checker/rules/boundary (1): json-forms.ts:135
  - checker/types/parts (2): type-parts.ts:53, type-parts.ts:53
  - checker/wiring/program (4): program-disposals.ts:46, program-type-rules.ts:131, program-type-rules.ts:249, program-type-rules.ts:256
- **`typeKeys.keyWith`** · `C/types/identity/type-keys.ts:105` · 9 lines · **2** non-test refs in 1 folders, 0 test refs · implemented at `C/types/identity/type-keys.ts:432`
  - `(property) TypeKeys.keyWith: (type: Type, spelling: IdentitySpelling, partKey: (part: Type) => string) => string`
  - compiler/lowering/tables (2): names.ts:87, names.ts:129
- **`typeKeys.identityOf`** · `C/types/identity/type-keys.ts:91` · 2 lines · **7** non-test refs in 5 folders, 1 test refs · implemented at `C/types/identity/type-keys.ts:428`
  - `(property) TypeKeys.identityOf: (object: object) => number`
  - checker/constructs/declarations (3): type-parameters.ts:210, type-parameters.ts:213, type-parameters.ts:215
  - checker/constructs/declarations/aliases (1): alias-recursion.ts:173
  - checker/resolution/conformance (1): witness-outcomes.ts:319
  - checker/rules/lifetimes (1): input.ts:60
  - checker/wiring/program (1): program-type-rules.ts:256
- **`UnfoldingPairs`** · `C/types/identity/unfolding-pairs.ts:15` · 29 lines · **12** non-test refs in 5 folders, 0 test refs
  - `class UnfoldingPairs`
  - checker/resolution/type-matches (2): type-match-patterns.ts:57, type-match-patterns.ts:75
  - checker/rules/lifetimes (3): dispatch.ts:70, dispatch.ts:143, dispatch.ts:168
  - checker/types/fitting/fit (2): index.ts:211, parts.ts:25
  - checker/types/inference (3): equal.ts:33, relate.ts:44, system.ts:85
  - compiler/lowering/functions/fits (2): parts.ts:72, parts.ts:85
- **`UnfoldingPairs.relate`** · `C/types/identity/unfolding-pairs.ts:22` · 24 lines · **5** non-test refs in 5 folders, 0 test refs
  - `(method) UnfoldingPairs.relate<Result>(first: Type, second: Type, holds: Result, relate: (first: Type, second: Type) => Result): Result`
  - checker/resolution/type-matches (1): type-match-patterns.ts:154
  - checker/rules/lifetimes (1): dispatch.ts:170
  - checker/types/fitting/fit (1): parts.ts:49
  - checker/types/inference (1): equal.ts:57
  - compiler/lowering/functions/fits (1): parts.ts:98

### 2.2 Assignability and the function/qualifier relations it composes

- **`isAssignable`** · `C/types/identity/identity.ts:40` · 15 lines · **7** non-test refs in 4 folders, 0 test refs
  - `function isAssignable(source: Type, target: Type, futures: Pick<Futures, "awaitedOf">): boolean`
  - checker/constructs/expressions/control (1): control.ts:46
  - checker/types/fitting/fit (4): index.ts:182, index.ts:348, index.ts:422, index.ts:493
  - checker/types/identity (1): identity.ts:119
  - checker/types/inference (1): relate.ts:81
- **`isAssignableInvariantly`** · `C/types/identity/identity.ts:56` · 12 lines · **3** non-test refs in 1 folders, 0 test refs
  - `function isAssignableInvariantly(source: Type, target: Type, futures: Pick<Futures, "awaitedOf">): boolean`
  - checker/types/fitting/fit (3): index.ts:183, index.ts:423, index.ts:494
- **`assignableWith`** (private) · `C/types/identity/identity.ts:64` · 21 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function assignableWith(source: Type, target: Type, futures: Pick<Futures, "awaitedOf">, slots: Pick<FunctionRelation, "marks" | "sends">): boolean`
  - checker/types/identity (2): identity.ts:45, identity.ts:61
- **`neverFutureFits`** · `C/types/identity/identity.ts:90` · 18 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function neverFutureFits(source: Type, target: Type, { awaitedOf }: Pick<Futures, "awaitedOf">): boolean`
  - checker/types/identity (1): identity.ts:75
- **`resultAssignable`** · `C/types/identity/identity.ts:110` · 16 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function resultAssignable(given: Type, declared: Type, futures: Pick<Futures, "awaitedOf">): boolean`
  - checker/types/identity (1): identity.ts:80
- **`functionFits`** · `C/types/type/function-types.ts:255` · 16 lines · **4** non-test refs in 3 folders, 1 test refs
  - `function functionFits(declared: FunctionType, given: FunctionType, { parts, results, marks, sends }: FunctionRelation): boolean`
  - checker/types/fitting/fit (2): parts.ts:139, parts.ts:141
  - checker/types/identity (1): identity.ts:78
  - checker/types/inference (1): equal.ts:105
- **`resultFitOf`** · `C/types/type/function-types.ts:298` · 29 lines · **2** non-test refs in 2 folders, 0 test refs
  - `function resultFitOf(given: Type, expected: Type, fits: (given: Type, expected: Type) => boolean, futures: Pick<Futures, "awaitedOf">): ResultFit | undefined`
  - checker/types/fitting (1): part-pairs.ts:59
  - checker/types/fitting/fit (1): parts.ts:144
- **`sendFits`** · `C/types/type/function-types.ts:80` · 11 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function sendFits(given: Type, expected: Type, same: (expected: Type, given: Type) => boolean): boolean`
  - checker/types/identity (1): identity.ts:47
- **`kindAdmits`** · `C/types/type/function-kinds.ts:63` · 12 lines · **4** non-test refs in 4 folders, 0 test refs
  - `function kindAdmits(code: Type, callee: Type, same: (expected: Type, found: Type) => boolean): boolean`
  - checker/constructs/closures (1): lambdas.ts:116
  - checker/resolution/applying (1): call-kinds.ts:184
  - checker/rules (1): testing.ts:214
  - checker/types/identity (1): identity.ts:46
- **`markOrder`** · `C/types/type/mark-orders.ts:64` · 10 lines · **8** non-test refs in 5 folders, 1 test refs
  - `const markOrder: QualifierOrder`
  - checker/resolution/applying (1): call-kinds.ts:115
  - checker/resolution/conformance (1): kind-settling.ts:41
  - checker/types/fitting/fit (1): parts.ts:136
  - checker/types/properties (2): qualifiers.ts:37, value-kinds.ts:305
  - checker/types/type (3): function-kinds.ts:68, function-kinds.ts:246, function-kinds.ts:252
- **`sendabilityOrder`** · `C/types/type/mark-orders.ts:78` · 14 lines · **6** non-test refs in 4 folders, 1 test refs
  - `const sendabilityOrder: QualifierOrder`
  - checker/types/fitting/fit (1): parts.ts:137
  - checker/types/properties (1): qualifiers.ts:40
  - checker/types/traits (3): constraint-implication.ts:38, sendability.ts:62, sendability.ts:97
  - checker/types/type (1): function-types.ts:85
- **`QualifierOrder.below`** · `C/types/type/mark-orders.ts:27` · 2 lines · **9** non-test refs in 4 folders, 1 test refs · implemented at `C/types/type/mark-orders.ts:66`, `C/types/type/mark-orders.ts:80`
  - `(property) QualifierOrder.below: (lower: Type, upper: Type, same: Same) => boolean`
  - checker/types/fitting/fit (1): index.ts:208
  - checker/types/inference (4): bounds.ts:321, relate.ts:136, settle.ts:293, system-reading.ts:106
  - checker/types/traits (2): constraint-implication.ts:38, sendability.ts:97
  - checker/types/type (2): function-kinds.ts:68, function-types.ts:85
- **`QualifierOrder.join`** · `C/types/type/mark-orders.ts:29` · 2 lines · **3** non-test refs in 3 folders, 1 test refs · implemented at `C/types/type/mark-orders.ts:67`, `C/types/type/mark-orders.ts:82`
  - `(property) QualifierOrder.join: (types: readonly Type[], same: Same) => Type | undefined`
  - checker/resolution/applying (1): call-kinds.ts:115
  - checker/types/inference (1): binding.ts:114
  - checker/types/traits (1): sendability.ts:62

### 2.3 Fit: entry points and exported helpers

- **`fitOf`** · `C/types/fitting/fit/index.ts:179` · 8 lines · **7** non-test refs in 3 folders, 14 test refs · the function; most callers reach it through `Checker.fitOf` below
  - `function fitOf(found: Type, expected: Type, fitting: Fitting): Fit | undefined`
  - checker/types/fitting (1): holds.ts:15
  - checker/types/inference (5): system-reading.ts:105, system-reading.ts:187, system-reading.ts:361, system.ts:105, system.ts:336
  - checker/wiring/program (1): program-checker.ts:313
- **`Checker.fitOf`** · `C/check.ts:204` · 5 lines · **36** non-test refs in 22 folders, 2 test refs · implemented at `C/contexts/context.ts:193`, `C/types/inference/system.ts:105` · same symbol as `CheckerContext.fitOf` (contexts/context.ts:193); one census
  - `(property) Checker.fitOf: (found: Type, expected: Type) => Fit | undefined`
  - checker/constructs/closures (3): lambdas.ts:130, returns.ts:215, returns.ts:234
  - checker/constructs/expressions (1): call-arguments.ts:82
  - checker/constructs/expressions/access (2): optionals.ts:133, optionals.ts:133
  - checker/constructs/expressions/collections (3): collections.ts:161, literals.ts:132, literals.ts:150
  - checker/constructs/expressions/literals (1): tuples.ts:38
  - checker/constructs/expressions/structs (2): literal-types.ts:156, structs.ts:293
  - checker/constructs/patterns/walk/kinds (2): comparisons.ts:41, comparisons.ts:102
  - checker/desugaring (1): index.ts:108
  - checker/resolution/calls (1): captured-sends.ts:60
  - checker/resolution/choosing (2): applicability.ts:109, named-functions.ts:352
  - checker/rules (4): agreement.ts:178, agreement.ts:183, agreement.ts:227, testing.ts:180
  - checker/rules/computation (1): forms.ts:208
  - checker/rules/flow/build (2): chains.ts:62, control.ts:279
  - checker/rules/kinds (1): data-kinds.ts:265
  - checker/rules/lifetimes (1): dispatch.ts:171
  - checker/types/fitting (1): part-pairs.ts:57
  - checker/types/unions (1): equality.ts:109
  - checker/wiring/body (1): reported-fits.ts:32
  - checker/wiring/program (1): program-checker.ts:312
  - compiler/lowering/functions/fits (2): index.ts:216, parts.ts:77
  - compiler/lowering/values (1): keyed-fields.ts:84
  - editor/language-service/completion/presentation (2): presenting.ts:110, presenting.ts:172
- **`matchConversion`** · `C/types/fitting/fit/index.ts:191` · 11 lines · **2** non-test refs in 2 folders, 0 test refs
  - `function matchConversion(found: Type, expected: Type, rules: ConversionRules): Fit | undefined`
  - checker/types/fitting/fit (1): index.ts:180
  - checker/types/inference (1): system.ts:402
- **`holds`** · `C/types/fitting/holds.ts:14` · 4 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function holds(holder: Type, type: Type, fitting: Fitting): boolean`
  - checker/resolution/choosing (2): choice.ts:255, choice.ts:256
  - checker/types/unions (1): common-type.ts:126
- **`constraintFits`** · `C/types/fitting/fit/index.ts:490` · 16 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function constraintFits(found: Constraint, expected: Constraint, fitting: Fitting): boolean`
  - checker/resolution/conformance/met-instantiations (2): index.ts:90, index.ts:137
- **`argumentsFitAs`** · `C/types/fitting/fit/parts.ts:81` · 20 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function argumentsFitAs(variances: readonly Variance[], found: readonly Type[], expected: readonly Type[], relation: PartsRelation): boolean`
  - checker/types/fitting/fit (2): index.ts:499, parts.ts:73
  - checker/types/inference (1): relate.ts:292
- **`fitsByParts`** · `C/types/fitting/fit/parts.ts:48` · 26 lines · **2** non-test refs in 2 folders, 0 test refs
  - `function fitsByParts(found: Type, expected: Type, relation: PartsRelation): boolean`
  - checker/types/fitting/fit (1): index.ts:313
  - checker/types/inference (1): relate.ts:234
- **`functionFitsByParts`** · `C/types/fitting/fit/parts.ts:127` · 29 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function functionFitsByParts(found: FunctionType, expected: FunctionType, relation: PartsRelation): boolean`
  - checker/types/fitting/fit (1): parts.ts:63
- **`exactFit`** · `C/types/fitting/fit/index.ts:110` · 2 lines · **4** non-test refs in 3 folders, 0 test refs
  - `const exactFit: Fit`
  - checker/types/fitting/fit (1): index.ts:235
  - checker/wiring/body (2): reported-fits.ts:38, reported-fits.ts:43
  - checker/wiring/body/facts (1): index.ts:145
- **`isExact`** · `C/types/fitting/fit/index.ts:504` · 4 lines · **7** non-test refs in 6 folders, 0 test refs
  - `function isExact(fit: Fit): boolean`
  - checker/constructs/expressions/collections (2): collections.ts:162, literals.ts:151
  - checker/rules (1): agreement.ts:258
  - checker/rules/computation (1): index.ts:397
  - checker/rules/flow/build (1): flow-builder.ts:190
  - checker/rules/parametricity (1): flow-uses.ts:77
  - checker/wiring/body (1): body-checker.ts:342
- **`reshapes`** · `C/types/fitting/fit/index.ts:458` · 8 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function reshapes(fit: Fit): boolean`
  - checker/resolution/choosing (1): applicability.ts:111
- **`singleElement`** · `C/types/fitting/fit/index.ts:449` · 4 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function singleElement(type: Type): Type | undefined`
  - checker/types/fitting/fit (2): index.ts:440, index.ts:444
  - compiler/lowering/functions/fits (1): index.ts:106
- **`misfitOf`** · `C/types/fitting/fit/index.ts:509` · 13 lines · **4** non-test refs in 4 folders, 0 test refs
  - `function misfitOf(fitting: Fitting, at: AnchoredSpan, found: Type, expected: Type): Diagnostic<AnchoredSpan>`
  - checker/constructs/closures (1): returns.ts:136
  - checker/constructs/expressions/collections (1): literals.ts:139
  - checker/resolution/calls/resolve (1): explanations.ts:215
  - checker/wiring/body (1): reported-fits.ts:41
- **`typeMismatchOf`** · `C/types/fitting/fit/index.ts:523` · 9 lines · **4** non-test refs in 3 folders, 0 test refs
  - `function typeMismatchOf(at: AnchoredSpan, expected: Type, found: Type): Diagnostic<AnchoredSpan>`
  - checker/constructs/expressions/structs/literal-fields (1): index.ts:260
  - checker/constructs/patterns/walk/kinds (2): comparisons.ts:55, references.ts:47
  - checker/types/fitting/fit (1): index.ts:516
- **`Fitting.shapeOf`** · `C/types/fitting/fit/index.ts:120` · 1 lines · **3** non-test refs in 2 folders, 0 test refs · implemented at `C/types/inference/relate.ts:241`, `C/wiring/program/program-type-rules.ts:157`
  - `(property) Fitting.shapeOf: (found: Type) => AnonymousStructType | undefined`
  - checker/types/fitting/fit (2): index.ts:305, parts.ts:57
  - checker/types/inference (1): system-reading.ts:195
- **`Fitting.varianceOf`** · `C/types/fitting/fit/index.ts:134` · 2 lines · **6** non-test refs in 4 folders, 1 test refs · implemented at `C/types/inference/relate.ts:240`, `C/wiring/program/program-type-rules.ts:154`
  - `(property) Fitting.varianceOf: (declaration: VariedDeclaration) => readonly Variance[]`
  - checker/constructs/declarations (1): variance-markers.ts:58
  - checker/resolution/conformance/met-instantiations (2): index.ts:131, index.ts:188
  - checker/types/fitting/fit (2): index.ts:499, parts.ts:73
  - checker/types/inference (1): relate.ts:288
- **`Fitting.qualifierOf`** · `C/types/fitting/fit/index.ts:132` · 6 lines · **7** non-test refs in 3 folders, 0 test refs · implemented at `C/types/inference/system-reading.ts:362`, `C/wiring/program/program-type-rules.ts:159`
  - `(property) Fitting.qualifierOf: (parameter: ParameterKey) => QualifierParameter | undefined`
  - checker/resolution/conformance (1): kind-settling.ts:37
  - checker/types/inference (4): binding.ts:112, relate.ts:127, system-reading.ts:102, system.ts:337
  - checker/types/type (2): function-kinds.ts:246, function-kinds.ts:251

### 2.4 Fit internals (all private to `fit/index.ts`)

- **`matched`** · `C/types/fitting/fit/index.ts:226` · 6 lines · **3** non-test refs in 1 folders, 0 test refs
  - `function matched(found: Type, expected: Type, rules: Matching): Fit | undefined`
  - checker/types/fitting/fit (3): index.ts:196, index.ts:213, index.ts:288
- **`retuples`** · `C/types/fitting/fit/index.ts:221` · 4 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function retuples({ conversion }: Fit): boolean`
  - checker/types/fitting/fit (1): index.ts:214
- **`ownConversion`** · `C/types/fitting/fit/index.ts:233` · 23 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function ownConversion(found: Type, expected: Type, rules: Matching): Fit | undefined`
  - checker/types/fitting/fit (1): index.ts:229
- **`convertedInto`** · `C/types/fitting/fit/index.ts:292` · 26 lines · **3** non-test refs in 1 folders, 0 test refs
  - `function convertedInto(found: Type, expected: Type, rules: Matching): Conversion | undefined`
  - checker/types/fitting/fit (3): index.ts:238, index.ts:266, index.ts:408
- **`asyncFitOf`** · `C/types/fitting/fit/index.ts:475` · 15 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function asyncFitOf(source: Type, target: Type, rules: Pick<ConversionRules, "exact" | "futureOf" | "awaitedOf">): FunctionType | undefined`
  - checker/types/fitting/fit (1): index.ts:293
- **`singleConversion`** · `C/types/fitting/fit/index.ts:435` · 16 lines · **1** non-test refs in 1 folders, 0 test refs · tupled / untupled
  - `function singleConversion(found: Type, expected: Type, exact: (expected: Type, found: Type) => boolean): "tupled" | "untupled" | undefined`
  - checker/types/fitting/fit (1): index.ts:297
- **`intoOneMember`** · `C/types/fitting/fit/index.ts:260` · 15 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function intoOneMember(found: Type, expected: UnionType, rules: Matching): Fit | undefined`
  - checker/types/fitting/fit (1): index.ts:253
- **`ownMember`** · `C/types/fitting/fit/index.ts:391` · 13 lines · **3** non-test refs in 1 folders, 0 test refs
  - `function ownMember(found: Type, expected: UnionType, rules: ConversionRules): Type | undefined`
  - checker/types/fitting/fit (3): index.ts:261, index.ts:373, index.ts:426
- **`membersConverting`** · `C/types/fitting/fit/index.ts:405` · 11 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function membersConverting(found: Type, expected: UnionType, rules: Matching): readonly Type[]`
  - checker/types/fitting/fit (2): index.ts:265, index.ts:427
- **`memberParameterFit`** · `C/types/fitting/fit/index.ts:277` · 18 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function memberParameterFit(found: Type, expected: Type, rules: Matching): Fit | undefined`
  - checker/types/fitting/fit (1): index.ts:229
- **`membersConverted`** · `C/types/fitting/fit/index.ts:334` · 11 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function membersConverted(found: UnionType, expected: Type, rules: Matching): Fit | undefined`
  - checker/types/fitting/fit (2): index.ts:243, index.ts:251
- **`intoAnyMember`** · `C/types/fitting/fit/index.ts:356` · 13 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function intoAnyMember(found: UnionType, expected: UnionType, rules: Matching): Fit | undefined`
  - checker/types/fitting/fit (1): index.ts:251
- **`intoMember`** · `C/types/fitting/fit/index.ts:371` · 12 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function intoMember(member: Type, expected: UnionType, rules: ConversionRules): Type | undefined`
  - checker/types/fitting/fit (1): index.ts:248
- **`intoSeveral`** · `C/types/fitting/fit/index.ts:416` · 18 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function intoSeveral(found: Type, expected: Type, fitting: Fitting): boolean`
  - checker/types/fitting/fit (1): index.ts:515

### 2.5 Fit restated by its consumers (parts pairing)

- **`partPairs`** · `C/types/fitting/part-pairs.ts:31` · 20 lines · **2** non-test refs in 2 folders, 0 test refs
  - `function partPairs(rules: PartRules, given: Type, target: Type): readonly PartPair[]`
  - checker/rules/lifetimes (1): dispatch.ts:149
  - compiler/lowering/functions/fits (1): parts.ts:126
- **`resultFitBetween`** · `C/types/fitting/part-pairs.ts:52` · 12 lines · **5** non-test refs in 2 folders, 0 test refs
  - `function resultFitBetween(rules: Pick<Checker, "fitOf" | "wellKnownType">, from: FunctionType, to: FunctionType): ResultFit`
  - checker/types/fitting (1): part-pairs.ts:74
  - compiler/lowering/functions/fits (4): index.ts:282, index.ts:316, index.ts:360, parts.ts:125

### 2.6 Inference matching (the leaves `matchConversion` runs with) and inference equality

- **`relatedAsIs`** · `C/types/inference/relate.ts:62` · 34 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function relatedAsIs(expected: Type, found: Type, relating: Relating): boolean`
  - checker/types/inference (1): system.ts:143
- **`orderedAsIs`** · `C/types/inference/relate.ts:120` · 26 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function orderedAsIs(order: QualifierOrder, lower: Type, upper: Type, relating: Relating): boolean`
  - checker/types/inference (2): relate.ts:247, system.ts:146
- **`convertsIntoAny`** · `C/types/inference/relate.ts:269` · 10 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function convertsIntoAny(declared: AnyType, found: Type, relating: Relating): boolean`
  - checker/types/inference (1): system.ts:149
- **`relate.intoUnionHolding`** · `C/types/inference/relate.ts:158` · 30 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function intoUnionHolding(expected: UnionType, found: Type, relating: Relating): boolean`
  - checker/types/inference (1): relate.ts:90
- **`relate.fromUnionHolding`** · `C/types/inference/relate.ts:187` · 15 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function fromUnionHolding(expected: UnionType, found: UnionType, relating: Relating): boolean`
  - checker/types/inference (1): relate.ts:85
- **`relate.intoOneMember`** · `C/types/inference/relate.ts:203` · 15 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function intoOneMember(expected: UnionType, found: Type, relating: Relating): boolean`
  - checker/types/inference (1): relate.ts:91
- **`relate.relatedByParts`** · `C/types/inference/relate.ts:215` · 22 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function relatedByParts(expected: Type, found: Type, relating: Relating): boolean`
  - checker/types/inference (1): relate.ts:93
- **`relate.relatedThroughProposed`** · `C/types/inference/relate.ts:282` · 25 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function relatedThroughProposed(target: AnyType, found: Type, relating: Relating): boolean`
  - checker/types/inference (2): relate.ts:271, relate.ts:284
- **`equalTypes`** · `C/types/inference/equal.ts:42` · 37 lines · **10** non-test refs in 1 folders, 0 test refs
  - `function equalTypes(declared: Type, given: Type, equating: Equating): boolean`
  - checker/types/inference (10): equal.ts:54, equal.ts:58, equal.ts:85, equal.ts:106, equal.ts:108, equal.ts:109, equal.ts:110, equal.ts:135, equal.ts:141, system.ts:407
- **`equalParts`** · `C/types/inference/equal.ts:80` · 40 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function equalParts(declared: Type, given: Type, equating: Equating): boolean`
  - checker/types/inference (1): equal.ts:76
- **`equalUnion`** · `C/types/inference/equal.ts:121` · 25 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function equalUnion(declared: UnionType, given: Type, equating: Equating): boolean`
  - checker/types/inference (1): equal.ts:75
- **`givesNothing`** · `C/types/inference/equal.ts:174` · 7 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function givesNothing(declared: Type): boolean`
  - checker/types/inference (2): equal.ts:47, relate.ts:70
- **`takesShape`** · `C/types/inference/system-reading.ts:185` · 8 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function takesShape(target: Type, shape: Type, fitting: Fitting): boolean`
  - checker/constructs/expressions/structs (1): structs.ts:293
  - checker/types/inference (2): system-reading.ts:363, system.ts:338
- **`shapeTaking`** · `C/types/inference/system-reading.ts:194` · 13 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function shapeTaking(target: Type, shape: Type, fitting: Fitting): Type | undefined`
  - checker/types/inference (2): system-reading.ts:186, system.ts:347
- **`fillingOf`** · `C/types/inference/fillings.ts:35` · 28 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function fillingOf(parameter: ParameterKey, given: Type, union: Type | undefined, fitting: Fitting): Filling`
  - checker/types/inference (1): binding.ts:141

### 2.7 Trait relations: `any` membership, absorption, implication

- **`meetsAny`** · `C/resolution/conformance/trait-objects.ts:49` · 8 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function meetsAny(checker: CheckerContext, found: Type, target: AnyType): boolean`
  - checker/wiring/program (1): program-type-rules.ts:155
- **`Fitting.meetsAny`** · `C/types/fitting/fit/index.ts:119` · 1 lines · **4** non-test refs in 2 folders, 0 test refs · implemented at `C/types/inference/system.ts:149`, `C/wiring/program/program-type-rules.ts:155`
  - `(property) Fitting.meetsAny: (found: Type, target: AnyType) => boolean`
  - checker/types/fitting/fit (3): index.ts:302, index.ts:359, index.ts:361
  - checker/types/inference (1): relate.ts:272
- **`absorbs`** · `C/resolution/conformance/trait-objects.ts:58` · 5 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function absorbs(checker: CheckerContext, found: Type, target: AnyType): boolean`
  - checker/wiring/program (1): program-type-rules.ts:111
- **`TypeRules.absorbs`** · `C/types/type/type-rules.ts:28` · 5 lines · **3** non-test refs in 2 folders, 0 test refs · implemented at `C/wiring/program/program-type-rules.ts:124`
  - `(property) TypeRules.absorbs: (target: AnyType, member: Type) => boolean`
  - checker/types/identity (1): recursive-terms.ts:427
  - checker/types/unions (2): union-members.ts:138, union-members.ts:138
- **`absorbingMember`** · `C/types/unions/union-members.ts:127` · 19 lines · **4** non-test refs in 3 folders, 0 test refs
  - `function absorbingMember(members: readonly Type[], member: Type, rules: MemberRules): AnyType | undefined`
  - checker/resolution/conformance (1): trait-objects.ts:140
  - checker/types/fitting/fit (1): index.ts:375
  - checker/types/unions (2): union-members.ts:74, unions.ts:108
- **`mayHold`** (private) · `C/resolution/conformance/trait-objects.ts:151` · 13 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function mayHold(checker: CheckerContext, type: Type, target: AnyType): boolean`
  - checker/resolution/conformance (2): trait-objects.ts:138, trait-objects.ts:142
- **`TraitObjects.mayHold`** · `C/check.ts:326` · 6 lines · **2** non-test refs in 2 folders, 0 test refs · implemented at `C/resolution/conformance/trait-objects.ts:138`
  - `(property) TraitObjects.mayHold: (type: Type, target: AnyType) => boolean`
  - checker/types/written (1): pattern-types.ts:99
  - compiler/lowering/values/members (1): holdings.ts:56
- **`TraitObjects.holdingMember`** · `C/check.ts:331` · 5 lines · **2** non-test refs in 2 folders, 0 test refs · implemented at `C/resolution/conformance/trait-objects.ts:139`
  - `(property) TraitObjects.holdingMember: (members: readonly Type[], type: Type) => AnyType | undefined`
  - checker/types/written (1): pattern-types.ts:318
  - compiler/lowering/values/members (1): holdings.ts:66
- **`reportUnmet`** · `C/resolution/conformance/trait-objects.ts:82` · 30 lines · **2** non-test refs in 2 folders, 0 test refs
  - `function reportUnmet(site: UseSite, found: Type, target: AnyType): boolean`
  - checker/resolution/conformance (1): trait-objects.ts:84
  - checker/wiring/body (1): reported-fits.ts:40
- **`Fitting.metInstantiation`** · `C/types/fitting/fit/index.ts:139` · 5 lines · **5** non-test refs in 2 folders, 0 test refs · implemented at `C/wiring/program/program-type-rules.ts:248`
  - `(property) Fitting.metInstantiation: (found: Type, constraint: Constraint) => MetInstantiation`
  - checker/resolution/conformance (4): trait-objects.ts:53, trait-objects.ts:88, trait-objects.ts:156, trait-objects.ts:205
  - checker/resolution/conformance/met-instantiations (1): index.ts:108
- **`constraintsImply`** · `C/types/traits/constraint-implication.ts:28` · 23 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function constraintsImply(checker: CheckerContext, given: readonly Constraint[], needed: Constraint): boolean`
  - checker/types/traits (1): known-constraints.ts:385
- **`impliedSendability`** · `C/types/traits/constraint-implication.ts:49` · 7 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function impliedSendability(checker: CheckerContext, given: readonly Constraint[]): Type`
  - checker/types/traits (2): constraint-implication.ts:38, sendability.ts:113
- **`marksAllowedBy`** · `C/types/traits/constraint-implication.ts:77` · 19 lines · **4** non-test refs in 1 folders, 0 test refs
  - `function marksAllowedBy(checker: CheckerContext, given: readonly Constraint[]): readonly Type[] | undefined`
  - checker/types/traits (4): constraint-implication.ts:44, data-kind.ts:38, data-kind.ts:52, data-kind.ts:97
- **`rulesImply`** · `C/types/traits/known-constraints.ts:374` · 18 lines · **2** non-test refs in 2 folders, 0 test refs
  - `function rulesImply(checker: CheckerContext, given: readonly EntryRule[], trait: Constraint, meets: (type: Type, constraint: Constraint) => boolean): boolean`
  - checker/resolution/conformance (1): shortfalls.ts:344
  - checker/types/traits (1): known-constraints.ts:364
- **`commonRules`** (private) · `C/types/traits/known-constraints.ts:343` · 31 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function commonRules(checker: CheckerContext, each: readonly (readonly EntryRule[])[]): readonly EntryRule[]`
  - checker/types/traits (1): known-constraints.ts:332
- **`associatedMemberUnion`** · `C/types/traits/member-bounds.ts:18` · 22 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function associatedMemberUnion(checker: CheckerContext, type: AssociatedOfType): Type | undefined`
  - checker/wiring/program (1): program-type-rules.ts:212

### 2.8 Member and key relations

- **`isOneMember`** · `C/types/fitting/member-arguments.ts:21` · 14 lines · **5** non-test refs in 3 folders, 0 test refs
  - `function isOneMember(union: Type, type: Type, memberUnionOf: Fitting["memberUnionOf"]): boolean`
  - checker/resolution/conformance (2): admits.ts:24, shortfalls.ts:120
  - checker/types/fitting (2): member-arguments.ts:31, member-arguments.ts:53
  - checker/types/inference (1): fillings.ts:48
- **`standsForMember`** · `C/types/fitting/member-arguments.ts:43` · 33 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function standsForMember(site: UseSite, parameter: TypeParameter, argument: Type, union: Type | undefined): boolean`
  - checker/resolution/conformance (1): parameter-bounds.ts:88
- **`Fitting.memberUnionOf`** · `C/types/fitting/fit/index.ts:126` · 6 lines · **27** non-test refs in 13 folders, 0 test refs · implemented at `C/types/fitting/member-arguments.ts:24`, `C/wiring/program/program-type-rules.ts:160`
  - `(property) Fitting.memberUnionOf: (type: Type) => Type | undefined`
  - checker/constructs/expressions/access (1): names.ts:193
  - checker/constructs/expressions/operators (1): decided-conditions.ts:70
  - checker/constructs/patterns/exhaustiveness (1): shapes.ts:70
  - checker/constructs/patterns/walk/kinds (2): comparisons.ts:50, comparisons.ts:92
  - checker/resolution/calls (1): places.ts:179
  - checker/resolution/conformance (2): admits.ts:24, shortfalls.ts:120
  - checker/types/fitting (1): member-arguments.ts:53
  - checker/types/fitting/fit (2): index.ts:278, index.ts:381
  - checker/types/inference (4): binding.ts:160, fillings.ts:48, infer.ts:419, variables.ts:82
  - checker/types/traits (5): data-kind.ts:34, data-kind.ts:48, known-constraints.ts:291, struct-keys.ts:193, struct-keys.ts:230
  - checker/types/type (1): function-kinds.ts:187
  - checker/types/unions (3): common-type.ts:131, equality.ts:71, unions.ts:143
  - checker/types/written (3): key-types.ts:139, key-types.ts:163, key-types.ts:177
- **`isKeyWithin`** · `C/types/traits/struct-keys.ts:179` · 25 lines · **6** non-test refs in 3 folders, 0 test refs
  - `function isKeyWithin(checker: CheckerContext, key: Type, keys: Type): boolean`
  - checker/resolution/choosing (1): keyed-indexes.ts:55
  - checker/types/traits (4): struct-keys.ts:196, struct-keys.ts:225, struct-keys.ts:231, struct-keys.ts:248
  - checker/wiring/program (1): program-type-rules.ts:139
- **`keysOf(struct-keys)`** · `C/types/traits/struct-keys.ts:71` · 34 lines · **3** non-test refs in 3 folders, 0 test refs
  - `function keysOf(checker: CheckerContext, of: Type, without: readonly string[]): Type`
  - checker/constructs/loops (1): field-passes.ts:109
  - checker/types/traits (1): struct-keys.ts:224
  - checker/wiring/program (1): program-type-rules.ts:187
- **`TypeRules.keysOf`** · `C/types/type/type-rules.ts:45` · 6 lines · **10** non-test refs in 7 folders, 0 test refs · implemented at `C/wiring/program/program-type-rules.ts:183`
  - `(property) TypeRules.keysOf: (of: Type, without: readonly string[]) => Type`
  - checker/constructs/expressions/access (1): indexing.ts:39
  - checker/constructs/expressions/structs (3): struct-comprehensions.ts:260, struct-comprehensions.ts:260, structs.ts:184
  - checker/constructs/patterns/walk/kinds (2): struct-fields.ts:36, struct-fields.ts:100
  - checker/types/parts (1): computed-reduction.ts:26
  - checker/types/traits (1): struct-keys.ts:120
  - checker/types/written (1): key-types.ts:35
  - checker/wiring/program (1): program-type-rules.ts:139
- **`TypeRules.isKeyOf`** · `C/types/type/type-rules.ts:60` · 2 lines · **1** non-test refs in 1 folders, 0 test refs · implemented at `C/wiring/program/program-type-rules.ts:139`
  - `(property) TypeRules.isKeyOf: (key: Type, of: Type) => boolean`
  - checker/constructs/expressions/access (1): indexing.ts:50
- **`fieldTypeOf`** · `C/types/traits/struct-keys.ts:207` · 36 lines · **4** non-test refs in 3 folders, 0 test refs
  - `function fieldTypeOf(checker: CheckerContext, of: Type, key: Type): Type`
  - checker/constructs/loops (2): field-passes.ts:125, field-passes.ts:134
  - checker/types/traits (1): struct-keys.ts:212
  - checker/wiring/program (1): program-type-rules.ts:181

### 2.9 `==` operands and literal disjointness

- **`comparable`** · `C/types/unions/equality.ts:43` · 12 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function comparable(first: Type, second: Type): boolean`
  - checker/constructs/patterns/walk/kinds (1): references.ts:46
  - checker/types/unions (2): equality.ts:78, equality.ts:102
- **`comparableAsMembers`** · `C/types/unions/equality.ts:70` · 18 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function comparableAsMembers(context: SidesFitting, first: Type, second: Type): boolean`
  - checker/types/unions (1): equality.ts:102
- **`isLiteralLike`** · `C/types/unions/equality.ts:58` · 7 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function isLiteralLike(type: Type): boolean`
  - checker/types/unions (2): equality.ts:45, equality.ts:45
- **`fitEqualSides`** · `C/types/unions/equality.ts:97` · 23 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function fitEqualSides(context: SidesFitting, left: EqualitySide, right: EqualitySide): boolean`
  - checker/constructs/expressions/operators (1): decided-conditions.ts:61
  - checker/constructs/patterns/walk/kinds (2): comparisons.ts:49, comparisons.ts:91
- **`decidedEquality`** · `C/types/unions/equality.ts:122` · 26 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function decidedEquality(left: ComparedSide, right: ComparedSide, compare: boolean, memberUnionOf: MemberUnionOf): boolean | undefined`
  - checker/constructs/expressions/operators (1): decided-conditions.ts:71
  - checker/constructs/patterns/walk/kinds (2): comparisons.ts:51, comparisons.ts:93
- **`literalsOf`** · `C/types/unions/equality.ts:167` · 21 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function literalsOf(type: Type, memberUnionOf: MemberUnionOf): KnownLiterals | undefined`
  - checker/types/unions (1): equality.ts:162
- **`isKnown(equality)`** · `C/types/unions/equality.ts:145` · 4 lines · **3** non-test refs in 3 folders, 0 test refs · shallow
  - `function isKnown(type: Type): boolean`
  - checker/constructs/patterns/walk (1): selections.ts:86
  - checker/constructs/patterns/walk/kinds (1): comparisons.ts:41
  - checker/types/unions (1): equality.ts:138
- **`isKnown(type-parts)`** · `C/types/parts/type-parts.ts:136` · 4 lines · **7** non-test refs in 2 folders, 0 test refs · deep; same exported name
  - `function isKnown(type: Type): boolean`
  - checker/resolution/type-matches (4): reduction-requirements.ts:156, type-match-patterns.ts:228, type-match-patterns.ts:270, type-match-patterns.ts:270
  - checker/rules/lifetimes (3): dispatch.ts:52, dispatch.ts:94, dispatch.ts:135

### 2.10 Joins and widening (five joins: `commonType`, `rebuiltAgreement`, `joinedLower`, `QualifierOrder.join` in 2.2, `unionOf` in 2.11)

- **`commonType`** · `C/types/unions/common-type.ts:29` · 7 lines · **3** non-test refs in 3 folders, 1 test refs
  - `function commonType(types: readonly Type[], joining: Joining): Type | undefined`
  - checker/constructs/expressions/collections (1): joining-literals.ts:250
  - checker/rules (1): agreement.ts:111
  - checker/types/inference (1): fillings.ts:80
- **`presentJoin`** · `C/types/unions/common-type.ts:103` · 8 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function presentJoin(types: readonly Type[], joining: Joining): Type | undefined`
  - checker/types/unions (2): common-type.ts:33, common-type.ts:121
- **`firstHolder`** · `C/types/unions/common-type.ts:108` · 3 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function firstHolder(types: readonly Type[], joining: Joining): Type | undefined`
  - checker/types/unions (2): common-type.ts:105, common-type.ts:105
- **`optionalJoin`** · `C/types/unions/common-type.ts:116` · 12 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function optionalJoin(types: readonly Type[], joining: Joining): Type | undefined`
  - checker/types/unions (1): common-type.ts:33
- **`orWidened`** · `C/types/unions/common-type.ts:40` · 17 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function orWidened(candidate: Type, types: readonly Type[], joining: Joining, widen: (type: Type, joining: Joining) => Type): Type | undefined`
  - checker/rules (1): agreement.ts:94
- **`joinWidened`** · `C/types/unions/common-type.ts:73` · 13 lines · **4** non-test refs in 2 folders, 0 test refs
  - `function joinWidened(type: Type, joining: Joining): Type`
  - checker/rules (2): agreement.ts:150, agreement.ts:170
  - checker/types/unions (2): common-type.ts:50, common-type.ts:104
- **`withinOptional`** · `C/types/unions/common-type.ts:86` · 16 lines · **2** non-test refs in 2 folders, 0 test refs
  - `function withinOptional(type: Type, change: (present: Type) => Type, joining: Joining): Type`
  - checker/rules (1): agreement.ts:159
  - checker/types/unions (1): common-type.ts:74
- **`optionalOver`** · `C/types/unions/common-type.ts:63` · 5 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function optionalOver(type: Type, joining: Joining): Type`
  - checker/rules (1): agreement.ts:127
  - checker/types/unions (2): common-type.ts:96, common-type.ts:122
- **`presentPart`** · `C/types/unions/common-type.ts:58` · 7 lines · **4** non-test refs in 2 folders, 0 test refs
  - `function presentPart(type: Type): Type | undefined`
  - checker/rules (2): agreement.ts:119, agreement.ts:127
  - checker/types/unions (2): common-type.ts:117, common-type.ts:120
- **`rebuiltAgreement`** (private) · `C/rules/agreement.ts:134` · 9 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function rebuiltAgreement(produced: readonly Produced[], checker: Joining): Type | undefined`
  - checker/rules (1): agreement.ts:126
- **`wholeWidened`** · `C/rules/agreement.ts:146` · 12 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function wholeWidened(decided: Type, produced: readonly Produced[], checker: Joining): Type`
  - checker/constructs/expressions/collections (1): comprehensions.ts:98
- **`insideWidened`** (private) · `C/rules/agreement.ts:158` · 15 lines · **3** non-test refs in 1 folders, 0 test refs
  - `function insideWidened(type: Type, checker: Joining): Type`
  - checker/rules (3): agreement.ts:136, agreement.ts:170, agreement.ts:253
- **`deeplyWidened`** (private) · `C/rules/agreement.ts:169` · 3 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function deeplyWidened(type: Type, checker: Joining): Type`
  - checker/rules (2): agreement.ts:147, agreement.ts:164
- **`joinedLower`** · `C/types/inference/fillings.ts:63` · 26 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function joinedLower(isMember: boolean, lower: readonly LowerBound[], upper: readonly Bound[], joining: Joining): Type | undefined`
  - checker/types/inference (1): binding.ts:120
- **`VariableBinding.join`** · `C/types/inference/binding.ts:107` · 19 lines · **0** non-test refs in 0 folders, 0 test refs · implemented at `C/types/inference/system.ts:326` · exposed as the settling view's `join` at system.ts:326; read at settle.ts:263, settle.ts:346, system-reading.ts:100 (through the view, which the census does not follow)
  - `(method) VariableBinding.join(variable: ParameterKey, lower: readonly LowerBound[], upper: readonly Bound[]): Type | undefined`
- **`widened`** · `C/types/unions/widening.ts:32` · 8 lines · **3** non-test refs in 3 folders, 0 test refs
  - `function widened(type: Type, rules: TypeRules): Type`
  - checker/constructs/statements (1): variables.ts:192
  - checker/rules (1): agreement.ts:184
  - checker/types/unions (1): common-type.ts:77
- **`plainFunctionsWidened`** · `C/types/unions/widening.ts:37` · 7 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function plainFunctionsWidened(type: Type, rules: TypeRules): Type`
  - checker/rules (1): agreement.ts:95
  - checker/types/unions (2): widening.ts:33, widening.ts:38

### 2.11 Union construction, merging and decomposition

- **`unionOf`** · `C/types/unions/unions.ts:46` · 8 lines · **20** non-test refs in 11 folders, 3 test refs
  - `function unionOf(members: readonly Type[], rules: TypeRules): Type`
  - checker/constructs/expressions/structs (1): struct-comprehensions.ts:260
  - checker/constructs/loops (1): field-passes.ts:133
  - checker/constructs/patterns/walk/kinds (1): alternatives.ts:64
  - checker/resolution/type-matches (3): type-match-patterns.ts:207, type-match-patterns.ts:230, type-matches.ts:309
  - checker/types/identity (1): recursive-types.ts:376
  - checker/types/inference (2): fillings.ts:72, infer.ts:422
  - checker/types/parts (1): type-parts.ts:188
  - checker/types/traits (7): known-constraints.ts:138, member-bounds.ts:37, struct-keys.ts:79, struct-keys.ts:87, struct-keys.ts:98, struct-keys.ts:123, struct-keys.ts:215
  - checker/types/unions (1): unions.ts:81
  - checker/types/written (1): resolve-type.ts:392
  - checker/wiring/body/facts (1): pass-joins.ts:39
- **`unionOfNormalized`** · `C/types/unions/unions.ts:61` · 8 lines · **8** non-test refs in 5 folders, 0 test refs
  - `function unionOfNormalized(members: readonly Type[]): Type`
  - checker/constructs/patterns/exhaustiveness (1): remaining.ts:34
  - checker/constructs/patterns/walk (1): members.ts:125
  - checker/types/inference (3): equal.ts:135, relate.ts:171, relate.ts:194
  - checker/types/parts (1): type-parts.ts:81
  - checker/types/unions (2): unions.ts:48, unions.ts:70
- **`normalizedMembers`** · `C/types/unions/union-members.ts:59` · 22 lines · **2** non-test refs in 2 folders, 0 test refs
  - `function normalizedMembers<Member>(members: readonly Member[], reading: MemberReading<Member>, rules: MemberRules): readonly Member[]`
  - checker/types/identity (1): recursive-terms.ts:347
  - checker/types/unions (1): unions.ts:48
- **`distinctMembers`** · `C/types/unions/union-members.ts:79` · 15 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function distinctMembers<Member>(members: readonly Member[], reading: MemberReading<Member>): readonly Member[]`
  - checker/types/unions (1): union-members.ts:68
- **`mergedLiterals`** (private) · `C/types/unions/union-members.ts:98` · 27 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function mergedLiterals<Member>(members: readonly Member[], reading: MemberReading<Member>): readonly Member[]`
  - checker/types/unions (1): union-members.ts:68
- **`baseOf`** · `C/types/unions/union-members.ts:37` · 10 lines · **30** non-test refs in 13 folders, 0 test refs
  - `function baseOf(type: Type): Type`
  - checker/constructs/patterns/walk (2): named-members.ts:50, selections.ts:170
  - checker/resolution/conformance (2): declared-witness.ts:130, trait-objects.ts:158
  - checker/resolution/conformance/met-instantiations (1): witness-bindings.ts:178
  - checker/resolution/type-matches (1): type-match-patterns.ts:110
  - checker/rules/boundary (2): json-forms.ts:200, json-forms.ts:341
  - checker/types/fitting/fit (1): index.ts:348
  - checker/types/inference (2): binding.ts:64, fillings.ts:48
  - checker/types/unions (6): equality.ts:45, equality.ts:45, union-members.ts:138, unions.ts:140, unions.ts:155, widening.ts:33
  - checker/types/written (2): pattern-types.ts:208, pattern-types.ts:304
  - compiler/lowering/functions/fits (1): index.ts:385
  - compiler/lowering/synthesized/boundary (1): encoder.ts:90
  - compiler/lowering/tables/type-table (2): index.ts:167, index.ts:222
  - compiler/lowering/values/members (7): holdings.ts:53, holdings.ts:63, holdings.ts:64, index.ts:123, index.ts:159, index.ts:215, tests.ts:52
- **`literalBase`** · `C/types/unions/union-members.ts:22` · 11 lines · **4** non-test refs in 1 folders, 0 test refs
  - `function literalBase(value: LiteralValue): LiteralBase`
  - checker/types/unions (4): union-members.ts:41, union-members.ts:111, unions.ts:144, unions.ts:144
- **`literalsBase`** · `C/types/unions/unions.ts:153` · 14 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function literalsBase(type: Type): Type | undefined`
  - checker/types/fitting/fit (1): index.ts:382
  - checker/types/unions (2): common-type.ts:77, common-type.ts:132
- **`literalOrBase`** · `C/types/unions/unions.ts:134` · 20 lines · **7** non-test refs in 4 folders, 0 test refs
  - `function literalOrBase(value: LiteralValue, expected: Type | undefined, fitting: Pick<Fitting, "memberUnionOf">): Type`
  - checker/constructs/expressions (3): expressions.ts:51, expressions.ts:54, expressions.ts:56
  - checker/constructs/expressions/operators (1): operators.ts:92
  - checker/constructs/expressions/structs (1): literal-types.ts:157
  - checker/types/inference (2): fillings.ts:77, infer.ts:422
- **`writtenLiteral`** · `C/types/unions/unions.ts:120` · 11 lines · **10** non-test refs in 10 folders, 0 test refs
  - `function writtenLiteral(node: Expression): LiteralType | undefined`
  - checker/constructs/expressions (1): call-arguments.ts:73
  - checker/constructs/expressions/access (1): indexing.ts:58
  - checker/constructs/expressions/collections (1): joining-literals.ts:147
  - checker/constructs/expressions/operators (1): operators.ts:89
  - checker/constructs/expressions/structs (1): literal-types.ts:153
  - checker/constructs/expressions/structs/literal-fields (1): items.ts:177
  - checker/constructs/patterns/walk (1): members.ts:314
  - checker/rules (1): placeholders.ts:47
  - checker/types/unions (1): equality.ts:160
  - checker/types/written (1): resolve-type.ts:113
- **`hasMember`** · `C/types/unions/unions.ts:74` · 5 lines · **9** non-test refs in 6 folders, 0 test refs
  - `function hasMember(type: Type, member: Type): boolean`
  - checker/constructs/patterns/walk (1): members.ts:118
  - checker/types/fitting (1): member-arguments.ts:26
  - checker/types/fitting/fit (2): index.ts:284, index.ts:383
  - checker/types/traits (1): member-bounds.ts:35
  - checker/types/written (1): pattern-types.ts:203
  - compiler/lowering/values/members (3): holdings.ts:60, holdings.ts:63, tests.ts:41
- **`hasOneValue`** · `C/types/unions/unions.ts:112` · 4 lines · **10** non-test refs in 6 folders, 0 test refs
  - `function hasOneValue(member: Type): boolean`
  - checker/constructs/patterns/exhaustiveness (2): shapes.ts:100, shapes.ts:132
  - checker/constructs/patterns/walk (2): members.ts:103, members.ts:106
  - compiler/lowering/synthesized (1): trait-objects.ts:209
  - compiler/lowering/tables (1): constants.ts:62
  - compiler/lowering/tables/type-table (1): layouts.ts:199
  - compiler/lowering/values/members (3): holdings.ts:150, index.ts:102, index.ts:196
- **`membersOf`** · `C/types/type/index.ts:346` · 4 lines · **59** non-test refs in 25 folders, 2 test refs
  - `function membersOf(type: Type): readonly Type[]`
  - checker/constructs/expressions/access (2): names.ts:82, names.ts:195
  - checker/constructs/expressions/structs (1): variants.ts:126
  - checker/constructs/loops (1): field-passes.ts:113
  - checker/constructs/patterns/exhaustiveness (1): shapes.ts:74
  - checker/constructs/patterns/walk (2): members.ts:119, members.ts:125
  - checker/lookup (2): key-denotations.ts:184, key-denotations.ts:205
  - checker/lookup/denotations (1): index.ts:250
  - checker/resolution/choosing (2): keyed-indexes.ts:60, keyed-indexes.ts:137
  - checker/resolution/type-matches (1): type-match-patterns.ts:209
  - checker/rules/lifetimes (4): dispatch.ts:51, dispatch.ts:73, dispatch.ts:146, dispatch.ts:154
  - checker/rules/lifetimes/analysis (1): calls.ts:306
  - checker/types/fitting (2): expected.ts:164, member-arguments.ts:31
  - checker/types/fitting/fit (2): index.ts:284, index.ts:345
  - checker/types/inference (5): equal.ts:125, fillings.ts:49, infer.ts:418, infer.ts:420, system-reading.ts:373
  - checker/types/properties (1): qualifiers.ts:46
  - checker/types/traits (9): constraint-implication.ts:97, data-kind.ts:94, known-constraints.ts:127, known-constraints.ts:290, member-bounds.ts:34, struct-keys.ts:114, struct-keys.ts:180, struct-keys.ts:181, struct-keys.ts:295
  - checker/types/type (2): function-kinds.ts:190, index.ts:263
  - checker/types/unions (10): equality.ts:76, equality.ts:77, equality.ts:174, unions.ts:68, unions.ts:69, unions.ts:70, unions.ts:76, unions.ts:108, unions.ts:141, unions.ts:154
  - checker/types/written (2): key-types.ts:110, key-types.ts:113
  - checker/wiring/body (1): constraint-scope.ts:237
  - checker/wiring/body/facts (2): instantiation.ts:156, instantiation.ts:261
  - compiler/lowering/functions/fits (2): index.ts:384, parts.ts:96
  - editor/language-service/completion (1): expected.ts:97
  - editor/language-service/completion/places (1): literal-field.ts:182
  - editor/language-service/completion/places/patterns (1): pattern.ts:84
- **`optionalOf`** · `C/types/unions/unions.ts:80` · 4 lines · **4** non-test refs in 3 folders, 6 test refs
  - `function optionalOf(type: Type, rules: TypeRules): Type`
  - checker/constructs/expressions/access (2): optionals.ts:91, optionals.ts:122
  - checker/types/unions (1): common-type.ts:65
  - checker/types/written (1): resolve-type.ts:100
- **`optionalInner`** · `C/types/unions/unions.ts:87` · 8 lines · **10** non-test refs in 7 folders, 2 test refs
  - `function optionalInner(type: Type): Type | undefined`
  - checker/constructs/expressions/access (1): member-access.ts:338
  - checker/constructs/patterns/walk/kinds (1): comparisons.ts:116
  - checker/rules/boundary (1): json-forms.ts:298
  - checker/types/fitting (1): expected.ts:78
  - checker/types/unions (4): common-type.ts:59, common-type.ts:91, inside-optional.ts:27, unions.ts:104
  - checker/types/written (1): named-types.ts:98
  - compiler/lowering/tables (1): extern-keys.ts:119
- **`presentType`** · `C/types/unions/unions.ts:100` · 17 lines · **6** non-test refs in 4 folders, 0 test refs
  - `function presentType(type: Type, rules: TypeRules): Type | undefined`
  - checker/constructs/expressions/access (3): optionals.ts:89, optionals.ts:103, optionals.ts:124
  - checker/desugaring (1): deferred-calls.ts:169
  - checker/types/unions (1): common-type.ts:65
  - editor/language-service/signatures (1): signature-help.ts:63

### 2.12 Difference by member key

- **`withoutMembers`** (private) · `C/types/unions/unions.ts:67` · 6 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function withoutMembers(type: Type, removed: Type): Type`
  - checker/types/unions (1): unions.ts:89
- **`remainingType`** · `C/constructs/patterns/exhaustiveness/remaining.ts:18` · 19 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function remainingType(checker: ShapeChecker, subject: Type, cases: readonly CaseShape[]): Type`
  - checker/constructs/expressions/control (1): match.ts:40
- **`leftOf`** · `C/constructs/patterns/walk/members.ts:116` · 16 lines · **2** non-test refs in 2 folders, 0 test refs
  - `function leftOf(part: ValuePart, selected: readonly Type[]): Type`
  - checker/constructs/patterns/walk (1): members.ts:93
  - checker/constructs/patterns/walk/kinds (1): alternatives.ts:38

## 3. Properties

These are the queries `properties-deep.md` §6 lists:

- sendability, asked six ways (§3.1);
- disposability, four answers (§3.2);
- data kind, five queries (§3.3);
- the seven held-value walkers (§3.4).

The `Disposable` conformance answer is the ordinary witness search (`resolution/conformance/`), not a function of its own, so it is not counted here.

**How lowering reads these.**

- Lowering reads relevance only through `Checker.reachesDisposable`, at 3 sites in `lowering/tables/type-table/`.
- It reads disposal through `Checker.disposalOf`, at `layouts.ts:223`.
- The Definition recomputes the property itself, in `definition/tables/types.ts` `reachesDisposable` (walker 7).

### Summary table

| unit | defined | impl lines | non-test refs | folders | test refs |
|---|---|---|---|---|---|
| `isSendable` | `C/types/traits/sendability.ts:43` | 4 | 2 | 2 | 0 |
| `isInert` | `C/types/traits/sendability.ts:48` | 4 | 1 | 1 | 0 |
| `isCapturableBy` | `C/types/traits/sendability.ts:53` | 4 | 3 | 2 | 0 |
| `capturedSend` | `C/types/traits/sendability.ts:58` | 7 | 1 | 1 | 0 |
| `ownSendability(private)` | `C/types/traits/sendability.ts:101` | 20 | 2 | 1 | 0 |
| `relevanceOf` | `C/types/traits/sendability.ts:81` | 7 | 1 | 1 | 0 |
| `ownRelevance` | `C/types/traits/sendability.ts:89` | 7 | 3 | 2 | 0 |
| `lessRelevant` | `C/types/traits/sendability.ts:71` | 4 | 3 | 2 | 0 |
| `moreRelevant` | `C/types/traits/sendability.ts:76` | 4 | 2 | 2 | 0 |
| `Checker.reachesDisposable` | `C/check.ts:223` | 5 | 4 | 2 | 0 |
| `isDisposable` | `C/types/traits/disposable.ts:20` | 34 | 3 | 2 | 0 |
| `disposalOf` | `C/rules/disposal/disposal.ts:54` | 15 | 1 | 1 | 0 |
| `Checker.disposalOf` | `C/check.ts:156` | 2 | 7 | 6 | 0 |
| `disposeKindsOf` | `C/rules/disposal/disposal.ts:74` | 19 | 1 | 1 | 0 |
| `Checker.disposeKindsOf` | `C/check.ts:158` | 2 | 3 | 2 | 0 |
| `isDisposeFunction` | `C/rules/disposal/disposal.ts:92` | 13 | 3 | 3 | 0 |
| `CheckerContext.valueKindsOf` | `C/contexts/context.ts:217` | 5 | 17 | 8 | 0 |
| `CheckerContext.boundKindsOf` | `C/contexts/context.ts:222` | 5 | 1 | 1 | 0 |
| `boundKindsOf` | `C/types/traits/data-kind.ts:33` | 13 | 1 | 1 | 0 |
| `mayBeOfKind` | `C/types/traits/data-kind.ts:47` | 13 | 1 | 1 | 0 |
| `lackedKind` | `C/types/traits/data-kind.ts:85` | 22 | 1 | 1 | 0 |
| `marksAllowedBy` | `C/types/traits/constraint-implication.ts:77` | 19 | 4 | 1 | 0 |
| `withKindBound` | `C/types/traits/data-kind.ts:57` | 14 | 1 | 1 | 0 |
| `isSimpleKindBound` | `C/types/traits/data-kind.ts:72` | 9 | 1 | 1 | 0 |
| `declaredKindsOf` | `C/types/properties/value-kinds.ts:58` | 16 | 1 | 1 | 0 |
| `heldKindsOf` | `C/types/properties/value-kinds.ts:112` | 18 | 1 | 1 | 0 |
| `composedKindsOf` | `C/types/properties/value-kinds.ts:141` | 29 | 2 | 2 | 0 |
| `walkedKindsOf` | `C/types/properties/value-kinds.ts:198` | 11 | 1 | 1 | 0 |
| `partsDecidedBy` | `C/types/properties/value-kinds.ts:78` | 11 | 1 | 1 | 0 |
| `heldPartsOf` | `C/types/properties/held.ts:62` | 55 | 5 | 2 | 1 |
| `walkHeld(private)` | `C/types/properties/held.ts:49` | 11 | 2 | 1 | 0 |
| `heldType` | `C/types/properties/held.ts:22` | 13 | 2 | 2 | 0 |
| `heldTypes` | `C/types/properties/held.ts:36` | 9 | 4 | 2 | 1 |
| `writtenPartsOf(private)` | `C/types/properties/value-kinds.ts:255` | 37 | 4 | 1 | 0 |
| `writtenTypesOf(private)` | `C/types/properties/value-kinds.ts:215` | 32 | 3 | 1 | 0 |
| `opaquelyNamed` | `C/rules/parametricity/opaque-types.ts:28` | 30 | 5 | 1 | 0 |
| `layoutParts(private)` | `C/rules/parametricity/opaque-types.ts:89` | 19 | 1 | 1 | 0 |
| `holdsItself` | `C/types/properties/finiteness.ts:45` | 4 | 1 | 1 | 0 |
| `selfHoldingField` | `C/types/properties/finiteness.ts:50` | 8 | 3 | 2 | 0 |
| `fieldReaderOf` | `C/types/properties/finiteness.ts:34` | 10 | 3 | 2 | 0 |
| `handleReachOf` | `C/rules/lifetimes/type-reach.ts:51` | 26 | 2 | 1 | 0 |
| `topHandlesOf(private)` | `C/rules/lifetimes/type-reach.ts:177` | 34 | 2 | 1 | 0 |
| `innerOf(private)` | `C/rules/lifetimes/type-reach.ts:78` | 28 | 1 | 1 | 0 |
| `jsonPartsOf(private)` | `C/rules/boundary/json-forms.ts:357` | 36 | 1 | 1 | 0 |
| `reachesDisposable(private)` | `src/definition/tables/types.ts:181` | 22 | 3 | 1 | 0 |
| `TypeCycle` | `C/types/properties/type-cycle.ts:11` | 25 | 5 | 2 | 0 |

### Callers, unit by unit

### 3.1 Sendability and relevance (one level, asked six ways)

- **`isSendable`** · `C/types/traits/sendability.ts:43` · 4 lines · **2** non-test refs in 2 folders, 0 test refs
  - `function isSendable(checker: CheckerContext, type: Type): boolean`
  - checker/resolution/conformance (1): derived-traits.ts:47
  - checker/rules/boundary (1): host-boundary.ts:45
- **`isInert`** · `C/types/traits/sendability.ts:48` · 4 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function isInert(checker: CheckerContext, type: Type): boolean`
  - checker/resolution/conformance (1): derived-traits.ts:52
- **`isCapturableBy`** · `C/types/traits/sendability.ts:53` · 4 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function isCapturableBy(checker: CheckerContext, type: Type, send: Type): boolean`
  - checker/resolution/calls (1): captured-sends.ts:39
  - checker/types/traits (2): sendability.ts:44, sendability.ts:49
- **`capturedSend`** · `C/types/traits/sendability.ts:58` · 7 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function capturedSend(checker: CheckerContext, types: readonly Type[]): Type`
  - checker/constructs/closures (1): nested-types.ts:128
- **`ownSendability`** (private) · `C/types/traits/sendability.ts:101` · 20 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function ownSendability(checker: CheckerContext, part: Type): Type`
  - checker/types/traits (2): sendability.ts:60, sendability.ts:97
- **`relevanceOf`** · `C/types/traits/sendability.ts:81` · 7 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function relevanceOf(checker: CheckerContext, type: Type): Relevance`
  - checker/rules/lifetimes (1): facts.ts:23
- **`ownRelevance`** · `C/types/traits/sendability.ts:89` · 7 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function ownRelevance(checker: CheckerContext, part: Type): Relevance`
  - checker/rules/lifetimes (2): type-reach.ts:187, type-reach.ts:190
  - checker/types/traits (1): sendability.ts:83
- **`lessRelevant`** · `C/types/traits/sendability.ts:71` · 4 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function lessRelevant(first: Relevance, second: Relevance): boolean`
  - checker/rules/lifetimes (2): escaping.ts:44, escaping.ts:61
  - checker/rules/lifetimes/analysis (1): cycles.ts:63
- **`moreRelevant`** · `C/types/traits/sendability.ts:76` · 4 lines · **2** non-test refs in 2 folders, 0 test refs
  - `function moreRelevant(first: Relevance, second: Relevance): Relevance`
  - checker/rules/lifetimes/analysis (1): body.ts:422
  - checker/types/traits (1): sendability.ts:83
- **`Checker.reachesDisposable`** · `C/check.ts:223` · 5 lines · **4** non-test refs in 2 folders, 0 test refs · lifetimes' `relevanceOf !== 'no'` (lifetimes.ts:155), what lowering reads
  - `(property) Checker.reachesDisposable: (type: Type) => boolean`
  - checker/wiring/program (1): program-checker.ts:235
  - compiler/lowering/tables/type-table (3): index.ts:207, layouts.ts:98, layouts.ts:216

### 3.2 Disposability (four answers)

- **`isDisposable`** · `C/types/traits/disposable.ts:20` · 34 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function isDisposable(checker: CheckerContext, type: Type): boolean`
  - checker/rules/disposal (1): must-use.ts:96
  - checker/types/traits (2): sendability.ts:93, sendability.ts:102
- **`disposalOf`** · `C/rules/disposal/disposal.ts:54` · 15 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function disposalOf(checker: CheckerContext, type: NominalType, found: DisposeCandidates | undefined): Disposal`
  - checker/wiring/program (1): program-disposals.ts:33
- **`Checker.disposalOf`** · `C/check.ts:156` · 2 lines · **7** non-test refs in 6 folders, 0 test refs · implemented at `C/wiring/program/program-checker.ts:155`
  - `(property) Checker.disposalOf: (type: NominalType) => Disposal`
  - checker/rules/boundary (1): json-forms.ts:249
  - checker/rules/disposal (1): disposal.ts:205
  - checker/surface (1): reach.ts:170
  - checker/types/traits (1): disposable.ts:23
  - checker/wiring/program (2): program-checker.ts:189, program-disposals.ts:48
  - compiler/lowering/tables/type-table (1): layouts.ts:223
- **`disposeKindsOf`** · `C/rules/disposal/disposal.ts:74` · 19 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function disposeKindsOf(checker: CheckerContext, type: NominalType, found: DisposeCandidates | undefined): readonly Type[]`
  - checker/wiring/program (1): program-disposals.ts:39
- **`Checker.disposeKindsOf`** · `C/check.ts:158` · 2 lines · **3** non-test refs in 2 folders, 0 test refs · implemented at `C/wiring/program/program-checker.ts:156`
  - `(property) Checker.disposeKindsOf: (type: NominalType) => readonly Type[]`
  - checker/types/properties (1): value-kinds.ts:339
  - checker/wiring/program (2): program-checker.ts:189, program-disposals.ts:48
- **`isDisposeFunction`** · `C/rules/disposal/disposal.ts:92` · 13 lines · **3** non-test refs in 3 folders, 0 test refs
  - `function isDisposeFunction(checker: CheckerContext, declaration: FunctionDeclaration): boolean`
  - checker/constructs/declarations (1): declarations.ts:273
  - checker/rules/disposal (1): disposal.ts:162
  - checker/rules/lifetimes (1): declared.ts:150

### 3.3 Data kinds

- **`CheckerContext.valueKindsOf`** · `C/contexts/context.ts:217` · 5 lines · **17** non-test refs in 8 folders, 0 test refs · implemented at `C/wiring/program/program-checker.ts:160`, `C/wiring/program/program-kinds.ts:61`
  - `(property) CheckerContext.valueKindsOf: (type: Type) => readonly Type[]`
  - checker/constructs/closures (1): nested-types.ts:58
  - checker/resolution/applying (2): call-kinds.ts:130, call-kinds.ts:159
  - checker/resolution/conformance (1): declared-witness.ts:175
  - checker/rules/kinds (6): data-kinds.ts:144, data-kinds.ts:212, data-kinds.ts:264, data-kinds.ts:294, signature-kinds.ts:98, signature-kinds.ts:123
  - checker/types/properties (2): value-kinds.ts:149, value-kinds.ts:173
  - checker/types/traits (3): data-kind.ts:36, data-kind.ts:50, data-kind.ts:95
  - checker/types/type (1): function-kinds.ts:79
  - checker/wiring/program (1): program-checker.ts:190
- **`CheckerContext.boundKindsOf`** · `C/contexts/context.ts:222` · 5 lines · **1** non-test refs in 1 folders, 0 test refs · implemented at `C/wiring/program/program-checker.ts:161`
  - `(property) CheckerContext.boundKindsOf: (type: Type) => readonly Type[]`
  - checker/types/properties (1): value-kinds.ts:327
- **`boundKindsOf`** · `C/types/traits/data-kind.ts:33` · 13 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function boundKindsOf(checker: CheckerContext, type: Type): readonly Type[]`
  - checker/wiring/program (1): program-checker.ts:161
- **`mayBeOfKind`** · `C/types/traits/data-kind.ts:47` · 13 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function mayBeOfKind(checker: CheckerContext, type: Type): boolean`
  - checker/rules/kinds (1): data-kinds.ts:142
- **`lackedKind`** · `C/types/traits/data-kind.ts:85` · 22 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function lackedKind(checker: CheckerContext, type: Type, constraint: Constraint): string | undefined`
  - checker/resolution/conformance (1): derived-traits.ts:72
- **`marksAllowedBy`** · `C/types/traits/constraint-implication.ts:77` · 19 lines · **4** non-test refs in 1 folders, 0 test refs · see 2.7
  - `function marksAllowedBy(checker: CheckerContext, given: readonly Constraint[]): readonly Type[] | undefined`
  - checker/types/traits (4): constraint-implication.ts:44, data-kind.ts:38, data-kind.ts:52, data-kind.ts:97
- **`withKindBound`** · `C/types/traits/data-kind.ts:57` · 14 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function withKindBound(checker: CheckerContext, bounds: readonly Constraint[]): readonly Constraint[]`
  - checker/constructs/declarations (1): type-parameters.ts:238
- **`isSimpleKindBound`** · `C/types/traits/data-kind.ts:72` · 9 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function isSimpleKindBound(checker: CheckerContext, constraint: Constraint): boolean`
  - checker/lookup (1): lookup.ts:58
- **`declaredKindsOf`** · `C/types/properties/value-kinds.ts:58` · 16 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function declaredKindsOf(checker: CheckerContext, entity: NominalEntity): DeclaredKinds`
  - checker/wiring/program (1): program-kinds.ts:36
- **`heldKindsOf`** · `C/types/properties/value-kinds.ts:112` · 18 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function heldKindsOf(checker: CheckerContext, type: Type, kept: KeptKinds): readonly Type[]`
  - checker/wiring/program (1): program-kinds.ts:61
- **`composedKindsOf`** · `C/types/properties/value-kinds.ts:141` · 29 lines · **2** non-test refs in 2 folders, 0 test refs
  - `function composedKindsOf(checker: CheckerContext, type: Type, kept: KeptKinds): readonly Type[]`
  - checker/types/properties (1): value-kinds.ts:120
  - checker/wiring/program (1): program-kinds.ts:50
- **`walkedKindsOf`** · `C/types/properties/value-kinds.ts:198` · 11 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function walkedKindsOf(checker: CheckerContext, type: Type): readonly Type[]`
  - checker/wiring/program (1): program-kinds.ts:44
- **`partsDecidedBy`** · `C/types/properties/value-kinds.ts:78` · 11 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function partsDecidedBy(checker: CheckerContext, type: Type, parameters: readonly TypeParameter[]): readonly Type[]`
  - checker/rules/kinds (1): data-kinds.ts:150

### 3.4 The seven held-value walkers and their guard

- **`heldPartsOf`** · `C/types/properties/held.ts:62` · 55 lines · **5** non-test refs in 2 folders, 1 test refs · walker 1
  - `function heldPartsOf(checker: Pick<CheckerContext, "fieldsOf" | "variantsOf" | "sharedValueOf" | "externHeldOf" | "typeRules">, type: Type): readonly Type[]`
  - checker/rules/lifetimes (2): type-reach.ts:92, type-reach.ts:202
  - checker/types/properties (3): held.ts:53, held.ts:71, value-kinds.ts:263
- **`walkHeld`** (private) · `C/types/properties/held.ts:49` · 11 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function walkHeld(checker: HeldReader, type: Type, visit: (part: Type) => boolean): boolean`
  - checker/types/properties (2): held.ts:28, held.ts:38
- **`heldType`** · `C/types/properties/held.ts:22` · 13 lines · **2** non-test refs in 2 folders, 0 test refs
  - `function heldType(checker: HeldReader, type: Type, picks: (type: Type) => boolean): Type | undefined`
  - checker/rules/disposal (1): must-use.ts:93
  - checker/types/traits (1): sendability.ts:54
- **`heldTypes`** · `C/types/properties/held.ts:36` · 9 lines · **4** non-test refs in 2 folders, 1 test refs
  - `function heldTypes(checker: HeldReader, type: Type): readonly Type[]`
  - checker/surface (2): reach.ts:105, reach.ts:147
  - checker/types/traits (2): sendability.ts:60, sendability.ts:82
- **`writtenPartsOf`** (private) · `C/types/properties/value-kinds.ts:255` · 37 lines · **4** non-test refs in 1 folders, 0 test refs · walker 2
  - `function writtenPartsOf(checker: CheckerContext, type: Type): readonly Type[]`
  - checker/types/properties (4): value-kinds.ts:149, value-kinds.ts:224, value-kinds.ts:235, value-kinds.ts:257
- **`writtenTypesOf`** (private) · `C/types/properties/value-kinds.ts:215` · 32 lines · **3** non-test refs in 1 folders, 0 test refs
  - `function writtenTypesOf(checker: CheckerContext, type: Type): readonly Type[]`
  - checker/types/properties (3): value-kinds.ts:64, value-kinds.ts:83, value-kinds.ts:200
- **`opaquelyNamed`** · `C/rules/parametricity/opaque-types.ts:28` · 30 lines · **5** non-test refs in 1 folders, 0 test refs · walker 3
  - `function opaquelyNamed(checker: TypeReader, type: Type, parameter: TypeParameter, laidOut?: ReadonlySet<string>): boolean`
  - checker/rules/parametricity (5): opaque-parameters.ts:139, opaque-parameters.ts:146, opaque-parameters.ts:182, opaque-types.ts:37, opaque-types.ts:84
- **`layoutParts`** (private) · `C/rules/parametricity/opaque-types.ts:89` · 19 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function layoutParts(checker: TypeReader, type: NominalType): readonly Type[]`
  - checker/rules/parametricity (1): opaque-types.ts:83
- **`holdsItself`** · `C/types/properties/finiteness.ts:45` · 4 lines · **1** non-test refs in 1 folders, 0 test refs · walker 4 (its walk is the private `holds`)
  - `function holdsItself(reader: StructFieldReader, type: Type, target: SelfHolding): boolean`
  - checker/constructs/declarations/layout (1): struct-rules.ts:54
- **`selfHoldingField`** · `C/types/properties/finiteness.ts:50` · 8 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function selfHoldingField(reader: StructFieldReader, fields: readonly FieldMember[], target: SelfHolding): FieldMember | undefined`
  - checker/constructs/declarations/layout (2): struct-rules.ts:30, struct-rules.ts:49
  - checker/resolution/type-matches (1): type-matches.ts:207
- **`fieldReaderOf`** · `C/types/properties/finiteness.ts:34` · 10 lines · **3** non-test refs in 2 folders, 0 test refs
  - `function fieldReaderOf(checker: {`
  - checker/constructs/declarations/layout (2): struct-rules.ts:30, struct-rules.ts:44
  - checker/resolution/type-matches (1): type-matches.ts:207
- **`handleReachOf`** · `C/rules/lifetimes/type-reach.ts:51` · 26 lines · **2** non-test refs in 1 folders, 0 test refs · walker 5
  - `function handleReachOf(checker: CheckerContext, type: Type, unknown?: Unknown): HandleReach`
  - checker/rules/lifetimes (2): facts.ts:27, facts.ts:32
- **`topHandlesOf`** (private) · `C/rules/lifetimes/type-reach.ts:177` · 34 lines · **2** non-test refs in 1 folders, 0 test refs
  - `function topHandlesOf(checker: CheckerContext, type: Type, unknown: Unknown): TopHandles`
  - checker/rules/lifetimes (2): type-reach.ts:56, type-reach.ts:92
- **`innerOf`** (private) · `C/rules/lifetimes/type-reach.ts:78` · 28 lines · **1** non-test refs in 1 folders, 0 test refs
  - `function innerOf(checker: CheckerContext, handles: readonly NominalType[], unknown: Unknown): "any" | {`
  - checker/rules/lifetimes (1): type-reach.ts:60
- **`jsonPartsOf`** (private) · `C/rules/boundary/json-forms.ts:357` · 36 lines · **1** non-test refs in 1 folders, 0 test refs · walker 6 (`partsOf` in json-forms.ts)
  - `function partsOf(form: DerivedForm): readonly Part[]`
  - checker/rules/boundary (1): json-forms.ts:160
- **`reachesDisposable`** (private) · `src/definition/tables/types.ts:181` · 22 lines · **3** non-test refs in 1 folders, 0 test refs · walker 7, over Definition types
  - `function reachesDisposable(types: readonly TypeDefinition[], reference: TypeReference): boolean`
  - definition/tables (3): types.ts:188, types.ts:192, types.ts:210
- **`TypeCycle`** · `C/types/properties/type-cycle.ts:11` · 25 lines · **5** non-test refs in 2 folders, 0 test refs
  - `class TypeCycle`
  - checker/rules/boundary (3): json-forms.ts:112, json-forms.ts:121, json-forms.ts:121
  - checker/types/properties (2): held.ts:50, value-kinds.ts:217

## 4. Kind switches over `Type['kind']`

**Tables.** No `Handlers` table and no `satisfies Record<Type['kind'], …>` table exists over `Type`.

- The only `Handlers` tables in the checker are over syntax:
  - `TypeNode` in `written/resolve-type.ts:97`;
  - `CoreExpression` in `constructs/expressions/expressions.ts:48` and `wiring/body/scope-protocol.ts:76`;
  - `Place` in `editor/language-service/completion/expected.ts:121`.
- Every dispatch over a `Type` is a `switch`.

**Columns.**

- *operand kinds* is how many `Type` kinds the operand's static type has: 16 is all of `Type`, 14 is `Type` less union and recursive, and 5 is `ComputedType`.
- *labels* is the number of `case` labels.
- *default* is what the `default` clause does. `never` means the switch fails to compile when a kind is added.

**The 32 switches, in 24 files.**

- 11 are compile-checked, in 11 files:
  - `typeChildren`, `structureKeyOf`, `partsMapped`, `reducedComputed`, `typeText`;
  - `heldPartsOf`, finiteness `holds`, `isDisposable`, json `#form`;
  - lowering's `ownKeyType` and `reference`.
- 21 fall to a `default` that answers for every kind not listed. Adding a kind compiles there unchanged.
- 12 switches have 8 or more labels.

| site | function | operand kinds | labels | default | kinds handled |
|---|---|---|---|---|---|
| `C/constructs/patterns/exhaustiveness/shapes.ts:94` | `ownConstructors` | 16 | 3 | `return undefined;` | tuple, union, literal |
| `C/resolution/type-matches/type-match-patterns.ts:165` | `matchParts` | 16 | 5 | `return sameOrFails(pattern, type);` | nominal, anonymous, function, tuple, any |
| `C/rules/boundary/json-forms.ts:186` | `#form` | 16 | 16 | `never` (compile-checked) | all |
| `C/rules/expansion/type-matches.ts:192` | `partsOf` | 16 | 4 | `return typeChildren(argument).flatMap((child) => partsOf(chi` | parameter, field, associated, keys |
| `C/rules/parametricity/opaque-types.ts:38` | `opaquelyNamed` | 16 | 5 | `return false;` | parameter, tuple, function, anonymous, nominal |
| `C/types/identity/type-keys.ts:211` | `structureKeyOf` | 16 | 16 | `never` (compile-checked) | all |
| `C/types/identity/type-keys.ts:368` | `spelledKindKey` | 16 | 6 | `return structureKeyOf(type, numberedIdentities, key);` | recursive, error, anonymous, any, union, mapped |
| `C/types/inference/equal.ts:87` | `equalParts` | 16 | 5 | `return sameType(declared, given) \|\| declared.kind === 'err` | nominal, anonymous, tuple, function, any |
| `C/types/parts/computed-reduction.ts:20` | `reducedComputed` | 5 | 5 | `never` (compile-checked) | all |
| `C/types/parts/type-children.ts:139` | `withListedParts` | 16 | 8 | `return type;` | nominal, match, tuple, union, associated, keys, field, parameter |
| `C/types/parts/type-children.ts:215` | `boundParameters` | 16 | 2 | `return [];` | any, mapped |
| `C/types/parts/type-children.ts:31` | `typeChildren` | 16 | 16 | `never` (compile-checked) | all |
| `C/types/parts/type-children.ts:93` | `withPartsTaken` | 16 | 5 | `return withListedParts(type, child);` | anonymous, function, any, mapped, recursive |
| `C/types/parts/type-parts.ts:185` | `rebuilt` | 16 | 2 | `return isComputed(type) ? reducedComputed(type, map, rules) ` | union, recursive |
| `C/types/parts/type-parts.ts:234` | `partsMapped` | 14 | 14 | `never` (compile-checked) | all |
| `C/types/parts/type-parts.ts:78` | `unaliased` | 16 | 2 | `return mapParts(bare, unaliased);` | union, recursive |
| `C/types/properties/finiteness.ts:65` | `holds` | 16 | 16 | `never` (compile-checked) | all |
| `C/types/properties/held.ts:69` | `heldPartsOf` | 16 | 16 | `never` (compile-checked) | all |
| `C/types/properties/value-kinds.ts:349` | `holdsNoKind` | 16 | 5 | `return false;` | primitive, literal, function, parameter, error |
| `C/types/traits/disposable.ts:21` | `isDisposable` | 16 | 16 | `never` (compile-checked) | all |
| `C/types/traits/known-constraints.ts:68` | `knownConstraints` | 16 | 4 | `return [];` | any, parameter, associated, field |
| `C/types/traits/known-constraints.ts:95` | `structConstraintsOn` | 16 | 4 | `return [];` | parameter, associated, field, mapped |
| `C/types/traits/sendability.ts:105` | `ownSendability` | 16 | 7 | `return sendableSend;` | function, parameter, associated, field, match, any, nominal |
| `C/types/type/mark-orders.ts:95` | `sameMark` | 16 | 3 | `return false;` | literal, parameter, associated |
| `C/types/type/type-text.ts:114` | `typeText` | 16 | 16 | `never` (compile-checked) | all |
| `C/types/variance/usage-walk.ts:42` | `walk` | 16 | 8 | `this.#each(typeChildren(type), 'invariant');` | parameter, nominal, any, function, recursive, anonymous, tuple, union |
| `C/types/written/key-types.ts:131` | `isKey` | 16 | 3 | `return checker.fitting.memberUnionOf(key) !== undefined;` | literal, keys, primitive |
| `C/types/written/named-types.ts:88` | `staticOwnerOf` | 16 | 5 | `return undefined;` | primitive, nominal, anonymous, recursive, union |
| `C/wiring/program/program-type-rules.ts:210` | `memberUnionOf` | 16 | 2 | `return undefined;` | associated, parameter |
| `src/compiler/lowering/tables/extern-keys.ts:130` | `structureKeyType` | 3 | 2 | `return { kind: 'function', persistence: persistenceOf(type.m` | tuple, anonymous |
| `src/compiler/lowering/tables/extern-keys.ts:150` | `ownKeyType` | 16 | 16 | `never` (compile-checked) | all |
| `src/compiler/lowering/tables/type-table/index.ts:142` | `reference` | 14 | 14 | `never` (compile-checked) | all |

**Ad-hoc kind tests.** There are 605 `x.kind === '…'` and `x.kind !== '…'` tests on `Type`-typed operands, in 181 non-test files.

By kind:

| kind | tests | kind | tests |
|---|---|---|---|
| `error` | 120 | `recursive` | 33 |
| `nominal` | 90 | `anonymous` | 31 |
| `union` | 79 | `tuple` | 21 |
| `literal` | 55 | `keys` | 13 |
| `parameter` | 50 | `associated` | 9 |
| `any` | 43 | `mapped` | 8 |
| `function` | 38 | `match` | 7 |
| | | `primitive` | 5 |
| | | `field` | 3 |

`Never` and `None` are primitives, tested through `isPrimitive`, which has 46 refs.

By area:

| area | tests | area | tests |
|---|---|---|---|
| `checker/constructs` | 102 | `checker/types/identity` | 24 |
| `src/compiler` (lowering) | 78 | `checker/types/unions` | 24 |
| `checker/resolution` | 69 | `checker/types/properties` | 18 |
| `checker/types/fitting` | 45 | `src/editor` | 15 |
| `checker/types/inference` | 44 | `checker/types/parts` | 15 |
| `checker/types/type` | 42 | `checker/surface` | 10 |
| `checker/rules` | 34 | `checker/wiring` | 9 |
| `checker/types/traits` | 33 | `checker/lookup` | 8 |
| `checker/types/written` | 32 | `checker/types/variance` | 3 |

The top files:

| file | tests |
|---|---|
| `fit/index.ts` | 20 |
| `traits/struct-keys.ts` | 17 |
| `properties/value-kinds.ts` | 16 |
| `inference/equal.ts` | 13 |
| `inference/relate.ts` | 13 |
| `lowering/functions/fits/parts.ts` | 13 |
| `resolution/type-matches/type-match-patterns.ts` | 12 |
| `traits/known-constraints.ts` | 12 |
| `written/pattern-types.ts` | 12 |
| `fit/parts.ts` | 10 |

## 5. Layering

**Phase level** (`.dependency-cruiser.mjs`, `layers`, lines 29–129):

- `compiler/checker` may import `foundation/text`, `foundation/diagnostics`, `compiler/syntax`, `compiler/program` and `compiler/binder`, plus `foundation/structures`, `foundation/language` (beneath every layer) and npm packages.
- `compiler/lowering`, `compiler/compile` and `editor/language-service` may import `compiler/checker`.
- Type-only imports count (lines 139, 413).

**Inside the checker** (`checkerLayers`, lines 131–158, enforced by `checker-<layer>-imports-above`, lines 305–310):

- The order, lowest first, is `diagnostics` < `types` < `types/inference` < `types/traits` < `resolution` < `resolution/calls` < `rules/flow` < `rules` < `constructs/patterns` < `constructs/loops` < `constructs/declarations` < `constructs/closures` < `constructs/expressions` < `constructs/statements` < `desugaring` < `lookup`. Each layer may import only the layers before it.
- **The `types` layer is `types/` less `types/inference/` and `types/traits/`** (`layerModules`, lines 210–216). So `type/`, `identity/`, `parts/`, `unions/`, `fitting/`, `variance/`, `written/` and `properties/` are one layer.
  - It may import `diagnostics` and the contracts.
  - It may not import `types/inference`, `types/traits`, `resolution/` or anything above.
  - `types/inference` may import `types`. `types/traits` may import `types` and `types/inference`.
- No rule orders the sub-folders inside the `types` layer. Only Biome `noImportCycles` keeps them acyclic.
  - That is why `type/mark-orders.ts` `sameMark` exists. Its TSDoc says: "What the type-level readers that can't reach identity compare marks by".
- `checker-folder-unlisted` (lines 311–319): a checker folder that is neither listed, wiring nor a contract may import nothing in the checker.

**Contracts and wiring** (lines 220–241, 320–346):

- **The contracts** are the root `*.ts` (`check.ts`), `contexts/` and `surface/`.
  - Any folder may import them.
  - They may import only `diagnostics` and `types` (`checker-contract-imports-above-model`).
- **The body contract** (`contexts/body-context.ts`, `contexts/scopes.ts`) may also import `types/inference`.
  - `diagnostics`, `types` and `types/inference` may not import it (`checker-model-imports-body-contract`).
- **`wiring/`** imports every layer, and no folder imports it (`checker-folder-imports-wiring`).
- **Seams across the boundary.** This is why the conformance-backed relations reach `types/` only as seams, built in `wiring/program/program-type-rules.ts`:
  - `meetsAny`, `absorbs` and `metInstantiation`, which live in `resolution/conformance/`;
  - `varianceOf`;
  - `memberUnionOf`.

  `types/unions/common-type.ts` takes `Joining = Pick<CheckerContext, 'fitOf' | 'typeRules' | 'fitting'>`, which is the contract `contexts/context.ts`.

**Surface** (`checkerSurface`, lines 160–208, enforced by `checker-internals-imported`, lines 386–394):

- Outside the checker only the surface modules may be imported. Of `types/` they are:
  - `type/`: `index`, `primitives`, `alias-uses`, `computed-types`, `function-types`, `function-kinds`, `field-order`, `type-rules`, `type-text`, `well-known`;
  - `identity/`: `identity`, `unfolding-pairs`, `recursive-types`, `folding`, `type-keys`;
  - `written/`: `named-types`, `pattern-types`;
  - `parts/`: `substitution`, `type-parts`;
  - `fitting/`: `fit/index`, `part-pairs`, `expected`;
  - `unions/`: `unions`, `union-members`.
- So `types/inference/`, `types/traits/`, `types/properties/`, `types/variance/`, `unions/common-type.ts`, `unions/equality.ts`, `unions/widening.ts`, `fitting/holds.ts`, `fitting/member-arguments.ts` and `fitting/fit/parts.ts` are checker-internal.

**`docs/arch/architecture.md`**:

- Lines 99–139 describe `types/` sub-feature by sub-feature:
  - "`inference/` above the model"; "`traits/` above inference".
  - `fitting/`: "the one order of types joining, settling, choosing and clashes read (holds.ts)".
  - `identity/`: "identity as key equality".
- Line 349 lists the surface, which matches `checkerSurface` exactly.
- Line 350 states the inner layers and the contracts rule.
- Lines 353–355 give the mechanisms: Biome `noExcessiveLinesPerFile` (400), `noImportCycles`, and dependency-cruiser.

## 6. Quality flags

Each flag gives a path and a note. "Known" marks one the reuse index or the deep docs already list.

1. `C/types/fitting/fit/index.ts`: the largest module (530 lines, 323 code).
   - It has 12 exports, 14 private conversion helpers and 20 ad-hoc kind tests.
   - It holds the `{exact, same}` literal 3× (`:182`, `:422`, `:493`; known).
   - It also holds a private `Matching` interface, while `inference/matching.ts` exports another `Matching`.
2. `fitOf`: two entry points for one relation.
   - The function `fitOf(found, expected, fitting)` has 7 non-test refs.
   - `Checker.fitOf` has 36 refs in 22 folders.
   - `CallSystem` implements a `fitOf` member of its own (`inference/system.ts:105`).
3. `C/constructs/loops/field-passes.ts:109`, `:125`, `:134` call `keysOf` and `fieldTypeOf` (`traits/struct-keys.ts`) directly.
   - This bypasses `TypeRules.keysOf`/`fieldType`, and with them `openWhileUnsolved` and `unfolded(of)` (`program-type-rules.ts:170–205`).
   - The reuse index says these are "reached through `TypeRules` …, never called around them".
4. `docs/reuse/types-and-fitting.md` line 56 places `unionOf` and `optionalOf` in `types/type/primitives.ts`. Both are in `types/unions/unions.ts`, with no re-export.
5. Exported names with two meanings, or names reused across modules:
   - `isKnown`: `unions/equality.ts:145` and `parts/type-parts.ts:136` (known).
   - `Admits`: `fitting/expected.ts:221` and `inference/complete.ts:28` (known).
   - `Matching`: `fit/index.ts:171` (private) and `inference/matching.ts:19`.
   - `literalsOf`: 3 private ones (`unions/equality.ts:166`, `properties/qualifiers.ts:45`, `lowering/values/members/index.ts:213`).
   - `insideOptional`: twice (known, `forms-deep`).
   - `takesShape`: both the function (`system-reading.ts:185`) and an object property of the same name (`:363`).
6. Kind dispatch: 32 switches with no `Handlers` table (§4). 21 of them have silent defaults. The one-way rule in `structures-and-invariants.md` ("Open dispatches … use `Handlers` …, never `switch` with `default`") covers node and instruction kinds; `Type` has no table at all.
7. Two rebuild switches: `partsMapped` (`parts/type-parts.ts:234`) and `withPartsTaken`/`withListedParts` (`parts/type-children.ts:93`, `:139`). Known, finding 12.
8. Variance per form is encoded 5 times (known, `forms-deep` §4.4). The census confirms that every one is a separate switch: `UsageWalk.walk` (`usage-walk.ts:42`), `fitsByParts` and `functionFitsByParts`, `partPairs`, `equalParts` (`equal.ts:87`), and `assignableWith` with `functionFits`.
9. A third re-walk of a `Fit`: `C/rules/lifetimes/dispatch.ts:139–175` (`fitConversions`, `anyConversionsBetween`).
   - It re-derives a fit's conversions through `partPairs` plus `rules.fitOf` per pair, under its own `UnfoldingPairs`.
   - Lowering's `functions/fits/parts.ts` does the same, and `relations-deep` §1.4 names only lowering.
10. `src/compiler/lowering/flow/operations.ts:135` `holdsNone` decides "may hold `none`" by kind (`union || any || None`), beside `presentType`.
11. `presentType` (`unions/unions.ts:100`, 6 refs) and `presentPart` (`unions/common-type.ts:58`, 4 refs, all in `rules/agreement.ts` and `common-type.ts`) are both live. Known disagreement, `forms-deep` §5.1.
12. The relation parameters come in 15 bundle shapes:
    - `Fitting` (`TypeRules` + `Futures` + 7 members), `ConversionRules`, `Matching`, `PartsRelation`, `PartRules`, `FunctionRelation`;
    - `Relating`, `Equating`, `Joining`;
    - `MemberRules`, `MemberReading`, `SidesFitting`, `HeldReader`, `VarianceReading`, `Expecting`.

    `Joining` and `PartRules` are `Pick<CheckerContext | Checker, …>`. The rest are interfaces.
13. Of the 53 exported functions in `types/traits/`, 40 take the whole `CheckerContext` as their first parameter. So does `traits/sendability.ts`, `isSendable` through `relevanceOf`. The property code has no narrower seam.
14. Crowded folders (`tsm cohesion`, more than 10 entries): `types/inference` 15, `types/type` 13, `types/traits` 12.
15. Wide files (more than 10 exports):

    | file | exports |
    |---|---|
    | `type/index.ts` | 30 |
    | `type/function-types.ts` | 23 |
    | `inference/system-reading.ts` | 19 |
    | `type/primitives.ts` | 17 |
    | `type/computed-types.ts` | 16 |
    | `type/function-kinds.ts` | 15 |
    | `traits/constraints.ts` | 13 |
    | `fit/index.ts` | 12 |
    | `parts/type-parts.ts` | 12 |
    | `written/pattern-types.ts` | 12 |
    | `fitting/expected.ts` | 11 |
    | `type/well-known.ts` | 11 |
16. `tsm cohesion` reports 67 misplaced exports in `types/`: exports declared away from the only folder using them. Those relevant here:
    - `isAssignableInvariantly` is used only by `fit/index.ts`.
    - `sendFits` is used only by `identity.ts`.
    - `resultFitOf` is used only by `fitting/`.
    - `constraintFits` is used only by `resolution/conformance/met-instantiations/`.
    - `capturedSend`, `isInert`, `lackedKind`, `relevanceOf`, `lessRelevant` and `mayBeOfKind` are each used by one folder outside `types/`.
    - 12 exports are used only by `wiring/program/`: `varianceOf`, `mappedTypeOf`, `associatedTypeOf`, `associatedMemberUnion`, `boundKindsOf`, `resolveAnyType`, `qualifierParameterOf`, `declaredKindsOf`, `heldKindsOf`, `walkedKindsOf`, `functionKindOf`, `resolveTypeNode`.
17. Surface allow-list entries no module outside the checker imports, tests included: `types/identity/recursive-types.ts` and `types/type/type-rules.ts` (`.dependency-cruiser.mjs:196`, `:203`).
18. `types/type/type-rules.ts` and `types/fitting/met-instantiation.ts` are imported only as types (value fan-in 0). They are seam and answer shapes only.
19. Dead code: `tsm unused` finds no unused non-test export in `src/compiler/checker/types/`.
20. `C/wiring/program/program-type-rules.ts` imports 28 modules in 16 folders, as a composition root does.
    - Of the `TypeRules` members it builds, only `absorbs` and `associatedType` are kept in entries.
    - `fieldType`, `keysOf` and `mappedType` recompute per call.
21. Fan-out of the big relation modules (imported modules / folders):

    | module | modules | folders |
    |---|---|---|
    | `written/resolve-type.ts` | 26 | 14 |
    | `fit/index.ts` | 20 | 11 |
    | `traits/known-constraints.ts` | 20 | 10 |
    | `inference/system.ts` | 20 | 8 |
    | `traits/struct-keys.ts` | 18 | 13 |
    | `inference/infer.ts` | 12 | 6 |
    | `unions/unions.ts` | 10 | 6 |
    | `identity/type-keys.ts` | 9 | 5 |
    | `identity/identity.ts` | 6 | 3 |

## 7. Contradictions with the deep research docs (and the reuse index)

| claim | doc | census |
|---|---|---|
| "about 16 switches in 13 files that a new kind must touch" | `forms-deep.md` §4.3 | **32 switches in 24 files**; 11 of them, in 11 files, are compile-checked by a `never` default. The other 21 silently default, so a new kind compiles through them. `forms-deep`'s table counted files with 8 or more labels; 12 switches have 8 or more. |
| "`kind === 'error'` appears 84 times" | `forms-deep.md` §2.16 | 120 AST-level `=== / !==` tests against `'error'` on `Type` operands. The methods differ: `forms-deep` counted `=== 'error'` text. |
| `UnfoldingPairs` "used by `fitsByParts`, inference `equalTypes` and `relatedByParts`, type-match patterns, and lowering's `changesLayout`" | `relations-deep.md` §2 | Also `rules/lifetimes/dispatch.ts`, with 3 refs including `relate` at `:170`. The parts-pair re-walk of a `Fit` has two consumers outside fitting, not one (flag 9). |
| `partPairs` "read by lowering … and lifetimes" | `relations-deep.md` §1.4 | Confirmed (2 refs). `resultFitBetween` adds 4 lowering refs. |
| `sameMark` "called from `type-text.ts` and `function-kinds.ts`" | `forms-deep.md` §3 | Also `rules/testing.ts:214` and `mark-orders.ts:102`: 4 refs. |
| `unionOf`, `optionalOf` in `types/type/primitives.ts` | `docs/reuse/types-and-fitting.md:56` | They are in `types/unions/unions.ts`. |

Confirmed, with no contradiction:

- `holds` has only `common-type.ts` and `choice.ts` as callers (3 refs).
- `commonType` has 3 callers (`agreement.ts`, `joining-literals.ts`, `fillings.ts`).
- `Joining.fitOf` is read by `rules/agreement.ts` (`:178`, `:183`, `:227`).
- `isSendable` has 2 sites, `isInert` 1, and `isCapturableBy` 1 external (plus 2 from `isSendable` and `isInert`).
- `isDisposable` is called per held part only (`must-use.ts:96`, `sendability.ts:93`, `:102`).
- `optionalInner` has 10 refs.
- `constraintsImply` has 1 caller (`rulesImply`).
- `associatedMemberUnion` has 1 caller (the wiring).
- `relevanceOf` is called once, by the `lifetime relevance` entry. Lowering reads it through `Checker.reachesDisposable`.
