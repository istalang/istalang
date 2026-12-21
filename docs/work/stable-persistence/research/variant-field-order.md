---
description: raw research (P1) — every consumer of an enum variant's field order or index, classified as layout or declaration order; read before changing variant field layout
owner: stable-persistence
status: active
applies_to: istalang
last_verified: 2026-12-21
last_updated: 2026-12-21
tags: [research, variants, layout]
---

Brief: find every place in src/ depending on the order or index of a variant's fields, classified
(a) layout/value index or (b) declaration/positional order, and how structs solve the same split.

I've collected evidence across the checker, lowering, definition, runtime, stdlib, codegen, packages and editor. All paths below are under `/Users/arash/Projects/istalang/.work/stable-persistence/src/`.

**Main finding:** today `variantsOf(type)` is just `declaredVariantsOf(declaration, substitutionOf(type))` (`compiler/checker/constructs/declarations/layout/index.ts:324-330`). Its fields come from `#variantsOf` → `writtenFieldGroups(declaration)` (`:347-352`), which is declaration order. So there is only one variant field order right now, and every consumer below uses it for both (a) and (b). The places that need both orders at once are the conversion points: marked ⚠ (needs splitting) and ✱ (needs the (a)/(b) translation).

## Is `VariantMember` the single source?

For the **layout (a)** it is. Every lowering read goes through `tables.declared.variantsOf` (`compiler/lowering/declared-types.ts:172-174`, which passes through `checker.variantsOf` and makes fields concrete), or through checker results built from `variantsOf`.

There are other sources, and they matter for **declaration order (b)**:
- **Constructor parameters come straight from syntax:** `parameters: owner.fields.map(fieldParameter)` (`compiler/syntax/declarations/field-defaults.ts:177`). Lowering builds a variant from those parameters in their own order (`emit-call.ts:134`, `built-entries.ts:40-43`). The file header says `Its parameters are the fields in order, so a layout's field i is its parameter i` (`field-defaults.ts:6-7`). That assumption breaks under the change ✱.
- **`writtenFieldGroups` / `writtenFieldGroupOf` are read directly** in `layout/index.ts:348,453`, `expansion/types.ts:237,243`, `types/properties/value-walk.ts:130` and `rules/boundary/json-forms.ts:171` (`fieldsCall` → the defaults/constructor entry). None of these feed a lowering field index.
- **The decoder reads the constructor's syntax parameters directly:** `instance.declaration.parameters.map(...)` (`compiler/lowering/synthesized/boundary/decoder.ts:222`).

## Checker

| path:line | quote | class |
|---|---|---|
| `compiler/checker/constructs/declarations/layout/index.ts:348` | `return writtenFieldGroups(declaration).map((row) => ({ name: row.name, fields: this.#typedFields(...)` | source of both; ⚠ needs a name-ordered `variantsOf` next to a declared one, like structs |
| `.../layout/index.ts:337-343` | `declaredVariantsOf(declaration, substitution = noSubstitution)` | (b) as declared |
| `.../layout/index.ts:451-455` | `return { row, index: row.fields.indexOf(field) };` | (b) the default's parameter index |
| `compiler/checker/surface/fields/named-variants.ts:65` | `variantNamedIn(...)?.variant.fields ?? []` (`variantFieldsOf`) | (a) once `variantsOf` is name-ordered |
| `named-variants.ts:78-81` | `const index = fields.findIndex((field) => field.name === label); ... { member, index }` (`variantFieldAt`) | callers use `member` only (by name) |
| `named-variants.ts:112-121` | `first.fields.flatMap((member, index) => { const at = [{ variant: first.name, index }]` (`fieldsSharedBy`) | (a) the field index for narrowed member access |
| `compiler/checker/surface/fields/checked-field.ts:87-88` | `read: { kind: 'variant', on: type, name, at: found.at }` | (a) |
| `compiler/checker/rules/flow/build/parts.ts:155-157` | `variantFieldsOf(...)[index] ... { kind: 'variantField', variant, name: field.name, index, type }` | (a) |
| `rules/flow/build/parts.ts:174` | `variantFieldStep(builder, type, { variant, index: 0 })` (`readPayload`) | (a) single field, so order doesn't matter |
| `rules/flow/build/expressions/member-values.ts:74` | `const step = variantFieldStep(builder, read.on, at);` | (a) |
| `rules/flow/build/variants.ts:35-40` | `madeVariant(... fields)` only ever called with `[]` or `[converted]` (`calls.ts:81`, `index.ts:92`, `propagation.ts:35`) | (a) 0 or 1 field, safe |
| `constructs/patterns/walk/kinds/named-variants.ts:58` | `fields: found.variant.fields,` | source for call patterns |
| `constructs/patterns/walk/kinds/variant-calls.ts:171` | `const slots = variant.fields.map((field) => slotOf(field, ...))` | (b) positional pattern slots ⚠ |
| `variant-calls.ts:187-189` | `variant.fields.map((field, index) => { const taken = fieldPart(part, { variant: variant.key, field, index }); ... binding[index]` | ⚠ mixed: `binding[index]` is (b); `index` in `fieldPart` is (a); row order must match exhaustiveness (a) |
| `variant-calls.ts:243` | `{ kind: 'variantField', variant, name: field.name, index, type: field.type }` | (a) field index operand for lowering |
| `variant-calls.ts:307-320` | `argumentsReach(variant.fields, call.given)` … `fieldPart(part, { ..., index: fieldReached.index })` | ⚠ `argumentsReach` is (b); the `fieldPart` index is (a) |
| `variant-calls.ts:167` | `walk.context.patterns.recordFields(node, variant.fields);` | read by the editor as (b) (see Editor) |
| `variant-calls.ts:362-367` | `slots.findIndex(...)` → `variant.fields[missing]?.name` | (b) diagnostic |
| `variant-calls.ts:119,183` | `variant.fields.map(() => anyShape)` | (a) arity / row order |
| `compiler/checker/surface/fields/struct-items.ts:71-98` | `argumentsReach(fields, written)` … `positional` / `byPosition` | (b) positional binding |
| `constructs/patterns/exhaustiveness/shapes.ts:296-299` | `variants?.find((variant) => variant.name === key)?.fields` | (a) shape argument index |
| `shapes.ts:78` | `constructors.variants.map(({ name, fields }) => ({ key: name, arguments: fields }))` | (a) |
| `shapes.ts:254-256` | `fields.flatMap((field, index) => parts[index] === '_' ? [] : [`${field.name}: ...`])` | (a) index; witness text is by name, but its listing order changes |
| `types/type/fields/field-projections.ts:37-40` | `variants: (reader.variantsOf(type) ?? []).map(({ name, fields }) => ({ name, fields: types(fields) }))` | (a) algebra/exhaustiveness |
| `types/algebra/emptiness/components.ts:174-177` | `each.variants[variant]?.fields[field]` | (a) |
| `types/fitting/conversion-parts.ts:157-166` | `variants.map(({ name, fields: own }, index) => ({ name, fields: fieldPairs(own, targets[index]?.fields) }))` | (a) pairs by index, asserts same name (`:180-184`) |
| `rules/computation/constructors.ts:79-109` | `for (const source of call.binding) { ... fields.push(argumentAt(source.index)) ... }` → `computed({ kind: 'variant', ..., fields })` | ✱ fields gathered in (b) parameter order, stored as the (a) constant form |
| `constructors.ts:94` | `walk.defaultAt(node, call, fields)` | (b) a default sees the earlier fields |
| `rules/computation/forms.ts:227-236` | `allFitted(form.fields, (field, index) => fittedPart(field, pairs[index], checker))` | (a) |
| `surface/declared/constants/constant-data.ts:27-31` | `fields: dataByName(namedValues(variant?.fields ?? [], form.fields), checker)` | (a) form → by name; the Map's key order becomes the `position` in `data-decoding.ts:113` (b) |
| `rules/boundary/json-forms.ts:315-318` | `variants = (this.#seams.checker.variantsOf(type) ?? []).map((variant) => ({ name, fields: variant.fields.map(...) }))` | (a) JSON form field index; also the order of encoded JSON keys |
| `rules/boundary/json-forms.ts:171` | `writtenFieldGroupOf(declaration, variant)?.defaults()` | reads syntax directly (constructor entry) |
| `rules/lifetimes/analysis/state/nodes.ts:267-268` | `step.kind === 'variantField') { return `#${... step.index}`` | (a) key, must stay consistent |
| `constructs/patterns/walk/outcomes/proofs.ts:96`, `rules/lends/place-paths.ts:59`, `wiring/body/facts/fact-substitution.ts:208` | step kept by `name` / type only | no dependency |
| `lookup/members.ts:92` | `fieldsSharedBy(checker, type, variants).map(({ member }) => member)` | (a) order of the members list only |
| `lookup/denotations/index.ts:301`, `resolution/calls/resolve/index.ts:356`, `named-variants.ts:127-138` | `variantFieldAt(...)?.member` / `constructorField(...)` | by name, no order dependency |
| `types/written/keys/declared-fields.ts:38` | `checker.declaredVariantsOf(owner).flatMap((variant) => variant.fields)` | (b) lookup by node, order unused |
| `constructs/declarations/declarations.ts:310-311` | `for (const variant of checker.declaredVariantsOf(node)) { checker.annotations.checkFields(variant.fields);` | (b) diagnostics order |
| `layout/index.ts` `#variants` table `equal` | `sameItems((first, second) => first.name === second.name && sameFields(first.fields, second.fields))` | order-sensitive equality on the stored declared list |

- **Narrowing** (`narrowing/*`, `pattern-proofs.ts`, `pattern-types.ts:209`): not found. Only variant names are used.
- **`constant-form.ts` `formStep` (`:132-151`)**: steps only into structs; not found for variants. `formSemantics` compares `partsOf` positionally, which stays consistent within one type.

## Lowering

| path:line | quote | class |
|---|---|---|
| `compiler/lowering/values/variant-values.ts:2-3` | `its fields in declaration order` (header) | doc to update |
| `variant-values.ts:82-88` | `code.emit({ kind: 'variant', span, dst, variant, fields: fields.map(...) })` | (a) the `variant` instruction field list |
| `variant-values.ts:110-122` | `buildConstructed(... { instance, fields } ...)` → `buildVariant(... fields ...)` | ✱ callers pass fields in (b) parameter order |
| `compiler/lowering/calls/emit-call.ts:134` | `return buildConstructed(context, { instance, fields: parameters.map(registerOf) }, span);` | ✱ (b) → (a) |
| `compiler/lowering/functions/built-entries.ts:40-43` | `lowerBuilt((context, fields) => buildConstructed(context, { instance, fields }, span))` | ✱ (b) → (a) |
| `variant-values.ts:146-151` | `variantsOf(type)?.[variant]?.fields[0]` … `{ variant, field: 0 }` (`payloadOf`) | (a) single field |
| `compiler/lowering/flow/places/parts.ts:169-180` | `code.variantField(value.register, { variant: ..., field: step.index }, ...)` | (a) uses the checker's step index |
| `compiler/lowering/functions/fits/parts.ts:185-194` | `variant.fields.map((field, position) => code.variantField(register, { variant: index, field: position }, ...))` → `buildVariant(...)` | (a) read and rebuild both in layout order |
| `compiler/lowering/functions/fits/layout-changes.ts:32` | `variantsOf: tables.declared.variantsOf,` | (a) via `conversion-parts` |
| `compiler/lowering/tables/type-table/layouts.ts:166-169` | `variants = (context.seams.declared.variantsOf(type) ?? []).map((variant) => ({ name: variant.name, fields: fieldsOf(context, variant.fields) }))` | (a) the Definition type entry's variant fields |
| `compiler/lowering/tables/constants.ts:77-79` | `variantValue(tables.types.index(form.type), variant, form.fields.map(part))` | (a) persisted constant value |
| `constants.ts:89,95` | `memberConstant(...)` / `variantValue(..., [part(form.value)])` | (a) single field |
| `compiler/lowering/synthesized/boundary/constant-places.ts:49-52` | `variant?.fields[position]` … `{ kind: 'variantField', name: field.name, position }` | ✱ (a) index written into `DataStep.position`, which means (b) |
| `synthesized/boundary/program-interface/constant-export.ts:196-198` | `// A variant's fields stand in declaration order in both its form and its value.` `const valueAt = (field: JsonField) => form.fields[fields.indexOf(field)];` | (a) form index = JSON form index; comment to update |
| `constant-export.ts:220` | `: { kind: 'variantField', name: field.name, position };` | ✱ (a) JSON-form position written as a (b) `DataStep.position` |
| `synthesized/boundary/encoder.ts:126-127` | `code.variantField(value, index, position, this.#laidOut(field.type))` | (a) codec |
| `synthesized/boundary/decoder.ts:231-238` | `const values = fields.map(({ name }) => ...); ... ? code.variant(type, variant, values)` | (a) JSON form order straight into the `variant` instruction (structs use `namedValues` here, `:239`) |
| `decoder.ts:222-229` | `instance.declaration.parameters.map((parameter) => ... args.get(name))` → `leavingOutIndex` call | (b) parameters by name, then the constructor (✱ path above) |
| `synthesized/index.ts:108-109,186-187` | `variant(type, name, fields)` → `buildVariant`; `variantField(value, variant, index, type)` | (a) |
| `values/members/holdings.ts:99,104` | `{ variant, field: 0 }` | (a) union/any holder, single field |
| `flow/operations.ts:164-166` | `variantAt(context, { type: enumType, variant, fields: registers }, span)` | (a) from `madeVariant` (0 or 1 field) |
| `synthesized/boundary/program-interface/json-schemas.ts:160` | `oneOf: form.variants.map((variant) =>` | JSON form order (schema property order only) |
| `lowering/flow/field-loops/comprehensions.ts` | struct only | not found for variants |

## Definition

| path:line | quote | class |
|---|---|---|
| `definition/tables/types.ts:126-129` | `variants: z.array(z.strictObject({ name: z.string(), fields: z.array(fields), ...` | (a) Definition entry, positional |
| `definition/tables/run-tables.ts:129-131` | `fields: variant.fields.map(runFieldOf)` | (a) keeps order |
| `definition/instructions/data.ts:147-151` | `variantField ... variant: variantIndex, field: fieldIndex` | (a) field index operand |
| `definition/instructions/places.ts:37` | `kind: z.literal('variant'), variant: variantIndex, field: fieldIndex` | (a) |
| `definition/validation/parts/index.ts:60-61`, `parts/built.ts:213-215` | `partOf(i.src, { kind: 'variant', variant: i.variant, field: i.field })`; `source.variants[at]` | (a) checked against the entry |
| `definition/values/on-disk.ts:64-72` | `An enum value: its variant's index in the type, and that variant's fields.` `fields: z.array(value)` | (a) persisted. The struct comment at `:55` (`fields follow the declaration order`) is already stale |
| `definition/values/declared-values.ts:82-83` | `declaredVariant(types, value).fields ... value.fields[fields.findIndex((each) => each.name === name)]` | (a) reads by name through the entry, so it adapts automatically |
| `definition/values/values.ts:153` | `variantValue(composite.type, composite.variant, [...children])` | (a) keeps order |
| `definition/values/json-values.ts:74,238,303` | `({ fields: [field] })`, `[value]`, `json.fields[0]` | (a) single field (Json), safe |
| `foundation/language/values/constant-data.ts:31-38` | `a variant's, by name and at its position as declared, so a call giving it by position is found too` `{ kind: 'variantField'; name; position }` | (b) by contract |
| `compiler/syntax/expressions/literals/written-parts.ts:88-102` | `argumentIn(...)` … `return positional[position];` | (b) consumer of `position` |
| `packages/schema/data-decoding.ts:108-113` | `const names = [...fields.keys()]; ... { kind: 'variantField', name, position: names.indexOf(name) }` | ✱ key order comes from `constant-data.ts` (`variantsOf` order) but is used as (b) |
| `packages/schema/schema-text.ts:89`, `codec/source.ts:56`, `codec/lock.ts:142` | named `name: value` written forms | not order-dependent |

## Runtime, stdlib, codegen

- `runtime/run/compiled/value-builders.ts:41-42,122-140`: `variantValue(type, variant, fields, ...)` and `intoUnion`. This is (a) pass-through, plus a single-field union placement.
- `runtime/host/instances/snapshot/write.ts`, `count-audit.ts`, `node-counts.ts`: not found. Values are persisted positionally as given, so this is (a) by inheritance.
- **stdlib:** not found. No native builds a variant, and none uses `variantValue(`, `fieldIndex` or `.fields[` on variants. Reads go by name: `declaredVariant` / `fieldValueOf` (`stdlib/ranges.ts:31-37`, `stdlib/values/arguments.ts:79-89`, `declared-values.ts:107-110`). The header of `stdlib/values/results.ts` says natives never build enums.
- **codegen:** `codegen/instructions/index.ts:94-102` `variantOf(builtType(scope, i), ..., i.fields.map(scope.nameOf), ...)` and `:190` `variantField: ... .fields[${i.field}]`. Both are (a) pass-through.
- **Test-kits:** `definition/values/values.test-kit.ts:47-49` builds random variant values with no layout meaning. `compiler/checker/types/algebra/naive.test-kit.ts:293` uses `each.variants[at]?.fields[field]`, which is (a) via `nominalParts`.

## Editor (in `src/`, outside your list)

- `editor/language-service/completion/presentation/accepted-text.ts:124`: `variant.fields.map(({ type, declared }) => ({ type, ... }))` used as the constructor's parameters. This is (b) and would break if `VariantMember.fields` becomes name-ordered.
- `editor/.../completion/places/patterns/pattern.ts:90-93,139,239`: `fieldsOfVariant` comes from `accessibleMembersOf(...).variants` (`checker.variantsOf`), and `argumentsReach(fields, call.arguments)` treats it as (b).
- `editor/.../completion/places/patterns/matched-type.ts:72`: `patternFieldsOf(pattern)` (recorded at `variant-calls.ts:167`) is read as the pattern's fields. That is (b) for call patterns.
- `editor/.../completion/presentation/present.ts:163` uses variant index only. `editor/.../outline/symbols.ts:94` uses syntax fields (b, display). Neither is affected.

## How structs handle the same split

- **Two lists:** `declaredFieldsOf` (declaration order, `layout/index.ts:333-335`) and `fieldsOf` (name order through `namedFieldsOf`, memoised in `#laidOut`, `layout/index.ts:150-166`). `namedFieldsOf` / `positioned` (`layout/named-fields.ts:28-56`) keep each field's `declared` index so the typed list can be re-indexed.
- **Helpers:** `inFieldOrder`, `laidOut(fields, named)` and `namedValues(fields, values)` in `types/type/fields/field-order.ts:17-50`.
- **Building from parameters:** `structEntry` maps parameters to names, then calls `structValue` (`lowering/functions/built-entries.ts:68-84`). `construct` runs `laidOut(fieldsOf(type), named)` (`lowering/values/struct-values.ts:53`). The variant equivalent is `buildConstructed`, which has no name mapping.
- **Constant forms:** `structForm` collects a `Map` and then `laidOut(fields, forms)` (`rules/computation/constructors.ts:130-145`). `constant-form.ts:143-149`, `constant-data.ts:24`, `constant-export.ts:193`, `rules/annotations/index.ts:198` and `decoder.ts:239` (`code.struct(type, namedValues(fields, values))`) all go through `namedValues`/`laidOut`.
- **Other `inFieldOrder` users:** `anonymous-structs.ts:30`, `named-items.ts:50`, `wiring/body/facts/instantiation.ts:102`, `conditions/condition/index.ts:203`, `lowering/flow/field-loops/comprehensions.ts:127,160`.
- **Field index:** comes from `fieldNamed(...).index` (`structFieldOf`, `checked-field.ts:64-75`), not from declaration order.

To mirror this for variants:
1. Add a declared-vs-laid-out pair for variants: keep `declaredVariantsOf` in declaration order, and make `variantsOf` name-ordered with a `#laidOut`-style memo.
2. Map by name at the ✱ points: `buildConstructed` and its two callers, `constructors.ts:79-109`, and `decoder.ts:237-238`.
3. Give positional consumers the declared list: `variant-calls.ts` slots and `argumentsReach`, `accepted-text.ts:124`, and the editor's `fieldsOfVariant`.
4. Translate layout index to declared position wherever a `DataStep.position` is produced: `constant-places.ts:52`, `constant-export.ts:220`, `data-decoding.ts:113`.