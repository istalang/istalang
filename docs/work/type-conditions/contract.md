---
description: the condition model, syntax nodes, module homes, delete lists and phase ownership every type-conditions phase codes against — read before implementing any phase or amending the model
owner: tech-lead
status: draft
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-04
tags: [type-conditions, plan, contract, proposal-22]
---

# Contract: the condition model

Built so far (phases 1–3): `docs/arch/architecture.md` "Conditions" and the code are authoritative;
§7 lists what they still owe. §4 (syntax), §6 (ownership) and the rules below stay binding for phases
4–7. Fixed, not indicative: every phase codes against these names, types, homes and owners. A change goes
to the tech-lead, who decides and tells every affected phase; no phase amends it alone. Source:
`plan-review-2.md` ("Design additions"), adopted. Paths are under `src/compiler/checker/` unless
rooted. Phase numbers are `plan.md`'s. Once phase 2 lands, `docs/arch/architecture.md` records the
model and this file points there.

**Principle.** One `Condition` value and four functions over it serve every site: a binder, an
associated type, an entry, a case and a nested position. A unit that answers a question about a
condition outside them is a defect, not a variant.

### 1. The record (`types/conditions/condition.ts`)

```ts
/** A condition on one subject (P22 Rule 2), in normal form. Built only by `conditionOf`. */
export interface Condition {
  /** Met when any alternative is (`or`, a union condition). None: no type meets it. */
  readonly alternatives: readonly Conjunction[];
  /** Types the checker finds (`_`, `infer V`), each with its own condition; none it doesn't use. */
  readonly variables: readonly ConditionVariable[];
  /** Identity: two conditions with one key are one object (memoized). */
  readonly key: string;
}

/** `and` / `&` of relations on the subject. An empty one is met by every type. */
export interface Conjunction {
  readonly memberOf?: Type;                 // in U: exactly one member
  readonly within?: Type;                   // inclusion; may mention the condition's variables
  readonly exactly?: Type;                  // identity; may mention them
  readonly traits: readonly TraitBound[];   // sorted by key
  readonly shape?: Shape;                   // several meet into one at construction (§4.2)
}

export interface ConditionVariable {
  readonly variable: Variable;              // types/inference's, so relate and settle take it as is
  readonly name: string | undefined;        // `infer V`; undefined for `_` and a nested condition
  readonly condition: Condition;            // its own, joined with its position's parameter's
}

export interface Shape {
  readonly entries: readonly ShapeEntry[];  // in field-name order
  readonly others: Condition | undefined;   // `[_]`
  readonly key: string;
}
export interface ShapeEntry { readonly field: string; readonly condition: Condition } // on S[field]

export interface TraitBound { readonly trait: TraitRecord; readonly arguments: readonly Type[] }
```

How each spelling lands, so no site has a reader of its own:

| Written | Condition |
| --- | --- |
| nothing, `T: _` | `unconstrained`: one empty conjunction |
| `T: Int?`, `case Int?:`, `x: Int` | `within Int?` |
| `Box<Comparable>` | `within Box<$1>`, `$1`: `extends Comparable` |
| `Box<within Int?>`, `Box<exactly X>` | `within Box<$1>`, `$1`: that condition |
| `Box<Int?>` | `within Box<Int?>`: the engine reads the position by `Box`'s variance |
| `Cell<_>`, `Box<infer V within U>` | `within Cell<$1>`; `within Box<$V>`, `$V`: `within U` |
| `{ id: infer K }` | shape, entry `id`: `exactly $K` |
| `x: _` | entry present, `unconstrained` |
| `None or extends Point` | two alternatives |
| `any({ … })`, a struct type as a trait | `traits: [traitOf(…)]` |

Invariants the constructor enforces, all of them, here only:
- **Disjunctive normal form.** `and` distributes over `or`; alternatives deduplicated by key and
  kept in the order written, which an `or` case binds by (decision 33), the key sorting them; an
  alternative another implies it is dropped.
- **One representation per meaning.** `unconstrained` and `unmeetable` are the two exported
  constants (`alternatives` of one empty conjunction, and of none); no `undefined` condition
  anywhere. A nested position with no variable stays inside the `Type`; a variable exists only
  where a condition or an `infer` stands, so `Box<Int?>` has one form.
- **Folding.** Several `within` meet into one; several shapes meet into one (a field exact where a
  part's entry is exact, P22:431-433); `exactly T` beside `within U` keeps `exactly` when `T` is
  within `U` and is `unmeetable` otherwise, once both are closed; two different closed `exactly`
  are `unmeetable`; `memberOf U` beside `within V` stays (P22:165-167).
- **Emptiness is not decided here.** An alternative only `Never` meets is kept; the resolver asks
  the algebra and reports "no inhabited type" (P22:168-171). The constructor never reports.
- **Kind bound.** The implicit `DataKind<"simple">` (P22:213) is added by the resolver for
  associated types and entries, as a `TraitBound` like any other; no reader adds it later, and
  `entryTraitsOf` goes.

```ts
export const unconstrained: Condition;
export const unmeetable: Condition;
/** The one constructor: `parts` joined by `and`. */
export function conditionOf(parts: readonly ConditionPart[], rules: TypeRules): Condition;
export function eitherOf(conditions: readonly Condition[], rules: TypeRules): Condition; // or
export function substituteCondition(c: Condition, s: Substitution, rules: TypeRules): Condition;
/** Every type a condition names, at any depth (replaces `typesNamedBy`). */
export function typesNamedBy(condition: Condition): readonly Type[];
/** Whether a subject meeting it may be a union or `Never` (replaces `mayBecomeUnion`). */
export function admitsUnion(condition: Condition): boolean;
export function isUnconstrained(condition: Condition): boolean;
```

`ConditionPart` is one relation: `{ kind: 'memberOf' | 'within' | 'exactly'; type }`,
`{ kind: 'trait'; bound }`, `{ kind: 'shape'; shape }`.

### 2. The four functions

```ts
// resolution/conformance/meets/index.ts — the only check
export function meets(subject: Type, condition: Condition, asking: Asking): Met;
export type Met =
  | { readonly answer: YesAnswer; readonly witnesses: readonly Witness[][]; // per TraitBound
      readonly bound: ReadonlyMap<Variable, Type> }                         // what variables are
  | { readonly answer: NoAnswer; readonly shortfall: Shortfall }
  | { readonly answer: NotYet };                                            // pending or budget
export interface Asking { readonly site: UseSite; readonly search: Search }

/** What a subject lacks: a value the caller words (`shortfallText`), never a string. */
export type Shortfall =
  | { readonly kind: 'notOneMember'; readonly union: Type }
  | { readonly kind: 'notExactly' | 'notWithin'; readonly type: Type }
  | { readonly kind: 'noStruct'; readonly reason: 'union' | 'never' | 'storedThroughArrow' | 'other' }
  | { readonly kind: 'entry'; readonly field: string; readonly lacks: Shortfall | 'missing' }
  | { readonly kind: 'trait'; readonly bound: TraitBound; readonly failure: Failure | string }
  | { readonly kind: 'noAlternative'; readonly each: readonly Shortfall[] };

/** A requirement's witness: a call, or the stored field a getter requirement reads. */
export type Witness =
  | { readonly kind: 'call'; readonly call: ResolvedCall }
  | { readonly kind: 'field'; readonly field: string };
```

- Order inside one conjunction, fixed: `memberOf`, `exactly`, `within` (relate, settling the
  variables), each variable's own condition, `shape`, `traits`. A union condition is judged member
  by member, each shape met by one member at most (P22:280-283).
- `Witnesses` (`resolved-call.ts:94`) keeps its name and becomes
  `ReadonlyMap<TypeParameter, readonly (readonly Witness[])[]>`. `conform`, `instantiationsMet` and
  lowering's `readMetField` read `kind: 'field'`; the three "stored else getter" copies
  (`report-checker.md` §7) become that one.
- `Answer` is reused as it is; no `Verdict`.
- Type match calls `meets(subject, caseCondition)` and reads `bound`; `matchCase`, `matchStruct`,
  `bindVariable`, `variableMeets` and `CasePatternForm` go. `InferVariable` is `ConditionVariable`.

```ts
// types/conditions/implication.ts
export function implies(given: Condition, needed: Condition, rules: TypeRules): Answer;
// types/conditions/known.ts — replaces knownConstraints, structConstraintsOn, fieldBoundsOf,
// memberUnionOf(type), boundsOf, fieldBound, emptiness #boundOf's inputs
export function knownOf(checker: CheckerContext, type: Type): Condition;
/** The type every subject is below; traits read as `any(…)`; undefined where there is none. */
export function upperBoundOf(condition: Condition, rules: TypeRules): Type | undefined;
// types/text/condition-text.ts
export function conditionText(condition: Condition, standing: 'binder' | 'entry' | 'case'): string;
export function shortfallText(shortfall: Shortfall): string;
```

`knownOf` is one `Handlers` table by type kind (parameter and variable: the declared condition,
joined with `meeting`; `S["x"]`: the entry's condition; `K.Key`: the requirement's; `any`: its
traits; a meet: the `and` of its parts'; a difference narrowing an open type, which the walk asks
whole: its left side's, the alternatives it takes out dropped). Field reads, keys and narrowing read the `Shape` in it.
`TypeParameterType.meeting` becomes `meeting?: Condition`, keyed by `condition.key` instead of a
syntax node (`type-keys.ts:284`).

### 3. Traits (`types/traits/trait-record.ts`)

```ts
export interface TraitRecord {
  readonly name: string;                          // messages
  readonly key: string;                           // identity and persisted table keys
  readonly parameters: readonly TraitParameter[]; // no syntax node
  readonly requirements: readonly TraitRequirement[];
  readonly home: ModuleId | undefined;            // undefined: converted; witnesses beside the type only
  readonly declaration: TraitDeclaration | undefined; // for tools (go to definition), never for rules
}
export interface TraitParameter { readonly key: ParameterKey; readonly condition: Condition;
                                  readonly variance: Variance; readonly default: Type | undefined }
export type TraitRequirement =
  | { readonly kind: 'function'; readonly name: string; readonly isStatic: boolean;
      readonly signature: FunctionType; readonly ownParameters: readonly TraitParameter[];
      readonly declaration: FunctionDeclaration }
  | { readonly kind: 'getter'; readonly name: string; readonly result: Type }
  | { readonly kind: 'associated'; readonly name: string; readonly condition: Condition };

export function traitRecordOf(checker: CheckerContext, trait: TraitDeclaration): TraitRecord; // memo
/** Rule 1's conversion, memoized by `key`. Phase 2: refuses all; phase 4 writes the body. */
export function traitOf(checker: CheckerContext, given: Shape | Type): TraitRecord | ConversionRefusal;
export type ConversionRefusal =
  | { readonly kind: 'trait' }                                  // "a trait stores nothing" is for shapes
  | { readonly kind: 'storedThroughArrow'; readonly type: Type }
  | { readonly kind: 'entryGivesNoType' | 'entryBuiltFromSelf'; readonly field: string };
```

- A trait's field `x: T` resolves to `kind: 'getter'` in phase 2 already (behaviour unchanged: exact
  result until phase 4). `requiredFields`, `requiredFieldType`, `declaredFieldType`,
  `RequirementParts.fields` and the field arm of `objectUnsafety` go in phase 2; phase 4 only relaxes
  the result comparison and adds the syntax.
- `requiredFunctions` / `requiredAssociatedTypes` become filters on `requirements`;
  `RequirementOrigin.member` indexes `requirements`. The existing `Requirement`
  (`constraints/index.ts:56`) keeps its name: it is a requirement *as called*.
- A converted trait's `key`: `shape:` + the shape's key; phase 4 owns its persisted spelling.

### 4. Syntax (`syntax/types/conditions.ts`, `syntax/declarations/binders.ts`)

```ts
/** A subject being declared: a type parameter, an associated type requirement, an `infer`
 *  variable, a mapped or loop key. One node, one parser, one binder walk, one printer. */
export interface TypeBinder extends NodeOf<'TypeBinder'> {
  readonly variance: VarianceMarker | undefined;
  readonly isPack: boolean;
  readonly name: Identifier;
  readonly condition: ConditionNode | undefined;
  readonly defaultType: TypeNode | undefined;
}

/** `or` of `and`s of parts. Also a `TypeNode`: it stands at any type position of an operand or a
 *  pattern (`Box<within Int?>`), and is reported where no condition may stand. */
export interface ConditionNode extends NodeOf<'Condition'> {
  readonly alternatives: readonly (readonly ConditionPartNode[])[];
}
export interface ConditionPartNode extends NodeOf<'ConditionPart'> {
  readonly relation: 'extends' | 'within' | 'in' | 'exactly' | undefined; // undefined: bare
  readonly operand: TypeNode;
}

/** Braces or an indented block of fields, a struct type or a shape by its site. */
export interface FieldsNode extends NodeOf<'Fields'> {
  readonly isStruct: boolean;                    // `struct` written
  readonly entries: readonly (FieldEntry | MappedField | Invalid)[];
}
export interface FieldEntry extends NodeOf<'FieldEntry'> {
  readonly field: Identifier | OtherFields;
  readonly condition: ConditionNode;             // a bare type is a condition of one bare part
}
```

- `parseCondition(parser): ConditionNode` (`parser/grammar/parts/types/conditions.ts`) is the only
  producer; `parseTypeBinder` the only producer of `TypeBinder`.
- `RequiredAssociatedType` keeps its node (it is annotatable and a trait member) but holds a
  `binder: TypeBinder` in place of its two fields. `InferType.parameter`, `MappedField.parameter`
  and the loop header hold a `TypeBinder`.
- `StructType`, `StructConstraint`, `FieldTypeEntry`, `FieldConstraintEntry`, `ConstraintNode` and
  `CasePattern`'s struct arm merge into `FieldsNode`/`FieldEntry`/`ConditionNode` in **phase 1**,
  parsing today's spellings. `TypeCase.pattern` is `ConditionNode | WildcardPattern`.
- **Site kind is derived, never stored:**
  `fieldsKindOf(tree, node): 'structType' | 'shape'` (`syntax/types/conditions.ts`, a few lookups in
  the tree's memoized parent map), walking to the nearest site as P22 Rule 1 lists them. The resolver, the formatter and the
  editor call it; the binder stores nothing.
- **Operand kind, one derivation:** `operandKindOf(…, tree, node): 'trait' | 'shape' |
  'type' | undefined` (`checker/types/written/names/operand-kinds.ts`), built in **phase 5a**. The resolver's
  bare-form reading uses it; `anyGroupingOf` is rewritten over it in phase 5; phase 7 only hands it to the
  formatter as `FormattingFacts.operandKinds`.

### 5. Homes and what goes

| Home | Holds | Replaces (deleted in the same phase) |
| --- | --- | --- |
| `types/conditions/` (in the model layer, beside `types/type/`) | `condition.ts` (record, constructor, substitution, predicates), `implication.ts`, `known.ts`, `emptiness.ts` (is an alternative inhabited) | `types/type/fields/struct-constraint-model.ts`, `types/parts/struct-constraint.ts`, `types/traits/struct-constraints.ts`, `constraint-implication.ts`, `known-constraints.ts`, `member-bounds.ts`, `fields/common-entry-rules.ts`, `fields/field-bounds.ts` |
| `types/text/condition-text.ts` | `conditionText`, `shortfallText` | `constraintSetText`, `structConstraintText`, both `ruleText`s, hover's `' is '` join |
| `types/traits/trait-record.ts`, `conversion.ts` | `TraitRecord`, `traitRecordOf`, `traitOf` | `constraints/required-members.ts` |
| `resolution/conformance/meets/` | `index.ts` (dispatch and order), `relations.ts` and `shapes.ts` (phases 5–6), `traits.ts` (phase 4) | `parameter-bounds.ts`, `settling/admits.ts`, `shortfalls/` (both files), `type-matches/type-match-patterns.ts` |
| `constructs/declarations/conditions/resolve.ts` | the one resolver: `ConditionNode` → `Condition`, for every site, with the kind bound and the wrong-kind and emptiness reports | `resolveConstraints`, `resolveStructConstraints`, `resolveConstraintSet`, `resolveAssociatedBounds`, `declaredMemberUnionOf`, `bodies/index.ts` `#formOf`/`#patternOf`, `namesOneType` ×3, `implied-constraints.ts`'s separate table |

Seams, after (as built by 2a; §7):
- `CheckerContext`: `conditionOf(binder: TypeBinder, resolve?): Condition`,
  `boundsConditionOf(binder): Condition` (the `'bounds'` stage) and, from 2b,
  `traitRecordOf(trait): TraitRecord`. Gone: `constraintsOf`, `structConstraintsOf`,
  `associatedBoundsOf`, `entryTraitsOf`, `memberUnionOf`.
- `TypeRules`: `knownBoundsOf(type): Condition` (bounds stage) and, from 2b,
  `meets(type, condition): Answer`. The whole-condition `knownOf` is a function in
  `types/traits/conditions/known.ts`, not a seam. Gone: `constraintsOf`, `memberUnionOf`;
  `traitImplies` stays a seam until 2b's `implies`. `boundOf` is `upperBoundOf(knownOf(type))`. The existing `meets(type, target: AnyType)` is the new one with an
  `any`'s traits as the condition.
- `implies` splits like `meets`: `implication.ts` (phases 5–6) calls `traitImplication.ts` (phase 4) for the
  trait and shape-to-trait cases.

### 6. Ownership of the straddling units

| Unit | Owner |
| --- | --- |
| Renames ("shape", `within` → `memberOf`/`keyRange`, `Constraint` → `TraitBound`) | 1 |
| Syntax nodes of §4, `fieldsKindOf`, merge of `StructType`/`StructConstraint` | 1 |
| Resolver, written once against §4's nodes | 2 |
| Getter requirements in the record, `Witness` `'field'` | 2 (structure), 4 (inclusion, syntax) |
| `meeting` as a `Condition` | 3 |
| `operandKindOf`, `anyGroupingOf` over it | 5; 7 adds the formatter fact |
| Kind bound in the resolved condition | 2 |
| `meets/relations.ts`, `meets/shapes.ts`, `implication.ts` | 5, extended by 6 |
| `meets/traits.ts`, `traitImplication.ts`, `conversion.ts` | 4 |
| Diagnostic codes | the tech-lead assigns each phase a range in `code-blocks.ts` before the fork |
| `docs/arch/architecture.md`, `docs/reuse/types-and-fitting.md` | 2 writes the model's section; later phases edit only their own lines |

### 7. What the built model still owes (phases 4–6)

The model as built is `docs/arch/architecture.md` "Conditions" and the code; where §1–§5 differ from
it, it wins. Still to come:
- **Phase 4 as built (4a, 4b):** a trait is read by identity or through its record, never as syntax.
  Identity readers in `types/type/traits/trait.ts` (`traitNameOf`, `traitParametersOf`, `isTrait`,
  `traitOriginOf` for spans only, `traitModuleOf` for the witness home and lowering placement);
  `boundKeyOf` is the one bound key; lowering spells a trait through `qualifiedTraitNameOf`. The record
  holds requirements only (`requiredFunctionsOf`, `selfBoundOf`), read through `traitRecordOf(trait)`:
  name, key, module and parameters are identity readers, since the record resolves getter types that
  may name the trait again. `TraitBound.trait` is the identity, `Trait`; `Self` is keyed by it. A type
  parameter taken as meeting its bounds lists function witnesses only.
- **4c as built:** getter requirements (`fn get x(self: Self) -> U`, `x: T` the same requirement; written
  twice is 5810); every requirement result met by inclusion (`isWithin`), lowering converting a
  witness's result through `emitFunctionCallInto` (`calls/fitted-calls.ts`); a value of a decidedly
  uninhabited type fits anywhere unconverted. Open: Q200; async results (pending the human).
- **4d as built:** `Trait = TraitDeclaration | ConvertedTrait`, one converted trait per field
  (`any({ x: Int, y: Int })` is `any({ x }<Int> & { y }<Int>)`, persisted key `any{{ x }<Int>&{ y }<Int>}`),
  so `anyOf` normalization, variance and `meets` apply unchanged and printing merges them back;
  `any(X)` over shapes, struct types and `A & B` (`resolveAnyOperand`); refusals 5811–5815; `anyField`
  keyed by its result. A shape meets its converted trait through its fields, with no implication code.
  `any((A))` is grouping (spec §8.3 to update in phase 7).
- **4a as built:** the record and `Shortfall` (with `TraitLack`, `EndlessSearch`) live in
  `types/type/conditions/`; one lack answer for traits and shapes; `lacks` alone decides endless or lack.
  The two requirement-kind switches stay apart (`requirementsMention` also counts the trait's own type
  parameters' bounds). Open: Q195, Q196.
- **Phase 5:** variables per alternative (Q181, Q186); `_` and nested positions get inference
  `Variable`s (an `infer V` stays keyed by its `TypeBinder`).
- **5a as built:** the new grammar at every site beside the old; braces by site (`bracesSiteOf`,
  `bareSiteOf`), entries parsed once (`parseEntryCondition`); `operandKindOf`/`namedOperandOf` the one
  trait/shape/type rule, `declaresCondition` the one condition predicate; `declaredShapeOf`; variables
  per conjunction; errors 5830–5839 (parser 2035 became 5837). `test/case-reductions.sweep.test.ts`
  holds every type match to its reduction on base 705718063: re-record only on purpose.
- **5b as built:** every source in the new spellings, braces by site, the old spellings gone (2400
  `is` in a condition, 2401 bare `struct`, each recovering into the new tree). A `within` pattern binds
  its `infer` variables by form (`relatesWithin`), until phase 6 binds through inclusion;
  `holdingTypeOf` is the one home for "a value within U is a U" (disposal, kinds, must-use,
  `isMistaken`, expansion). Inference settling reads resolved conditions. The rewrite passes are
  deleted; the migration is reproducible from e2905000d (`docs/reuse/syntax-and-trees.md`).
- **5c:** parenthesized grouping of `and`/`or` (Rule 2: a grouping node, distributed to normal form by
  the resolver); the hints of phases.md §5 (`T: Point` → `p: Point`; a write under `x: Int` →
  `exactly`); `Self` in a shape declaration (substituted with the subject by `meets`).
- **Phase 6:** braces in a type argument inside a condition read as a shape by the resolver too (syntax
  already does; `fn f<T: Box<{ x: within Int }>>` gives a wrong 5837 until then).
- **Phase 6:** `_` in an entry or struct type of a condition, a condition on a struct type's field inside
  a condition (`T: struct { y: exactly Int? }`), and conditions at nested binder positions
  (`T: Box<Named>`, `T: Box<{ x: Int }>`, `Box<within Int?>`), as inference `Variable`s; a union
  condition met member by member (Rule 3: `Point3 | None` meets `None or extends Point`).
- **4e (P22 decision 30 as amended 2026-12-04):** a witness meets a requirement as a function value
  fits its type (§6.4): parameters contravariant, result covariant, a future's value followed, nested
  positions by composed variance, §8.3's closest witness among several; lowering converts arguments
  as 4c converts results. Replaces 4c's results-only inclusion. Built with every `Self`-declared
  slot (and a `Self`-defaulted trait parameter) exact, `&` and rest parameters exact.
- **4f (P22 decision 30 as amended again 2026-12-04):** the owner's parameter alone is exact (the
  receiver, else the first parameter declared `Self` or by a trait parameter defaulting to it); every other
  slot declared `Self`, or by a trait parameter defaulting to it, follows §6.4 like any parameter
  (`fn op_add(self: P, other: P?)` meets `Addable`; `fn describe<T>(self: T?)` makes `T?` meet a trait, never
  `T`). `&` stays exact, a place; a rest parameter follows §6.4, lowering converting its items. Two witnesses neither closer stay 5101. Phase 7:
  §8.2's "only the receiver widens so … `same(self: Int?, other: Int?)` meets no `same` for None"
  is false now (`other` follows §6.4).
- **Phase 6, decided 2026-12-04 (P22 decisions 33, 34):** an `infer` name in several `or`
  alternatives binds as an or-pattern (same names in every alternative; error naming one that isn't);
  5833 only where a distributed alternative lacks its `in`/`exactly`. 5841 stays a warning.
- **Phase 7, from 6d (2026-12-04):** Rule 4's "a hint points at `S in Status`" (`tag("draft")`
  settling on its literal-union `within` bound) needs a hint severity, which diagnostics lack; phase 7
  adds it with the editor's hint level, never a warning on correct code.
- **Open:** Q193, `exactly` related by parts beside `sameNormalForm`.

## Rules every phase follows

- **The record is built only by `conditionOf`/`eitherOf`/`substituteCondition`.** No reader builds,
  patches or re-derives a condition; a reader needing a new question adds a predicate in `condition.ts`.
- **`meets` returns `Met`; callers word it.** No reporting flag, no string shortfall, no second check.
- **No syntax read after resolution.** Every question about a declared bound goes through
  `conditionOf(binder)` or `knownOf(type)`.
- **Nested positions are variables.** No unit reads a condition at a type argument by walking the
  type; the inference engine's relate and settle judge it.
- **Diagnostic codes:** the tech-lead assigns each phase its range in `code-blocks.ts` before forking.
