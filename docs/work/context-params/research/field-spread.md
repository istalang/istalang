---
description: research for "fields spread from a type parameter" (`struct X<S: {}> { ...S }`) and the call-site struct spread `f(...x)` filling a hidden context — every consumer site under (A) a hidden stored field vs (B) a spread part expanded per instantiation, LOC estimates and the recommendation
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-20
last_updated: 2026-12-20
tags: [research, checker, structs, layout, context-parameters, proposal-24, spreads]
---

# Fields spread from a type parameter

Paths are under `src/compiler/` unless written otherwise. "Not found" means searched and absent.
Probes ran against the main checkout's `dist` (`node …/dist/cli/main.js check`).

## TL;DR

- **Recommend (B)**: the declaration gains one *spread part* (its type `S`); `Layouts` expands it
  per instantiation. Lowering, the Definition, codecs, equality, snapshots, JSON forms and most
  editor features read `fieldsOf` on concrete types only, so they are free.
- **(A) puns one field as "the spread"**. Every consumer that *lists* fields would see it (codecs,
  JSON forms, program-interface schemas, field loops, `keyof`, exhaustiveness, snapshots, hover,
  completion). Every consumer that *reads by name* needs a two-step path (reads, writes, patterns,
  update copies, literals). It also persists `S` as one nested value, which goes against
  design.md's upgrade rule ("move unchanged fields by name").
- **Estimate (src, tests aside).** (B) is about 250–300 LOC in about 20 files, with 0 in
  lowering. (A) is about 450–550 LOC in about 30 files, about 150 of them in lowering.
- **Shared by both.** Parsing `...T` (a new node), and a literal's leftover items inferring `S`.
  The struct-ness check is free: `S: {}` already refuses a non-struct (probe: `H{inner: "x"}` gives
  5134 "String is no struct type, so String doesn't meet {}").
- **Call-site seam.** In `constructs/expressions/calls/call-arguments.ts` `spreadArgument`, a
  spread whose value is a struct becomes a *named* argument naming the callee's hidden
  `__context`. The binder already gives hidden slots by name only (`binding.ts`
  `positionedSlots`/`bindByName`), so `packs.ts` needs no change.

## 1. What exists today (evidence)

| Thing | Exists? | Where |
|---|---|---|
| `...` in a struct declaration's field list | **no**: the probe gives 2001 "Expected ':' … found '...'" / "Expected a field name" | `parser/grammar/parts/types/structs.ts` `declaredFieldRules` → `parseDeclaredField` (no `...` branch) |
| `...` in a variant's field list (a rest) | yes, `DeclaredField.isRest` | same file, `parseVariantField` (`spreadOpener`) |
| Update copy `X{...x, a: 0}` / `struct{...s, a: 0}` | yes: a leading spread, once, of the literal's own type (§5.2) | `constructs/expressions/structs/structs.ts` `leadingSpread`, `checkAnonymousLiteral`; `literal-fields/index.ts` `spreadOf`, `spreadGiven` |
| Type-*extending* spread in a literal `struct{...s, c: 3}` | **no** (probe: 5013 "struct has no field 'c'") | — |
| Update copy over an opaque `S` | yes, fields typed `S["x"]` | `structs.ts` `openShapeOf` |
| "S plus fields" as a type | yes, mapped: `{ id: String, [F in keyof(S)]: S[F] }` | `types/type/computed/computed-types.ts` `MappedType`; `types/traits/fields/mapped-fields.ts` `mappedFields`; spec §5.2 "Mapped struct types" |
| A field typed by a shaped type parameter, inferred by a literal | yes: `struct H<S: {}> { inner: S }`, `H{inner: struct{a: 1, b: "x"}}`, `h.inner.a` all check | inference via `types/inference/anonymous-struct-expectations.ts`, `builtOnceExpected` |
| Open rows (keys/fields of a type known per instantiation) | yes | `types/traits/fields/field-types.ts` `fieldSource` (closed / mapped / `shapeSource`), `recordRowOfPart`, `storedFieldOf`, `fieldTypeOf` |
| Patterns over a struct whose fields aren't known | yes, by name | `constructs/patterns/walk/kinds/struct-fields.ts` `isStructNotKnown`, `takeFieldsByName` |
| Struct comprehension building a struct from another's fields | yes: `struct{id, for k, v in ...rest: [k]: f(v)}` (§10.5) | `constructs/expressions/structs/struct-comprehensions.ts` (`checkOpaqueComprehended`) |
| Struct spread at a call `f(...s)` | **no**: 5302 "{ a: Int } isn't iterable" (`research/named-rest.md` §2) | `call-arguments.ts` `spreadArgument` → `constructs/expressions/collections/collections.ts` `spreadArgumentType` → `itemsOf` |

**Lowering is per instantiation** (`docs/arch/definition.md`, "Generics: compiled per
instantiation, then folded"). Every lowering read goes through `concreteType`
(`lowering/flow/variables.ts`). Then `structFieldOf`/`fieldsOf` run on a concrete type:
- `lowering/flow/places/parts.ts`: `laidOutFieldOf`, `stepRead` case `'field'`;
- `lowering/flow/places/index.ts`: `fieldOf`;
- `lowering/tables/type-table/layouts.ts`: case `'StructDeclaration'` → `fields: fieldsOf(…, declared.fieldsOf(type))`;
- `lowering/values/struct-values.ts`: `structValue`, `rebuiltAs`, both by field name;
- `lowering/flow/field-loops/comprehensions.ts`;
- `lowering/flow/places/keyed-fields.ts`.

So a layout that is flat per instantiation costs lowering nothing.

## 2. Consumer sites, side by side

Legend: **0** = no change; **+n** = estimated LOC.

### 2.1 Syntax, parser, formatter, binder, editor syntax (identical for A and B)

| Site | Change | LOC |
|---|---|---|
| `syntax/declarations/structs.ts` `StructOf.fields` | admit a new node, `FieldSpread { kind: 'FieldSpread'; type: TypeNode }`. Not a `DeclaredField` with `isRest` and no name: that would pun a variant's rest. | +10 |
| `syntax/declarations/fields.ts` `validFields` / `syntax/declarations/field-defaults.ts` `writtenFieldGroups`, `fieldsFunctionOf`/`fieldParameter` | drop spreads from the written field group, so the fields function's parameters stay aligned with the declared fields. Add a `spreadOf(declaration)` helper. Forbid a default-reading of spread fields in v1. | +12 |
| `parser/grammar/parts/types/structs.ts` `declaredFieldRules` | at `spreadOpener`, parse `...Type` into a `FieldSpread`, as `parseVariantField` eats `...`. At most one: the checker reports a second. | +12 |
| `formatter/declarations.ts` (`DeclaredField` printer, `bracketed` lists) | add a `FieldSpread` printer: `'...', print(type)`. | +4 |
| `binder/constructs/declarations.ts` `bindFields`; `binder/constructs/types.ts` `fieldNamesOf`/`checkMemberNames` | walk the spread's type; it has no member name. | +5 |
| editor syntax walks: `editor/language-service/outline/symbols.ts` `fieldSymbols`, `navigation/rename.ts` (`fieldsKey`), `hover/hover-code.ts:86`, `quick-fixes/missing-members.ts:109`, `completion/places/grammar/surroundings.ts`, `semantic-tokens/name-types.ts` | narrow or skip the new kind (type errors guide this). | +10–20 |
| `.vscode/extensions/ista/` grammar | `...` is already a token. | 0 |

### 2.2 Checker: declared layer

`constructs/declarations/layout/index.ts` `Layouts.declaredFieldsOf` / `#fields` feed:
- `declarations.ts:180` (annotations);
- `layout/struct-rules.ts` `checkFiniteFields`;
- `expressions/structs/structs.ts` `declaredShape`;
- `types/written/keys/declared-fields.ts`;
- `types/written/names/named-types.ts:153` (the bare-struct check `declaredFieldsOf(…).length > 0`);
- `wiring/program/program-type-rules.ts` `partsOf` (variance, `HeldPart`).

Other readers of the written fields:
- `types/properties/value-walk.ts` `writtenFieldTypes` (the properties: sendable, persistence…);
- `constructs/declarations/expansion/types.ts` `writtenFieldsOf` (the endless-instantiation cut).

| Site | (A) hidden field | (B) spread part |
|---|---|---|
| Typing the spread | it is a `FieldMember { name: <reserved>, type: S }` from `#typedAlone`; needs a reserved name (+15) | `Layouts.declaredSpreadOf(decl): Type \| undefined`, resolved in the declaring module. Must be a struct type or a type parameter with a shape condition, else a new diagnostic (+20) |
| Variance `partsOf` | 0 (a field of type `S` is covariant) | add `given(spread)` (+3) |
| `value-walk.ts` `writtenFieldTypes` | 0 | add the spread type (+3) |
| `expansion/types.ts` | 0 | treat the spread as a written field edge (+5) |
| Bare-struct check `named-types.ts` | 0 | `|| declaredSpreadOf(decl) !== undefined` (+2) |
| `checkFiniteFields` | 0 | 0 (a spread of `S` is finite through `S`) |

### 2.3 Checker: laid-out layer (`fieldsOf`, `fieldNamed`, `fieldNamesOf`, `nominalAsAnonymousStruct`)

`Layouts` (`layout/index.ts`) is the one home. Its methods derive the layout from
`namedFieldsOf`/`fieldNamesOfDeclaration` (`layout/named-fields.ts`), which are fixed **per
declaration**. Consumers counted, tests aside:
- `fieldsOf(`: about 38 sites;
- `fieldNamed(`: 12;
- `fieldNamesOf(`: 5;
- `anonymousStructOf` (fitting's projection): 9 across `types/fitting/fit/{index,parts,wider-structs}.ts`, `conversions/conversion.ts`, `inference/anonymous-struct-expectations.ts`, `inference/system/relating/relate.ts`.

**(B)**
- *Concrete argument.* `fieldsOf(X<{a: Int}>)` returns the declared fields plus the argument's
  `fieldsOf`, in `inFieldOrder`, memoized by the type's arguments (derive, never mirror).
  - `fieldNamed` positions the name in that merged order.
  - `fieldNamesOf` merges the names.
  - `nominalAsAnonymousStruct` follows.
  - A field name both declared and spread is a compile error where the instantiation is
    constrained (`types/written/type-arguments.ts` `constrainArguments`), plus a diagnostic.
- *Opaque argument (`X<S>` in generic code).*
  - The row is the mapped type `{ <declared>, [F in keyof(S)]: S[F] }`, built through
    `typeRules` (as struct-pattern rests already build one, `struct-fields.ts` banner). It reduces
    to the flat anonymous struct when `S` is known, so one construction serves both cases.
  - `fieldsOf`/`fieldNamesOf` give `undefined`, the existing "struct whose fields aren't known"
    signal, which patterns (`isStructNotKnown`) and keys already handle.
- Edits:
  - `layout/index.ts` `fieldsOf`/`fieldNamed`/`fieldNamesOf`/`nominalAsAnonymousStruct`: +40;
  - `named-fields.ts`: stays per declaration, used for the declared fields only: 0;
  - collision check: +20.
- The opaque branch needs these edits (+25):
  - `types/traits/fields/field-reads.ts`:
    - `fieldOf` goes `laidOut.kind === 'nominal'` → `structFieldOf`, so it must fall through to
      `storedFieldOf` when the nominal's row is open;
    - `namedFieldRead` hits `unreachable` for a nominal; it must return `{kind:'named'}` when the
      row is open.
  - `types/traits/fields/field-types.ts` `fieldSource`: `isStructType(of)` → 'closed' must become
    the mapped row's 'open' source for an open nominal.
  - `fieldNamesOn` is free (it falls to `knownOf`, and needs the bound-type path).
- Use sites that are free in (B) because they run on concrete types or go through rows:
  - `rules/boundary/json-forms.ts:266`;
  - `constructs/patterns/{matching.ts, exhaustiveness/shapes.ts, walk/taking/element-parts.ts}`;
  - `surface/declared/constant-{form,data}.ts`;
  - `rules/computation/*`;
  - `types/fitting/conversion-parts.ts`;
  - `lookup/missing-members.ts`.

**(A)**
- `fieldsOf` stays as is, but it now lists the reserved field.
- Each listing consumer must flatten it or hide it:
  - JSON forms (`json-forms.ts:266`);
  - program interface (`lowering/synthesized/boundary/program-interface/constant-export.ts`, `constant-places.ts`);
  - constants (`surface/declared/constant-form.ts`, `constant-data.ts`);
  - field loops and comprehensions (`lowering/flow/field-loops/comprehensions.ts`, checker `struct-comprehensions.ts`);
  - keys (`fieldSource` closed `entries`, `rowKeys` → `keyof X` must be declared `| keyof(S)`);
  - exhaustiveness (`patterns/exhaustiveness/shapes.ts`);
  - `matching.ts`;
  - editor `hover/index.ts:353`, `completion/places/patterns/matched-type.ts:81`, `completion/places/literal-field.ts`;
  - the runtime's snapshot naming (`runtime/host/instances/snapshot/write.ts`), which would persist
    the reserved name;
  - `packages/schema/data-decoding.ts`.
  - About 15 sites, +80–100.
- `fieldNamed`/`structFieldOf` miss `a` on `X<…>`. Every read by name needs delegation through
  the hidden field, which is a new `FieldRead` kind (`surface/fields/checked-field.ts`: e.g.
  `{ kind: 'through', via, then }`). Its consumers:
  - `rules/flow/build/places.ts` `partOfField` (one `Part` per read, so a chain needs two parts);
  - `resolution/calls/part-writes.ts` (writes `x.a = 1`);
  - `wiring/body/facts/fact-substitution.ts`;
  - `contexts/body/{unit-records,record-settling}.ts`;
  - `constructs/expressions/access/{member-access,indexing}.ts`;
  - `constructs/expressions/calls/calls.ts`;
  - `rules/flow/build/expressions/member-values.ts`;
  - `lowering/flow/places/parts.ts`.
  - +80.
- `nominalAsAnonymousStruct` must flatten (+15). Lowering's `rebuiltAs` needs a nested rebuild
  (+25).

### 2.4 Struct literals and type-argument inference

**Where it is.**
- `constructs/expressions/structs/structs.ts` `namedLiteralType` → `declaredShape` (shape `fields`
  = `declaredFieldsOf`).
- `literal-fields/index.ts` `checkLiteralFields`:
  - `new Inference(parameters, …)`, `decidedArguments` for the written arguments, the spread matched by
    `inference.match(spreadOf(shape, params), spreadType)`;
  - each item goes to `items.ts` `checkItem` → `checkFieldValue` (matched for inference);
  - `inference.expect(shape.typeOf(…), expected)`;
  - `completeLiteral` → `complete` (`completeInference`, `cannotInfer`), `fitItems`,
    `reportMissing`, `sourcesOf` (`literal-sources.ts`), `context.literals.recordFields`.
- `Box{value: 1}` infers `T` here: `checkFieldValue` matches the value's type against the field
  type `T`.
- Today an item naming no field is `reportMisfit` → `unknownField` (`items.ts` `checkItem`).

**Shared logic (A and B).**
- If the shape has a spread `S` and an item names no declared field, collect it
  (`collected: name → {value, type}`) instead of reporting it.
- After the items, with no leading spread, match `S` against the anonymous struct of the collected
  items (`anonymousStructType(node, inFieldOrder(collected))`), the way `freshAnonymous`/
  `builtOnceExpected` type a `struct{…}`.
- With a leading spread (an update copy), check each collected item against `S["name"]` (as
  `openShapeOf` does), so `S` stays the spread's.
- Where `S` is fixed by written or expected arguments, an item naming a field `S` lacks is
  `unknownField`, and a field of `S` left out is `missingField`.
- `literalFieldsOf` (which editor completion reads, `completion/places/literal-field.ts:175`) must
  then list the instantiated layout.

| Site | (A) | (B) |
|---|---|---|
| `items.ts` `checkItem`, `LiteralShape` (+ `spread?: Type`) | collect leftovers (+25) | same (+25) |
| `literal-fields/index.ts` infer and fit leftovers | +30 | +30 |
| `reportMissing` / unknown | per field of `S` (+15) | per field of the instantiated layout (+10) |
| `literal-sources.ts` `sourcesOf` | a new `FieldSource` kind (`surface/body/checked-body.ts:69`): "the hidden field built from these items", or from `spread.__s` plus overrides (+20) | each leftover is `{ field: name, kind: 'value' }`; `spreadGiven` already names the instantiated fields (`fieldsOf(type)`) (+5) |
| `recordFields` | flatten (+5) | `fieldsOf(final type)` (+3) |
| Lowering of the literal (`lowering/values/struct-values.ts` `structValue`, sources by name) | build the inner struct, then the outer; nested update copy (+50) | 0 |
| Defaults (`defaultCalls`, the fields function) | the hidden field must not become a parameter, or must be passed through (+10) | spreads are dropped from the fields function (§2.1); spread fields are always given (0) |

### 2.5 Reads, patterns, update copies, `keyof`/`S[K]`, conversions

| Concern | (A) | (B) |
|---|---|---|
| `x.a` on `X<{a: Int}>` | `FieldRead` chain (§2.3) | 0: `fieldNamed` finds it by position |
| `x.a` on `X<S>` (opaque) | `named` read on `S` behind the hidden field: a chain again | the open-row branch (§2.3, +25 counted there) |
| Writes `x.a = 1` (`resolution/calls/part-writes.ts`, `lowering/flow/places/{index,locations}.ts`) | nested place path (+20) | 0 |
| Patterns `X{a, b}` (`constructs/patterns/walk/kinds/struct-fields.ts`, `taking/element-parts.ts` `structFieldStep`) | nested path step (+30) | 0 when concrete; when opaque, `isStructNotKnown` → `takeFieldsByName` (0, once `fieldNamesOf` is `undefined` and keys are open) |
| Pattern rest `{a, ...rest}` | must subtract through the nesting (+15) | 0 (mapped `keyof(X) - "a"`) |
| Update copies `X{...x, a: 2}` | nested rebuild (§2.4) | 0 beyond §2.4 |
| `keyof(X<…>)`, `X<…>[K]`, field loops | `fieldSource` must union declared keys with `keyof(S)` and delegate `at` (+30), plus lowering field loops flattening (+20) | 0 when concrete; opaque via the mapped row |
| Conversion to an anonymous struct (`nominalAsAnonymousStruct`, fitting `anonymousStructOf`) | flatten in checker and lowering (+40) | flat already. Opaque: the mapped type. **Note:** `Using<S>` → `S` needs `{[F in keyof(S)]: S[F]}` to fit `S` (not found today), or the spread fill (§3) to project by keys. |
| Equality (`foundation/language/values`, `definition/values/equality.ts`) | 0 (structural over the nested value) | 0 (concrete entry) |
| Codecs / JSON / schemas / snapshots | flatten every one, or expose the reserved name (counted in §2.3) | 0 (concrete `fieldsOf`) |
| The Definition's struct layout (`definition/tables/types.ts`, `lowering/tables/type-table/layouts.ts`) | 0 (one more field) | 0 (per instantiation) |
| Upgrade by field name (design.md "Requirement on the upgrade work") | `S` moves as one value: an added context field changes the nested type | each field moves by name, as required |

### 2.6 Editor

| Feature | (A) | (B) |
|---|---|---|
| Member completion (`fieldMembersOf` → `findableFieldNames` → `fieldNamesOf`/rows) | hide the reserved field, add `S`'s (+10) | 0 |
| Literal field completion (`literalFieldsOf`) | flatten (+5) | 0 (recorded instantiated) |
| Hover (`hover/index.ts:353`, `hover-code.ts`) | hide or flatten (+5) | 0 (+ print `...S` in the declaration's code, §2.1) |
| Pattern completion (`completion/places/patterns/matched-type.ts:81`) | flatten (+5) | 0 |
| Go-to-definition of `x.a` | resolves to the hidden field (+5) | `declared` of the spread fields is the argument's own field (as `mappedFields` keeps it): 0 |

## 3. Call-site spread `f(...x)` filling a hidden context parameter

**Today.**
- `constructs/expressions/calls/call-arguments.ts`:
  - `writtenArgument` routes `Spread` to `spreadArgument`;
  - `spreadArgument` → `collections/collections.ts` `spreadArgumentType` (a pack is kept as is,
    else `itemsOf`: array elements, else iteration, else 5302);
  - it returns `{ isSpread: true }`.
- `resolution/choosing/binding/binding.ts`:
  - `bindByPosition` sends positional spreads to the rest slot, and gives `{ kind: 'spread' }`
    failure without one;
  - `positionedSlots` slices before the first `hidden` slot (P1, `Parameter.isImplicit`, set at
    `constructs/declarations/functions/signatures.ts:311` and `parameters.ts:90`), so hidden slots
    are reached **only by name** (`bindByName`).
- `resolution/choosing/binding/packs.ts`:
  - `packOf` accepts one spread of a pack;
  - `packInapplicability` matches it exactly.

**Minimal seam.**
- In `spreadArgument`, check the expression's type first with no expectation.
- If it is a struct type, return a *named* argument naming the callee's context parameter
  (`{ …valueArgument, name: '__context' }`, `isSpread` unset). A struct type here means:
  - `isStructType`;
  - or an opaque type with a shape / open row (`recordRowOfPart(...) !== undefined`).
- Binding then needs nothing new:
  - the name binds to the hidden slot;
  - a callee without a clause reports `unnamed`, which becomes the explanation "takes no context"
    in `resolution/explanations`;
  - `bindByPosition`/`packs.ts` never see it.
- The fit into the callee's anonymous context struct is the existing wider-struct/nominal
  projection:
  - checker: `types/fitting/fit/wider-structs.ts`, `anonymousStructOf`;
  - lowering: `rebuiltAs`.
- Two things remain:
  - the written name `__context:` must be refused (only a spread passes it);
  - the projection must work for an opaque `S`.
- About +20 LOC.

**For `Using`'s `op_call` body `body(...self)` (`self: Using<S>`).**
- (A): the spread's value is the hidden field itself, an `S`. That is a special case of the seam
  (read the hidden field, +5).
- (B): `Using<S>` → `S`. This needs one of two rules:
  - the mapped `{[F in keyof(S)]: S[F]}` fits `S` exactly (not found);
  - or the fill builds `S` by a struct comprehension over `self`'s keys
    (`struct{for k, v in ...self: [k]: v}`, which `struct-comprehensions.ts`
    `checkOpaqueComprehended` already checks against an opaque target).

  I recommend the comprehension: it reuses an existing construct and holds for any spread of a
  struct whose row covers the clause.

## 4. Totals

| | (A) hidden field | (B) spread part, expanded per instantiation |
|---|---|---|
| Syntax/parser/formatter/binder/editor syntax | ~50 | ~50 |
| Declared layer (variance, properties, expansion, bare) | ~15 | ~35 |
| Laid-out layer + reads/writes | ~180 (new `FieldRead` kind, about 10 consumers) | ~85 (`Layouts` + open-row branch) |
| Literals + inference | ~100 (with new `FieldSource`) | ~70 |
| Patterns / keys / field loops / conversions | ~120 | ~0 |
| Lowering | ~150 | 0 |
| Codecs / schemas / snapshots / editor listings | ~100 | ~0 |
| Call-site spread seam | ~25 | ~20 (+ comprehension fill for opaque, ~15) |
| **Total src** | **~450–550, about 30 files** | **~250–300, about 20 files** |
| Tests | conformance about 8 (05-declarations/02-structs, 06-functions) + layout unit | same |

## 5. Risks and open points (B)

- **The opaque nominal.** Code assuming "nominal struct ⇒ closed `fieldsOf`" meets `undefined`
  for `X<S>`. Audit the `fieldsOf(` callers that can see a generic body's types:
  - `constructs/patterns/matching.ts`;
  - `exhaustiveness/shapes.ts`;
  - `struct-shapes.ts`;
  - `common-conditions.ts`;
  - `body-facts.ts`.

  Each already handles type parameters and mapped types, which take the same branch.
- **`structs.ts` `shapeOf`** (an anonymous literal expecting `X<S>`) uses `fieldNamesOf !==
  undefined` as "buildable". It must stay true for an open nominal: use `isStructType` there.
- **Annotations on spread fields:** none (as mapped fields take none from `S`, §5.2).
  `nominalAsAnonymousStruct`'s annotated-field refusal is unaffected.
- **Name collisions:**
  - between declared and spread fields: an error at the instantiation;
  - two spreads: refused at the declaration in v1.
- **Spec text.** §5.2 needs about 8 lines: the field list's `...T`, the literal's inference, the
  collision rule. §8.6's list "wherever one is required the subject is a struct type…" gains
  "a struct's spread".

## 6. Recommendation

Choose **(B)**:
- One home changes: `Layouts`, plus the row's open branch.
- The rest of the toolchain already lays out and reads structs per concrete instantiation and by
  name, so it inherits the spread with no edit.
- The opaque case reuses the mapped-type row the checker already has.

(A) looks smaller at the declaration, but it turns one field into a sentinel. Every lister and
every by-name reader must then special-case that field, which violates "one representation per
meaning", and it changes what persists.
