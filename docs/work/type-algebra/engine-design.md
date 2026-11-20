---
description: version 1 of the implementation path for proposal 21's type engine, superseded by engine-design-v2.md and kept as the text engine-design-review.md reviews — read v2 instead, unless comparing against the review
owner: tech-lead
status: deprecated
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, design, proposal-21, proposal-19]
---

# Type engine: design and implementation path, version 1

**Superseded by `engine-design-v2.md`.** Kept unchanged as the text `engine-design-review.md`
reviews, whose section numbers refer to it.

This doc is the design behind `docs/proposals/21-type-algebra.md` (the contract) and the base
proposal 19 (`docs/proposals/19-narrowing.md`) builds on. It names the units to build, the API
other units call, what each existing unit becomes, and what to reuse. It is written to be reviewed
for DRY and cohesion before any code is written.

The evidence is in `research-raw/`, all verified against the code on 2026-11-20:
`engine-census.md` (every unit, its size and its callers), `engine-inference-syntax.md`
(inference, settling, records, syntax, printers) and `engine-narrowing-consumers.md` (patterns,
exhaustiveness, proposal 19's needs, lowering and editor consumers). File paths below are under
`src/compiler/checker/` unless they start with `src/`. Caller lists aren't repeated here; the
census has them per unit.

## 1. The shape

### 1.1 Three units, one direction

Proposal 21's note 1 asks for three units. Each one sits in the `types` layer, which today has no
internal order: only Biome's `noImportCycles` keeps its subfolders acyclic, and that gap is why a
second identity (`sameMark`) exists. The engine adds the order, enforced by dependency-cruiser:

| Order | Folder | Unit | Holds |
| --- | --- | --- | --- |
| 1 | `types/type/` | representation | the `Type` union (three new kinds, 2.1), printing (`type-text.ts`), the seam interface (`type-rules.ts`), the qualifier orders (`mark-orders.ts`) |
| 2 | `types/identity/` | identity | keys and identity (`type-keys.ts`, `identity.ts` less its two assignability relations), recursive graphs (`recursive-types.ts`, `recursive-terms.ts`), `UnfoldingPairs` |
| 3 | `types/algebra/` (new) | algebra | the normal-form constructors, the derived descriptor, and the queries (3) |
| 4 | `types/parts/`, `types/written/`, `types/variance/` | construction | substitution and rebuilding, resolving written types, reducing computed types, widening, variance |
| 5 | `types/properties/` | properties | the one walker and its folds (4.6) |
| 6 | `types/fitting/` | conversion | fitting and the one join |
| then | `types/inference/`, `types/traits/`, … | as today | consumers |

- **`types/unions/` dissolves.** Its constructors go to the algebra, its joins to `fitting/join.ts`,
  widening to `parts/widening.ts`, and `==` decisions to the algebra's disjointness (4.4).
- **The architecture doc** records the order in its `types/` row and in Layers, in the commit that
  adds `types/algebra/`. `.dependency-cruiser.mjs` gets the sublayers in `checkerLayers` (today
  `types` is one entry, `layerModules` lines 210–216).

### 1.2 The seam: what the algebra reads of declarations

The algebra reads no declaration. What it needs comes through `TypeRules`
(`types/type/type-rules.ts`), the existing seam that "the checker implements once
(`wiring/program/program-type-rules.ts`) and hands to every constructor". It already carries
`absorbs`, `associatedType`, `fieldType`, `keysOf` and `mappedType`, and its banner already states
the stand-in rule for re-entrant questions (`foundation/structures/entries/`).

| `TypeRules` member | Today | Change |
| --- | --- | --- |
| `meets(type, any)` | two relations: `absorbs` (`resolution/conformance/trait-objects.ts:58`, through `TypeRules`) and `meetsAny` (`:49`, through `Fitting`) | **one** member; both answer "every trait of this `any` is met by this type". The answer is an `Answer` (3.1), "not yet" for a type with open variables |
| `varianceOf(entity)` | on `Fitting` (`fit/index.ts:134`) | moves to `TypeRules`: the algebra orders nominal instances by it |
| `memberUnionOf(type)` | on `Fitting` (`fit/index.ts:126`, 27 callers in 13 folders) | moves to `TypeRules`: a member parameter's union |
| `partsOf(nominal)` | none (each consumer reads `checker.fieldsOf`/`variantsOf`) | new: required fields and variants with their payload types, substituted, for emptiness (Rule 8) |
| `constraintsOf(parameter)` | `knownConstraints` (`traits/known-constraints.ts:68`) | new member over it: a type parameter's `any(…)` bounds (Rule 1's table) and whether its constraint guarantees a product or a member |
| `boundOf(computed)` | none | new: an unreduced computed type's bound (`keyof(S)` below `String`, B129; `S[K]` below its entry; a type `match` below the union of its cases) |
| `traitImplies(a, b)` | `constraintsImply` and `rulesImply` (`traits/constraint-implication.ts:28`, `known-constraints.ts:374`) | new member over them, for `any(X) & any(Y)` normalizing after inclusion |
| `associatedType`, `fieldType`, `keysOf`, `mappedType` | as today | unchanged |

`Fitting` keeps only what conversion needs: `shapeOf`, `metInstantiation`, `qualifierOf`.

### 1.3 Who reaches the engine, and how

- **Inside the checker:** construction and conversion call the algebra's functions directly
  (layers 4 and 6 import layer 3). Inference, traits, resolution, rules and constructs call them
  too, with the `TypeRules` they already hold (`context.typeRules`).
- **Outside the checker:** lowering and the editor reach type questions through the checker's
  surface. The surface gains `types/algebra/index.ts` (the public API in 3) and loses
  `unions/unions.ts` and `unions/union-members.ts` (census §5, surface list).
- **Caches** (3.6) live per checker for answers that read the seam, and globally for answers that
  read structure alone, as `typeKeys` and `parts/` caches do today.

## 2. Representation changes (`types/type/`)

### 2.1 New kinds of `Type`

| Kind | Fields | Built by | Reaches |
| --- | --- | --- | --- |
| `meet` | `parts: readonly Type[]` (two or more, none a meet) | `meetOf` only (3.2) | only where a part can't reduce: a type parameter, an inference variable or an unreduced computed type (`T & Int`, `T & any(C)` for `T` not known to meet `C`). A meet of concrete types always reduces (3.3) |
| `difference` | `of: Type`, `minus: Type` (a union of testable types, 3.3) | `differenceOf` only | `Int - 0`, `String - "a"`, `any(Stringable) - Int`, `T - None`, and narrowing results (`Int - 1 \| String`) |
| `variable` | `site` (the inference site, for deterministic order and for messages), `standing` (the declaration it instantiates), `within?` (a member parameter's union) | inference only (`types/inference/variables.ts`) | inside an open system. It replaces today's twin `{ ...parameter }` copies and the fake `Placeholder` declaration kind (`type/index.ts:226`) |

- **Every switch over `Type['kind']` handles the new kinds.** There are 32 switches in 24 files,
  and 21 of them take a silent `default` (census §4). Each one that must see a new kind becomes
  compile-checked: the representation-level ones move to a typed table
  (`satisfies Record<Type['kind'], Handler>`, `foundation/structures/kind-table.ts`) as AGENTS asks
  for an open set of handlers. They are `typeChildren`, `withTypeChildren`, `withListedParts`,
  `withPartsTaken`, `partsMapped`, `structureKeyOf`, `spelledKindKey`, `typeText`, `heldPartsOf`,
  `holds` (finiteness), `isDisposable`, `ownSendability`, `json-forms#form`, lowering's `reference`
  and `ownKeyType`. The others decide per kind, and get a meet or difference case only where a
  narrowed value can reach them.
- **The error type means an error again.** It means at least 11 things today (forms-deep). "Not
  yet" becomes an `Answer` (3.1), never a type, and an unknown variable is a `variable`.
- **`AnyType.traits` is a set:** sorted by the trait's qualified name and deduplicated by the
  constructor (`anyOf`, 3.2), so `any(X & Y)` and `any(Y & X)` are one key.
- **Names (proposal 20)** add nothing here yet: function types have no names (§6.4) and tuples have
  none until proposal 20. Rule 1's rule is fixed now for proposal 20: names decorate the written
  type and are left out of its key (2.2).
- **Fractional literal types (proposal 6)** extend `LiteralType.value` then. The algebra keeps them
  as one opaque atom per exact decimal (3.4), so this proposal only reserves the place.

### 2.2 Identity stays key-based

Proposal 21's note 3 asks for interning by normal form, so that "set equality stays one pointer
comparison". The codebase already interns by key: `typeKeys.typeKey` (`identity/type-keys.ts:93`)
keys each node by its structure, memoized, and `sameType` (`identity/identity.ts:26`, 104 callers)
compares keys. The design reuses it rather than hash-consing every `Type` object, which would
touch the 336 files that import `type/index.ts`:

- **Normal form at construction** makes equal sets build equal structures in every case the
  constructors normalize (3.2). So `sameType` is set equality for those, at the cost of one key
  comparison.
- **Normalizing is partial by design.** `(Int | String, Bool)` and `(Int, Bool) | (String, Bool)`
  hold the same values, and no affordable normal form makes every such pair one structure (CDuce and
  Elixir don't try). The union constructor factors products that differ in exactly one position,
  which covers what code writes. Where a question needs exact set equality, it asks `equivalent`
  (3.2), with the key comparison as its fast path.
- **So `sameType` stays the identity** that tables, caches and lowering key by. Semantic questions
  ask the algebra. This corrects note 3's "one pointer comparison" to "one key comparison, exact up
  to the normal form" (open point 1, section 9).

## 3. The algebra (`types/algebra/`)

### 3.1 Answers

```ts
/** Whether a question about types holds: "not yet" while it depends on a type not known yet. */
export type Answer = { readonly kind: 'yes' } | { readonly kind: 'no' } | NotYet;
export interface NotYet { readonly kind: 'notYet'; readonly cause: 'pending' | 'budget' }

/** Emptiness, with a value of the type when it has one (for exhaustiveness messages). */
export type Emptiness =
  | { readonly kind: 'empty' }
  | { readonly kind: 'inhabited'; readonly witness: Witness }
  | NotYet;
```

- `cause` lets a caller word the message: "write the type" for `pending`, "the question is too
  large" for `budget` (Rule 2).
- **No question binds a variable.** A `variable` is open to the algebra, and any answer it would
  decide is "not yet". Binding stays inference's job (6).
- **A witness** is a value description built from the descriptor (`Err(…)`, `0`, `false`), used by
  exhaustiveness in place of `witnessText`'s shape walk where the algebra answers.

### 3.2 Public API

`types/algebra/index.ts` is the only entry. `rules` is the `TypeRules` seam (1.2).

| Function | Answers | Replaces (4) |
| --- | --- | --- |
| `unionOf(members, rules): Type` | the normal-form union: flattened, error absorbing, `Never` dropped, members below another merged (Rule 4), `true \| false` as `Bool`, products differing in one position factored, members ordered deterministically | `unions/unions.ts` `unionOf`, `unionOfNormalized`; `union-members.ts` `normalizedMembers`, `distinctMembers`, `mergedLiterals`; the union renormalizing inside `recursive-terms.ts` (with `absorbs: () => false`) |
| `optionalOf(type, rules): Type` | `type \| None` | `unions/unions.ts` `optionalOf` |
| `meetOf(a, b, rules): Type` | the meet: reduced where possible (3.3), else a `meet` node | new; today's partial meets (`literalPart`, `downcastOf`, `memberTaken`) |
| `differenceOf(a, p, rules): Type` | the difference: reduced where possible, else a `difference` node | `withoutMembers`, `remainingType`, `leftOf`, `presentType` |
| `anyOf(traits, rules): Type` | `any(…)`: traits as a set; implied traits dropped (`traitImplies`) | the raw `any` constructions (census §1.6) |
| `isEmpty(type, rules): Emptiness` | the primitive | `hasValues`-like checks spread through patterns (`heldNoValue`), Rule 8 |
| `isBelow(a, b, rules): Answer` | every value of `a` is a value of `b` | `isAssignable`, `isAssignableInvariantly`, `assignableWith`, `neverFutureFits`, `resultAssignable`, `functionFits`, `sendFits`, `holds` where it means inclusion |
| `equivalent(a, b, rules): Answer` | same set; key comparison first | the semantic uses of `sameType` (only those: 2.2) and `equalTypes` on concrete types |
| `areDisjoint(a, b, rules): Answer` | no shared value | `comparable`, `comparableAsMembers`, `isLiteralLike`, `decidedEquality`, `literalsOf`, `mayHold` |
| `mayBeNone(type, rules): Answer` | `type & None` not empty | `presentType` as a test, `presentPart`, `fitOf(None, T)` (D4), lowering's `holdsNone` (`lowering/flow/operations.ts:135`), `signature-help.ts:63` |
| `presentPart(type, rules): Type` | `type - None` | `presentType`, `optionalInner`, `presentPart` (`common-type.ts:58`) |
| `narrowed(subject, cover, holds, rules): Type` | `subject & cover` where a test holds, `subject - cover` where it fails | today's union-only selection (`memberTaken`, `leftOf`) |
| `constructorsOf(type, rules)` | what exhaustiveness splits a type into: union members, `true` and `false`, an enum's non-empty variants (Rule 8), one tuple, or open (`Int`, `String`, a difference, `any(T)`, a type parameter) | `exhaustiveness/shapes.ts` `ownConstructors` and `declaredConstructors` |
| `withoutDifferences(type, rules): Type` | the type a value is laid out as: every `A - P` read as `A` (Rule 6, "a value of `A - P` has `A`'s") | new; for lowering's type table and member tests (8) |
| `baseOf(type)`, `literalBase`, `hasOneValue`, `writtenLiteral` | literal helpers | moved unchanged from `unions/` |

- **One function per question, all pure.** Each takes `rules`, reads the per-checker cache through
  it (3.6), and builds results through the constructors.
- **`Never` and `Unit`** stay the primitives `neverType` and `unitType`. The empty union is
  `Never`, and the constructors return `neverType` for any empty result.

### 3.3 Reduction rules for meets and differences

Built by `meetOf` and `differenceOf` only, so substitution reduces them by rebuilding through them
(`parts/substitution.ts` already rebuilds unions through `unionOf` in `mapChildren`).

- **A meet distributes over unions** and reduces per component of the descriptor: literals and
  intervals intersect, nominal instances meet argument-wise by variance (an invariant argument must
  be equal, else empty), `any(X) & T` for a concrete `T` is `T` where `T` meets `X` (else empty),
  and `any(X) & any(Y)` is `any(X & Y)` after inclusion (Rule 6).
- **A meet stays a `meet` node** only where a part is a type parameter, a variable or an unreduced
  computed type, and the other part isn't known to be above it. `T & any(C)` for `T is C` is `T`.
- **A difference's right side is testable**, a union of literals, `None`, type names as a pattern
  writes them, `any(X)` and tuples of these (Rule 6). Resolution checks a written `-` against that
  (`written/`), and narrowing only builds covers that meet it, so the algebra asserts it rather
  than reporting it.
- **A difference reduces** where its result is a normal form: `Int? - None` is `Int`,
  `(Int | String) - Int` is `String`, and `Bool - true` is `false`. It stays a `difference` node
  where the descriptor can't name the rest as a type: `Int - 0`, `String - "a"`,
  `any(Stringable) - Int`, `T - None`. Nested differences flatten: `(A - P) - Q` is `A - (P | Q)`.
- **Variant atoms are internal** (open point 2). A test that proves one variant gives a meet with
  that variant's atom, and a failed one a difference by it. Assignability and field reads see the
  atom, so proposal 19's variant facts are meets as note 2 says. The printer shows the enum type,
  as proposal 19's Rule 3 says ("a variant stays no type").

### 3.4 The descriptor: how the algebra decides

Each type has a **descriptor**, derived from its normal form, never stored in it, and memoized by
its key (AGENTS: derive, never mirror). It is the CDuce and Elixir representation, one component
per kind of value. Emptiness of a descriptor is emptiness of every component:

| Component | Holds | Empty when |
| --- | --- | --- |
| bits | `None`, `Unit`, `true`, `false` | no bit set |
| integers | a union of intervals, so ranges are exact (B130) | no interval |
| strings | a finite set, or `String` minus a finite set | finite and empty |
| floats | `Float`, with fractional literal types (proposal 6) as opaque atoms below it, never decided disjoint from one another (Rule 10) | none |
| products | by arity: a union of tuples whose items are descriptors, with an optional opaque rest (proposal 12's packs) | every tuple has an empty item |
| nominal | per entity: instances whose arguments are ordered by the variance table, invariant ones as exact keys; emptiness from `partsOf` (required fields and variants after substitution), never from arguments, and never for an extern type (Rule 8) | per Rule 8 |
| enums | per entity: the set of variants, each with its payload descriptor | every variant empty |
| functions | atoms ordered by structure: parameters reversed, the result, then mark and sendability by their order (Rule 14.1) | never: an atom is never empty |
| any | open tags `any(T)` with trait sets, and the differences carved out of them | never (Rule 13: open) |
| parameters, variables, computed | opaque atoms: a type parameter below only itself, its constraints' `any(…)`s and unions holding it; a variable "not yet"; a computed type below its `boundOf` | never decided empty unless the constraint excludes `Never` |
| error | absorbing | never |

- **Recursive types** are descriptors over the graph `closeRecursive` minimized, decided with a
  `seen` set passed as an argument. That is `UnfoldingPairs`' coinductive guard
  (`identity/unfolding-pairs.ts`), reused, with no answer cached under an assumption that later
  failed (note 4).
- **The order of atoms is deterministic:** by qualified name, shapes by structure, type parameters
  and variables by their site's qualified name and position, never a counter (note 3). Type keys
  already order this way; the descriptor reuses the key order.
- **The representation stays private** to `types/algebra/` (note 2), so it can move from
  disjunctive normal forms to lazy BDDs, as Elixir did, without touching a caller.

### 3.5 Budget and performance

- **Cheap first checks** before any descriptor work: identical keys mean yes; different heads, with
  no union, `any`, parameter or variable involved, mean no.
- **Members grouped by head** when a union is built, so the merge-by-inclusion pass compares only
  members that can hold one another (Rule 4's cost note).
- **Lazy unions inside products:** a product's item stays a type until a question splits it.
- **The budget** counts the size and depth of the descriptors a question reads, never steps taken,
  so a cached answer can't change a verdict (Rule 2). Running out gives `NotYet` with
  `cause: 'budget'`.

### 3.6 Caches

- **Structural answers** (descriptor, normal form, key) read no declaration, so they are global
  memos keyed by the node, as `typeKeys` and `parts/type-parts.ts` keep theirs today
  (`foundation/structures/memo.ts`).
- **Answers that read the seam** (emptiness, below, meet results through variance, `partsOf`,
  `meets`) are per checker, in an entries table (`foundation/structures/entries/`). That gives them
  the revision handling and the stand-in for re-entrant questions the seam's banner already
  requires. The table is built in `wiring/program/program-type-rules.ts` beside the seam and
  reached through it, so no new parameter threads through callers.

## 4. What each existing unit becomes

The census (§2, §3) has every caller of each unit. "Delete" means its callers move to the named
replacement in the same commit.

### 4.1 Relations

| Unit | Becomes |
| --- | --- |
| `isAssignable`, `isAssignableInvariantly`, `assignableWith`, `neverFutureFits`, `resultAssignable` (`identity/identity.ts`) | delete; `isBelow`. The `{...fitting, exact, same}` literal at `fit/index.ts:182`, `:422`, `:493` goes with them. `Future<Never>` is the variance table's addition (Rule 11) |
| `functionFits`, `sendFits` (`type/function-types.ts`) | delete; the algebra's function atoms order by structure (3.4) |
| `kindAdmits` (`type/function-kinds.ts:63`) | stays: it is the marks chapter's "may code of this mark call that callee", not a set question. It reads `markOrder` as today |
| `markOrder`, `sendabilityOrder`, `QualifierOrder` (`type/mark-orders.ts`) | stay, as the variance table's ordered entry (Rule 14.1) and the join of ordered positions (Rule 5) |
| `sameMark` (`mark-orders.ts:94`) | delete; `sameType`. It existed because type-level readers couldn't reach identity, which the sublayers allow (1.1) |
| `holds` (`fitting/holds.ts`) | delete; per caller, `isBelow` where it reads inclusion, `fitOf` where it reads fitting (3 callers) |
| `relatedAsIs`, `orderedAsIs`, `convertsIntoAny`, `relatedThroughProposed` (`inference/relate.ts`) | stay as inference's binding relation (6.1). Their base cases with no variable call `isBelow`, and the four deferred `true`s answer `NotYet` (6.1) |
| `equalTypes`, `equalParts`, `equalUnion` (`inference/equal.ts`) | stay for equalities involving variables. On concrete types they call `equivalent`, which removes the pairing by position (B126) |
| `meetsAny`, `absorbs`, `absorbingMember` | one `TypeRules.meets` (1.2); `absorbingMember` (`union-members.ts:127`) becomes the union constructor's merge by inclusion |
| `mayHold`, `holdingMember` (`resolution/conformance/trait-objects.ts:151`, `check.ts:326,331`) | `areDisjoint` against the `any` member. Lowering's use (`values/members/holdings.ts`) stays a layout question (8) |
| `constraintsImply`, `rulesImply` | stay, behind `TypeRules.traitImplies` |
| `isOneMember`, `standsForMember` (`fitting/member-arguments.ts`), `isKeyWithin` (`traits/struct-keys.ts:179`) | `isBelow` against the member or key union. `keysOf` and `fieldTypeOf` stay as construction (`TypeRules.keysOf`). The direct calls that skip `TypeRules` (`constructs/loops/field-passes.ts:109,125,134`) move to it |
| `fitEqualSides`, `decidedEquality`, `isKnown` (`unions/equality.ts`) | `areDisjoint` and `isEmpty` decide "always false/true"; §10.2's legality rule (spec fix 3: one side a literal or `none`) moves to the equality construct (`constructs/expressions/`) |

### 4.2 Fit (`types/fitting/fit/`)

- **Fit stays the conversion layer:** "below, or one conversion" (Rule 1). Its as-is case asks
  `isBelow`. The three conversions stay: shape, async, and `(T,)` (`singleConversion`,
  `fit/index.ts:435`). Proposal 6 adds its literal step later.
- **Its `Fit` record keeps its shape** (`intoMember`, `intoAny`, optional, `converting` entries),
  read by lowering (`functions/fits/index.ts`, `resultFitBetween` ×4) and by
  `rules/lifetimes/dispatch.ts`. Entering a union or an `any` is inclusion to every set question,
  but the record still says how the value enters the target's layout, which lowering builds
  (open point 3).
- **`matched`, `retuples`, `ownConversion`, `convertedInto`, `intoOneMember`, `ownMember`,
  `membersConverting`, `intoAnyMember`, `intoMember`, `intoSeveral`** keep their roles. Their
  membership tests ask the algebra.
- **`fit/parts.ts`** (`fitsByParts`, `argumentsFitAs`, `functionFitsByParts`) reads variance from
  `TypeRules.varianceOf`.

### 4.3 Joins and widening

| Unit | Becomes |
| --- | --- |
| `commonType`, `presentJoin`, `firstHolder`, `optionalJoin`, `orWidened`, `joinWidened`, `withinOptional`, `optionalOver` (`unions/common-type.ts`) | **one** `joinOf(types, context)` in `fitting/join.ts`, over all the types at once (B125): the type every other one is below or converts into, the least wrapped winning, with §4.2's `None` exception and ordered positions joined by their order |
| `rebuiltAgreement`, `wholeWidened`, `insideWidened`, `deeplyWidened` (`rules/agreement.ts:134–171`) | `joinOf` and `widened` |
| `joinedLower` (`inference/fillings.ts:63`), `VariableBinding.join` (`binding.ts:107`, no caller) | `joinOf`; delete `VariableBinding.join` |
| `QualifierOrder.join` (3 callers) | stays, called by `joinOf` for ordered positions |
| `widened`, `plainFunctionsWidened` (`unions/widening.ts`) | **one** `widened(type, origin, rules)` in `parts/widening.ts`, by variance (Rule 11): covariant parts widen, contravariant never, invariant only for a value just built from literals (`origin`). This fixes B128 |

`??` joins through `joinOf` (B132). §4.3's agreeing values, settled type arguments (6.2) and
`let` all call `widened`.

### 4.4 Unions and differences

| Unit | Becomes |
| --- | --- |
| `unionOf`, `unionOfNormalized`, `normalizedMembers`, `distinctMembers`, `mergedLiterals` | `algebra.unionOf`. `unionOfNormalized` goes: a constructor that trusts its caller breaks normalizing at construction (8 callers move) |
| `baseOf`, `literalBase`, `literalsBase`, `literalOrBase`, `writtenLiteral`, `hasMember`, `hasOneValue` | move to `algebra/literals.ts` and `algebra/members.ts` unchanged |
| `membersOf` (`type/index.ts:346`, 59 callers) | stays in the representation: one level of a union's members |
| `optionalOf`, `optionalInner`, `presentType`, `presentPart`, `withoutMembers` | `algebra.optionalOf`, `presentPart`, `mayBeNone`, `differenceOf` |
| `remainingType` (`constructs/patterns/exhaustiveness/remaining.ts:18`), `leftOf` (`walk/members.ts:116`), `subjectPart` | `narrowed` and `differenceOf` (7) |

### 4.5 Construction

- **Raw construction sites build through constructors.** These are the seven raw parameter
  literals and two spreads, the three raw tuple sites, `nominalType` without its argument count,
  and the raw `any` and `match` sites (census §1.6; forms-deep §5.3). `primitiveType` returning a
  fresh object stays harmless, since identity is by key (2.2).
- **`parts/substitution.ts` and `mapChildren`** rebuild unions, meets and differences through the
  algebra's constructors, so a substituted `T - None` with `T = Int?` becomes `Int` (Rule 6).
- **`identity/recursive-terms.ts`** keys a recursive graph and, today, renormalizes its unions with
  `absorbs: () => false`, a second normalization. It uses `algebra.unionOf` instead, so there is one
  normal form (2.2).
- **`parts/computed-reduction.ts`** stays the one dispatch to `TypeRules`' reductions. An unreduced
  computed type's bound comes from `TypeRules.boundOf` (1.2).
- **`variance/`** stays the one home of variance (`variance.ts`, SCC fixpoint per declaration).
  It gains a per-form table for the structural kinds (tuple items and shape fields covariant,
  function parameters contravariant and results covariant, marks and sendabilities ordered, and a
  function's pack contravariant like its other parameters). The five encodings that hard-code it today read that table (note 6;
  forms-deep §4): `UsageWalk.walk` (which derives variance), `fitsByParts`, `partPairs` (which
  lowering and lifetimes rebuild values by), `equalParts`, and `assignableWith` with
  `functionFits` (deleted, 4.1). They disagree today on marks and sendabilities (invariant in
  `UsageWalk`, ordered in fitting) and on packs (contravariant in `UsageWalk`, "same" in fitting);
  the table settles both. It gains its fourth entry, "ordered", for `Fn`'s `Kind` and `Send`
  (Rule 14.1), plus `Future<Never>` inside every `Future<T>` (Rule 14.6).

### 4.6 Properties: one walker, four folds

Proposal 21's note 7. Seven walkers answer "what a value holds" today: `heldPartsOf`/`walkHeld`
(`properties/held.ts`), `writtenPartsOf`/`writtenTypesOf` (`value-kinds.ts`), `opaquelyNamed`
(`rules/parametricity/opaque-types.ts`), finiteness `holds` (`finiteness.ts`), and the Definition's
own `reachesDisposable` (`src/definition/tables/types.ts`).

- **One walker** in `properties/value-walk.ts`: the parts of a type a value holds, over the
  descriptor's components, with the cycle guard `properties/` already has.
- **Folds over it**, each answered once per type in the per-checker entries table:
  - sendability (`isSendable`, `isInert`, `isCapturableBy`, `capturedSend`, `relevanceOf`, the six
    ways);
  - disposability (`isDisposable`, `disposalOf`'s reach, `Checker.reachesDisposable`);
  - the data kind (`valueKindsOf`, `heldKindsOf`, `composedKindsOf`, `declaredKindsOf`,
    `walkedKindsOf`, fixing B134's two kinds);
  - encodability (`rules/boundary/json-forms.ts`, whose order-dependent cache is B133).
- **A meet folds as its stronger side and a difference as its `of`** (Rule 6, "what they hold"). A
  difference's decoder checks membership: `code: Int - 0` refuses `0` (`json-forms`).
- **The Definition's `reachesDisposable`** stays: the runtime recomputes it from Definition types,
  which never see a checker type.

## 5. What to reuse, not rebuild

| Need | Existing unit | Where |
| --- | --- | --- |
| memoizing derived data | `memo`, `SequenceMemo`, `RevisionMemo` | `src/foundation/structures/` |
| per-checker answers with revisions and re-entrant stand-ins | entries tables | `src/foundation/structures/entries/` |
| kind dispatch tables | `kind-table.ts`, `Handlers` | `src/foundation/structures/`; docs/reuse/structures-and-invariants.md |
| identity and keys | `typeKeys`, `sameType` | `identity/type-keys.ts`, `identity/identity.ts` |
| recursive types | `closeRecursive`, `unfolded`, `UnfoldingPairs` | `identity/recursive-types.ts`, `type/computed-types.ts`, `identity/unfolding-pairs.ts` |
| substitution and rebuilding | `substitute`, `mapChildren`, `typeChildren` | `parts/` |
| the program's rules for types | `TypeRules`, built once | `type/type-rules.ts`, `wiring/program/program-type-rules.ts` |
| variance | per-declaration fixpoint | `variance/variance.ts` |
| qualifier orders | `markOrder`, `sendabilityOrder` | `type/mark-orders.ts` |
| bounds and settling | `BoundStore`, `settleOne`, `CallSystem.fix`, `fixToward`, `fixDefaults`, `leastAllowed` | `types/inference/` (6) |
| records rewritten once a scope settles | `BodyChecker.#keep`, `scopes.recorded`, `whenSolved` | `wiring/body/` (6.2) |
| deciding after settling | `completeCall` re-fits arguments with solved types | `resolution/applying/applied-call.ts:127–157` (6.1) |
| exhaustiveness and its witnesses | Maranget usefulness `analyze`, `witnessText` | `constructs/patterns/exhaustiveness/` (7) |
| what a pattern names or selects | `pattern-types.ts` | `written/pattern-types.ts` (7) |
| type printing | `typeText` | `type/type-text.ts` |
| generated types in tests | the type test kits | `identity/recursive-types.test-kit.ts`, `recursive-bisimulation.test-kit.ts`; docs/reuse/testing.md |

## 6. Inference: "not yet" and use-site inference

### 6.1 "Not yet" (Rule 2)

- **The four deferred `true`s in the relation** answer `NotYet`: `intoOneMember`
  (`inference/relate.ts:203`), `relatedByParts` (`:220`, with its sibling in `equal.ts:71`),
  `relatedThroughProposed` (`:282`) and `givesNothing` (`equal.ts:174`). The fifth,
  `BoundStore.#deeper` (`bounds.ts:357`), keeps the pair pending.
- **"Decide later" already has its mechanism:** after settling, `completeCall` re-fits every
  argument with the solved types (`applied-call.ts:127–157`). A `NotYet` at binding time is that
  promise made explicit, so no new pass is needed. What changes is what callers do with it:
  - a warning-only check (the "always true/false" producers, 7) stays silent;
  - a choice made now (overload choice in `resolution/choosing/applicability.ts`, a member read)
    first settles what it waits on through the existing `CallSystem.fix` and `fixToward`, then
    reports "write the type" (`pending`) or "too large" (`budget`).
- **Probes leave no state** (B124): `MatchNotes` (`inference/notes.ts`) move onto `BoundStore`'s
  undo log (`mark`/`rollback`, `bounds.ts:140,145`), so a failed candidate's notes roll back with
  its bounds.

### 6.2 Use-site inference (Rule 3)

Nothing spans statements today (engine-inference-syntax §2). Every statement suspends its
constraint scope (`BodyChecker.statement`, `wiring/body/body-checker.ts:359`), and
`checkVariableDeclaration` (`constructs/statements/variables.ts:186`) fixes a local's type at its
own statement. The design builds on the scope machinery rather than beside it:

- **An open local:** where a declaration's initializer settles with variables nothing decided (an
  empty `[]` or `[:]`, a call such as `holder()`), the local's type keeps those `variable`s instead
  of reporting 5300 (`collections/literals.ts:47–50`, `:172–176`).
- **A block system** owns them. It is one `CallSystem`, opened by `BodyScopes` for the block that
  declares the local and closed when the last local holding the variable leaves scope
  (`const ys = xs` shares it; Rule 3). A statement's own scope copies the block system's
  variables in as unknown (the `copying` adoption candidates use already,
  `applicability.ts:77`). On settle it commits back the bounds it added to them, and settles only
  its own variables.
- **Bounds by position** use the existing match kinds (`inference/matching.ts`): `match` adds a
  lower bound where a value flows in, `expect` an upper bound where it is read into, and
  `matchExactly` settles against a concrete exact type. `matchReceiver` changes. Where the
  receiver's variable is the callee's own parameter being inferred, it relates that parameter to
  the open variable (`BoundStore.relate`, `bounds.ts:158`) instead of `give`ing it the receiver's
  type. So `xs.push(1)` and `push(&xs, 1)` bound alike (Rule 3, §6.2).
- **A bound records its site.** `Bound` gains `site`, so "uses no type allows" names the earlier
  use (Rule 3).
- **Settling uses `settleOne` as is,** §8.1's five steps (engine-inference-syntax §1.4), with the
  join step calling `joinOf` (4.3) and settled arguments `widened` (Rule 11). Marks settle by
  `leastAllowed` and `settlesLeast`. One step is new for "no bounds": the variable settles to
  `Never` unless it reaches an escaping record (an inferred result, a parameter default, a lambda
  result), where 5300 is reported at the literal (Rule 3, review round 4).
- **Records rewrite on settle.** Today only the `types` and `expected` tables go through `#keep`
  and `scopes.recorded`. Declared types (`VariableScope.declare`, `variables.ts:87`), targets,
  assigned parts, fits, patterns, iterations, functions, calls' type arguments and literal fields
  (`surface/checked-body.ts:255–345`) go through it too, so no fact keeps a variable after its
  block settles.
- **`closed()`** (`wiring/body/body-scopes.ts:254`) strips only variables of finished systems, not
  the open block system's.
- **Lowering and hovers read settled facts only.** Lowering already reads error-free bodies
  through the facts table (`wiring/body/facts/index.ts`), so it sees settled types. Hovers read the
  settled block (note 8).

## 7. Patterns, tests and exhaustiveness

Today's code: engine-narrowing-consumers §1–§2.

- **Covers.** `written/pattern-types.ts` gains `coverOf(pattern) → { covers, surely }`. `covers` is
  the type a test checks, and `surely` is the part every value of which matches. A failed
  `x is Ok(1)` still leaves `Ok` values, so a failure subtracts `surely` (engine-narrowing-consumers
  §4, a gap in both proposals this closes).
- **Member selection** (`walk/members.ts` `candidates`, `memberTaken`, `leftOf`; `selections.ts`
  `namesOtherType`, `literalPart`; `downcastOf`, `literalThroughAny`) becomes `meetOf(subject,
  covers)` per part. One rule says what a pattern selects, for unions, literals, `any` and every
  other kind.
- **What remains after a case** is `differenceOf(subject, surely)`, replacing `remainingType`,
  which today returns `Int | String`, `Bool` and `any Stringable` where Rules 7 and 14.4 give
  `Int - 1 | String`, `false` and `any(Stringable) - Int`.
- **"Always true/false"** (5421) has one producer: `isEmpty(meetOf(subject, covers))` gives "always
  false", `isEmpty(differenceOf(subject, surely))` gives "always true", and `NotYet` stays silent.
  It replaces the five never-matching producers, the or-pattern one, `decideComparison` and
  `decidedEquality` (engine-narrowing-consumers §1.6).
- **Exhaustiveness keeps Maranget** (`exhaustiveness/exhaustiveness.ts:116`, `analyze`) for nested
  patterns and its witness messages. `signatureOf` asks `constructorsOf` (3.2), so `Bool` is
  `true | false` (Rule 7), an empty variant needs no case (Rule 8), a range on `1 | 2 | 3` selects
  by value (B130, through integer intervals), and an `any(T)` is covered only by `_` (Rule 13).
  This answers Rule 1's "the subject is below the union of what the cases cover" for nested
  patterns too (open point 7).
- **The cost note** that `remainingType` calls `analyze` cases × members times goes: a difference
  is one algebra question.

## 8. Lowering and the editor

- **A meet never reaches lowering:** lowering sees instantiated types (compiled per instantiation,
  §8.1), and a meet of concrete types always reduces (3.3). The type table's `reference`
  (`lowering/tables/type-table/index.ts:142`) treats it as unreachable, as it treats `parameter`.
- **A difference lowers as its `of`:** `reference`, `holdingOf` (`values/members/holdings.ts:49`),
  `outOfUnion` (`values/members/index.ts:82`) and `branchOnMembers` (`values/members/tests.ts:31`)
  key members by `withoutDifferences` (3.2). So `Int - 1 | String` lays out as `Int | String`.
- **`holdsNone`** (`lowering/flow/operations.ts:135`) calls `mayBeNone`.
- **Codegen** is untouched: it sees Definition types only.
- **The editor** prints through `typeText` (hover, inlay hints, signatures, completion) and reads
  `presentType` in `signatures/signature-help.ts:63`, which moves to `presentPart`.

## 9. Syntax and tools

engine-inference-syntax §5 has today's code.

- **Parser** (`compiler/parser/grammar/types.ts`): `typeLevels` grows from `union`, `postfix` to
  `union`, `meet`, `difference`, `prefix`, `postfix`, Rule 6's grouping. `-` between types is the
  difference, while a `-` before an integer stays a negative literal type, and a `-` at a line's
  start stays proposal 5's item marker.
  - **The call-like `any(…)`** parses its operand as a trait expression joined by `&`; `any(X, Y)`
    and `keyof(A, B)` are errors suggesting `any(X & Y)` and `keyof((A, B))`.
  - **The bare `any`** stays one node (`AnyType.traits`, already parsed as the whole run
    `parseAnyType` takes, `?` covering the unit). The node records its form, so the printer and the
    formatter know it was bare.
  - **Constraints:** `parseConstraints` (`grammar/parts/constraints.ts:20`) reads one type, since
    `&` is now a type operator. A meet of traits after `is` means both constraints, which is what a
    meet of traits means anywhere (open point 5).
- **The grouping function** splits a bare `any`'s names at the first that isn't a trait. It lives in
  `written/` (it needs resolution), and resolution calls it. The formatter can't import the checker
  (`.dependency-cruiser.mjs:77`), so it receives the split as data (open point 4):
  `compiler/compile` gains an entry that checks a module and returns each bare node's split.
  `ista fmt` (`cli/commands/fmt.ts`, which may import `compiler/compile`) and the language server's
  formatting (`editor/lsp/providers/formatting.ts`, through the language service) pass it to
  `formatModule`. With no checked program they pass nothing, and the bare form stays as written.
  Proposal 6's alias rename uses the same handoff later.
- **Syntax nodes** (`compiler/syntax/types/index.ts`): `MeetType { parts }`, `DifferenceType { of,
  minus }`, and a form flag on `AnyType` and `KeyofType`. The kind table `writtenTypeKinds` forces
  every consumer to list them.
- **Words** (`compiler/syntax/tokens/`): `keyof` moves from `contextualWords` to `keywords`.
  `typeWords` and completion's word lists (`editor/language-service/completion/places/type.ts`,
  `places/grammar/words.ts`) and semantic tokens follow. `any` stays contextual.
- **Type arguments** (§8.1, `grammar/expressions/postfix.ts:50`): `namesTypesOnly` accepts
  `keyof(…)` always, `any(…)` with a capitalized operand, and `&`, `-` inside.
- **Printers:** `typeText` prints `any(X & Y)`, `keyof(S)`, `A & B` and `A - B`, keeps a bare
  unit's grouping where a `?` spans a split (`(any(X) & T)?`), and drops `keysText`'s unwritable
  `keyof S except "a"` for `keyof(S) - "a"`. The formatter's `typePrinters` (`formatter/types.ts`)
  print the call-like forms. The test-only precedence printer
  (`parser/grammar/type-precedence.test-kit.ts`) learns the new levels.
- **VS Code grammar** (`.vscode/extensions/ista/syntaxes/ista.tmLanguage.json`): `keyof` joins a
  keyword pattern, as `test/vscode-grammar.test.ts` requires of reserved words.
- **Respelling:** `ista fmt` rewrites the `.ista` sources (std 1, tests 94 `any`, 26 `keyof`). The
  about 157 spellings inside `.test.ts` strings are a scripted edit, since `fmt` doesn't reach them
  (engine-inference-syntax §5.8).

## 10. What proposal 19 needs, and what stays its own

| Proposal 19 needs | The engine gives |
| --- | --- |
| the type where `x is P` holds or fails | `narrowed(subject, covers, holds)` with `coverOf`'s `covers` and `surely` (7) |
| `or` holding: either test's narrowing | `unionOf` of the two (a union, not a join: proposal 21's Rule 5 forbids building unions only in joins) |
| `x == none`, `x != none` | `narrowed(subject, None, …)`, `mayBeNone`, `presentPart` |
| always true or false, and a `case None` made unreachable | the one producer (7) |
| `??`, `?.`, `x?` on a non-optional warn | `mayBeNone` answering no |
| variant facts | meets with variant atoms, printed as the enum (3.3) |
| printing narrowed types | `typeText` with `-`, `&` and `any(…)` |
| lowering a narrowed read | `withoutDifferences` for layout (8) |

**Proposal 19's own work,** which isn't type algebra: where a test holds (deriving the region from
the tree, as its note 2 says), early exits (no block type is recorded today), which names may
narrow, `is not` syntax, `==` with a `none` side as a test, the flow builder's `readAlong` step,
the variant field read, and the fact store shared with proposal 12.

**Gaps the scouts found between the proposals** (engine-narrowing-consumers §7). The engine
settles the type-algebra ones:
- Proposal 19's note 3 reads `members.ts` and `remaining.ts`, which become `narrowed` and
  `differenceOf` here.
- `x is not None` on a `T?` with `T` a type parameter reads `T - None` in a generic body, and `T`
  once instantiated (Rule 6).
- Variant facts as meets against proposal 19's "a variant stays no type": internal atoms printed as
  the enum (3.3).

The rest are proposal 19's to settle in its planning: a region store derived from the tree versus
proposal 12's scoped store; early exits from an `else` or a `match` case and after a `while`;
comprehension filters and case guards as regions; and a `const` whose type arguments are still open
when it is narrowed.

## 11. Tests

Proposal 21's note 9, placed:

- **Set laws** in `types/algebra/*.test.ts` with fast-check over a small finite universe of types:
  Boolean-algebra identities, the order agreeing with meet and union, and differences partitioning
  the subject.
- **The naive twin:** a plain-DNF engine with no fast paths, in `types/algebra/naive.test-kit.ts`,
  that every answer must agree with.
- **The oracle:** the run time's own pattern matcher deciding which value is in which type, by
  compiling `x is P` probes for the finite universe through `compiler/compile`. It belongs in the
  `slow` vitest project, beside the golden sweeps.
- **Substitution preserves below:** type parameters instantiated with generated types, `Never`
  among them.
- **Probe purity:** a failed probe leaves `BoundStore` and the notes as they were.
- **Budget cases** answering `NotYet` with `cause: 'budget'`, the same cold and warm.
- **Every behaviour row** of proposal 21, as `.test.ista` cases by area.

## 12. Order of the work

Structure before behaviour, and the risky unit first. Planning decides the phases; these are the
dependencies:

1. **Structural, no behaviour change:**
   - the `types` sublayers in dependency-cruiser (1.1);
   - the seam consolidated (`meets`, `varianceOf`, `memberUnionOf` into `TypeRules`; `Fitting`
     slimmed);
   - `sameMark` gone;
   - the compile-checked kind tables (2.1);
   - raw construction sites through constructors (4.5);
   - the variance table as the only variance.
2. **Representation and algebra:** the three kinds, the descriptor, the queries and constructors,
   with the law tests and the naive twin, and no caller yet. This is where an invalidating
   discovery would surface, so it goes first among the behavioural work.
3. **Relations onto the algebra:** 4.1–4.4, one group per commit, each carrying its behaviour rows
   (B123, B125–B129, B131, B132, B135, B136).
4. **Properties fold** (4.6; B133, B134). Independent of 3 once 2 lands.
5. **Patterns and exhaustiveness** (7; B130, Rules 7, 8, 13, 14.4). After 3.
6. **Inference:** "not yet" (6.1), then use-site inference (6.2). After 3.
7. **Syntax and tools** (9). Independent of 2–6 except the printing of the new kinds. It can run
   beside them from the start.

## 13. Open points for review

Each is a choice this design made where the proposal was silent or couldn't be followed as
written.

1. **Identity stays key-based** (2.2). Note 3's "one pointer comparison" becomes one key
   comparison, exact up to the normal form, with `equivalent` for exact set equality.
2. **Variant atoms are internal** and print as their enum (3.3). This reconciles note 2 with
   proposal 19's Rule 3.
3. **`Fit` keeps recording entry into a union or an `any`** as layout for lowering, though both are
   inclusion to set questions (4.2).
4. **The formatter gets the bare-`any` grouping as data** through `compiler/compile`, since it may
   not import the checker (9). Proposal 21's "one grouping function shared by the checker and the
   formatter" is one function in the checker, with its result handed over.
5. **`&` after `is` is the meet,** and constraints parse as one type (9). It means "meets both", as
   it does today.
6. **Lowering never sees a meet,** and lays out a difference as its `of` (8).
7. **Exhaustiveness keeps Maranget,** fed by `constructorsOf` (7), rather than a literal "below the
   union of covers". The answer is the same, and it keeps the witnesses and nested patterns.
8. **Inference's "not yet" reuses the post-settle refit** (6.1) instead of a new pass.
9. **Use-site inference is a block-level `CallSystem`** built from the existing scope, bound and
   record machinery (6.2). Its new parts are bound sites, record rewriting for every fact table,
   and the escape check for 5300.
10. **A function's pack is contravariant** in the one variance table (4.5), settling today's
    disagreement (contravariant in `UsageWalk`, "same" in fitting) as its other parameters are.
