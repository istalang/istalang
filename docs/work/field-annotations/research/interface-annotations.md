---
description: how the program interface is assembled, where field/struct/variant annotations live, options to carry them into the interface, readers, spec to change, quality issues — read before planning field annotations in ista build --interface
status: active
last_updated: 2026-12-21
tags: [research, interface, annotations]
---

I couldn't write the findings file: this session is read-only, so `/Users/arash/Projects/istalang/.work/orm-foundations/docs/work/orm-foundations/research/field-annotations.md` does not exist. The full findings are below; the front-matter you asked for and this text can be pasted into it as they are. Front-matter `description:` "How the program interface is assembled, where field, struct and variant annotations live in the checker and lowering, the options for carrying them into the interface, who reads it, the spec text to change, and quality issues; read before planning field annotations in `ista build --interface`."

**Short answer:** a field's annotations can't be reached from the derived form today. `JsonField` keeps only the name, type and key, not the field itself. User annotations are allowed on fields (variant fields included) and on struct declarations, but not on enums or enum variants. Nothing in examples/hosted-app reads the interface yet. My recommendation is a separate `annotations` map at the top of the interface, keyed by declaration, rather than an `x-` keyword inside the schemas.

## 1. How the interface is assembled
All paths below are under `/Users/arash/Projects/istalang/.work/orm-foundations/src/`.

- **The format** (`definition/formats/interface.ts`): `defineFormat('istalang-interface', 1, programInterface)` at line 148. The body is `{program, packages, types: {read, write}, starts, externs, constants}`, every object `z.strictObject`.
  - `annotation = typed.extend({ value: jsonValue })`, so each annotation is `{type: KeyType, schema, value}`.
  - Externs and constants each have `annotations: z.array(annotation)`. Types have no annotations anywhere.
- **Versioning** (`definition/formats/format.ts`): a reader knows exactly one version and refuses the rest ("v0.1 has no released instances"). The version has stayed at 1 through earlier breaking changes (commits c8d81467b "drop each start's calls", 9b2387db4 "held types"). So changing the shape without bumping the version has precedent.
- **Writing** (`definition/formats/codec.ts`): keys are sorted canonically and integers are exact (lossless-json).
- **Describing, `description.ts`:**
  - `exportedConstants` runs before the starts are listed. It walks each `--const` with `checker.annotations.of(module, declaration, constantPlace(declaration))` (line 160). Functions in a constant's annotations become starts.
  - `describedInterface` runs after lowering. It builds `JsonSchemas` for `read` and for `write` (lines 195–198), describes the starts, and describes each held host extern through `hostExternOf`, using `annotations.of(module, item, place)` (line 288).
  - The start-key requirement: a function inside an extern's annotations must already be a listed start. Otherwise the problem is "a function in this extern's annotations is no start of this build" (lines 216–229).
  - `types` is read last (line 237): "every schema above has written its named types".
- **Walking annotations to JSON:**
  - `annotationsOf` (lines 329–346) maps each `CheckedAnnotation {node, type, form}` through `exportedValue(lowering, {form, type, own: undefined})` (constant-export.ts). The result is `ExportedJson` with holes ("leaves") that codecs fill at build time.
  - `describedBy(typed)` turns a walked value into a `DescribedValue {type: keyType, schema: schemas.write.schemaOf(type), json}`. Annotations are always described in the write direction.
  - `exportedJsonsOf` (lines 267–275) lists every exported JSON, so the leaves can be collected (lower.ts:282).
- **The leaves' program** (`lower.ts` lines 281–294): it is built only when `anchor !== undefined && leaves.length > 0`.
  - `anchor` is "the first constant exported, else the first held extern annotated" (description.ts:232).
  - Its type is `ConstantDeclaration | HostExternDeclaration` (`tables/entries.ts:109`).
- **Assembling** (`assemble.ts`): fills the holes in order (`byLeaf` map, `filled`). `filledValue` maps a `DescribedValue` to `{type, schema, value}`.

## 2. Where field annotations live in the checker
- **The model** (`compiler/checker/surface/declared/checked-annotation.ts`):
  - `CheckedAnnotation {node, type: NominalType, form: ConstantForm}`.
  - `AnnotationQueries.ofField(field: FieldMember)`: "The annotations on a struct's or variant's field, checked where it is declared".
  - The implementation is `rules/annotations/index.ts:145`. It goes through `field.declared.node` and returns nothing for anonymous structs and getter requirements.
- **Allowed places** (`rules/annotations/placements.ts`, entry `any`): user annotations may stand only on a `field`, `function`, `struct` or `constant`.
  - **Enum declarations are not allowed.** The `enum` place is accepted only for `@MustUse`.
  - **Enum variants are not allowed.** `constructs/declarations/declarations.ts:291` calls `annotatedNowhere('an enum variant')`.
  - Variant *fields* are allowed (place `field`).
  - So enum-variant annotations would need a language change: spec §5.5, placements.ts and declarations.ts.
- **Generics** (`rules/annotations/index.ts` header): "A field's and a function's annotations … name none of their declaration's type parameters; a struct declaration's … may (`@Holds<T>`)". So a field's annotations have one value per declaration whatever the instance. A struct declaration's annotation may name `T`.
- **The derived form loses the field:**
  - `JsonField = {name, type, key} & ({kind:'key', missing, codec} | {kind:'skipped', missing})` in `surface/declared/json-form.ts:42`.
  - `JsonForms.#field(field: FieldMember)` in `rules/boundary/json-forms.ts:330` reads annotations (`jsonNameOf` and `fieldHas` go through `ofField`) but keeps only `name`, `type` and `key`.
  - `JsonVariant = {name, fields}`. `VariantMember` (`checked-layout.ts:20`) is `{name, fields}` with no node.
  - So **no**: in `json-schemas.ts` `#object(fields: JsonField[], …)`, the field's annotations can't be reached.
- **Ways to reach them:**
  - (a) Add `member: FieldMember` (or `annotations`) to `JsonField` in `#field`. This is cheap because `ofField` is already computed there.
  - (b) Re-derive with `tables.declared.fieldsOf(form.type)` or `variantsOf`, matched by `name`, then `checker.annotations.ofField`. This is the same pattern as `lowering/tables/type-table/layouts.ts:236` (`context.checker.annotations.ofField(field)`). Note that `JsonSchemas` holds only `LoweringChecker`, which omits `fieldsOf` and `variantsOf` (`lowering/declared-types.ts` RawReader), so it would need a `DeclaredTypes` seam.
- **Struct declarations:** reachable as `form.type.entity.declaration` → `checker.annotations.of(checker.moduleOf(d), d, declarationPlace(d))`. `checkStruct` checks them at declarations.ts:186.
- **Related:** field annotations already reach the run tables for each field (layouts.ts `fieldsOf` → `annotationValues`), but not the interface.

## 3. How to represent them
- **Option A, an `x-annotations` keyword on each property:**
  - Validators: JSON Schema 2020-12 treats unknown keywords as annotations. zod 4.6.7's `fromJSONSchema`, which the test kit's `validator` uses, ignores them. Its `containsRef` comment says "`$ref` under `default` or an `x-` annotation is instance data".
  - Ajv in its default strict mode refuses unknown keywords unless `addKeyword` is called or `strictSchema: false` is set. I'm recalling this, not checking it.
  - `json-schema-arbitrary.test-kit.ts` `admitted` throws "No values for the schema" on a schema that has keys but no `type`, `$ref`, `const`, `enum` or `anyOf`/`oneOf`. A `{}` property (a `Json` field) plus `x-annotations` would break it.
  - Downsides:
    - Annotations would be written twice, in `types.read` and `types.write`.
    - Read schemas would carry the annotation's write-direction `$ref`s, which point into `types.write`.
    - They would repeat for each generic instance (`Box<Int>`, `Box<String>`).
    - Skipped (`@JsonSkip`) fields have no property to hang them on.
    - It mixes data with validation.
- **Option B, a separate map, which I recommend:**
  - Shape: `annotations: { [declarationName]: { declaration: Annotation[], fields: { [jsonKey]: Annotation[] }, variants?: { [variant]: { fields: … } } } }`, keyed by declaration (`KeyType.name` without arguments, e.g. `/pkg/main.User`). That fits "one value across instances".
  - Each `Annotation` stays `{type, schema, value}`.
  - Key fields by their JSON key, so they line up with `properties`. Optionally include the source name, or skipped fields too, since an ORM may want them.
- **How type keys work:**
  - `types` keys are `keyTypeText(keyType)`, arguments included (`/pkg/main.Box<Int>`), via `JsonSchemas.#derived`.
  - `$ref` is `#/$defs/<pointerToken(name)>`.
  - `schemaOf` also writes every argument's type (lines 86–89), so `Table<User>` puts `User` in `types`.
- **Which types to cover:** the types to annotate are those `JsonSchemas` writes. Either collect them as a side effect in `#derived` or `#object` (each named record or enum seen), or walk `types` afterwards. Read it last, as `types` is.

## 4. The annotation types themselves
- **Yes, they are described in `types`.** `describedBy` calls `schemas.write.schemaOf(annotationType)`, so a named annotation struct goes into `types.write`. In the tests, `Title` appears as `{ $ref: '#/$defs/~1pkg~1main.Title' }` with type `{kind:'named', name:'/pkg/main.Title', arguments:[]}` (`cli/program-interface.test.ts:87–89, 122`).
- Each annotation is `{type: KeyType, schema, value: JsonValue}`.
- **Generic annotations work:** `@References<User>` gets type `{kind:'named', name:'…References', arguments:[User]}`, and `User`'s schema lands in `types.write`.
- **But inside a generic struct:** a field's annotation can't name the struct's own `T`, so `@References<T>` there is refused.

## 5. Tests and consumers
- **Tests:**
  - `src/cli/program-interface.test.ts` covers externs' and constants' annotations.
  - `program-interface-schemas.test.ts` property-tests schemas against the codecs, using the kit's `admitted` and `validator`.
  - `program-interface-constants.test.ts`, line 133, covers a problem in an annotation's part.
  - `program-interface.test-kit.ts` (`built`) runs `ista build --interface`.
  - `commands/build.slow.test.ts`.
  - Field annotations are not tested anywhere (none exist).
- **Consumers:**
  - Nothing in examples/hosted-app reads the interface. Searching host/ and platform/ for interfaceFormat, ProgramInterface, `--interface`, `$defs` and `types.write` found nothing.
  - `host/build/build.ts` holds only `LiveProgram`.
  - Tables are bound by hand-written keys (`platform/installation/installation.ts:66–69`, e.g. `'/pkg/balances/balances.balances': () => ({ key: 'balances' })`).
  - `ista/contract/tables.ista` has `struct Table<R> { key: String }` and `type RowId = String`.
  - The wishlist mentions `bridge/program/node.ts buildApp`, which I didn't find under examples/hosted-app.
  - So the host-side migrator would be the first reader.
  - Other in-repo readers: `src/cli/program-interface.ts`, `src/cli/commands/build.ts`, `src/compiler/compile.ts`.

## 6. Spec and docs to change
- **§17.3**, `docs/spec/17-programs-and-the-host/03-host-interface.md` line 32, the "`--interface <file>` also writes…" paragraph. It lists externs' "annotations" and the "schema of every named type", but nothing about fields or struct declarations.
- **§5.5**, `docs/spec/05-declarations/05-annotations.md`:
  - Line 33 ("Any other struct may annotate fields… for tools to read… A host reads a constant's… off its program (§17.3)") should add fields and struct declarations.
  - Line 50 ("Read by the toolchain… There is no user-facing reflection in v0.1") needs a line saying the interface carries them.
  - Variant annotations would need line 33 changed too.
- **Also:** `docs/arch/boundary.md` §"Program interface" (lines 226–242), and the docblocks of `interface.ts` and `description.ts`.

## Quality issues and hazards
- **Leaves can go unwritten.** The leaves' program needs an `anchor`, which is only an exported constant or an annotated held extern. An interface whose only annotations are on fields (`extern users: Table<User>` with nothing on `users`) gets `anchor === undefined`. The leaves are then skipped, and `assemble.ts` `filled` hits `unreachable`. The anchor rule and its type (`entries.ts:109`) need widening, e.g. to any held extern or start.
- **One more list to keep in sync.** `exportedJsonsOf` must list every new JSON source, in step with `assemble.ts`, which fills by `Map<ConstantLeaf, …>`.
- **Annotation handling is spread out.** It runs through `annotationsOf`, `describedBy` and `filledValue`, and the extern and constant paths are not symmetric. Functions in a constant's annotations become starts; functions in an extern's are checked afterwards (`unlisted`). Field annotations are found after the starts are listed, so they would need the extern-style refusal. One "described annotation set" seam would avoid a third copy.
- **No seams for fields.** `JsonSchemas` has no seam to fields' declarations, and `JsonField` drops the `FieldMember`.
- **The test kit's `admitted`** throws on a schema it doesn't recognise, which matters for option A.
- **Struct declaration annotations may name `T`**, so their type and value could differ by instance. Decide whether to key them by declaration (keeping `T` as a `parameter` KeyType) or by instance.