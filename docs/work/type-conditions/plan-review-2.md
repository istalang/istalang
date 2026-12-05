---
description: second cold review of the type-conditions plan (plan.md, phases.md, contract.md at 4377ab5cb) against proposal 22 and the code — verdict, ranked findings, a concrete condition model and contract to replace the indicative one, the Never-meets-a-shape recommendation, root causes; read before amending contract.md or forking a phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [type-conditions, plan, review, contract, proposal-22]
---

# Review 2: the type-conditions plan

```
REVIEW: plan
VERDICT: changes required — the direction (top down, one Condition, one check) is right, but
contract.md is a sketch: it holds two engines for a nested condition, undefined or clashing types,
no module homes, and several straddling units owned by nobody. Parallel implementers would diverge.
```

This is a second witness, not an instruction. Validate each finding against the code and decide.
P22 = `docs/proposals/done/22-type-conditions.md`; paths without a root are under
`src/compiler/checker/`. The research reports were spot-checked against the code (the four checks,
the records, the syntax nodes, `Answer`, `Search`, `Witnesses`, `knownConstraints`, emptiness
`#boundOf`, `mayBecomeUnion`, `matchCase`); they hold, except that `admits.ts` is at
`resolution/conformance/settling/admits.ts`, not under `types/inference/` as `report-checker.md` §2
implies by its neighbours.

The measure used throughout: the grammar became one construct at five sites, so the code must end
with **one packaged unit** (a `Condition` value plus four functions over it) that every site
reuses, and with fewer units than today. Each finding below is a place where the plan as written
would leave two.

## Major

**M1. Two engines for a condition at a nested position.** *No double standards; Step back.*
- Evidence: `contract.md:30-35` models `Box<Comparable>` as `forms: TypeForm[]`, a head with a
  `Condition` per argument, judged by `meets` recursing structurally. `phases.md:44-47` (1a step 5)
  models the same thing as a pattern `Type` whose `infer` variables are inference variables,
  related to the subject and settled. 2a ("Rule 7 on 1a's matcher: variance, conditions at every
  position", `phases.md:89`) must pick one, and a binder's `T: Cell<_>` (P22:185-189) must pick
  again.
- `TypeForm` also cannot say what it must:
  - a bare type at a taken (contravariant) position is a lower bound, which `Conjunction` has no
    relation for;
  - a bare type and a keyword at the same invariant position differ (`Box<Int?>` identity,
    `Box<within Int?>` inclusion, P22:471-473), and both are "a `Condition` per argument";
  - `TypeHead` is undefined, and tuples, struct types with conditioned fields
    (`struct { x: Int, y: exactly Int? }`, P22:404-406), unions and function types all need one;
  - `Box<Int?>` is then both `within Box<Int?>` and a form: two shapes for one meaning.
- Fix: delete `TypeForm`/`TypeHead`. P22 already says what a conditioned position is: "`_` is an
  unnamed type the checker finds, an `infer` nobody names" (P22:185). So a condition is
  **existential**: a type that may mention variables, each with its own `Condition`.
  `Box<Comparable>` is `within Box<$1>` with `$1 extends Comparable`; `Box<within Int?>` is
  `within Box<$1>`, `$1 within Int?`; `Cell<_>` is `within Cell<$1>`; `infer V` is a named `$V`.
  One engine (the inference system's relate and settle, which already knows variance) judges every
  nested position, for binders, entries and cases alike. Model in "Design additions" §1.
- Cost if unfixed: Rule 7 and Rule 2's `_` each grow their own nested-position reader, the exact
  duplication the proposal removes.

**M2. The contract is "indicative", and a third of its names are undefined or already taken.**
*Stable dependencies (a root gets exact names and invariants); contract check.*
- `contract.md:13-14`: "field names are indicative and 1a may refine them". 1b, 2a and 3 code
  against this file; a contract one partition may rename mid-flight is not one.
- Undefined: `TypeHead`, `Requirement`, `Witnesses`, `Shortfall`, `Search` (reused or new?),
  `StructTypeOrShape`, `ModuleId`'s meaning for a converted trait, the `Condition` constructor's
  signature, substitution, the accessor that replaces `constraintsOf`/`structConstraintsOf`/
  `memberUnionOf`/`associatedBoundsOf`/`entryTraitsOf` (`contexts/context.ts:243-263`).
- Clashing with live names:
  - `Witnesses` is `ReadonlyMap<TypeParameter, readonly (readonly ResolvedCall[])[]>`
    (`surface/calls/resolved-call.ts:94`); a stored field is no `ResolvedCall`, so "a witness
    entry of its own" (`contract.md:65`) needs a new element type nobody specified.
  - `Requirement` exists twice (`types/traits/constraints/index.ts:56`,
    `rules/lifetimes/summaries/summary-items.ts:32`); the first holds a `FunctionDeclaration`,
    which a converted getter requirement has none of.
  - `Verdict`'s `holds | fails | pending` is a second three-valued outcome beside the interned
    `Answer` (`types/type/answers.ts`: `yes | no | notYet{pending|budget}`), and drops `budget`.
    The same contract returns `Answer` from `implies` (`contract.md:57`).
  - `TraitRecord.typeParameters: TypeParameter[]` are syntax nodes; the record exists to remove
    the syntax dependency (`report-checker.md` §1.5), and an inline shape has none.
- Unstated invariants: what the unconstrained condition and the unmeetable one are
  (`alternatives: [{}]` vs `[]`? AGENTS.md "no punning"); which combinations the constructor
  rewrites (`exactly T and within U`, two `exactly`, `member` beside `within`); whether an
  uninhabited alternative is kept for the "no inhabited type" error or dropped.
- Fix: "Design additions" §1–§4 give exact types, signatures and invariants. Make them fixed, not
  indicative; a change goes through the tech-lead, as the file already says for amendments.

**M3. No concept has a home.** *Cohesion by feature; architecture layers.*
- `contract.md` names no folder or file for `Condition`, its constructor, `meets`, `implies`,
  `upperBoundOf`, `conditionText`, `TraitRecord`, `traitOf` or the resolver. The checker's folders
  are layers (`compiler/AGENTS.md`: `types/` model → `inference/` → `traits/`, then `resolution/`),
  and the units span them: emptiness (`types/algebra/emptiness/emptiness.ts:220`) and inference
  need the record below `inference/`, while `meets` needs the witness search in
  `resolution/conformance/`. Today the lower layers reach up through `TypeRules`
  (`types/type/type-rules.ts:99-121`: `meets`, `constraintsOf`, `boundOf`, `traitImplies`,
  `memberUnionOf`). The contract doesn't say which of those seam entries survive.
- Fix: "Design additions" §5 gives the layout, and collapses the five `TypeRules` entries and five
  `CheckerContext` accessors into two each.
- Cost if unfixed: 1a invents a layout, 2a and 3 learn it only after 1a merges, and the condition
  code is smeared over `types/traits/`, `types/parts/`, `resolution/conformance/shortfalls/` as the
  struct-constraint code is today.

**M4. Straddling units are owned by nobody, or by whoever merges second.** *Contract check: ownership
per shared file.*
- "Of 1a and 1b, the second to merge does it" (`phases.md:69-70`): the resolver port is assigned by
  race. 1a writes the resolver against nodes 1b deletes, with no node spec to code against
  (`contract.md:70-74` gives no kind names or fields). The resolver is written twice.
- `StructType` + `StructConstraint` → one braces node: 1b's acceptance says no `StructConstraint`
  kind remains (`phases.md:74`), 2a's scope says "braces and blocks are one node" (`phases.md:81`).
  Which phase merges them?
- Operand kind (trait, shape or type by declaration): 2a's resolver needs it for the bare form;
  `phases.md:138-139` introduces it in 2b and says "the checker's bare-form reading uses the same
  derivation". 2a would build one, 2b a second.
- The site kind of braces (P22 Rule 1): stored on the node, derived by the binder, or derived on
  read? Unstated; "derive, never mirror" says derived.
- `implies` is edited by both 2a and 3 ("a shape implying every trait its conversion meets (its
  case in `implies`)", `contract.md:86`), but only `meets` is split by file (`contract.md:90`).
- Diagnostics: 2a and 3 both add codes to the checker and parser catalogs, with no ranges assigned.
- The implicit kind bound (`withKindBound`, `entryTraitsOf`; P22:213-214) is in no step: is it part
  of the resolved `Condition` or added on read?
- `TypeParameterType.meeting` (`types/type/index.ts:322`, keyed by syntax node): Rule 7's "what the
  case's type knows" (P22:498-500) generalizes it to any condition. No phase owns that.
- Fix: "Design additions" §6 assigns each.

**M5. Phase 2a is four independent behaviours in one phase; the riskiest step is last in 1a.**
*Phases independently falsifiable; uncertainty front-loaded; parallelism questioned both ways.*
- `plan.md:26-27` says the flip, its semantics and the migration "must land together". True for the
  flip and the migration. Not for: Rule 4 inference (`types/inference/`), what a body knows (union
  narrowing, the `let` decided by use; `constructs/narrowing/`, flow), Rule 7's additions
  (`resolution/type-matches/`), overload clash and specificity (`resolution/choosing/`). Each sits
  in its own folder, needs only the new spellings, and has its own rows of P22's behaviour table.
  As written, 2a's acceptance is the whole table, so nothing is falsifiable until everything is.
- `phases.md` 2a's scope also never names decisions 25 and 27, §6.3's overlap rule, defaults meeting
  their conditions, or shape parameters' variance; they hide under "Rules 2–8".
- 1a step 5 (type match on the model) is "the riskiest step: if it can't keep behaviour, report
  before finishing the phase" (`phases.md:47-48`), after four commits that everything else waits
  on. A failure there blocks 1a's merge and so 1b's port, 2a and 3.
- The "shape" rename (step 1; 848 non-test lines in 166 files, `report-checker.md` §5) runs inside
  1a, parallel to 1b, which edits the editor's `sharesShape` and the formatter banner.
- Fix:
  - **0** (alone, before any fork): the renames, mechanical, by `tsm rename`.
  - **1b → 1a** in sequence, or parallel only with §4's exact node spec and the port assigned to
    1a. 1b is small; sequencing costs little and the resolver is written once.
  - **1c**: type match on the model, its own phase after 1a, with a spike first (one case kind end
    to end through relate and settle) so a "cannot keep behaviour" verdict arrives early.
  - **2a**: flip, relations, shapes, wrong-kind and emptiness errors, migration.
  - Then **2c inference ∥ 2d body knowledge ∥ 2e type match additions ∥ 3 traits**, each with its
    own rows of the behaviour table as acceptance; then 2b.

## Minor

**m1. `upperBoundOf(condition): Type` has no answer for most conditions.** *No punning.* A shape, a
trait or `None or extends Point` has no upper-bound type; today's emptiness uses `any(traits)`
(`emptiness.ts:224-227`). Return `Type | undefined`, traits as `any(...)`, as today. And the body
needs more than an upper bound: the inverse, **what a type is known to meet**, replaces
`knownConstraints` (10 callers), `structConstraintsOn`, `fieldBoundsOf` and `memberUnionOf`. The
contract has no such function; `phases.md:36` lists the dispatches as "replaced" by `implies` and
`upperBoundOf`, which don't return what those callers read. See `knownOf`, §2.

**m2. "Stands for one type" is read five ways.** *DRY.* `mayBecomeUnion`
(`resolution/type-matches/type-matches.ts:454`), `isConstrained` (`rules/parametricity/opaque-types.ts:87`),
`namesOneType` ×3, and the nine syntax reads of bound presence (`report-checker.md` §2) each ask a
question of the condition. `phases.md:39` moves only the guard. Give the record its predicates
(`admitsUnion`, `isUnconstrained`, §2) and delete the rest in 1a.

**m3. `meets` "pure, no mode flags" doesn't say how today's differences resolve.** The four checks
differ in order (U,S,T vs U,T,S), in reporting vs silence for the member union, and in skipping
open parameters per trait vs per parameter (`report-checker.md` §2). Decide in the contract: one
order (member, exact, within, shapes, traits: cheapest first, witnesses last), the shortfall a
structured value the caller words, and open parts answered `notYet`, which each caller reads with
`mustHold`/`mayHold` as the algebra does. Then no flag is needed, and the re-baseline list in 1a
step 3 is predictable.

**m4. 1a's acceptance cannot see the unification.** "`tsm refs` finds none of the replaced names"
passes if each is renamed. Add: one resolver function is the only caller of the `Condition`
constructor from syntax; `rg 'memberOf|\.constraints\b'` over the checker hits no syntax read
outside it; `CheckerContext` has `conditionOf` and none of the five accessors; net lines in the
listed modules go down (6,011 today, `report-code.md` §1.6).

**m5. 2b's rewrite property is the only test of `implies` and normalization, and it arrives last.**
"Same subjects by `meets`" (`phases.md:145-147`) is a property of the constructor and `implies`
too: `implies(a, b) ∧ implies(b, a)` ⇔ `a.key === b.key` for closed conditions, and `meets(t, a)`
⇒ `meets(t, b)` whenever `implies(a, b)`. Put both in 1a, over generated conditions (fast-check),
where they catch a wrong normal form before four phases build on it.

**m6. Mapped and loop keys.** `phases.md:62-64` folds "the four hand-built `TypeParameter`s" into
one parse function, but the binder node's definition covers only "type parameters, associated
types and `infer`" (`contract.md:70`). P22 Rule 6 makes a key a member parameter. Say that
`[F in keyof(S)]` and a field loop's key are the same binder node with the condition `in …`.

**m7. Verification of 1a/1b skips qa on the claim "no behaviour change".** Sound only if the
re-baselined diagnostics are few; the plan allows order changes (`phases.md:39-40`). Keep the skip,
but have the reviewer diff the re-baseline list against m3's stated order.

## Nits

- `plan.md:17` names the base `47a7fc531`; the brief's HEAD is `4377ab5cb`. State which the research
  line numbers were re-checked against.
- `contract.md:22` "the only constructor" and AGENTS.md "every path that produces one builds through
  that constructor": name substitution explicitly (`substituteCondition` rebuilds through it).
- `phases.md:101-103` adds the rewriter's "engine and pass contract" to `docs/reuse/`; the passes
  are deleted after the migration, so document only the engine.
- `docs/work/type-conditions/` holds eighteen proposal reviews; archive them once the plan is
  approved so the index stays readable.

## Debt (for the tracker; this review may not edit it)

- Files over 400 lines in the touched area that no phase splits: `types/type/index.ts` 524,
  `inference/infer.ts` 497, `conformance.ts` 476, `type-keys.ts` 456, `type-text.ts` 455
  (`report-checker.md` §7). 1a touches all five; either a phase owns each split or it is filed.
- `genericKinds` mirrors `GenericDeclaration`, and two hand lists of name-declaring kinds
  (`report-syntax-fmt.md` §7): `shape` joins each by hand in 2a.

## Design additions

What `contract.md` should say instead of its current model. Names are fixed once approved.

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
  sorted; an alternative another implies it is dropped.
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
traits; a meet: the `and` of its parts'). Field reads, keys and narrowing read the `Shape` in it.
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
/** Rule 1's conversion, memoized by `key`. 1a: refuses all; phase 3 writes the body. */
export function traitOf(checker: CheckerContext, given: Shape | Type): TraitRecord | ConversionRefusal;
export type ConversionRefusal =
  | { readonly kind: 'trait' }                                  // "a trait stores nothing" is for shapes
  | { readonly kind: 'storedThroughArrow'; readonly type: Type }
  | { readonly kind: 'entryGivesNoType' | 'entryBuiltFromSelf'; readonly field: string };
```

- A trait's field `x: T` resolves to `kind: 'getter'` in 1a already (behaviour unchanged: exact
  result until phase 3). `requiredFields`, `requiredFieldType`, `declaredFieldType`,
  `RequirementParts.fields` and the field arm of `objectUnsafety` go in 1a; phase 3 only relaxes
  the result comparison and adds the syntax.
- `requiredFunctions` / `requiredAssociatedTypes` become filters on `requirements`;
  `RequirementOrigin.member` indexes `requirements`. The existing `Requirement`
  (`constraints/index.ts:56`) keeps its name: it is a requirement *as called*.
- A converted trait's `key`: `shape:` + the shape's key; phase 3 owns its persisted spelling.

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
  `CasePattern`'s struct arm merge into `FieldsNode`/`FieldEntry`/`ConditionNode` in **1b**,
  parsing today's spellings. `TypeCase.pattern` is `ConditionNode | WildcardPattern`.
- **Site kind is derived, never stored:**
  `fieldsKindOf(tree, node): 'structType' | 'shape'` (`syntax/types/conditions.ts`, memoized by
  node), walking to the nearest site as P22 Rule 1 lists them. The resolver, the formatter and the
  editor call it; the binder stores nothing.
- **Operand kind, one derivation:** `operandKindOf(bindings, module, node): 'trait' | 'shape' |
  'type' | undefined` (`binder/entities/`), built in **2a** beside `namesTrait`. The resolver's
  bare-form reading uses it; `anyGroupingOf` is rewritten over it in 2a; 2b only hands it to the
  formatter as `FormattingFacts.operandKinds`.

### 5. Homes and what goes

| Home | Holds | Replaces (deleted in the same phase) |
| --- | --- | --- |
| `types/conditions/` (in the model layer, beside `types/type/`) | `condition.ts` (record, constructor, substitution, predicates), `implication.ts`, `known.ts`, `emptiness.ts` (is an alternative inhabited) | `types/type/fields/struct-constraint-model.ts`, `types/parts/struct-constraint.ts`, `types/traits/struct-constraints.ts`, `constraint-implication.ts`, `known-constraints.ts`, `member-bounds.ts`, `fields/common-entry-rules.ts`, `fields/field-bounds.ts` |
| `types/text/condition-text.ts` | `conditionText`, `shortfallText` | `constraintSetText`, `structConstraintText`, both `ruleText`s, hover's `' is '` join |
| `types/traits/trait-record.ts`, `conversion.ts` | `TraitRecord`, `traitRecordOf`, `traitOf` | `constraints/required-members.ts` |
| `resolution/conformance/meets/` | `index.ts` (dispatch and order), `relations.ts` and `shapes.ts` (2a's), `traits.ts` (3's) | `parameter-bounds.ts`, `settling/admits.ts`, `shortfalls/` (both files), `type-matches/type-match-patterns.ts` |
| `constructs/declarations/conditions/resolve.ts` | the one resolver: `ConditionNode` → `Condition`, for every site, with the kind bound and the wrong-kind and emptiness reports | `resolveConstraints`, `resolveStructConstraints`, `resolveConstraintSet`, `resolveAssociatedBounds`, `declaredMemberUnionOf`, `bodies/index.ts` `#formOf`/`#patternOf`, `namesOneType` ×3, `implied-constraints.ts`'s separate table |

Seams, after:
- `CheckerContext`: `conditionOf(binder: TypeBinder): Condition` and
  `traitRecordOf(trait): TraitRecord`. Gone: `constraintsOf`, `structConstraintsOf`,
  `associatedBoundsOf`, `entryTraitsOf`, `memberUnionOf`.
- `TypeRules`: `knownOf(type): Condition` and `meets(type, condition): Answer`. Gone:
  `constraintsOf`, `memberUnionOf`, `traitImplies`; `boundOf` is
  `upperBoundOf(knownOf(type))`. The existing `meets(type, target: AnyType)` is the new one with an
  `any`'s traits as the condition.
- `implies` splits like `meets`: `implication.ts` (2a) calls `traitImplication.ts` (3) for the
  trait and shape-to-trait cases.

### 6. Ownership of the straddling units

| Unit | Owner |
| --- | --- |
| Renames ("shape", `within` → `memberOf`/`keyRange`, `Constraint` → `TraitBound`) | phase 0, before any fork |
| Syntax nodes of §4, `fieldsKindOf`, merge of `StructType`/`StructConstraint` | 1b |
| Resolver, written once against §4's nodes | 1a (after 1b, or parallel with §4 fixed) |
| Getter requirements in the record, `Witness` `'field'` | 1a (structure), 3 (inclusion, syntax) |
| `meeting` as a `Condition` | 1c (type match on the model) |
| `operandKindOf`, `anyGroupingOf` over it | 2a; 2b adds the formatter fact |
| Kind bound in the resolved condition | 1a |
| `meets/relations.ts`, `meets/shapes.ts`, `implication.ts` | 2a |
| `meets/traits.ts`, `traitImplication.ts`, `conversion.ts` | 3 |
| Diagnostic codes | the tech-lead assigns each phase a range in `code-blocks.ts` before the fork |
| `docs/arch/architecture.md`, `docs/reuse/types-and-fitting.md` | 1a writes the model's section; later phases edit only their own lines |

## The open question: does `Never` meet a shape?

**Recommendation: (b). Only a struct type meets a shape; `Never` does not.** This differs from the
first review, which preferred (a) to keep the implication chain whole. Three reasons:

1. **(a) does not restore the implication.** `within S ⇒ extends S` already fails without `Never`:
   `T within Box<Int?>` admits the union `Box<Int> | Box<None>` (P22:322-323, a `within` bound
   admits unions), and a union never meets a shape (decision 26). So (a) would repair the chain
   only for non-generic struct types, and the rule "`within` a struct type implies its shape" would
   need the exception "unless a union", a worse rule than not having it. `Never` is the empty
   union; under (b), "a union never meets a shape" covers it with no rule of its own.
2. **(a) costs soundness, or a guard at every storage operation.** A shape is what licenses
   `keyof`, `S[K]`, mapped types, field loops, spreads and **literals building `S`** in a generic
   body (P22:129-131). With `S = Never`, a body that builds an `S` field by field produces a value
   of `Never`. Either that is unsound, or each of those operations gains a `Never` case, and §4.6's
   reduction in a generic body (P22:319-327, 504-505) stops holding, since `match S` on `Never`
   gives `Never` and no case. (b) needs none of it: `mayBecomeUnion` becomes
   `admitsUnion(condition)`, one predicate, false for a single alternative holding a shape or
   `memberOf`.
3. **The example is accepted under (b) anyway.** `fn f<T: Point>(t: T) -> Int: g(t)` with
   `g<S extends Point>`: `S = T` fails the condition, so inference falls back to the bound
   (P22:381-384, as `max(xs)` gives `X = Int`), `S = Point`, which meets the shape. Only a use that
   must keep `T` itself (`g<T>(t)`, or `g` returning `S` where `T` is expected) is refused, and
   there the refusal is right: `T` may be a union.

Consequences for the proposal and the code:
- Rule 3's implication list says so: "`within S` does not imply `extends S`: a `within` bound admits
  a union or `Never`, which store nothing"; the refusal hints `T extends Point`.
- `meets(Never, shape)` is `no` with `Shortfall { kind: 'noStruct', reason: 'never' }`; no branch
  elsewhere.
- A union condition holding a shape (`{ id: Int } | None`) still admits `Never` (zero members, each
  meeting an alternative), as P22:326 says; the body must narrow to a member before any storage
  operation (P22:304), so nothing unsound follows.
- A converted trait is met by `Never` as every trait is (`derived/never-traits.ts`), so
  `any(Point)` is unaffected. That asymmetry is Rule 1's point: a trait is met member by member, a
  shape by one struct.
- 2a's "Never and shapes: pending" (`phases.md:91`) becomes one acceptance row: `f<Never>` for
  `fn f<S: { x: Int }>` is refused, and `fn f<T: Point>(t: T): g(t)` is accepted with `S = Point`.

## Root causes

1. **The model was drawn from today's records, not from the proposal's sentence.** `ConstraintSet`,
   `TypeBounds` and `EntryRule` were merged and widened into `Conjunction`, and nested positions,
   which today's records never had, were bolted on as `TypeForm`. The proposal's own definition
   ("an `infer` nobody names") gives one existential model in which a binder's condition, an entry
   and a case are the same value. Starting there removes `TypeForm`, `CasePatternForm`,
   `InferVariable` and the matcher together, which is where the code gets smaller, not merely
   renamed.
2. **The contract specifies meanings and leaves shapes to the first implementer.** "Indicative
   names", no homes, no accessor, no seam entries: each is a decision deferred to 1a that 1b, 2a
   and 3 depend on. A contract for parallel work is exactly the part that cannot be refined in
   flight.
3. **Ownership follows concepts, while conflicts follow files and derivations.** "Condition side /
   witness side", "the second to merge", "the same derivation" in a later phase: each names a
   shared thing without a file or a phase. Every unit two phases read needs one producer named
   before the fork.
4. **"One check" is counted by entry points.** The plan lists the functions to replace; the
   duplication also lives in what those functions read (five accessors, three per-kind dispatches,
   nine syntax reads, five "one type?" predicates). Unification is done when one value answers all
   of them, which the acceptance criteria should measure.
5. **The proposal left its boundary case to be derived, and two derivations exist.** The set view
   and the storage view disagree at `Never` and at unions. Stating once that a shape is met by one
   struct, and that `within` implies nothing about storage, settles both the open question and what
   `implies` must implement.
