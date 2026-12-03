---
description: checker seams for proposal 22 (type conditions) on main — trait fields and getter witnesses, any(Trait) scheme, every satisfaction check with inputs/callers/representation, inference bound collection and rule 4, type match matching and infer constraints, the "shape" rename blast radius, how struct constraints and traits are keyed; evidence only, input for the type-conditions plan's phasing
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [type-conditions, research, checker, traits, getters, any, conformance, inference, type-match, shapes, rename, identity]
---

# Checker seams for proposal 22 — evidence

Branch `type-conditions` at `752c358ad`. Complements `report-code.md` (syntax→binder→representation→checks), not repeated. Paths are under `src/compiler/checker/` unless they start with `src/`. Caller counts are `tsm callers`/`tsm refs`, tests excluded unless said. Lines = `wc -l`. No design advice.

## 1. Trait fields, getters and `any(Trait)`

### 1.1 Declared, resolved
- Parsed: `parseTraitMember` (`src/compiler/parser/grammar/declarations/type-declarations.ts:277`) → `parseField`; `TraitMember = FunctionDeclaration | FieldDeclaration | RequiredAssociatedType` (`src/compiler/syntax/declarations/type-declarations.ts:30`).
- `fn get` inside a trait is a parse error today: `parserDiagnostics.misplacedGetter` (`declarations.test.ts:259`). No `.ista` in std/test/examples declares a getter in a trait.
- Checked at the declaration: `declarationHandlers.TraitDeclaration` (`constructs/declarations/declarations.ts:244-258`): a field gets only `resolveType` + annotations.
- `requiredFields(trait)` (`types/traits/constraints/required-members.ts:18`, filter on `trait.members`), 6 callers: `requiredTypes`, `fieldOf`, `fieldNamesOn`, `objectUnsafety`, `fieldGetters`, `instantiationsMet`.
- `declaredFieldType` (:107, 3 callers), `requiredFieldType(checker, constraint, field, constrained)` (:114, 5 callers: `fieldOf`, `objectUnsafety`, `fieldGetters`, `chooseFieldGetter`, `traitObjectsOf.memberFieldTypes`).
- Parts walks: `requiredTypes` (:42; callers `requirementParts`, `program-type-rules.ts:388 partsOf` for variance), `requirementParts` (:68; caller `requirementsMention`, parameter-bounds.ts:135).

### 1.2 Witness of a field requirement
- `conform` (`resolution/conformance/conformance.ts:224`) runs `fieldGetters` (`witnesses/meetings.ts:65`) before `functionWitnesses`; returns `[...functions, ...getters]` (:264).
- Stored field: `fieldOf(checker, type, name, constraint)`; must be `sameNormalForm(stored.member.type, fieldType)` (meetings.ts:78) — exact; a stored field yields no witness entry.
- Getter: `getterWitness` (conformance.ts:415) → `chooseFieldGetter` (`witnesses/declared-witness.ts:183`) → `fieldGetterCandidates` (`resolution/choosing/candidates.ts:262`: getters named like the field, beside the type or in the trait's module, via `receiverMembers` :213 on `isGetter`) → `chooseWitnessAmong` with `fieldGetterSignature` (declared-witness.ts:169: receiver by value, result = field type, `simpleMark`).
- Result, functions and getters alike: `witnessChosen` (conformance.ts:445), `sameNormalForm(result, required)` at :469 — exact; unknown witness type args are inferred with `withTentativeEquality(chosen.result(), signature.result())` (:461; banner :37-39). Mismatch → `wrongResult` → `metBy` (meetings.ts:113).
- Second implementation of "stored else getter": `instantiationsMet` (`met-instantiations/index.ts:235`, :272-289).
- Unions: `fieldOf` on a union finds nothing (`knownConstraints` union: `meetsNothing`), so a union meets a field-requiring trait only via a getter declared for the union; function requirements go through members (`throughMembers`, conformance.ts:337).
- Storage: `Witnesses = Map<TypeParameter, readonly (readonly ResolvedCall[])[]>`; a requirement call finds its witness by `RequirementOrigin.member` = index in `requiredFunctions` (constraints/index.ts:145). Lowering finds a getter by name: `fieldGetterAmong` (`surface/fields/checked-field.ts:61`).

### 1.3 A field read through a constraint, and through `any`
- Checker: `fieldOf` (`types/traits/fields/field-reads.ts:41`) returns `FieldRead {kind: 'required', on, required: {constraint, field}}` (:89) on a type parameter, computed type, meet or `any`; several requiring constraints read as the meet (:79-83). Consumers: `fact-substitution.ts:245`, flow `Part 'required'` (`surface/flow/flow-ir.ts:81`, `rules/flow/build/places.ts:236`), lifetimes `requiredRead` (`analysis/operations.ts:261`), `invocation.ts:36`; writes refused 5152 `requiredFieldChanged` (`resolution/calls/places.ts:204`, `part-writes.ts:63,67`).
- Getter reads on known types are calls (`constructs/expressions/access/getter-reads.ts`); `receiverCandidates` already appends requirement candidates (`candidates.ts:188`), so a `fn get` requirement would reach the `getters` partition with no access-side change (read, not tested).
- Lowering, known type: `partRead` `'required'` (`src/compiler/lowering/flow/places/parts.ts:58`) → `traitObjects.fieldMeeting` → `readMetField` (`src/compiler/lowering/values/required-fields.ts:33`): stored by position, `Never` passes, else getter call; `fittedIn` where the member meets another instantiation.
- Lowering, `any`: entry `'anyField'` (`src/compiler/lowering/tables/entries.ts:66`) → `anyFieldEntry` (`src/compiler/lowering/synthesized/trait-objects.ts:162`), switch over variants, `readMetField` per member.

### 1.4 `any(Trait)` scheme
- Value: an enum, one variant per converted type. `'dispatch'` entry `dispatchEntry` (lowering trait-objects.ts:59) calls `memberWitnesses(through, type)[member]`, converting with `fittedArguments`/`fittedResult` where `memberSignatures` says so; `'anyConversion'`; `'anyField'`.
- Checker side: `TraitObjects` (`check.ts:263-306`), built by `traitObjectsOf` (`resolution/conformance/trait-objects.ts:50`). Consumers: lowering `synthesized/trait-objects.ts`, `calls/closed-calls.ts:120`, `flow/places/parts.ts:61`; checker `surface/calls/witness-closing.ts:141,203-204`, `rules/lifetimes/summaries/dispatch.ts:58,94`.
- Variance-derived instantiations: `met-instantiations/index.ts` (`memberConstraint` :104). Per-instantiation conversion of a witness result exists here for `any` members only, not for direct witnesses.
- Membership: `canHold` → `meetsEach` (`types/fitting/fit/any-entry.ts`); algebra `TypeRules.meets` = `membership` (trait-objects.ts:107).
- Object safety: `objectUnsafety` (`types/traits/object-safety.ts:32`): fields first (:40-42 "has a type built from Self"), then `functionUnsafety` (:70: static, receiver not Self, Self in params/result/mark). A `fn get x(self: Self) -> T` requirement falls under the function rules, same verdict, different wording.

### 1.5 What a trait record built from a shape meets in this code
- `Constraint.trait: TraitDeclaration` (`types/type/index.ts:97`) is a syntax node; `Constraint` 172 non-test refs; `TraitDeclaration` 70 (checker 49, binder 9, parser 5, syntax 5, lowering 2). Readers use the node: `requiredFunctions`/`requiredFields`/`requiredAssociatedTypes` (filters on `trait.members`), `trait.typeParameters` (`constraintSubstitution`), `trait.name.text` (messages), `checker.moduleOf(trait)` (witness/getter candidates home, `besideTypesOrTrait` candidates.ts:272), `varianceOf(trait)`, `identityOf(trait)` in keys (type-keys.ts:258,381), persisted table key `qualifiedNameOf` (`src/compiler/lowering/tables/keys/names.ts:95,122`), `sameConstraint` by `trait ===` (identity.ts:30).
- A shape-derived trait therefore needs: requirements usable as function requirements, a type-parameter list, a name for messages and table keys, a home module or none (inline shape: only getters beside the type), one object per normal form, and a stored-field witness that is not a `ResolvedCall`.

## 2. Satisfaction today

| Function | File (lines) | In → out | Reads | Order | Callers |
|---|---|---|---|---|---|
| `boundWitnesses` | `resolution/conformance/parameter-bounds.ts:87` (170) | arg, `ParameterBounds`, `ArgumentGoals` → witnesses / `Failure` | U `standsForMember` (reports), S `goals.structMet`, T `goals.witnesses` | U,S,T | 3: `witnessesOf` conformance.ts:180, `TypeParameters.#check` type-parameters/index.ts:189, `foundMeetBounds` :168 |
| `parameterBounds` | same :59 | → `{parameter, memberOf, structs, traits}` | 3 accessors | | 3 |
| `foundMeetBounds` | same :151 | params, `Inference` → bool | skips param whose bounds mention an open one | | 3: `choice.ts:297`, `receivers.ts:47,60` |
| `givenMembers` | same :116 | → members to judge | `requirementParts` | | 1 |
| `associatedShortfall`/`boundShortfall` | `shortfalls/associated-types.ts:30/:62` (99) | type, constraint, `Meets` → string | U `isOneMember` (silent), T, S; kind bound | U,T,S | 1: `conform` :247 |
| `admitting` | `settling/admits.ts:17` (35) | → `Admits` | U `isOneMember`, T; skips a trait naming an open param; no S | U,T | 1: `settlingAt` :201 |
| `variableMeets` | `resolution/type-matches/type-match-patterns.ts:320` (354) | → `Answer` (pending if `awaitsInstantiation`) | T, S; no U | T,S | 1: `matchCase` :87 |
| `structShortfall` | `shortfalls/index.ts:70` (294) | type, model, `Meets` → string | named entries exact (`ruleShortfall` :175); opaque via `constraintShortfall`/`entailed` | | 6 |
| `meetsStructModel` | same :274 | → bool, reports | `structShortfall` | | 3 (`structMet` goals conformance.ts:160,213,285) |
| `conform` | conformance.ts:224 | `Meeting`, `Search` → witnesses / `Failure` | assoc types, fields, functions; derived; unions | assoc→fields→fns | 6 |
| `constraintsImply` | `types/traits/constraint-implication.ts:30` (162) | given, needed → bool | identity, Sendable/Inert/DataKind; no supertraits | | 2 |
| `traitsImply` | same :56 | → `Answer` | + `witnessedForAll`, + variance | | 1: `algebraSeams` program-type-rules.ts:260 |
| `rulesImply` | `types/traits/fields/common-entry-rules.ts:51` (65) | | exact → `meets`; else `constraintsImply` | | 2 |
| `knownConstraints` | `types/traits/known-constraints.ts:43` (278) | type → `Constraint[]` | `constraintsByKind` table | | 10 |
| `structConstraintsOn`/`fieldBoundsOf` | same :55/:67 | type → models / `FieldBounds` | `structConstraintsByKind` table (incl. `type.meeting`) | | 3 / 5 |
| `TypeRules.memberUnionOf` | `wiring/program/program-type-rules.ts:221` | type → union | 3rd dispatch | | algebra, fitting |
| `isConstrained` | `rules/parametricity/opaque-types.ts:87` (107) | → bool | syntax: `isPack`, `memberOf`, `constraints.length`, others' trait args | | 2 |
| emptiness `#boundOf` | `types/algebra/emptiness/emptiness.ts:220` | open atom → bound | param: `memberUnionOf ?? any(constraintsOf)`; no S | | algebra |
| `fieldBound` | program-type-rules.ts:274 | `S[K]` → bound | exact → type, meets → `any(entryTraitsOf)`; structs ignored | | `TypeRules.boundOf` |
| `equalConstraintBounds`/`sameAssociatedBounds` | `types/parts/struct-constraint.ts:57`; type-parameters/index.ts:282 | | set vs ordered comparison | | alias-signatures.ts:73-89, memo equality |

`CheckerContext` accessors (non-test refs, excluding context/implementation): `constraintsOf` 11 (10 files), `structConstraintsOf` 9 (7), `memberUnionOf` 13 (10), `associatedBoundsOf` 5 (5), `entryTraitsOf` 5 (4). `TypeRules.constraintsOf` (type-rules.ts:111) is a fourth path to the same table.

Bound presence read from syntax: `opaque-types.ts:94-95`, `written/type-arguments.ts:159`, `fitting/member-arguments.ts:137`, `parameter-bounds.ts:124`, `variance/variance.ts:238`, `type/index.ts:425`, `type-matches.ts:467`, `access/names.ts:203`, `traits/fields/struct-keys.ts:136,199`.

What one check must absorb: outputs (witnesses+Failure, reported bool, reason string, silent bool, 3-valued Answer); order U,S,T vs U,T,S (decides which diagnostic shows); U reported (`standsForMember`, incl. `oneKindOfEither`) vs silent (`isOneMember`); open parameters skipped per trait (`admitting`) vs per parameter (`foundMeetBounds`); kind bound only on associated types and entries (`withKindBound`); coinduction/depth through `Meets`/`Search`; `meetingEveryBoundAt` short-circuit for clash trials (`clashes.ts:170`).
Same-input candidates: `boundShortfall` ≈ `boundWitnesses` (U+T+S over a substituted record); `variableMeets` ≈ S/T half of `boundWitnesses`; three per-kind dispatches (`constraintsByKind`, `structConstraintsByKind`, `memberUnionOf`). `admitting` differs by design (no S, per-trait skip).

## 3. Inference
- `CallVariables` (`types/inference/variables.ts:122`) carries a member union as `VariableType.within` (:131-139). `new Inference(...)` (`infer.ts:87`, 13 non-test sites) → `ConstraintSystem.add` (`system/index.ts:147`). No declared upper bound is seeded; every bound comes from matching or expected-type advice.
- `BoundStore` (`system/bounding/bounds.ts`, 442): `add` (:221), `relate(lower, upper)` (:164) hands bounds both ways, `admit` (:120). `Bound` = `advice`, `by`, `site`, `chosen` (`variable-bounds.ts:58-66`); no "declared" marker.
- `in U`: `Binding.#filling` (`binding.ts:180`) → `fillingOf` (`settling/fillings.ts:43`); member `join` → `sameMember` (:139); `admitting` at settling.
- Settling (`settling/settle.ts` `settleOne` :220): equality → `expectedChoice` (:337, asks `admits`) → numeric guide → `lowerJoin` (:355, every upper must take it; no `admits`) → `upperChoice` (:373, rule 4) / `leastAllowed` for marks → same on `requirementsOf` → `settledBelow` → default (`complete.ts:24`) → fallback.
- Where `within` joins: seeding at `CallVariables`/`ConstraintSystem.add` beside the member union; two parameters via `BoundStore.relate`; "own bound only if the call gave another" must be discounted by `hasBounds` (settle.ts:184; readers `system-reading.ts:271`, `infer.ts:377`, `system/reading.ts:89`, `system/fixing.ts:189`) and `hasOwnBounds` (:193; :167, :205); `tag("draft")` then falls to rule 4 through `lowerJoin` failing; in bodies emptiness `#boundOf` and `TypeRules.boundOf` (type-rules.ts:116, keys/field only).
- Name clash: `TypeParameterType.within`/`VariableType.within` (type/index.ts:321,333) mean member/key range (keyed `in …`, type-keys.ts:262,280).

## 4. Type match
- Sizes: `type-matches.ts` 483, `type-match-patterns.ts` 354, `written/matches/type-match.ts` 172, `written-matches.ts` 139, `constructs/declarations/bodies/index.ts` 227 (`#formOf` :160, `#patternOf` :182).
- `CasePatternForm = any | type | struct`; `matchWhole` (:114) exact, then once against the refined type (literal→base, difference→left) at the top only; `matchType` (:147) exact part by part (`pairedParts`), no variance or conversion; `bindVariable` (:263) repeat ⇒ `sameNormalForm`; `matchUnion` (:200).
- `matchStruct` (:279): entries naming a variable split out, rest via `structShortfall`; unknown subject matches only if no binding entry and its constraints imply it, else pending; variable entries `matchType` the field type exactly; `others` binds only for a type rule.
- `infer`: `InferVariable.constraints` from `resolveConstraintSet(parameter.constraints)` (bodies/index.ts:173), written only; the `#constraints` table holds written + `impliedConstraints` (position constraints) for the case's type. `variableMeets`: T, S; no U.
- Struct-case subject: `TypeParameterType.meeting` (type/index.ts:322), set `written-matches.ts:106`, read known-constraints.ts:136, keyed by pattern node identity (type-keys.ts:284). Trait or type cases narrow nothing.
- `mayBecomeUnion` (type-matches.ts:454): false for mapped, ranged keys, member params, struct-constrained params; true for trait-only.

## 5. "shape" rename blast radius
`\bshape` (i) in `src/**/*.ts`: 1,211 lines (357 comment, 854 code); non-test 848 in 166 files. `src/stdlib/time/time.ista:237-326` uses `shape` as a local/parameter.

A. Anonymous-struct meaning (occ/test/files): `shapeType` (`types/type/index.ts:192`) 26/13/10; `Fitting.shapeOf` (`fit/index.ts:98`; users `fit/parts.ts:50`, `fit/conversion.ts:119`, `relate.ts:349`, `shape-expectations.ts:68`, `program-type-rules.ts:159`); `Layouts.nominalShapeOf` (`layout/index.ts:223`) 3/0/2; `Conversion` kind `'shape'` (`fit/conversion.ts:45,65,121`, `rules/computation/forms.ts:108`, `lifetimes/summaries/dispatch.ts:152`, `ranking/tie-breaking.ts:157`, `src/compiler/lowering/functions/fits/index.ts:106`, two class-diagram JSONs); `MatchKind 'shape'`/`matchShape` (`matching.ts:49`, `infer.ts:134`, `binding.ts:76`); `isShape` 15/2/7; `takesShape` 14/1/8; `constrainShape` 4/1/3; `shapeExpected`, `shapeTaking` (`inference/shape-expectations.ts`); `shapeFields` 6/0/3; `shapePlaceholder` 3/0/2; `ShapeKey` 7/0/2, `shapeKey` 4/0/2, `shapeKeyOf` 2/0/1; `PatternKind 'shape'` (`pattern-types.ts:260`, `selecting/members.ts:208`, editor `matched-type.ts:119`); editor `shapeWritten`, `sharesShape`, `shapeWriters`, `shapeLiteralWriter`, `Writers.shapes` (`navigation/rename.ts`); diagnostics `boundary.ts:59-62` `shapeFieldAnnotation`, `struct-keys.ts:11,50`, `type-text.ts:348`.
B. Struct-literal meaning: `LiteralShape` (`literal-fields/items.ts:35`) 14/0/4, literal kind `'shape'` (`literal-types.ts:44,103`, `structs.ts:118`), `declaredShape`, `shapeOf` (`structs/structs.ts:196`), `aliasedShape`, formatter `isStructShaped` 4/2/2.
C. Unrelated: exhaustiveness `shape-forms.ts`/`shapes.ts` (`anyShape` 51, `guardShape` 34, `nothingShape` 30, `LaidOutShape`, `WitnessShape`, …), `walk/taking/takes.ts` (`shapedTake` 30), `clashes.ts:104,280`, runtime `Shape`/`ValueView.shapeOf` (`src/foundation/language/values/index.ts`), `starts.ts`, parser `collections.ts:38-40`, `GroupShapes`, `LineRegionShape`, `CodeEntryShape`, test kits.
docs: `docs/reuse` 27 lines (`types-and-fitting.md` 19, `lowering-and-ir.md` 4, `syntax-and-trees.md` 2, `testing.md` 1 [C], `calls-and-resolution.md` 1); `docs/arch/architecture.md` 12 (several unrelated), `definition.md` 7 (:161-162 anonymous), `codegen.md` 4 and `runtime.md` 2 (unrelated), diagrams 2; `docs/spec` 38 (`05-declarations/02-structs.md` 10); `docs/guide.md` 8; `docs/work`, `docs/audit` excluded by `tsm.json` `rename.mentions-exclude`.

## 6. Normal forms and keys
- Identity = key equality (`identity.ts:26`; `type-keys.ts` 456). Anonymous struct `shapeKeyOf` (:307) `{name:key,…}` name order; `any` sorted `trait<args>` (:225-231); unions sorted. Trait identity `identityOf(trait)` (:258); persisted keys `qualifiedNameOf(trait)`.
- `sameConstraint` (identity.ts:29) `trait ===` + args; spelled `sameConstraintSpelled`.
- `StructConstraintModel` entries sorted at construction (`inFieldOrder`, struct-constraints.ts:79); no key string; compared by `compareStruct` (`types/parts/struct-constraint.ts:96`) in `spelling` (ordered; memo equality `sameStructConstraint` :72) and `meaning` (sets; `equalConstraintBounds` :57) modes; `structConstraintText` prints old `struct { … }`/`is` syntax.
- `meeting` keyed by syntax node, not normal form.
- Reusable for keying a converted trait: `shapeKeyOf`'s name-ordered fields, `any`'s sorted trait spelling, `unionKeyOf`, `inFieldOrder`, `compareStruct` meaning mode. Missing: a key for `EntryRule` `meets` and `others`; one object per key (`memo`) for `===`; a spelling for table keys/messages.

## 7. Quality flags
- Duplication: "stored else getter" in `fieldGetters` (meetings.ts:65), `instantiationsMet` (met-instantiations/index.ts:272-289), and again at lowering `readMetField` (required-fields.ts:54).
- Duplication: `resolveConstraints`/`resolveStructConstraints` (type-parameters/index.ts:353-376) vs `resolveConstraintSet` (struct-constraints.ts:43).
- Duplication: `infer` constraints resolved twice (bodies/index.ts:173 vs `#constraints` table).
- Duplication: `parameterConstraints` (known-constraints.ts:91) = `algebraSeams.constraintsOf` (program-type-rules.ts:244).
- Double standard: U reported vs silent; U,S,T vs U,T,S.
- Double standard: three per-kind dispatches for "what a type is known to meet".
- Double standard: `RequirementParts` vs `requiredTypes`' inline return type (required-members.ts:28/:42).
- Missing seam: bound presence from syntax in 9+ places; `Constraint.trait` a syntax node.
- Name clash: existing `within` field (type/index.ts:321,333).
- Over 400 lines (touched area): `types/type/index.ts` 524, `inference/infer.ts` 497, `type-matches.ts` 483, `conformance.ts` 476, `type-keys.ts` 456, `type-text.ts` 455, `bounds.ts` 442, `program-checker.ts` 436, `written/resolve-type.ts` 430, `inference/system/index.ts` 408, `relating/relate.ts` 408, `program-type-rules.ts` 406, lowering `functions/fits/index.ts` 421 (21 checker/lowering files over 400 overall).
- Exported but used only in-file (`tsm unused`): `ParameterBounds`, `RequirementParts`, `SearchGoals` (witness-outcomes.ts:126), `UndoLog` (bounding/notes.ts:19). No dead functions found.
- `converting<Shape>` generic name (trait-objects.ts:169): rename noise.
