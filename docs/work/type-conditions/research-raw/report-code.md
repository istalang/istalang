---
description: compiler and corpus inventory of type conditions (is Trait, is struct, in U, infer is, associated bounds, packs, type match cases) on main — pipeline, representation, checking, duplication, counts, struct-constraint use, marks inventory check, value-level is
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-02
last_updated: 2026-12-02
tags: [type-conditions, research, checker, parser, binder, constraints, marks, corpus]
---

# Type conditions in the compiler and the corpus — evidence

Main at `128d8ec22`. `.ista` counts from the toolchain's parser (scratch script walking every tree with `nodesUnder`); `*.test.ts` counts are regex over string sources (labelled). Lines = `wc -l`. No design advice.

## 1. Pipeline

### 1.1 Syntax nodes (`src/compiler/syntax/`)

| Node | File (lines) | Fields | Carries |
|---|---|---|---|
| `TypeParameter` | `declarations/type-parameters.ts` (66) | `variance`, `isPack`, `name`, `memberOf: TypeNode?`, `constraints: ConstraintNode[]`, `defaultType` | declared params; reused as variable of `InferType`, `MappedField`, type field loop header |
| `RequiredAssociatedType` | `declarations/associated-types.ts` (61) | `name`, `memberOf`, `constraints` | `type K is C` / `type M in U` — same two fields as `TypeParameter`, separate kind |
| `ConstraintNode = TypeNode \| StructConstraint` | `types/constraints.ts` (56) | | what follows `is` |
| `StructConstraint` | same | `entries`: `FieldTypeEntry {field, type}` / `FieldConstraintEntry {field, constraints}`; `field: Identifier \| OtherFields` (`[_]`) | |
| `InferType` | `types/index.ts` (147) | `parameter: TypeParameter` | |
| `TypeMatch` / `TypeCase` | `types/type-matches.ts` (60) | `CasePattern = TypeNode \| StructConstraint \| WildcardPattern` | |
| `MappedField` | `types/structs.ts` (35) | `parameter` (`F in keyof(S)`) | |
| `Is` / `IsNot` | `expressions/control/match.ts` | `subject`, `pattern: Pattern` | value `x is P` takes a pattern |

### 1.2 Parser (`src/compiler/parser/grammar/`)

| Position | Function | File (lines) | Reads |
|---|---|---|---|
| declared param | `parseTypeParameter` :35 | `declarations/type-parameters.ts` (77) | variance, `...`, `in`, `is`, `=`; `memberParameterAlone` :49 |
| trait assoc | `parseRequiredAssociatedType` :144 | `declarations/type-declarations.ts` (289) | `in`, `is`; same check :150 |
| `infer` | `parseInferType` :248 | `types.ts` (406) | `is` only; hand-built `TypeParameter` :252-261 |
| mapped | `parseMappedParameter` :106 | `parts/types/structs.ts` (187) | `in` only; hand-built :110-119 |
| field-loop header | :95-128 | `parts/field-headers.ts` (136) | `in keyof` only; hand-built :119-127 |
| every `is` | `parseConstraints` :41, `parseStructConstraint` :99, `parseConstraintEntry` :111 | `parts/types/constraints.ts` (160) | one reader; `unionAfterIs` |
| case pattern | `parseCasePattern` :64 | `declarations/type-matches.ts` (77) | `struct` → struct constraint |
| `any(…)` | `parseCalledAnyType`, `traitOnly` | constraints.ts | `structConstraintAfterAny` |

Duplication: `in`/`is`/`memberParameterAlone` ×2 (type-parameters.ts:45-51, type-declarations.ts:147-152); `TypeParameter` literal ×4.

### 1.3 Binder
`bindConstraints`/`bindStructConstraint` (`constructs/types.ts` (200) :133, :149) shared. `memberOf` walked separately: `defineTypeParameters` (`declarations.ts` (329) :316), `bindTrait` (:277), `bindMappedField` (types.ts :115-127), `underFields` (`flow.ts` (177) :141-151). `InferType` binds constraints only (:58); `bindTypeCase` declares infer vars (:89-104).

### 1.4 Checker representation

| Concept | Record | Where |
|---|---|---|
| trait constraint | `Constraint {trait, arguments}` | `types/type/index.ts` (524) :98 |
| struct constraint | `StructConstraintModel {named, others}`; `EntryRule = type \| meets&ConstraintSet` | `types/type/fields/struct-constraint-model.ts` (64) :14-46 |
| set | `ConstraintSet {traits, structs}` | :26 |
| assoc bound | `AssociatedBounds {…, memberOf}` | :35 |
| param bound (per check) | `ParameterBounds {parameter, memberOf, structs, traits}` | `resolution/conformance/parameter-bounds.ts` (170) :50 |
| requirement's own params | ad hoc `{traits, structs, memberOf}` from 3 getters | `types/traits/constraints/required-members.ts` (125) :85-91 |
| infer var | `InferVariable {parameter, constraints: ConstraintSet}` | `types/written/matches/type-match.ts` (172) :73 |
| case pattern | `CasePatternForm` any/type/struct | same :67 |
| subject in `case struct` | `TypeParameterType.meeting` | type/index.ts :331-336, :430 |
| key ranges | `TypeParameterType.within` / `VariableType.within`, `keyParameter` | type/index.ts |
| param member union | not stored; `declaredMemberUnionOf` re-resolves syntax | `types/traits/fields/struct-keys.ts` (241) :130-148 |
| `T.K` member union | `associatedMemberUnion` | `types/traits/member-bounds.ts` (39) :19 |
| dispatch | `memberUnionOf(type)` | `wiring/program/program-type-rules.ts` :221-235 |

Resolution (`constructs/declarations/type-parameters/index.ts`, 376):
- Params: two `EntryTable`s `#constraints`/`#structConstraints` (:60-110) via two partition functions `resolveConstraints`/`resolveStructConstraints` (:343-376) + `impliedConstraints` (`implied-constraints.ts`, 118).
- Assoc: `writtenBoundsTable` (:238) → `resolveAssociatedBounds` (:296-313) → `resolveConstraintSet` (`types/traits/struct-constraints.ts` (89) :43); `kindBoundsTable` adds `withKindBound` (:268-281).
- `infer`: resolved again, written only, in `constructs/declarations/bodies/index.ts` (227) :173-176.
- Case struct: bodies/index.ts :186; entries: struct-constraints.ts :84.
- `namesOneType` guard ×2: struct-keys.ts :140, type-parameters/index.ts :311.
- Kind bound for assoc and entries (`entryTraitsOf`, program-checker.ts :369), not params.
- Bound equality: `equalConstraintBounds`/`sameStructConstraint` (`types/parts/struct-constraint.ts` (131) :57, :72), `sameAssociatedBounds` (:282), alias signatures (`alias-signatures.ts` (91) :73-79).
- Packs: no constraint/default (`checkPack`, declarations.ts :75; `packConstrained`).

### 1.5 Checking

| Question | Code | Judges |
|---|---|---|
| arg meets param bounds | `boundWitnesses` parameter-bounds.ts :87, `givenMembers` :116, `foundMeetBounds` :151 | U, S, T |
| assoc meets requirement | `boundShortfall` `shortfalls/associated-types.ts` (99) :62 | U, T, S (own substitution) |
| settling admits | `admitting` `settling/admits.ts` (35) | U, T — no S |
| infer var meets `is` | `variableMeets` `type-matches/type-match-patterns.ts` (354) :319 | T, S |
| struct met | `structShortfall` `shortfalls/index.ts` (294) :70, `meetsStructModel` :274 | named entry exact `sameNormalForm` :175 |
| implication | traits `constraintsImply`/`traitsImply` `constraint-implication.ts` (162) :30, :56; structs `constraintShortfall`/`entailed`/`structEntailed` shortfalls/index.ts :192-265 → `rulesImply` `common-entry-rules.ts` (65) :51 | no supertraits |
| param in generic body | `knownConstraints`/`structConstraintsOn`/`fieldBoundsOf` `known-constraints.ts` (278) :43/:55/:67; `boundsOf` :262 | per-kind tables |
| inference | no condition is an upper bound; member unions: `binding.ts` :145/:184/:200, `fillings.ts` :49-56, `variables.ts` :130; traits via `admits` (`settle.ts` :245, `conformance.ts` :201) and `foundMeetBounds` (`choice.ts` :297, `receivers.ts` :47/:60) | |
| type match | `type-matches.ts` (483, over limit), `type-match-patterns.ts` (`matchStruct` :279, `bindVariable` :263); `mayBecomeUnion` :450 reads `isPack`, `memberOf`, `structConstraintsOf` | |
| parametricity | `isConstrained` `opaque-types.ts` (107) :87: written constraints, `memberOf`, `isPack`, others' trait constraints only | |

### 1.6 Duplication summary
1. Parser `in`/`is` ×2; `TypeParameter` literal ×4. 2. `RequiredAssociatedType` repeats fields. 3. Binder `memberOf` ×4. 4. Four bounds shapes + `InferVariable`; params split into two tables/two resolvers. 5. Member union three ways; `namesOneType` ×2. 6. Four satisfaction checkers with different subsets/orders. 7. `infer` constraints resolved twice. 8. Kind bound not on params.
Listed modules total 8,049 lines (parser 1,332; binder 706; checker 6,011).

## 2. Corpus counts
Groups: std = `src/stdlib/**/*.ista` (39); test = `test/**/*.ista` (401; 23 parse diagnostics, negative corpus); ex = `examples/FormBuilder` (21); ts = strings in `*.test.ts`/`*.test-kit.ts`/`*.sweep.ts` (regex).

### 2.1 Parser (.ista)
| Form | std | test | ex |
|---|---|---|---|
| type params | 498 | 478 | 97 |
| `is Trait` parts | 66 | 78 | 69 |
| `is struct` on params | 0 | 41 | 22 |
| struct-constraint nodes | 0 | 45 | 22 |
| `in U` params | 102 | 40 | 1 |
| mapped / comprehension headers | 0/1 | 6/3 | 5/2 |
| `infer` / `infer is` | 0/0 | 16/1 | 0 |
| required assoc / `is` / `in` | 1/0/1 | 9/2 (3 parts)/0 | 3/1/0 |
| type match / `case struct` | 0/0 | 14/3 | 2/0 |
| packs | 3 | 20 | 0 |
| variance | 2 | 7 | 0 |
| defaults | 22 (16 `Self`) | 6 | 0 |
Test case patterns: 16 named, 3 struct, 1 tuple, 6 `_`.

### 2.2 Regex (ts = occurrences/files)
| Form | std | test | ex | ts |
|---|---|---|---|---|
| `is struct` | 0 | 43 | 22 | 298/69 |
| `case struct` | 0 | 6 | 0 | 32/17 |
| `T is Trait` params | 64 | 72 | 51 | 323/91 |
| `T in U` | 104 | 40 | 1 | 192/52 |
| `infer X` / `infer X is` | 0/0 | 16/1 | 0 | 115/23; 11/7 |
| `type X is` / `type X in` | 0/1 | 2/0 | 1/0 | 4/1; 9/3 |
| packs | 3 | 18 | 0 | 16/8 |
| `[_]` | 0 | 38 | 22 | 147/36 (87 `[_] is`, 48 `[_]:`) |

### 2.3 Member params by union
| Union | std | test | ex | ts |
|---|---|---|---|---|
| Persistence | 73 (+1 assoc, prelude.ista:55) | 5 | 0 | 31 |
| Mark | 28 | 0 | 0 | 35 |
| Sendability | 1 (`Fn`, prelude.ista:578) | 0 | 0 | 15 |
| user Status-like | 0 | Status 10, Event 1 | 0 | Status 20 |
| inline literal unions | 0 | 11 | 0 | ~30 |
| keyof params / mapped+loops | 0/1 | 10/9 | 1/7 | 43 |
| other (refusal tests) | 0 | 5 | 0 | ~8 |
std by file: prelude 76, futures 14, lifetimes 7, testing 3, time 2. Mark-generic declarations on main: Future, _Waiters, Resolver, _Resolution, _Decides, _Wait, First (Persistence); Fn, DataKind, Holder, Deferred (Mark).

### 2.4 Traits
std: Disposable 17, Sendable 14, Encodable 13, Decodable 7, Stringable 5, Comparable 4, Parsable 4, Powerable 1, Remaindering 1. ex: Inert 38, FormNode 25. test: Sendable 11, Stringable 7, Default 5, Monoid 5 (34 traits). ts: Stringable 42, Sendable 20, Node 16, Default 13, FormNode 12, Encodable 11, DataKind 4.

## 3. Struct constraints in use
- Shapes: ex 22 `[_]`-only; test 28 `[_]`-only, 7 bare, 7 mixed, 3 named-only; ts ≈ 68 bare, 134 named-only, 54 `[_]`-only, 38 mixed; 34 named `x is C` entries; 7 `[_] is struct`.
- `[_]`: FormBuilder (`[_] is FormNode`), corpus computed/ and generics/ (`[_] is Node`, `[_]: Int`), variants/calls.ista, test/computed and src/compiler/checker tests.
- Writes exist (10 functions taking `&S`/`&T`): `associated-and-constraints.ista:38-40` (`s.title = next`), `keys-and-entries.ista:17-18` (`target[self.key] = …`), `keys-and-tuples.ista:10-11` (`t[k] += 1`); ts: `associated-and-constraints.test.ts:301-303`, `keyed-places.test.ts:18-19, :92-93`, `key-types.test.ts:82, :149, :205`, `key-properties.test.ts:58`; local-copy write `fields-and-keys-through-parts.test.ts:83`. `shortfalls/index.ts:63-66` states exact entries exist so a generic may write named fields.
- Read-only: all 22 FormBuilder uses (no `&M`) and all others. They also rely on `keyof(S)`, `S[K]`, rest patterns (`invalid-rest.ista:27-33`), comprehensions (`comprehensions.test.ts:174`), returning `S`, meets `T & U` (`meets.test.ts:159-164`). Pure field-read named-only examples: `hasTitle` (:277), `readLabel` (:372), `need` (fields-and-keys-through-parts:34), `titleOf` (known-through-parts:21,49,68), `xOf` (difference-patterns:32).

## 4. Marks inventory vs main
`exit-outcomes` = main + 10 commits (incl. `_attempts` try/catch, B234). Confirmed on main: rows 1 (mark-orders.ts:90-113), 2 (form-variance.ts:34, :52-53), 3 (usage-walk.ts:148), 4 (variance.ts:238), 5 (marks.ts:25, call-kinds.ts:125/205), 7 (prelude.ista:48), 8 (qualifiers.ts:27-43), 9 (settle.ts:238-252, :318), 12/17 (constraint-implication.ts:38-41, :95, :123), 14 (declared-witness.ts:247), 15 (sendability.ts:126), 19 (relate.ts:164), 20 (binding.ts:137, system-reading.ts:98, settle.ts:306, rules.ts:109), 23 (member-arguments.ts:62); 4 `case 'ordered'` switches + definition.
Corrections: row 6 `value-kinds.ts:247` is `disposeKindsOf` filtering; the both-kinds error is `holdsBothKinds` at `rules/kinds/signature-kinds.ts:133` and `rules/kinds/data-kinds.ts:214`. "~70 files" → 41 non-test files import marks/qualifier exports (34 checker, 6 lowering, 1 editor), 55 with `qualifierOf`/`kindText`/`valueKindsOf`/`disposeKindsOf`. `Tried`/`Caught` are not on main.

## 5. Value-level `x is P`
`patternTypeOf` (`types/written/patterns/pattern-types.ts` (316) :65):
- Types: non-generic nominal, primitive, literal, non-generic alias, type parameter (meet decided per instantiation). Generic nominal bare: every instance of the value's own type; refused against `any` or a type parameter (`needsInstance`, named-selection.ts:140). Type arguments only on union members. Generic alias → `genericAliasPattern`.
- Trait, `Self`, `Never`: no type → 5402 `notPatternName` (`walk/kinds/references.ts:57`).
- `any(X)`: `AnyPattern`, call form, traits only (struct constraint → parse error); `fixedCover` (covers.ts:180), `membersOfType` (members.ts:193), `traitsWithin` (selections.ts:121).
- Struct constraints: not patterns; `struct{…}` is a `StructPattern` shape test (`kindMembers`).
- Counts: std 70 (VariantCall 29, As 22, Name 18, Struct 1), test 41, ex 6.
