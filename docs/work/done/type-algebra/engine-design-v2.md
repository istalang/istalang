---
description: version 2 of the implementation path for proposal 21's type engine, answering engine-design-review.md — its units and the layer moves they need, its public API, the functions to build, every existing unit it replaces or moves, the units to reuse, the syntax and tool work, what proposal 19 needs from it, and the order of the work — read before planning or implementing proposal 21, or before building proposal 19 on it
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-21
tags: [type-algebra, design, proposal-21, proposal-19]
---

# Type engine: design and implementation path, version 2

This doc is the design behind `docs/proposals/done/21-type-algebra.md` (the contract) and the base
proposal 19 (`docs/proposals/done/19-narrowing.md`) builds on. It names the units to build, the API
other units call, what each existing unit becomes, and what to reuse. It is written to be reviewed
for DRY and cohesion before any code is written. It supersedes version 1 (`engine-design.md`) and
answers its review (`engine-design-review.md`), whose section numbers refer to version 1.

The evidence is in `research-raw/`, all verified against the code on 2026-11-20:
`engine-census.md` (every unit, its size and its callers), `engine-inference-syntax.md`
(inference, settling, records, syntax, printers) and `engine-narrowing-consumers.md` (patterns,
exhaustiveness, proposal 19's needs, lowering and editor consumers). File paths below are under
`src/compiler/checker/` unless they start with `src/`. Caller lists aren't repeated here; the
census has them per unit.

## 1. The shape

### 1.1 Units and their order

Proposal 21's note 1 asks for three units: algebra, construction and conversion. They sit in the
`types` layer, which today has no internal order. Only Biome's `noImportCycles` keeps its files
acyclic, and that is not folder order: that gap is why a second identity, `sameMark`, exists. The
engine adds the order, enforced by dependency-cruiser (`checkerLayers`, where `types` is one entry
today, `layerModules` lines 210–216):

| Order | Folder | Holds |
| --- | --- | --- |
| 1 | `types/type/` | the `Type` union (three new kinds, 2.1); primitives, with `literalBase`, `baseOf` and `hasOneValue`; one-level walking and rebuilding (`type-children.ts`) and the reduction dispatch (`computed-reduction.ts`); the union core (`normalizedMembers`, with `absorbingMember` until step 4 drops it, 2.3); the seam interface (`type-rules.ts`) and `Answer` (`answers.ts`, 3.1); the qualifier orders (`mark-orders.ts`, with `persistenceOf` and the one `simpleMark`); the per-form variance table (`form-variance.ts`, 4.5); `isHandleDeclaration` |
| 2 | `types/identity/` | keys and `sameNormalForm` (2.2), with `hasMember` and `literalsBase`, which compare by key; recursive graphs (`recursive-types.ts`, `recursive-terms.ts`); folding; `UnfoldingPairs` |
| 3 | `types/text/`, then `types/marks/` | printing (`type-text.ts`); the marks of code (`function-kinds.ts` less `persistenceOf`). Neither imports the other, so either order holds |
| 4 | `types/algebra/` (new) | the inclusion-merging constructors, the derived descriptor, the queries (3) |
| 5 | `types/parts/`, then `types/written/`, then `types/variance/` | construction: substitution and rebuilding, widening, the struct-constraint model; resolving written types; the per-declaration variance fixpoint. `variance/` imports `parts/`, and `written/` and `variance/` import neither each other |
| 6 | `types/properties/` | the one walker and its folds (4.6) |
| 7 | `types/fitting/` | conversion: fitting and the one join |
| then | `types/inference/`, `types/traits/`, … | as today |

**The moves the order needs.** Today's imports break the order in seven places (review finding 1),
so step 1 of the work (12) is these moves, with no behaviour change:

| Today's upward import | Move |
| --- | --- |
| `type/type-text.ts` → `identity/folding.ts`, `parts/type-children.ts`; `type/struct-constraint.ts` → `type-text.ts` | `type-text.ts` moves up to `types/text/` (3) |
| `type/type-text.ts`, `type/struct-constraint.ts`, `identity/*` → `parts/type-children.ts`; `identity/recursive-types.ts` → `parts/computed-reduction.ts` | `type-children.ts` and `computed-reduction.ts` move down to `type/` (1) |
| `type/struct-constraint.ts` → `parts/substitution.ts`, `parts/type-parts.ts` | `struct-constraint.ts` moves up to `parts/` (5) |
| `type/function-kinds.ts` → `Pick<Fitting, 'qualifierOf' \| 'memberUnionOf'>`; `identity/identity.ts` → `function-kinds.ts` (`kindAdmits`) | `qualifierOf` and `memberUnionOf` move into `TypeRules` (1.2); `function-kinds.ts` moves up to `types/marks/` (3), leaving `persistenceOf`, which `function-types.ts` reads, in `mark-orders.ts`. Its `simpleMark` and `mark-orders.ts`' copy `simpleMarkType`, a leftover of the layering gap, become one `simpleMark` in `mark-orders.ts`. The assignability relations, the only reader of `kindAdmits` in `identity/`, move to `fitting/assignable.ts` (their callers are fitting and inference) until step 4 deletes them |
| `identity/recursive-types.ts` → `unions/unions.ts` (`unionOf`); `identity/recursive-terms.ts` → `unions/union-members.ts` (`normalizedMembers`) | `normalizedMembers` and `absorbingMember` move down to `type/` (1) **unchanged**. Both import only `type/` and read the program through the seam's existing `absorbs`, a legal downward dependency, so `identity/`'s upward import ends with no change in verdicts. `literalBase` and `baseOf`, which they call, move down with them into `type/primitives.ts`: mapping a literal to its primitive is representation, not algebra. `closeRecursive` calls the moved core instead of `unionOf`. Step 4 drops the absorbing step (2.3) |
| `written/named-types.ts` → `fitting/expected.ts` (`enumsExpected`); `written/key-types.ts` → `Fitting` | `enumsExpected` moves down into `written/named-types.ts`, which is already on the checker surface. Its other readers are above it: `constructs/expressions/structs/variants.ts`, `resolution/choosing/named-functions.ts`, and the editor's `editor/language-service/completion/expected.ts:17`, which imports it through the surface today. `key-types.ts` reads `memberUnionOf` from `TypeRules` |
| `variance/variance.ts` → `properties/handles.ts` (`isHandleDeclaration`) | `isHandleDeclaration` moves down to `type/` (1) |

- **`types/unions/` dissolves.** `normalizedMembers` goes down to `type/`. The constructors go to
  the algebra, the joins to `fitting/join.ts`, widening to `parts/widening.ts`, and the `==`
  decisions to the algebra's disjointness (4.4). Its non-algebra helpers go to their feature
  folders (4.4).

### 1.2 The seam: what the algebra reads of declarations

The algebra reads no declaration. What it needs comes through `TypeRules`
(`types/type/type-rules.ts`), the existing seam the checker implements once
(`wiring/program/program-type-rules.ts`) and passes where types are built. Its banner wrongly names
`program-checker.ts` as the implementer; the first commit that edits the file fixes that.

| `TypeRules` member | Today | Change |
| --- | --- | --- |
| `meets(type, any): Answer` | three predicates in `resolution/conformance/trait-objects.ts`: `absorbs` (`:58`, exact, through `TypeRules`), `meetsAny` (`:49`, `metInstantiation` is `met`, through `Fitting`) and `mayHold` (`:151`, `metInstantiation` isn't `none`) | **membership**, `mayHold`'s predicate: some instantiation of each trait is met, through trait variance. It replaces `absorbs` and `mayHold`. `meetsAny`'s uniqueness, exactly one instantiation, stays fitting's own check (4.2). Answers "not yet" for a type with open variables |
| `varianceOf(entity)` | on `Fitting` (`fit/index.ts:134`) | moves here: the algebra orders nominal instances by it |
| `memberUnionOf(type)` | on `Fitting` (`fit/index.ts:126`, 27 callers in 13 folders) | moves here: a member parameter's union |
| `qualifierOf(parameter)` | on `Fitting` (`fit/index.ts:132`) | moves here: `function-kinds.ts` reads it, and so do the algebra's function atoms |
| `partsOf(nominal)` | none (consumers read `checker.fieldsOf`/`variantsOf`) | new: required fields and variants with their payload types, substituted, for emptiness (Rule 8) |
| `constraintsOf(parameter)` | `knownConstraints` (`traits/known-constraints.ts:68`) | new, over it: a type parameter's `any(…)` bounds (Rule 1's table) and whether its constraint guarantees a product or a member |
| `boundOf(computed)` | none | new: an unreduced computed type's bound (`keyof(S)` below `String`, B129; `S[K]` below what its entries say, phase 8; a type `match` below the union of its cases, open as B139) |
| `traitImplies(a, b)` | `constraintsImply`, `rulesImply` (`traits/constraint-implication.ts:28`, `known-constraints.ts:374`) | new, over them: for `any(X) & any(Y)` normalizing after inclusion |
| `associatedType`, `fieldType`, `keysOf`, `mappedType`, `matchType`, `isKeyOf` | as today | unchanged |

- **`Fitting` keeps** `shapeOf`, `metInstantiation`, `proposedInstantiations` (inference's relating
  into `any`) and its `Futures` members, everything conversion needs.
- **Each algebra function takes the `Pick<TypeRules, …>` it reads,** as `MemberRules` does today
  (`unions/union-members.ts:45`), not the whole seam, which grows to 15 members.
- **The seam carries no state.** The algebra's own entries tables are registered by the wiring when
  the checker is built (3.6), not created through the seam.
- **`meets` as membership changes verdicts.** A union collapses through trait variance now, so it
  lands in step 4 with its behaviour rows, and the docs/reuse one-way rule "`mayHold` … never
  `absorbingMember` for a test" is replaced in the same commit (14).

### 1.3 Who reaches the engine

- **Inside the checker:** layers 5–7 call the algebra's functions directly. So do inference,
  traits, resolution, rules and constructs, with the `TypeRules` they already hold
  (`context.typeRules`).
- **Outside the checker:** the surface gains `types/algebra/index.ts` alone (the constructors,
  `mayBeNone` and `withoutDifferences`, what lowering reads), with nothing re-exported (AGENTS).
  Inside the checker the algebra's modules are its surface too: the 400-line limit puts the
  queries and the tables in `questions.ts`, `recursiveOf` in `recursion.ts` and `constructorsOf`
  in `constructors-of.ts`. It loses `unions/unions.ts` and
  `unions/union-members.ts` (census §5). Their structural helpers reach callers through modules
  already on the surface: `hasOneValue`, `literalBase` and `baseOf` through `type/primitives.ts`,
  and `hasMember` and `literalsBase` through `identity/identity.ts`.

## 2. Representation (`types/type/`)

### 2.1 New kinds of `Type`

| Kind | Fields | Built by | Reaches |
| --- | --- | --- | --- |
| `meet` | `parts: readonly Type[]` (two or more, none a meet) | `meetOf` only (3.2) | only where a part can't reduce: a type parameter, an inference variable or an unreduced computed type (`T & Int`; `T & any(C)` for a `T` not known to meet `C`). A meet of concrete types always reduces (3.3) |
| `difference` | `of: Type`, `minus: Type` (a union of testable types, 3.3) | `differenceOf` only | `Int - 0`, `String - "a"`, `any(Stringable) - Int`, `T - None`, and narrowing results (`Int - 1 \| String`) |
| `variable` | `origin: { of: 'parameter'; standing: ParameterKey; within?: Type } \| { of: 'expression'; node: Expression }`, `site` (for deterministic order and messages) | inference's `variables.ts` (a call's twin of a type parameter) and `rules/placeholders.ts` (an expression's placeholder) | inside an open system. It replaces the `{ ...parameter }` twins (`variables.ts:30`) and the fake `Placeholder` declaration kind (`type/index.ts:226`), each origin its own variant |

- **Every switch over `Type['kind']` that must see a new kind is compile-checked.** There are 32
  switches in 24 files, and 21 take a silent `default` (census §4). The representation-level ones
  move to a typed table (`satisfies Record<Type['kind'], Handler>`, `foundation/structures/kind-table.ts`)
  as AGENTS asks for an open set of handlers: `typeChildren`, `withTypeChildren`,
  `withListedParts`, `withPartsTaken`, `partsMapped`, `structureKeyOf`, `spelledKindKey`,
  `typeText`, `heldPartsOf`, finiteness `holds`, `isDisposable`, `ownSendability`, `json-forms#form`,
  type-match's `matchParts` (`resolution/type-matches/type-match-patterns.ts:165`), and lowering's
  `reference` and `ownKeyType`. The others decide per kind, and get a meet or difference case only
  where a narrowed value can reach them.
- **The error type means an error again.** It means at least 11 things today (forms-deep). "Not
  yet" becomes an `Answer` (3.1), never a type, and an unknown is a `variable`.
- **`AnyType.traits` is a set,** sorted as it reads and deduplicated by `anyOf` (3.2), so
  `any(X & Y)` and `any(Y & X)` are one key. It may hold one trait twice, as no written `any`
  may: the meet of `any(Conv<Int>)` and `any(Conv<String>)`, neither holding the other, reduces to
  one `AnyType` holding both instantiations (the tech-lead's decision, 2026-11-21), so a meet of
  concrete types stays none and lowering lays it out as any `any` type. It prints as the meet,
  `any(Conv<Int>) & any(Conv<String>)`.
- **Names (proposal 20)** add nothing yet: function types have no names (§6.4), and tuples have
  none until proposal 20. Rule 1's rule is fixed now: names decorate the written type and stay out
  of its key.
- **Fractional literal types (proposal 6)** extend `LiteralType.value` then. The algebra keeps them
  as one opaque atom per exact decimal (3.4).

### 2.2 Identity: key-based, and renamed

Proposal 21's note 3 asks for interning by normal form, so that set equality stays one pointer
comparison. The codebase already interns by key: `typeKeys.typeKey` (`identity/type-keys.ts:93`)
keys each type by its structure, memoized per type object, and `sameType` (`identity/identity.ts:26`,
104 callers) compares keys. The design reuses that rather than hash-consing every `Type` object,
which would touch the 336 files that import `type/index.ts`.

- **Normalizing is partial by design.** `(Int | String, Bool)` and `(Int, Bool) | (String, Bool)`
  hold the same values. No affordable normal form makes every such pair one structure (CDuce and
  Elixir don't try), and factoring products would change lowering's layouts and keys (8). So the
  union constructor merges by inclusion (Rule 4) and nothing more. Exact set equality is
  `equivalent` (3.2), with the key comparison as its fast path.
- **`sameType` is renamed `sameNormalForm`** (with `sameTypeSpelled` → `sameNormalFormSpelled`),
  since it no longer means "same type". Its 104 callers sort by one criterion:
  - a table or cache key, or lowering, means identity: `sameNormalForm`;
  - a verdict whose yes lets later code use one type's value where the other is expected,
    unconverted, means identity too, since equivalent types can be laid out differently
    (`(Int | String, Bool)` against `(Int, Bool) | (String, Bool)`): `sameNormalForm`, or
    `equivalent` plus a recorded fit. A witness's result, a stored field meeting a required one and
    a struct constraint's field type are such verdicts (phase 4b's review, C1);
  - any other verdict a user sees means set equality: `equivalent`.

  A semantic caller of `sameNormalForm` then reads as wrong at a glance.
- **Keys stay free of the program's rules.** `canonicalKey` (`recursive-terms.ts:417`) keys a
  type alone, "keying a type takes no program's rules", and lowering persists keys as table keys
  (`lowering/tables/names.ts`). A key is a function of the built structure. The structure was built
  with the program's rules (Rule 4's merges read `meets`), as today's `absorbs` merges are.

### 2.3 Normalizing in two parts, one home each

This section gives the end state. It is reached in two steps (12), so that no step mixes a move
with a change in verdicts.

- **The rules-free core** is `normalizedMembers` (today `unions/union-members.ts:59`), generic over
  a `MemberReading`. It flattens, lets the error type absorb, drops `Never`, keeps distinct
  members, merges a literal into its base, and makes `true | false` into `Bool`.
  - **Step 1** moves it down to `type/` unchanged, with `absorbingMember` and the `literalBase` and
    `baseOf` they call (into `type/primitives.ts`). It still takes `rules: MemberRules` and still
    ends by absorbing into an `any` member through the seam's `absorbs`, so `closeRecursive` keeps
    absorbing while the graph is open, as today (`recursive-terms.ts:347`).
  - **Step 4** makes it rules-free in fact, when `meets` replaces `absorbs` (1.2). It drops its
    `rules` parameter and its last step, `absorbingMember`, whose merge becomes part of
    `unionOf`'s and `recursiveOf`'s merge by inclusion. `recursive-terms.ts` keys term graphs with
    it (it normalizes `Slot`s mid-minimization, not `Type`s), and `closeRecursive` normalizes with
    it, so `TermSource.rules` goes, and so does `canonicalKey`'s `absorbs: () => false`
    (`recursive-terms.ts:347`, `:417`). From then on no graph absorbs while it is still open.
- **Merging by inclusion** is the algebra's, applied only to closed types, since `isBelow` needs
  closed graphs. `algebra.unionOf` runs the core and then merges every member below another,
  absorption into an `any` member among them.
- **Recursive types:** construction builds them through `algebra.recursiveOf(graph, rules)`, never
  `closeRecursive` directly. It closes the graph with the core (identity), rebuilds the closed
  graph's unions through `unionOf`, and closes again if anything merged. So
  `type A = (Int, A) | (Int?, A) | None` closes with three members, merges `(Int, A)` into
  `(Int?, A)` after closing, and recloses as `(Int?, A) | None`. Its key comes from that structure
  alone.

## 3. The algebra (`types/algebra/`)

### 3.1 Answers: one vocabulary for "not yet"

```ts
// types/type/answers.ts: the seam returns it, so it sits in layer 1
/** Whether a question about types holds: "not yet" while it depends on a type not known yet. */
export type Answer = { readonly kind: 'yes' } | { readonly kind: 'no' } | NotYet;
export interface NotYet { readonly kind: 'notYet'; readonly cause: 'pending' | 'budget' }
```

- **`cause`** lets a caller word the message: "write the type" for `pending`, "the question is too
  large" for `budget` (Rule 2).
- **The four answers are interned constants** (`yesAnswer`, `noAnswer`, `pendingAnswer`,
  `budgetAnswer`, exported beside the type), and every question returns one of them, never a fresh
  literal. So two answers compare by identity, which the entries tables' replay relies on (3.6).
- **No question binds a variable.** A `variable` is open to the algebra, and any answer it would
  decide is "not yet". Binding stays inference's job (6).
- **It replaces the existing vocabularies of type questions:**
  - type-match's `'match' | 'fail' | 'undecided'` (`resolution/type-matches/type-match-patterns.ts`),
    whose `'undecided'` is `pending` exactly;
  - `type-matches.ts`' `Type | 'undecided' | 'unmatched'`, which becomes `Type | 'unmatched' | NotYet`;
  - the `boolean | undefined` of `decidedEquality` (deleted, 4.1).
- **Recorded decisions keep `boolean | undefined`.** `decidedOf` (`surface/checked-body.ts:375`,
  read by lowering and flow) and `decidedAt` record the value a condition always has. Their
  `undefined` means "no type fixes it", as in `if x > 3`, which is neither `pending` nor `budget`,
  so folding it into `NotYet` would pun on a contract lowering reads. Their one producer,
  `checkCondition` (`constructs/expressions/control/control.ts:58`), maps `yesAnswer` to `true`,
  `noAnswer` to `false`, and `pendingAnswer` or `budgetAnswer` to `undefined` where it records them.

### 3.2 Public API

The queries are in `algebra/questions.ts`, the constructors in `algebra/index.ts`, `recursiveOf`
in `recursion.ts` and `constructorsOf` in `constructors-of.ts` (1.3). Each function takes the
`Pick<TypeRules, …>` it reads (1.2), shown here as `rules`; `withoutDifferences` takes the whole
seam, since re-closing a recursive type does.

| Function | Answers | Replaces (4) |
| --- | --- | --- |
| `unionOf(members, rules): Type` | the normal-form union: the rules-free core (2.3), then members below another merged (Rule 4), members ordered deterministically | `unions/unions.ts` `unionOf`, `unionOfNormalized`; `absorbingMember` |
| `recursiveOf(group): readonly Type[]` (a `RecursiveGroup`, as `closeRecursive` takes) | a recursive type closed, merged by inclusion, closed again (2.3) | construction's direct calls to `closeRecursive` |
| `optionalOf(type, rules): Type` | `type \| None` | `unions/unions.ts` `optionalOf` |
| `meetOf(a, b, rules): Type` | the meet: reduced where possible (3.3), else a `meet` node | new; today's partial meets (`literalPart`, `downcastOf`, `memberTaken`) |
| `differenceOf(a, p, rules): Type` | the difference: reduced where possible, else a `difference` node | `withoutMembers`, `remainingType`, `leftOf`, `presentType` |
| `anyOf(constraints, rules): AnyType` | `any(…)`: its constraints (`AnyType.constraints`, design 2.1's "traits") as a set, implied ones dropped (`traitImplies`) | the raw `any` constructions (census §1.6) |
| `isEmpty(type, rules): Answer` | the primitive. No witness: the hot path, normalization included, needs none | Rule 8's emptiness; the test inside `cantMatch` (`constructs/expressions/control/match.ts:47`), which reports 5422 `heldNoValue` |
| `sampleOf(type, rules): Type \| undefined` | a value of the type, as the one-value type naming it (a literal, `None`, `Unit`, a tuple of these), for a message | new: exhaustiveness' `witnessText` asks it for an open leaf (7) |
| `isBelow(a, b, rules): Answer` | every value of `a` is a value of `b`: `isEmpty(a - b)` under one coinductive guard (3.4) | `isAssignable`, `isAssignableInvariantly`, `assignableWith`, `neverFutureFits`, `resultAssignable`, `functionFits`, `sendFits`, `holds` where it means inclusion |
| `equivalent(a, b, rules): Answer` | same set, the key comparison first | the semantic uses of `sameType` (2.2), and `equalTypes` on concrete types |
| `areDisjoint(a, b, rules): Answer` | no shared value | `comparable`, `comparableAsMembers`, `isLiteralLike`, `decidedEquality`, `literalsOf` |
| `mayBeNone(type, rules): Answer` | `type & None` isn't empty | `presentType` as a test, `presentPart`, `fitOf(None, T)` (D4), lowering's `holdsNone` (`lowering/flow/operations.ts:135`), `signature-help.ts:63` |
| `presentPart(type, rules): Type` | `type - None` | `presentType`, `optionalInner`, `presentPart` (`common-type.ts:58`) |
| `constructorsOf(type, rules)` | what exhaustiveness splits a type into: union members, `true` and `false`, an enum's non-empty variants (Rule 8), one tuple, or open (`Int`, `String`, a difference, `any(T)`, a type parameter) | `exhaustiveness/shapes.ts` `ownConstructors` and `declaredConstructors` |
| `withoutDifferences(type, rules): Type` | the type a value is laid out as: every `A - P` read as `A` (Rule 6, "a value of `A - P` has `A`'s") | new; applied once, at lowering's edge (8) |

- **One function per question, each pure.** Callers write `meetOf(subject, covers)` and
  `differenceOf(subject, surely)` themselves. There is no `narrowed(…, holds)` that would pick
  between them by a boolean (E).
- **The `None` helpers** (`optionalOf`, `presentPart`, `mayBeNone`) are the only spellings of
  `None` questions, recorded so in docs/reuse (14), though `unionOf`, `differenceOf` and `isEmpty`
  could express them.
- **`Never` and `Unit`** stay the primitives `neverType` and `unitType`. An empty result is
  `neverType`.

### 3.3 Reduction rules for meets and differences

`meetOf` and `differenceOf` alone build them, so substitution reduces them by rebuilding through
them (`parts/substitution.ts` already rebuilds unions through `unionOf` in `mapChildren`).

- **A meet distributes over unions** and reduces per component of the descriptor:
  - literals and intervals intersect;
  - nominal instances meet argument by argument by variance, an invariant argument having to be
    equal, else the meet is empty;
  - `any(X) & T`, for a concrete `T`, is `T` where `T` meets `X`, else empty;
  - `any(X) & any(Y)` is `any(X & Y)`, after inclusion (Rule 6);
  - **two function types meet in their greatest lower bound** (approved by the human,
    2026-11-20). A function value has one type, its own, and is a value of every type above it. So
    the values of both `A` and `B` are those whose own type is below both, taken position by
    position through the per-form variance table (4.5):
    - a parameter's type, contravariant, joins: `A`'s `|` `B`'s;
    - the result, covariant, meets: `A`'s `&` `B`'s;
    - the mark and the sendability, ordered, take the lower of the two;
    - the positions the table gives "same" must be equal, else the meet is empty: a parameter's
      passing (`&T` against a value), a pack against a fixed arity, the arity itself, and
      asyncness, which is a conversion, not inclusion.

    So `fn(Int) -> Int & fn(String) -> Int` is `fn(Int | String) -> Int`, while
    `fn(&Int) -> Int & fn(Int) -> Int` and `fn() -> Future<Int> & async fn() -> Int` are empty.
- **So a meet of concrete types always reduces.** A `meet` node stays only where a part is a type
  parameter, a variable or an unreduced computed type, and the other part isn't known to be above
  it. `T & any(C)` for `T is C` is `T`.
- **A difference's right side is testable:** a union of literals, `None`, type names as a pattern
  writes them, `any(X)`, and tuples of these (Rule 6). Resolution checks a written `-` against that
  (`written/`), and narrowing builds only covers that meet it, so the algebra asserts it rather than
  reporting it.
- **A difference reduces** where the result is a normal form: `Int? - None` is `Int`,
  `(Int | String) - Int` is `String`, and `Bool - true` is `false`. It stays a `difference` node
  where the descriptor can't name the rest as a type: `Int - 0`, `String - "a"`,
  `any(Stringable) - Int`, `T - None`. Nested differences flatten: `(A - P) - Q` is `A - (P | Q)`.
- **Variant atoms are internal** (open point 2). A test that proves one variant gives a meet with
  that variant's atom, and a failed one a difference by it. Assignability and field reads see the
  atom, so proposal 19's variant facts are meets, as note 2 says. The printer shows the enum type,
  as proposal 19's Rule 3 says ("a variant stays no type").

### 3.4 The descriptor: how the algebra decides

Each type has a **descriptor**, derived from its normal form and never stored in it (AGENTS: derive,
never mirror), memoized per type object in a `WeakMap`, as `type-keys.ts` and `parts/type-parts.ts`
keep their memos. It is the CDuce and Elixir representation, one component per kind of value.

| Component | Holds | Empty when | Reads the seam |
| --- | --- | --- | --- |
| bits | `None`, `Unit`, `true`, `false` | no bit set | no |
| integers | a union of intervals, so ranges are exact (B130) | no interval | no |
| strings | a finite set, or `String` minus a finite set | finite and empty | no |
| floats | `Float`, with fractional literal types (proposal 6) as opaque atoms below it, never decided disjoint from one another (Rule 10) | none | no |
| products | by arity: a union of tuples whose items are descriptors, covariant by the per-form table, with an optional opaque rest (proposal 12's packs) | every tuple has an empty item | no |
| nominal | per entity: instances ordered by variance, invariant arguments as exact keys; emptiness from required fields and variants after substitution, never from arguments, never for an extern type (Rule 8) | per Rule 8 | `varianceOf`, `partsOf` |
| enums | per entity: the set of variants, each with its payload descriptor | every variant empty | `partsOf` |
| functions | atoms ordered by structure, each position as the per-form variance table says (`type/form-variance.ts`): parameters reversed, the result, mark and sendability by their order (Rule 14.1), passing, packs and asyncness the same | never | `qualifierOf` for mark variables |
| any | open tags `any(T)` with trait sets, and the differences carved out of them | never (Rule 13: open) | `meets`, `traitImplies` |
| parameters, variables, computed | opaque atoms: a type parameter below only itself, its constraints' `any(…)`s and unions holding it; a variable "not yet"; a computed type below its `boundOf` | never decided empty, unless a constraint excludes `Never` | `constraintsOf`, `boundOf` |
| error | absorbing | never | no |

- **The descriptor holds structure only.** Seam reads happen when a question runs, and their
  answers are cached per program (3.6).
- **Recursion has one guard: emptiness's.** `isBelow(a, b)` runs as `isEmpty(a - b)` under the
  emptiness check's own coinductive guard, a set of descriptor pairs passed as an argument, which
  assumes "empty" on re-entry. `UnfoldingPairs` is never nested inside an algebra question; it keeps
  serving lowering and lifetimes.
- **The order of listed types is deterministic:** as they read, then by key (`algebra/keys.ts`).
  A key alone isn't: identity keys number declarations by when their modules were first keyed, a
  global counter, so they order only types reading alike (note 3).
- **The representation stays private** to `types/algebra/` (note 2), so it can move from
  disjunctive normal forms to lazy BDDs, as Elixir did, without touching a caller.

### 3.5 Budget and performance

- **Cheap first checks** come before any descriptor work. Identical keys mean yes. Different heads
  mean no, where no union, `any`, parameter or variable is involved.
- **Members are grouped by head** when a union is built, so merging by inclusion compares only
  members that can hold one another (Rule 4's cost note).
- **Unions inside products stay lazy:** a product's item stays a type until a question splits it.
- **The budget** counts the size and depth of the descriptors a question reads, never the steps
  taken, so a cached answer can't change a verdict (Rule 2). Running out gives `budgetAnswer`.

### 3.6 Caches

- **Structural data** (descriptors, the rules-free core's results) reads no declaration. It is
  memoized per type object in a `WeakMap`, so a revision's types free with it.
- **Answers that read the seam** (emptiness, below, the results of meets and unions, which read
  `meets` and `varianceOf`) are kept in entries tables (`foundation/structures/entries/`), as every
  per-program answer in the checker is (73 `entries.table(…)` calls, no plain memo in
  `wiring/program/` or `resolution/conformance/`).
  - **Why entries, not a memo per rules object.** An entry logs the reads it makes, and a later
    revision takes it over by replaying that log. A plain memo hit makes no reads, so it would hide
    them. Say bodies B1 and B2 both ask `isBelow(Foo, any(Show))`. B1 computes it, reading the
    `meets` entry, and B2 hits the memo, so B2's log holds no `meets` read. An edit in another
    module then removes the functions that make `Foo` meet `Show`. The next revision replays B2's
    log, finds nothing changed, and keeps "yes", so the misfit is never reported.
  - **The tables are registered when the checker is built,** never lazily. A revision takes an
    entry over by replaying its log, and it looks each read table up by name in the new revision
    (`foundation/structures/entries/index.ts:307`, `unreachable('No table is named …')`). A body
    entry from revision 1 that read `below` would crash revision 2's takeover if revision 2 verified
    that body before anything asked the algebra a question. So `programTypeRules`
    (`wiring/program/program-type-rules.ts`) calls one algebra export, `algebraTables(rules, table)`,
    passing the checker's own `table` factory. The algebra registers every table it has there, and
    keeps them in a memo keyed by the rules object, where its queries find them. The seam stays
    stateless, and nothing private to the algebra crosses it.
  - **Answers compare by identity.** The four answers are interned constants (3.1), so a table's
    default `Object.is` recognizes an unchanged answer on replay instead of recomputing. A table
    whose values are types gives `equal: sameNormalForm`.
  - **It subsumes today's absorbed-members table** in `wiring/program/program-type-rules.ts`: the
    union constructor's merge by inclusion reads its answers from one of these tables.
- **Only top-level answers become entries.** An answer reached under a coinductive assumption still
  open, such as the inner "yes" of `isBelow((Int, A), B)` for `type A = None | (Int, A)` and
  `type B = None | (Int, B) | String`, may be wrong for the next caller if a sibling branch fails, so
  it isn't kept.
- **A question reached again through the seam** answers the table's stand-in, the interned
  `pendingAnswer` (3.1), so replay reads it as unchanged. One such path is `meets`, which runs
  conformance, which builds a union through `unionOf`, which asks `isBelow`.

## 4. What each existing unit becomes

The census (§2, §3) has every caller of each unit. "Delete" means its callers move to the named
replacement in the same commit.

### 4.1 Relations

| Unit | Becomes |
| --- | --- |
| `isAssignable`, `isAssignableInvariantly`, `assignableWith`, `neverFutureFits`, `resultAssignable` (`identity/identity.ts`) | step 1 moves them to `fitting/assignable.ts` (1.1). Step 4 deletes them for `isBelow`, together with the `{...fitting, exact, same}` literal at `fit/index.ts:182`, `:422`, `:493`. `Future<Never>` is the variance table's addition (Rule 11) |
| `functionFits`, `sendFits` (`type/function-types.ts`) | delete; the algebra's function atoms order by structure (3.4) |
| `kindAdmits` (`function-kinds.ts:63`) | stays in `types/marks/`: it is the marks chapter's "may code of this mark call that callee", not a set question |
| `markOrder`, `sendabilityOrder`, `QualifierOrder` (`type/mark-orders.ts`) | stay, as the variance table's ordered entry (Rule 14.1) and the join of ordered positions (Rule 5) |
| `sameMark` (`mark-orders.ts:94`) | delete; its readers, `type-text.ts` and `function-kinds.ts`, sit above `identity/` after the moves (1.1) and call `sameNormalForm` |
| `holds` (`fitting/holds.ts`) | delete; per caller, `isBelow` where it reads inclusion and `fitOf` where it reads fitting (3 callers) |
| `relatedAsIs`, `orderedAsIs`, `convertsIntoAny`, `relatedThroughProposed` (`inference/relate.ts`) | stay as inference's binding relation (6.1). Their base cases with no variable call `isBelow`, and the deferred `true`s answer `NotYet` (6.1) |
| `equalTypes`, `equalParts`, `equalUnion` (`inference/equal.ts`) | stay for equalities involving variables. On concrete types they call `equivalent`, which removes the pairing by position (B126) |
| `absorbs`, `mayHold`, `absorbingMember` | one `TypeRules.meets`, membership (1.2), in step 4. `absorbingMember` (`union-members.ts:127`, moved to `type/` in step 1) then becomes the union constructor's merge by inclusion. `holdingMember` (`check.ts:331`), which tells lowering which `any` member takes a value, stays a layout question (8) |
| `meetsAny` (`trait-objects.ts:49`) | its uniqueness check (`metInstantiation` is `met`, not `several`) stays fitting's, after `isBelow` (4.2) |
| `constraintsImply`, `rulesImply` | stay, behind `TypeRules.traitImplies` |
| `isOneMember`, `standsForMember` (`fitting/member-arguments.ts`), `isKeyWithin` (`traits/struct-keys.ts:179`) | `isBelow` against the member or key union. `keysOf` and `fieldTypeOf` stay as construction (`TypeRules.keysOf`). The direct calls that skip `TypeRules` (`constructs/loops/field-passes.ts:109,125,134`) move to it |
| `fitEqualSides`, `decidedEquality`, `isKnown` (`unions/equality.ts`) | `areDisjoint` and `isEmpty` decide "always false" and "always true". §10.2's legality rule (spec fix 3: one side a literal or `none`) moves to `resolution/calls/equality.ts` (`equalityOf`), read by `==` and by patterns |

### 4.2 Fit (`types/fitting/fit/`)

- **Fit stays the conversion layer:** "below, or one conversion" (Rule 1). Its as-is case asks
  `isBelow`. The three conversions stay: shape, async, and `(T,)` (`singleConversion`,
  `fit/index.ts:435`). Proposal 6 adds its literal step later.
- **Entering an `any` needs a unique witness.** After `isBelow` says yes, fitting asks
  `metInstantiation` for exactly one instantiation. Several give the `intoSeveral` misfit, as today,
  and one is the witness lowering builds the `any` variant from.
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
| `commonType`, `presentJoin`, `firstHolder`, `optionalJoin`, `orWidened`, `joinWidened`, `withinOptional`, `optionalOver` (`unions/common-type.ts`) | **one** `joinOf(types, fitting: Fitting)` in `fitting/join.ts`, over all the types at once (B125). It gives the type every other one is below or converts into, the least wrapped winning, with §4.2's `None` exception and ordered positions joined by their order |
| `rebuiltAgreement`, `wholeWidened`, `insideWidened`, `deeplyWidened` (`rules/agreement.ts:134–171`) | `joinOf` and `widened` |
| `joinedLower` (`inference/fillings.ts:63`), `VariableBinding.join` (`binding.ts:107`) | `joinOf`, called by `VariableBinding.join`, which stays: inference's system calls it, so it has callers. It joins an ordered position by `QualifierOrder.join`, a member parameter's bounds to the one member they all are, and any other's through `joinOf`, its fresh literals read against the upper bounds first (`loweredTypes`) |
| `QualifierOrder.join` (3 callers) | stays, called by `joinOf` for ordered positions |
| `widened`, `plainFunctionsWidened` (`unions/widening.ts`) | **one** `widened(type, origin, rules)` in `parts/widening.ts`, by variance (Rule 11): covariant parts widen, contravariant ones never, and invariant ones only for a value just built from literals (`origin`). This fixes B128. The origins below |

`??` joins through `joinOf` (B132). §4.3's agreeing values, settled type arguments (6.2) and `let`
all call `widened`. Where a value comes from decides how far it widens, its **origin**:

- **`kept`**, a value held as it is, as a `let` holds its initializer: lone literal types and
  sendable function types at the whole and its covariant parts. A tag (a union of literals) stays,
  since it is laid out apart from its base and widening it would convert the value.
- **`joined`**, a value converted into a join: also a tag and a member parameter standing for one
  to their base, and an optional's inner type, kept optional.
- **`built`**, a value just built from literals of items: `joined` at invariant parts too. No fit
  converts an invariant part, so a join never takes such a widening: it only shapes what later items
  of a literal are expected to have (`decidedSoFar`) and a comprehension's elements. Rule 11's
  clause for joins is B147.
- **`expected`**, an expected type, not a value's: only its function types are made plain, since
  its literal types name what is expected. Widening them would move `const s: "a" = if c: "a" else:
  "b"`'s error from `"b"` to the whole `if`.

**`let` is a simplification of Rule 11:** it widens its initializer as a value kept as it is, never
reaching an invariant part, even where the initializer was just built from literals (phase 4a's
review).

### 4.4 Unions, differences and what leaves `types/unions/`

| Unit | Becomes |
| --- | --- |
| `unionOf`, `unionOfNormalized`, `distinctMembers`, `mergedLiterals` | `algebra.unionOf` over the core. `unionOfNormalized` goes: a constructor that trusts its caller breaks normalizing at construction (its 8 callers move) |
| `normalizedMembers`, `absorbingMember` | move down to `type/` unchanged in step 1; step 4 drops the absorbing step and the `rules` parameter, and the merge joins `unionOf`'s merge by inclusion (2.3) |
| `literalBase`, `baseOf` | move down to `type/primitives.ts` in step 1, with the core that calls them (2.3) |
| `hasOneValue` | moves down to `type/primitives.ts`, beside `literalBase` and `baseOf`, as `isLiteralOrNone` (phase 8, Q94); whether a type holds one value is the algebra's `holdsOneValue` |
| `hasMember`, `literalsBase` | move down to `identity/identity.ts`, beside `sameNormalForm`: they compare by `typeKeys`, so `identity/` is their lowest home. Neither touches the descriptor or the seam |
| `writtenLiteral` (`unions/unions.ts:120`) | `written/`: it reads syntax (`Expression`) |
| `literalOrBase` (`unions/unions.ts:134`) | `types/parts/literal-types.ts` (rank 5): a literal's type given what is expected is construction. Its callers include inference (`types/inference/fillings.ts:18`, `infer.ts:44`), so its home sits inside `types/`, below every caller |
| `insideOptional` (`unions/inside-optional.ts`) | `resolution/calls/`, beside `stopped-operations.ts`, which holds the matching diagnostic for an operation on an operand that can't take it. Its callers include `constructs/closures/value-calls.ts:48`, which sits below `constructs/expressions`, so its home sits below both |
| `membersOf` (`type/index.ts:346`, 59 callers) | stays in the representation: one level of a union's members |
| `optionalOf`, `optionalInner`, `presentType`, `presentPart`, `withoutMembers` | `algebra.optionalOf`, `presentPart`, `mayBeNone`, `differenceOf` |
| `remainingType` (`constructs/patterns/exhaustiveness/remaining.ts:18`), `leftOf` (`walk/members.ts:116`), `subjectPart` | `differenceOf(subject, surely)` (7) |

### 4.5 Construction

- **Raw construction sites build through constructors.** These are the seven raw parameter
  literals and two spreads, the three raw tuple sites, `nominalType` without its argument count,
  and the raw `any` and `match` sites (census §1.6; forms-deep §5.3). Step 1 routes them through the
  constructors that exist then; the raw `any` sites move to `anyOf` in step 4, since dropping
  implied traits changes verdicts (12). `primitiveType` returning a fresh object stays harmless,
  since identity is by key (2.2).
- **`parts/substitution.ts` and `mapChildren`** rebuild unions, meets and differences through the
  algebra's constructors, so a substituted `T - None` with `T = Int?` becomes `Int` (Rule 6).
- **Recursive types** go through `algebra.recursiveOf` (2.3). `recursive-terms.ts` keys with the
  rules-free core, which needs no rules, so `TermSource.rules` and `canonicalKey`'s
  `absorbs: () => false` go.
- **`computed-reduction.ts`** (moved to `type/`) stays the one dispatch to `TypeRules`' reductions.
  An unreduced computed type's bound comes from `TypeRules.boundOf` (1.2).
- **Variance has two homes, one per kind of knowledge,** and nothing else encodes it (note 6):
  - **the per-form table** for the structural kinds, in `type/form-variance.ts` (rank 1), beside
    `mark-orders.ts`, whose orders it names as its "ordered" entry. Tuple items and shape fields
    are covariant; function parameters contravariant and results covariant; marks and
    sendabilities ordered; a function's pack contravariant like its other parameters; and a
    parameter's passing, a pack against a fixed arity, and asyncness "same". It sits at the
    representation level because the algebra (rank 4) reads it for its function atoms and products,
    and so does `parts/widening.ts`. In `variance/` (rank 5) it would sit above the algebra, and
    `parts` ↔ `variance` would become a folder cycle, since `variance/variance.ts` already imports
    `parts/type-parts.ts` (`parametersIn`);
  - **the per-declaration fixpoint** (`variance/variance.ts`, over strongly connected components),
    which the algebra reads through `TypeRules.varianceOf`.

  Today five encodings hard-code variance, and they read the per-form table instead (forms-deep §4):
  - `UsageWalk.walk`, which derives variance;
  - `fitsByParts`;
  - `partPairs`, which lowering and lifetimes rebuild values by;
  - `equalParts`;
  - `assignableWith` with `functionFits` (deleted, 4.1).

  They disagree today on marks and sendabilities (invariant in `UsageWalk`, ordered in fitting) and
  on packs (contravariant in `UsageWalk`, "same" in fitting). The table settles both, which changes
  verdicts, so it lands in step 4 with its behaviour rows. It gains its fourth entry, "ordered",
  for `Fn`'s `Kind` and `Send` (Rule 14.1), plus `Future<Never>` inside every `Future<T>`
  (Rule 14.6).

### 4.6 Properties: one walker, four folds

Proposal 21's note 7. Seven walkers answer "what a value holds" today:
- `heldPartsOf`/`walkHeld` (`properties/held.ts`);
- `writtenPartsOf`/`writtenTypesOf` (`value-kinds.ts`);
- `opaquelyNamed` (`rules/parametricity/opaque-types.ts`);
- finiteness `holds` (`finiteness.ts`);
- the Definition's own `reachesDisposable` (`src/definition/tables/types.ts`).

The design:
- **One walker** in `properties/value-walk.ts` gives the parts of a type a value holds, with the
  cycle guard `properties/` already has.
- **Folds over it**, each answered once per type and per program (3.6):
  - sendability (`isSendable`, `isInert`, `isCapturableBy`, `capturedSend`, `relevanceOf`: the six
    ways);
  - disposability (`isDisposable`, `disposalOf`'s reach, `Checker.reachesDisposable`);
  - the data kind (`valueKindsOf`, `heldKindsOf`, `composedKindsOf`, `declaredKindsOf`,
    `walkedKindsOf`), fixing B134's two kinds;
  - not encodability: each part crosses through its own codec, a witness the structure can't see,
    so `json-forms.ts` decides it in the conformance search, a coinductive goal retracted on
    failure like a union member (which is also B133's fix).
- **A meet folds as its stronger side, and a difference as its `of`** (Rule 6, "what they hold").
  A difference's decoder checks membership: `code: Int - 0` refuses `0` (`json-forms`).
- **The Definition's `reachesDisposable` stays:** the run time recomputes it from Definition types,
  which never see a checker type.

## 5. What to reuse, not rebuild

| Need | Existing unit | Where |
| --- | --- | --- |
| memoizing derived data | `memo`, `SequenceMemo`, `RevisionMemo` | `src/foundation/structures/` |
| per-program answers, the seam's and the algebra's, with revisions and re-entrant stand-ins | entries tables, the algebra's registered at checker build through `algebraTables` | `src/foundation/structures/entries/` |
| kind dispatch tables | `kind-table.ts`, `Handlers` | `src/foundation/structures/`; docs/reuse/structures-and-invariants.md |
| identity and keys | `typeKeys`, `sameType` (renamed `sameNormalForm`) | `identity/type-keys.ts`, `identity/identity.ts` |
| the rules-free union core | `normalizedMembers` | today `unions/union-members.ts` (2.3) |
| recursive types | `closeRecursive`, `unfolded` | `identity/recursive-types.ts`, `type/computed-types.ts` |
| substitution and rebuilding | `substitute`, `mapChildren`, `typeChildren` | `parts/`, `type/` after the moves |
| the program's rules for types | `TypeRules`, built once | `type/type-rules.ts`, `wiring/program/program-type-rules.ts` |
| variance | per-declaration fixpoint | `variance/variance.ts` |
| qualifier orders | `markOrder`, `sendabilityOrder` | `type/mark-orders.ts` |
| membership of an `any` | `metInstantiation` | `resolution/conformance/` |
| bounds and settling | `BoundStore`, `settleOne`, `CallSystem.fix`, `fixToward`, `fixDefaults`, `leastAllowed` | `types/inference/` (6) |
| records rewritten once a scope settles | `BodyChecker.#keep`, `scopes.recorded`, `whenSolved` | `wiring/body/` (6.2) |
| deciding after settling | `completeCall` re-fits arguments with solved types | `resolution/applying/applied-call.ts:127–157` (6.1) |
| exhaustiveness and its witnesses | Maranget usefulness `analyze`, `WitnessShape`, `witnessText` | `constructs/patterns/exhaustiveness/` (7) |
| what a pattern names or selects | `pattern-types.ts` | `written/pattern-types.ts` (7) |
| type printing | `typeText` | `types/text/` after the moves |
| generated types in tests | the type test kits | `identity/recursive-types.test-kit.ts`, `recursive-bisimulation.test-kit.ts`; docs/reuse/testing.md |

## 6. Inference: "not yet" and use-site inference

### 6.1 "Not yet" (Rule 2)

- **The deferred `true`s answer `NotYet`:** `intoOneMember` (`inference/relate.ts:203`),
  `relatedByParts` (`:220`, with its sibling in `equal.ts:71`), `relatedThroughProposed` (`:282`)
  and `givesNothing` (`equal.ts:174`). The fifth, `BoundStore.#deeper` (`bounds.ts:357`), keeps the
  pair pending.
- **"Decide later" already has its mechanism:** after settling, `completeCall` re-fits every
  argument with the solved types (`applied-call.ts:127–157`). A `NotYet` at binding time makes
  that promise explicit, so no new pass is needed. What changes is what callers do with it:
  - a check that only warns (the 5421 producer, 7) stays silent;
  - a choice made now (overload choice in `resolution/choosing/applicability.ts`, a member read)
    first settles what it waits on through the existing `CallSystem.fix` and `fixToward`. Then it
    reports "write the type" (`pending`) or "too large" (`budget`).
- **Probes leave no state** (B124). `MatchNotes` (`inference/notes.ts`) move onto `BoundStore`'s
  undo log (`mark`/`rollback`, `bounds.ts:140,145`), so a failed candidate's notes roll back with
  its bounds.

### 6.2 Use-site inference (Rule 3)

Nothing spans statements today (engine-inference-syntax §2). Every statement suspends its
constraint scope (`BodyChecker.statement`, `wiring/body/body-checker.ts:359`), and
`checkVariableDeclaration` (`constructs/statements/variables.ts:186`) fixes a local's type at its
own statement. The design builds on the scope machinery rather than beside it.

- **An open local.** A declaration's initializer may settle with variables nothing decided: an
  empty `[]` or `[:]`, or a call such as `holder()`. The local's type then keeps those `variable`s,
  instead of reporting 5300 (`collections/literals.ts:47–50`, `:172–176`).
- **A block system** owns them. It is one constraint system, opened by `BodyScopes` for the block
  that declares the local, and closed when the last local holding the variable leaves scope
  (`const ys = xs` shares it; Rule 3).
  - A statement's own scope copies the block system's variables in as unknown, using the `copying`
    adoption candidates already use (`applicability.ts:77`).
  - On settle, it commits back the bounds it added to them, and settles only its own variables.
  - `CallSystem` then serves a block as well as a call, so it is renamed for what it is,
    `ConstraintSystem`, in the same change.
- **Bounds by position** use the existing match kinds (`inference/matching.ts`):
  - `match` adds a lower bound where a value flows in;
  - `expect` adds an upper bound where it is read into;
  - `matchExactly` settles against a concrete exact type;
  - `matchReceiver` changes. Where the receiver's variable is the callee's own parameter being
    inferred, it relates that parameter to the open variable (`BoundStore.relate`, `bounds.ts:158`)
    instead of `give`ing it the receiver's type. So `xs.push(1)` and `push(&xs, 1)` bound alike
    (Rule 3, §6.2).
- **A bound records its site.** `Bound` gains `site`, so "uses no type allows" names the earlier
  use (Rule 3).
- **Settling uses `settleOne` as is,** §8.1's five steps (engine-inference-syntax §1.4). Its join
  step calls `joinOf` (4.3), settled arguments are `widened` (Rule 11), and marks settle by
  `leastAllowed` and `settlesLeast`. One step is new, for a variable with no bounds: it settles to
  `Never`, unless it reaches an escaping record (an inferred result, a parameter default or a
  lambda result), where 5300 is reported at the literal (Rule 3, review round 4).
- **Records rewrite on settle.** Today only the `types` and `expected` tables go through `#keep`
  and `scopes.recorded`. These go through it too, so no fact keeps a variable after its block
  settles:
  - declared types (`VariableScope.declare`, `variables.ts:87`);
  - targets and assigned parts;
  - fits, patterns and iterations;
  - functions, calls' type arguments and literal fields (`surface/checked-body.ts:255–345`).
- **`closed()`** (`wiring/body/body-scopes.ts:254`) strips only the variables of finished systems,
  not the open block system's.
- **Lowering and hovers read settled facts only.** Lowering already reads error-free bodies
  through the facts table (`wiring/body/facts/index.ts`). Hovers read the settled block (note 8).

## 7. Patterns, tests and exhaustiveness

Today's code is in engine-narrowing-consumers §1–§2.

- **Covers** (as built in phase 6). `constructs/patterns/walk/covers.ts` gives `coverOf(context,
  node, own): Cover | undefined`, `Cover = { covers, surely, tests }`, for a pattern's head against
  its part's own type; `literalCover` for a literal alone.
  - `covers`: the values the head may match. A literal its literal type (`None` for `none`, `Float`
    for a Float literal); a type pattern its type; a variant its enum's values where it holds one
    (Rule 8); a generic type named bare the part's own type where that is an instance of it.
  - `surely`: those the head matches every one of. A literal's value, a type's values, a variant's
    enum where it is the only variant holding a value; else nothing.
  - `tests`: whether the head makes a test of its own (a literal's comparison, a variant's tag).
  - A tuple, array or `struct{…}` pattern covers no type; what it selects of a union stays its
    kind's members.
- **One judge.** `coverJudged(type, covered, rules)` (`types/written/pattern-types.ts`) meets a
  cover with a value's type once, on a union and off one: `none` rules the pattern out (5422, or
  `is` always false), `met` keeps the members whose meet reduces, `undecided` (every part of the
  meet unreduced, a type parameter's) never rules it out; `budget` reports 5381 and refuses the
  pattern. Selection (`walk/selections.ts` `selectionOf`) asks it first, then dispatches on the
  part's own type, an `any` by its outer layout (`outerLayoutOf`, so the rest of an `any` is
  downcast as the `any` is). An undecided type test (phase 6b, B157) is a member test of the meet
  (`T & String` of `T`), which each instantiation reduces, and covers nothing, a guard; a type or
  `any(X)` pattern tests that meet beside the members it decides (`undecidedMeets`); a pattern
  taking such a value apart is refused (5435), since an instantiation may leave it none; a literal
  there is compared per instantiation.
- **Member selection** reads the judge: `literalMembers` and `membersOfType` (`pattern-types.ts`)
  keep the members it meets, a literal its own member or its base, through an `any` member the
  literal or type itself, and an undecided member only where none is met. `walk/members.ts`
  `memberTaken` stays the one place that builds the member test and narrows what binds by the meet;
  `leftOf`, `namesOtherType` and `literalPart` are gone (the cover's narrowing, `narrowedTo`).
  `ValuePart.own` is the part's own type, which tests read; `type` is what binds.
- **What remains after a case** is `exhaustiveness/remaining.ts` `remainingOf`: the subject less
  each earlier case's `surely` (cases with a guard surely matching nothing), less each union member,
  or the whole subject, that no later value reaches by Maranget's usefulness (`isTakenWhole`): a
  variant's values are no type, so `case Ok(v)` and `case Err(e)` take a `Result` member only
  together. The difference takes only what a test tells apart (Rule 6): a subject wholly taken
  leaves `Never`. It replaces `remainingType`.
- **Two owners of "this can't run", each judging against one thing:**
  - **The judge, against the subject:** a `case` it rules out is 5422 (`heldNoValue`), an `is`
    5421 "always false". `x is P` is 5421 "always true" where `P` leaves nothing of its subject
    (`remainingOf` with that one case), unless it takes anything (`_`, a binder, or a pattern
    refused after a report: `WalkedPattern.takesAnything`). `==` is decided by the algebra in
    `resolution/calls/equality.ts` (`areDisjoint`: false; each side one and the same value: true),
    only where no side converts, and never through a one-element tuple (`testedFit`, checker and
    lowering alike). `decidedEquality`, `literalsOf` and `isKnown` are gone.
  - **Maranget judges a case against the earlier cases:** 5401 `unreachableCase`, as today. A
    second `case Int:` on `Int | String` is 5401 only, since the subject holds `Int`.
- **Exhaustiveness keeps Maranget** (`exhaustiveness/exhaustiveness.ts`, `analyze`) for nested
  patterns. `shapes.ts` `signatureOf` reads the algebra's `constructorsOf`
  (`types/algebra/constructors-of.ts`, member parameters and shapes included), which gives:
  - `Bool` as `true | false` (Rule 7);
  - no case needed for an empty variant (Rule 8);
  - an `any(T)` covered only by `_` (Rule 13).

  A range selects the literal members it holds, each whole (B130); on an `Int` it is a guard. This
  answers Rule 1's "the subject is below the union of what the cases cover" for nested patterns too
  (open point 7).
- **One witness.** `WitnessShape` and `witnessText` stay the only witness builder. A literal's
  constructor is keyed by its value (`LiteralKey`). At an open column the rows name some literals
  of, the witness is a value none of them is (`OtherShape`), which `witnessText` asks `sampleOf`
  for: `2` after `case 0` and `case 1` on an `Int`.
- **Type `match` stays exact** (Rule 9) in `resolution/type-matches/`. It learns the three new
  kinds (2.1), and its `'undecided'` becomes `NotYet` (3.1). A `difference` can reach it:
  `Select<Int - 0>` written, or inferred from a narrowed argument. **A difference matched whole meets
  a case its `of` meets** (approved by the human, 2026-11-20), as a literal type matched whole meets
  its base's case: `Int - 0` meets `case Int:`, since it refines `Int` as `5` does. Inside another
  type it stays exact, as a literal does: `Box<Int - 0>` doesn't meet `case Box<Int>:`.
- **The cost note stays.** `remainingOf` calls `analyze` once per member per case, and once more
  for every `is`, since a variant's coverage is no type.

## 8. Lowering and the editor

- **Differences are stripped only from concrete types, after substitution, in one place per kind of
  reader.** A checker type becomes concrete for lowering in exactly two places: a body fact of one
  instantiation, in `instantiationBy`'s `substituted`, and a declaration's type or a call's type
  argument made concrete by lowering's own substitution, in `concreteIn`. Both are
  `withoutDifferences ∘ substitute`, so no lowering unit ever sees a difference.
- **Why after substitution.** For `fn f<T>(x: T - None)` instantiated at `T = Int?`, substituting
  first gives `Int? - None`, which reduces to `Int` (4.5), and then the strip has nothing to do. So
  the frame's parameter and the body's reading of it are both `Int`. Stripping first would give
  `T`, substituted to `Int?`, a layout disagreeing with the body's.
- **A fit at an instantiation is fitted again (phase 8, Q99).** A `Fit` stays in the types of the
  body that recorded it. Substituting may collapse the union a value went into (`T | Int` at
  `T = Int`), merge its member into a wider one (Rule 4: `(T,) | (Int?,)` at `T = Int` is
  `(Int?,)`), or decide a layout (`T - None` at `T = Int?`), so an instantiation fits its own two
  types again (`CheckedBody.fitsOf`, `wiring/body/facts/instantiated-fits.ts`): the value into the
  member the generic check chose (§8.1: checked once), its conversion chosen afresh, then that
  member where the value is expected, a merged member by its parts. Each is one flow copy, so
  lowering applies concrete fits only. A value whose layout only an instantiation decides fits as
  `undecided` in the generic body, which no instance reads.
- **The instantiation entrance.** Lowering reads checked types one
  instantiation at a time, through `instantiationBy` (`wiring/body/facts/instantiation.ts:73`).
  Today only some of its paths go through its one `concrete` reading (types, expected types,
  fields, iterations, chains and flows). Five call `substitute(…, rules)` directly (a fit isn't
  substituted: it is fitted again, above):
  - `pattern` (`instantiatedPattern`): the pattern tests `branchOnMembers` keys by member;
  - `target`;
  - `assigned` (`instantiatedPart`);
  - `function` (`instantiatedFunction`);
  - `passes` (`instantiatedPass`).

  So step 1 (12) gives every path one base, `substituted`, and `concrete` stays `unfolded ∘
  substituted`, as today. The direct paths don't unfold today, and unfolding them would change the
  kind lowering sees for a recursive type in a pattern test or an assigned part, so they keep not
  unfolding. Once differences exist (step 3), `substituted` also strips them.
- **The declaration entrance.** Lowering also reads declarations' types from the checker directly:
  `checker.fieldsOf`, `variantsOf`, `parametersOf` and `resultOf` and their kin, about 36 calls in
  15 files (among them `tables/type-table/layouts.ts:147,168`, `values/struct-values.ts:51,71` and
  `functions/fits/parts.ts:194,315`). A written field `code: Int - 0` or a parameter `x: Int - 0`
  reaches lowering this way. Step 1 gives lowering one reader of declared types,
  `lowering/declared-types.ts`, the only lowering module that calls those checker methods. It
  **exports only concrete readers**, so no raw declared type exists in lowering and no caller has to
  remember a strip:
  - a type-taking read (`fieldsOf`, `variantsOf`, `sharedValueOf` of a concrete type), which the
    checker has already substituted, returns its types through `concreteIn` with the empty
    substitution;
  - a declaration-taking read (`parametersOf`, `resultOf` of a possibly generic declaration) takes
    the substitution and returns `concreteIn` results.

  The checker's own methods keep the difference, which hovers and messages show.
- **Lowering's own substitution.** Lowering substitutes 13 times itself, applying an instance's or a
  call's substitution, often to declared types it just read:
  - `entry-kinds.ts:182,187`, `functions/frames.ts:68,178`;
  - `calls/closed-calls.ts:99`, `calls/emit-call.ts:205`, `calls/waits.ts:217`;
  - `values/variant-values.ts:95`, `flow/flow-waits.ts:161`, `flow/variables.ts:71`;
  - `synthesized/trait-objects.ts:65`, `synthesized/boundary/codecs.ts:50`, `host-externs.ts:75`.

  Step 1 replaces them with one lowering function, `concreteIn(substitution, type)`. The
  declared-types reader calls it for every declared type, and the remaining sites call it for the
  types they build from a call's or an instance's substitution. Step 3 makes it
  `withoutDifferences ∘ substitute`. A call's type
  argument holding a difference is stripped there too: `id(x)` with `x: Int - 1` may settle
  `T = Int - 1`, and the types lowering makes from it lose the `- 1`.
- **Instance keys keep their differences.** A type `match` tells `Box<Int - 0>` from `Box<Int>` (7),
  so `id<Int - 1>` and `id<Int>` may differ, and stripping instance arguments would be unsound. Only
  the concrete types an instance lays out are stripped.
- **So `Int - 1 | String` lays out as `Int | String`,** and `reference`, `holdingOf`, `outOfUnion` and
  `branchOnMembers` need no difference case.
- **Compile-time computation sees stripped types too.** `rules/computation/index.ts:304` reads
  `instantiationBy` for compile-time defaults, which suits it, since it runs values laid out as
  lowering lays them.
- **A meet never reaches lowering.** Lowering sees instantiated types (compiled per instantiation,
  §8.1), and a meet of concrete types always reduces, function types included (3.3). The type
  table's `reference` (`lowering/tables/type-table/index.ts:142`) treats a meet as unreachable, as
  it treats `parameter`.
- **Normal-form changes change layouts and keys.** A union lowers to one enum entry per member,
  keyed by the members' table keys (`docs/arch/definition.md`). Rule 4's merges by inclusion
  (`Box<"s"> | Box<String>`), merges through trait variance (1.2) and the variance table settling
  marks and packs (4.5) change some unions' members. They therefore change those types' entries,
  table keys and `Fit` records. The design adds no product factoring (2.2), so a union of tuples
  keeps its layout. Proposal 21 is greenfield ("Lost: no compatibility is kept"), so snapshots taken
  before it aren't restored after it.
- **`holdsNone`** (`lowering/flow/operations.ts:135`) calls `mayBeNone`.
- **Codegen** is untouched: it sees Definition types only.
- **The editor** prints through `typeText` (hover, inlay hints, signatures, completion). Its read
  of `presentType` in `signatures/signature-help.ts:63` moves to `presentPart`.

## 9. Syntax and tools

engine-inference-syntax §5 has today's code.

- **Parser** (`compiler/parser/grammar/types.ts`): `typeLevels` grows from `union`, `postfix` to
  `union`, `meet`, `difference`, `prefix`, `postfix`, Rule 6's grouping.
  - **`-`:** between types it is the difference. Before an integer it stays a negative literal type,
    and at a line's start it stays proposal 5's item marker.
  - **The call-like `any(…)`** parses its operand as a trait expression joined by `&`. `any(X, Y)`
    and `keyof(A, B)` are errors suggesting `any(X & Y)` and `keyof((A, B))`.
  - **The bare `any`** stays one node. `AnyType.traits` is already the whole run `parseAnyType`
    takes, with `?` covering the unit. The node records its form, so the printer and the formatter
    know it was bare.
  - **Constraints** stay a list of constraint nodes, read by one reader in `grammar/parts/constraints.ts`
    for both `is` and `any(…)`: a struct constraint is no type node, and `T is HasSize & struct {…}`
    keeps working. A trait list after `is` means both constraints (open point 5).
- **The grouping function** splits a bare `any`'s names at the first that isn't a trait. It needs
  resolution, so it lives in `written/` and resolution calls it. The formatter can't import the
  checker (`.dependency-cruiser.mjs:77`), so it receives the split as data (open point 4):
  - `compiler/compile` gains an entry that checks a module and returns each bare node's split;
  - `ista fmt` (`cli/commands/fmt.ts`, which may import `compiler/compile`) and the language
    server's formatting (`editor/lsp/providers/formatting.ts`, through the language service) pass it
    to `formatModule`;
  - with no checked program they pass nothing, and the bare form stays as written;
  - proposal 6's alias rename uses the same handoff later.
- **Syntax nodes** (`compiler/syntax/types/index.ts`): `MeetType { parts }`, `DifferenceType { of,
  minus }`, and a form flag on `AnyType` and `KeyofType`. The kind table `writtenTypeKinds` forces
  every consumer to list them.
- **Words** (`compiler/syntax/tokens/`): `keyof` moves from `contextualWords` to `keywords`.
  `typeWords`, completion's word lists (`editor/language-service/completion/places/type.ts`,
  `places/grammar/words.ts`) and semantic tokens follow. `any` stays contextual.
- **Type arguments** (§8.1, `grammar/expressions/postfix.ts:50`): `namesTypesOnly` accepts
  `keyof(…)` always, `any(…)` with a capitalized operand, and `&` and `-` inside.
- **Printers:**
  - `typeText` prints `any(X & Y)`, `keyof(S)`, `A & B` and `A - B`;
  - it keeps a bare unit's grouping where a `?` spans a split: `(any(X) & T)?`;
  - it drops `keysText`'s unwritable `keyof S except "a"` for `keyof(S) - "a"`;
  - the formatter's `typePrinters` (`formatter/types.ts`) print the call-like forms;
  - the test-only precedence printer (`parser/grammar/type-precedence.test-kit.ts`) learns the new
    levels.
- **VS Code grammar** (`.vscode/extensions/ista/syntaxes/ista.tmLanguage.json`): `keyof` joins a
  keyword pattern, as `test/vscode-grammar.test.ts` requires of reserved words.
- **Respelling:** `ista fmt` rewrites the `.ista` sources (std 1, tests 94 for `any` and 26 for
  `keyof`). The about 157 spellings inside `.test.ts` strings are a scripted edit, since `fmt`
  doesn't reach them (engine-inference-syntax §5.8).

## 10. What proposal 19 needs, and what stays its own

| Proposal 19 needs | The engine gives |
| --- | --- |
| the type where `x is P` holds or fails | `meetOf(subject, covers)` and `differenceOf(subject, surely)`, with `coverOf` (7) |
| `or` holding: either test's narrowing | `unionOf` of the two (a union, not a join: Rule 5 rules out a join building one, not the union constructor) |
| `x == none`, `x != none` | `meetOf(subject, None)`, `presentPart`, `mayBeNone` |
| always true or false, and a `case None` made unreachable | the algebra's owner (7): 5421, 5422 |
| `??`, `?.`, `x?` on a non-optional warn | `mayBeNone` answering no |
| variant facts | meets with variant atoms, printed as the enum (3.3) |
| printing narrowed types | `typeText` with `-`, `&` and `any(…)` |
| lowering a narrowed read | the strip at the instantiation edge (8) |

**Proposal 19's own work** isn't type algebra:
- where a test holds (derived from the tree, as its note 2 says);
- early exits (no block type is recorded today);
- which names may narrow;
- `is not` syntax, and `==` with a `none` side as a test;
- the flow builder's `readAlong` step and the variant field read;
- the fact store shared with proposal 12.

**Gaps the scouts found between the proposals** (engine-narrowing-consumers §7). The engine settles
the type-algebra ones:
- Proposal 19's note 3 reads `members.ts` and `remaining.ts`, which become `meetOf` and
  `differenceOf` here.
- `x is not None` on a `T?`, with `T` a type parameter, reads `T - None` in a generic body, and `T`
  once instantiated (Rule 6).
- Variant facts as meets, against proposal 19's "a variant stays no type": internal atoms printed as
  the enum (3.3).

The rest are proposal 19's to settle in its planning:
- a region store derived from the tree, against proposal 12's scoped store;
- early exits from an `else` or a `match` case, and after a `while`;
- comprehension filters and case guards as regions;
- a `const` whose type arguments are still open when it is narrowed.

## 11. Tests

Proposal 21's note 9, placed:

- **Set laws** in `types/algebra/*.test.ts`, with fast-check over a small finite universe of types:
  Boolean-algebra identities, the order agreeing with meet and union, differences partitioning the
  subject, and meets of function types against their greatest lower bound.
- **The naive twin:** a plain-DNF engine with no fast paths, in `types/algebra/naive.test-kit.ts`,
  that every answer must agree with.
- **The oracle:** the run time's own pattern matcher deciding which value is in which type. `x is P`
  probes for the finite universe are compiled through `compiler/compile`. It belongs in the `slow`
  vitest project, beside the golden sweeps.
- **Substitution preserves below:** type parameters instantiated with generated types, `Never`
  among them.
- **Caches change no verdict:** each law checked cold and warm, and in shuffled orders.
- **Probe purity:** a failed probe leaves `BoundStore` and the notes as they were.
- **Budget cases** answer `NotYet` with `cause: 'budget'`, the same cold and warm.
- **Every behaviour row** of proposal 21, as `.test.ista` cases by area.

## 12. Order of the work

Structure before behaviour, never mixed, and the risky unit first. Planning decides the phases;
these are the dependencies:

1. **Layer moves, no behaviour change:**
   - the moves in 1.1;
   - the seam's moves (`qualifierOf`, `memberUnionOf` and `varianceOf` into `TypeRules`);
   - `Answer` in `type/`;
   - `sameType` renamed `sameNormalForm`;
   - `sameMark` deleted, and one `simpleMark`;
   - the compile-checked kind tables (2.1);
   - raw construction sites through the constructors that exist now (`nominalType`, `tupleType`,
     today's `unionOf`); the raw `any` sites wait for `anyOf` in step 4, since dropping implied
     traits changes verdicts (4.5);
   - every path of `instantiationBy` on one base, `substituted`, with `concrete` as `unfolded ∘
     substituted` (8);
   - one `concreteIn(substitution, type)` replacing lowering's 13 `substitute` calls, and lowering's
     one reader of declared types, `lowering/declared-types.ts`, exporting only concrete readers
     built on it (8);
   - `normalizedMembers`, `absorbingMember`, `literalBase`, `baseOf` and `hasOneValue` moved down
     to `type/` unchanged, and `hasMember` and `literalsBase` to `identity/` (2.3, 4.4);
   - then the sublayers in dependency-cruiser.
2. **The `variable` kind, no behaviour change:** the twins and the `Placeholder` kind become
   `variable`s with their two origins (2.1), through `variables.ts`, `standingFor` and
   `rules/placeholders.ts`.
3. **Representation and algebra:** the `meet` and `difference` kinds, the descriptor, the queries
   and the constructors, the algebra's entries tables registered at checker build
   (`algebraTables`), and the strip after substitution, in `substituted` and in lowering's `concreteIn`. The law tests and the naive twin come with it. No caller yet. This is where an
   invalidating discovery would surface, so it comes first among the behavioural work.
4. **Relations onto the algebra:** 4.1–4.4, one group per commit, each with its behaviour rows (B123,
   B125–B129, B131, B132, B135, B136). It includes `meets` as membership (1.2), with the core
   dropping its absorbing step and `rules` parameter as `unionOf` and `recursiveOf` take the merge
   over (2.3); the per-form variance table settling marks and packs (4.5); and the raw `any` sites
   moving to `anyOf`.
5. **Properties fold** (4.6; B133, B134). It is independent of step 4 once step 3 lands.
6. **Patterns and exhaustiveness** (7; B130, Rules 7, 8, 13, 14.4). After step 4.
7. **Inference:** "not yet" (6.1), then use-site inference (6.2). After step 4.
8. **Syntax and tools** (9). It is independent of steps 2–7, except the printing of the new kinds,
   and can run beside them from the start.

## 13. Open points for review

Each is a choice this design made where the proposal was silent, or couldn't be followed as
written. Those marked **proposal** change what proposal 21 says. The human approved all three on
2026-11-20, and proposal 21's text takes them when it is next edited.

1. **Identity stays key-based** (2.2). `sameType` becomes `sameNormalForm`, and `equivalent` gives
   exact set equality. No product factoring. **Proposal, approved:** note 3's "one pointer
   comparison" is one key comparison, exact up to the normal form. Rule 4's "two unions with the same
   values are one type" holds as `equivalent`: equivalent unions keep distinct forms where only
   factoring would join them.
2. **Variant atoms are internal** and print as their enum (3.3), reconciling note 2 with proposal
   19's Rule 3.
3. **`Fit` keeps recording entry into a union or an `any`** as layout for lowering, though both are
   inclusion to set questions. Entering an `any` keeps needing a unique instantiation (4.2).
4. **The formatter gets the bare-`any` grouping as data** through `compiler/compile`, since it may
   not import the checker (9). Rule 6's "one grouping function shared by the checker and the
   formatter" is one function in the checker, with its result handed over.
5. **`&` after `is` joins constraints,** read as a list (9). It still means "meets both".
6. **Lowering sees neither meets nor differences.** Differences are stripped once at its edge (8).
7. **Exhaustiveness keeps Maranget,** fed by `constructorsOf`, with two owners of "can't run": the
   algebra against the subject, Maranget against earlier cases (7).
8. **Inference's "not yet" reuses the post-settle refit** (6.1) instead of a new pass.
9. **Use-site inference is a block-level constraint system,** built from the existing scope, bound
   and record machinery (6.2). Its new parts are bound sites, record rewriting for every fact
   table, the escape check for 5300, and the rename to `ConstraintSystem`.
10. **A function's pack is contravariant** in the one variance table (4.5), settling today's
    disagreement as its other parameters are. It lands with behaviour rows (step 4).
11. **Two function types meet in their greatest lower bound** (3.3), so every meet of concrete
    types reduces. Positions the per-form table gives "same" (passing, packs, arity, asyncness)
    must be equal, else the meet is empty. **Proposal, approved:** Rule 1's table and "left for
    later" say function types are opaque, below by structure, and leave their full semantic rule for
    later. This gives them a meet rule now, which follows from a function value having one type.
12. **A difference matched whole in a type `match` meets a case its `of` meets** (7), as Rule 9
    lets a literal type matched whole meet its base's case: `Int - 0` meets `case Int:`.
    **Proposal, approved.**
13. **`meets` is membership through trait variance** (1.2), so a union now collapses through
    variance. That reverses a one-way rule in docs/reuse (14), but changes nothing proposal 21
    says.

## 14. Docs to update

The commits that land each part update these (D):
- **`docs/arch/architecture.md`:**
  - the `types/` row and Layers: the sublayer order, with 1.1's moves;
  - the algebra as owner of set questions, and `identity/` as owner of keys only (2.2);
  - the normalization split, the rules-free core against the merge by inclusion (2.3);
  - the checker surface: the algebra's one module, `algebra/index.ts`, with no re-exports, and the
    structural helpers that moved below it (1.3);
  - the per-form variance table in `type/`, beside the per-declaration fixpoint in `variance/` (4.5);
  - the algebra's entries tables, registered when the checker is built (`algebraTables`, 3.6);
  - where lowering's types become concrete and lose their differences, after substitution:
    `substituted` in `instantiationBy`, and lowering's `concreteIn`; declared types read only through
    `lowering/declared-types.ts`' concrete readers; instance keys keeping their differences (8).
- **`docs/reuse/types-and-fitting.md`:**
  - the `absorbingMember`/`mayHold` one-way rule, replaced by `meets` as membership (1.2);
  - the lines for `holds`, `commonType`, `remainingType`, `presentType`, `unionOf` and `optionalOf`
    (whose home it already gives wrongly as `primitives.ts`), in the commits that move or delete
    them;
  - the `None` helpers as the only spellings of `None` questions (3.2).
- **`type/type-rules.ts`'s banner:** it names `program-type-rules.ts` as the implementer.
