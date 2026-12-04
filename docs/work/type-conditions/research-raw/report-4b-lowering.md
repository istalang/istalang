---
description: phase 4b scout report, lowering, Definition and codegen: any layout, trait keys, result conversion — read before implementing converted traits or changing trait identity
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-04
last_updated: 2026-12-04
tags: [type-conditions, research, traits]
---

## Brief

Why: I'm implementing "converted traits" in the Istalang compiler (repo /Users/arash/Projects/istalang/.claude/worktrees/tc-phase4, TypeScript). A trait bound will gain a variant with no declaration: a trait converted from a struct type or shape, whose only requirements are getters (`.x` read), keyed by the shape's key, e.g. `any(Point)` holding a `Point3` and reading `.x`. Its witnesses are either a stored field read or a getter call (`Witness = call | field`, already exists). I need to know what lowering, the Definition and codegen assume about a trait, so the new variant flows through. Return evidence (paths with line numbers, short quotes, signatures), not conclusions; say "not found" explicitly.

Map, under src/compiler/lowering, src/definition, src/codegen, src/runtime and docs/arch/definition.md:
1. How an `any(…)` value (trait object) is laid out and lowered: where a value is boxed into an `any` type (search `fitted`, `anyField`, `MetField`, `readMetField`, trait object, vtable/witness table), and how a call or a field read through `any` dispatches.
2. Every place lowering or the Definition reads a trait's identity or declaration from a constraint/TraitBound: trait names, module-qualified keys, the persisted key of a trait in the Definition (formats/, codec), a witness table's key. Quote the key-building code.
3. How an instance key / function instance key includes constraints' witnesses (instances.ts, NestedInstance, stencils) and how a trait appears there.
4. Whether anything persisted (Definition JSON, snapshots) names a trait, and how (spelling), and which tests round-trip a Definition holding an `any` type (find the test files).
5. Per-instantiation conversion of a witness result when representations differ (§8.3 "converts what they give into what the call gives"): where lowering converts a witness's result to the requirement's result type (search `fitted`, conversions of results in emit-call or instances).
6. Existing runtime/golden tests that call through `any(Trait)` with a field/getter read (`.x` through any) — paths, so I can add a test alongside.
While tracing, also flag duplication, mirrored data, or two ways of doing one thing you pass.

## Report (at 705718063)

Findings below, all from the `tc-phase4` worktree (HEAD 705718063). Paths are relative to `/Users/arash/Projects/istalang/.claude/worktrees/tc-phase4/`.

**Starting fact:** `TraitBound.trait` is still `TraitDeclaration` (`src/compiler/checker/types/type/index.ts:98-101`). Every site listed under 2 and 3 reads that declaration directly.

## 1. How an `any` value is laid out and lowered

**Layout.** There is no vtable. An `any` type is an enum with one variant per type converted into it. Each variant has one field, `unionLayout.valueField`.
- `src/compiler/lowering/tables/type-table/any-entries.ts:16-41`: `AnyEntry {kind:'any', name, disposable, members[]}`, built by `anyEnum` (`kind:'enum', arguments:[], heap:true`).
- `src/compiler/lowering/tables/type-table/index.ts:215-253` has three methods:
  - `anyIndex` names the entry `tableKey(checker, type)`.
  - `anyVariant` names a variant by `tableKey(checker, held)`, sorted.
  - `anyMembers` lists the members.
- The type reference is set at `index.ts:171`: `any: (_, type) => ({ kind: 'named', type: this.anyIndex(type) })`.

**Boxing a value into `any`.**
- `fittedValue` → `appliedFit` → `convertedValue`, case `'any'`, at `src/compiler/lowering/functions/fits/index.ts:51-102`.
- That calls `convertedIntoAny` (`src/compiler/lowering/values/into-any.ts:15-29`): from another `any` it uses `anyConverted`, from a union it goes member by member, otherwise `heldInAny`.
- Holding rules are in `src/compiler/lowering/values/members/holdings.ts:47-82`: `holdingOf`, plus `heldVariants` (which asks `checker.traitObjects.canHold`) and `heldAt`.
- The context hook is `fitted` at `src/compiler/lowering/context.ts:62` and `src/compiler/lowering/functions/index.ts:307`.

**Field read through `any`.**
- `src/compiler/lowering/flow/places/parts.ts:58-73`, case `'required'`:
  - If the value is not `any`: `traitObjects.fieldMeeting(value.type, part.required)` then `readMetField`.
  - Otherwise: `tables.index({kind:'anyField', on, through: traitAsAny(constraint, value.type), getter, result})`.
- `anyFieldEntry` (`src/compiler/lowering/synthesized/trait-objects.ts:163-190`) switches over the variants. For each one it calls `checker.traitObjects.memberFieldMeeting(through, type, getter)` and then `readMetField`.
- `readMetField` / `readRequiredField` (`src/compiler/lowering/values/required-fields.ts:36-77`):
  - `witness().kind === 'call'` → `closeCall` + `emitFunctionCall`.
  - Otherwise `structFieldOf(checker, type, met.field)` → `structField` at its position.

**Call through `any`.**
- `closedCall` (`src/compiler/lowering/calls/closed-calls.ts:156-176`) builds the `Dispatch` with `through = traitAsAny(constraint, on)`.
- `src/compiler/lowering/calls/emit-call.ts:96-97` emits `tables.index({kind:'dispatch', ...})`; `src/compiler/lowering/tables/tables.ts:250` does the same.
- `dispatchEntry` (`trait-objects.ts:63-119`) gets each member's call with `witnessCallAt(checker.traitObjects.memberWitnesses(through, type), member)`.

**Checker side these use.** The `TraitObjects` interface is at `src/compiler/checker/check.ts:266-320`. The implementation is `src/compiler/checker/resolution/conformance/trait-objects.ts:50-97`. `memberFieldMeeting` (lines 60-73) does `soleConstraint(through)`, `positionOf(checker.traitRecordOf(trait), 'getter', getter.name)`, and uses `trait.name.text` in its unreachable message.

## 2. Where a trait's identity or declaration is read

**Table key (the one that gets persisted).** `src/compiler/lowering/tables/keys/names.ts:92-103`:
```ts
trait: (trait) => qualifiedNameOf(checker, trait),
parameter: (type) =>
  type.declaration.kind === 'TraitDeclaration'
    ? `'${qualifiedNameOf(checker, type.declaration)}`
```
The `parameter` arm is how a trait's `Self` is spelled. `namesOnlyStd` (`names.ts:122-125`) sets `onlyStd = false` on any trait. `qualifiedNameOf` / `nameOf` (`names.ts:57-78`) uses `checker.moduleOf(declaration)` and `declaration.name.text`.

**Shape of the key.** `src/compiler/checker/types/identity/type-keys.ts:228-234`:
```ts
`${spelling.trait(trait)}<${typeArguments.map(key).join(',')}>` ... `any{${constraints.sort().join('&')}}`
```
- The checker's numbered spelling is `trait: (trait) => String(identityOf(trait))` at `type-keys.ts:260`.
- `IdentitySpelling.trait: (trait: TraitDeclaration) => string` is at `type-keys.ts:130`.

**Extern key.** `src/compiler/lowering/tables/keys/extern-keys.ts:171-178`: `name: qualifiedNameOf(checker, trait)`. It is rendered by `keyTypeText` as `` `any ${...sort().join(' & ')}` `` at `src/definition/keys/extern-key.ts:43-44` and `115-116`.

**Entry identities** (`src/compiler/lowering/entry-kinds.ts:79-105`). These spell `keys.type(through)`, which is the table key of `any{Trait<…>}`:
- dispatch: `` `${keys.type(on)}:${keys.type(through)}.${member}` `` plus type arguments
- anyConversion: `` `${keys.type(from)}->${keys.type(to)}` ``
- anyField: `` `${keys.type(on)}:${keys.type(through)}.${getter.name}` ``

**Entry names and header modules** (`src/compiler/lowering/synthesized/trait-objects.ts`):
- line 116: `` `${tableKey(on)}.${required.name.text}` ``, module `moduleOf(required)`
- lines 136 and 156: `first.trait.name` span, `checker.moduleOf(first.trait)`
- lines 168-170 and 188-189: `soleConstraint(through).trait`, span `getter.declaration.name`, `checker.moduleOf(trait)`
- `headerAt` (`src/compiler/lowering/tables/tables.ts:229-232`) resolves that span inside that module's tree.

**Checker helpers lowering calls** (`src/compiler/checker/types/parts/substitution.ts`):
- `traitAsAny` (lines 199-205): `parameterType(constraint.trait)`
- `constraintOn` (line 191): `new Map([[constraint.trait, type]])`
- `soleConstraint` is at `src/compiler/checker/types/type/index.ts:115-120`.

**Not found** in `src/definition`, `src/codegen`, `src/runtime`: no trait identity is stored. A grep for "trait" in codegen and runtime finds nothing; in definition it finds only `extern-key.ts`.

## 3. Instance keys, witnesses and stencils

- `instanceKey` (`src/compiler/lowering/tables/instances/instance-keys.ts:70-73`) is `` `${keys.declaration(decl)}<${typeArgs.map(keys.type)}>` ``. **Witnesses are not part of it.** `instances/index.ts:13-15` explains: "Witnesses are coherent (§8.2) … so the types decide them".
- `nestedKey` / `ownerKey` (`instance-keys.ts:17-46`) are the instance key plus the node position. No witnesses.
- `stencils.ts:11`: "Witnesses are left as they are: an opaque parameter is constrained by nothing."
- `entry-keys.ts:44-58`: `EntryKeys.type = tableKey`. A trait can only appear here inside an `any` type argument's table key.
- Witnesses are carried, not keyed, on `FunctionInstance.witnesses`. They are closed in `src/compiler/checker/surface/calls/witness-closing.ts:102-176` (`closedFunctionCall`, `closedInside`, `givenWitness`). `givenWitness` (around lines 205-225) finds the position with `sameConstraint(each, constraint)` in `knownBoundsOf(...).traits`.
- `Witness = call | field` is at `src/compiler/checker/surface/calls/resolved-call.ts:94-96`. `Witnesses = ReadonlyMap<TypeBinder, Witness[][]>` is at line 104.

## 4. What persisted data names a trait

- **Type entry `name`** (`src/definition/tables/types.ts:80-81`, "any other's table key"). The docs example is `any{/pkg/main.Named<>}` (`docs/arch/definition.md:136`; the `any` row is line 169). Variant names are member table keys, e.g. `#/pkg/main.Email<>`.
- **Function keys.** Each key is stored as `functionKeyOf(spelled)` = SHA-256[0:8] (`src/definition/keys/function-keys.ts:18-20`, `definition.md:128`). The spelled text includes `keys.type(through)` for dispatch, anyField and anyConversion.
- **Function header** `name`, `module`, `span` (`src/definition/tables/functions.ts:34-36`). Entry names spell the trait through table keys, and for anyConversion/anyField the module and span are the trait declaration's.
- **Extern keys** spell `any /mod.Trait`. `test/golden/extern-keys.txt` contains no `any` entry (grep count 0).
- **Snapshots** (`src/runtime/host/instances/snapshot/*.ts`): no type or trait names found.
- **Plan item:** `docs/work/type-conditions/contract.md:205` says "A converted trait's `key`: `shape:` + the shape's key; phase 4 owns its persisted spelling". The phase 4b list in `docs/work/type-conditions/phases.md` (lines 160-180) includes "The converted trait's persisted key" and the acceptance "A Definition holding `any(Point)` round-trips".

**Tests that round-trip a Definition holding `any`:**
- `src/compiler/lowering/synthesized/trait-objects.test.ts`. Its `compiledEncoded` (`src/compiler/compile.test-kit.ts:139-143`) runs `requireValid` + `encodeDefinition`. The file asserts `variantsOf(definition, 'any{/pkg/main.Named<>}')` at lines 55 and 70 and `switchTargets(…'any{/pkg/main.Named<>}.name')` at line 59. Its re-run-from-snapshot tests are at lines 76 and 203.
- `src/definition/definition.test.ts:42-56` checks read-back equality, but on a program with no `any`. No dedicated `any` round-trip test was found.

## 5. Converting a witness's result to the requirement's result

- **Variance only.** `readMetField` (`src/compiler/lowering/values/required-fields.ts:42-50`) reads at `types?.met ?? read.result`, then `fittedIn(..., types.met → read.result)`. `types` comes from `converting(...)` (`src/compiler/checker/resolution/conformance/trait-objects.ts:69-71`, 174-180). It is `undefined` when `sameConstraint(called, met)`.
- For calls, `dispatchEntry` uses `fittedArguments` / `fittedResult` (`trait-objects.ts:100-113`), defined at `src/compiler/lowering/functions/fits/index.ts:360-392` via `resultConversion`.
- **Not found: any conversion of a witness's own result type into the requirement's.**
  - The getter call's result register is typed `reference(result)`, i.e. the requirement's type, not the getter's declared result (`required-fields.ts:65-66`).
  - The stored field is read typed `stored.member.type` and returned as is (`required-fields.ts:75-76`).
  - This holds today only because the checker requires exact equality:
    - `src/compiler/checker/resolution/conformance/witnesses/meetings.ts:127`: `sameNormalForm(held.member.type, result) ? { kind: 'field' … } : lacking()`
    - `src/compiler/checker/resolution/conformance/conformance.ts:460-463`: `!sameNormalForm(result, required)` → `wrongResult`
  - Phase 4 (`docs/work/type-conditions/phases.md`) says "Every requirement's result is met by inclusion, converted per instantiation where the representation differs (§8.3)". No code for this exists yet.

## 6. Existing tests reading `.x` through `any`

- `test/corpus/trait-objects/fields.ista`: `trait Sized { size: Int }`, `Array<any(Sized)>`, `.size`, stored fields.
- `test/corpus/trait-objects/generic-fields.ista`: generic plus `any` field read.
- Also in that directory: `invalid-fields.ista`, `required-function-fields.ista`. The runner is `test/corpus/programs.ts`.
- `src/compiler/checker/resolution/conformance/field-getters.test.ts:39-95`: `anySize(x: any(HasSize))` over a stored field, a getter, and a shared struct's getter; `wide(s: any(Source<Int?>))` with variance at line 63; `readAny` with mixed stored and getter at line 75.
- `src/compiler/lowering/synthesized/trait-objects.test.ts:121-132`: "reads the field the constraint requires" (`v.label` through `any(Base & Sub<T>)`).
- `test/unions/meets.test.ts:69`: field of two instantiations through `any(...) & any(...)`.

## Duplication and mirrored data noticed along the way

1. **Three spellings of a trait's identity.** `names.ts:95` (`qualifiedIdentities.trait`), `names.ts:97-98` (the `Self` parameter, which requires `TraitDeclaration`), and `extern-keys.ts:173-176`, which calls `qualifiedNameOf` itself instead of going through `IdentitySpelling`.
2. **Two `any` key walks in `type-keys.ts`.** `structureKeys.any` (line 228) sorts; `spelledKindKeys.any` (line 384) uses `identityOf(trait)` directly and does not sort.
3. **A requirement is identified two ways.** `Dispatch.member` is a position (`closed-calls.ts:140`), while `anyField` uses `getter.name` (`entry-kinds.ts:119-121`). `memberFieldMeeting` then turns the name back into a position with `positionOf(..., 'getter', name)`.
4. **`anyField` identity leaves out `result`.** `result` is a field of the entry (`entries.ts:71`), but the identity at `entry-kinds.ts:120` does not spell it, so two reads with different `result` would share one entry.
5. **Two entry points for one field read.** `fieldMeeting` is a wrapper: `memberFieldMeeting(traitAsAny(constraint, type), ...)` (`trait-objects.ts:88-89`).
6. **`traitAsAny` is rebuilt at four sites:** `closed-calls.ts:174`, `parts.ts:68`, `known-requirements.ts:54,88`, `conformance.ts:306`.
7. **Lowering takes a span from `GetterRequirement.declaration`** (`trait-objects.ts:170`). The type's own doc says that field is "for tools and spans, never for rules" (`trait-record.ts:34-43`). It is a `FieldDeclaration`, which a converted trait's getter has only if the shape's field node is used.
8. **Header modules come from different declarations.** anyConversion and anyField use `moduleOf(trait)`; dispatch uses `moduleOf(required)` (`trait-objects.ts:117, 156, 189`).
