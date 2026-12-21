---
description: building, narrowing and reading language values, structs, variants, closures, maps and JSON from TypeScript — read before working with Value
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-13
last_updated: 2026-12-21
tags: [reuse, values, equality, maps, json, natives, runtime]
---

# Values, equality and JSON

## Units

- narrow a `Value` to composite, array, map or closure → `isComposite` (`src/definition/values/values.ts`), `elementsOf`, `mapValueOf`, `handleTarget`, `closureOf` (`src/definition/values/kinds.ts`)
- build a tuple, struct, variant, array, map or closure, from TypeScript or compiled code (the run's `builders`) → `tupleValue`, `structValue`, `variantValue`, `arrayValue`, `mapValue`, `closureValue` (`src/definition/values/builders.ts`), each composite's one layout, its count of holders reserved (`holders`, none by default; compiled code's are born held by their register)
- make a handle to a heap object, or a value of an extern type holding its payload → `handleTo`, `externValue` (`src/definition/values/builders.ts`)
- read or replace a composite's children or depth, or get the maximum persisted value depth → `childValues`, `withChildValues` (`src/definition/values/values.ts`), `depthOf`, `maximumDepth` (`src/definition/values/depth.ts`)
- rebuild a value with some of its parts replaced, at any depth, on a stack of its own → `replacingParts` (`src/definition/values/replacing.ts`)
- build a struct, read a struct or variant field by name, or read the selected variant → `structOf`, `fieldValueOf`, `declaredVariant` (`src/definition/values/declared-values.ts`)
- look up a type argument or a named `TypeId` → `typeArgumentOf`, `namedType` (`src/definition/values/declared-values.ts`)
- read primitive, optional `Int`, enum (by its variant's name, from a table) or extern native arguments, or build an array result → `given`, `int`, `float`, `text`, `optionalInt`, `variantEntry`, `externPayloadOf`, `textPayloadOf`, `arrayOf` (`src/stdlib/values/arguments.ts`)
- read an optional by its declared variant → `optionalValueOf` (`src/definition/values/declared-values.ts`); an optional `Int` native argument → `optionalInt`, or map an enum argument by variant name → `variantEntry` (`src/stdlib/values/arguments.ts`)
- build array, struct or extern results, or the extern items of an array result → `arrayOf` (`src/stdlib/values/arguments.ts`), `resultStruct`, `resultExtern`, `itemExtern` (`src/stdlib/values/results.ts`); optionals, `Result`s and enums are built by the extern's Istalang wrapper, never by a native
- the type entry a native's declared result names → `declaredResult` (`src/stdlib/values/results.ts`)
- make or read an `Instance<T>` handle (the instance's name) → `instanceHandle`, `instanceNameOf` (`src/definition/values/instance-handles.ts`)
- read a result's type argument → `resultTypeArgument` (`src/stdlib/values/results.ts`)
- read or build `time.Time` and `time.Duration` millisecond values → `millisecondsOf`, `resultMilliseconds` (`src/stdlib/time/fields.ts`)
- write a part of a value in place where nothing else holds it, every value from its root down → `Lifetimes.withPart`, `Lifetimes.opened` (`src/runtime/run/holders/lifetimes/index.ts`), one step at a time → `partAt`, `replacedAt` (`src/runtime/run/objects/steps.ts`); change an array or map a native takes by `&` → the `ValueChanges` its `context.changes` gives (`src/runtime/run/externs.ts`), which keeps what it stores by type (`Lifetimes.keepItems`); copy a value for a holder no count sees → `copied` (`src/definition/values/replacing.ts`)
- read a nested part of a compile-time `ConstantForm` along a target's steps (a struct pattern's rest built by name), or build a duration form → `formAt`, `durationForm`; the value a literal writes, `Unit`'s and `none`'s → `literalForm`, `unitForm` (`src/compiler/checker/surface/declared/constants/literal-forms.ts`)
- compare runtime `Value`s with `==` or build a `MapValue` → the run's `values` (`Run.values`, a native's `context.values`), the one `valueSemanticsOf(functions)` per program (`src/definition/values/equality.ts`): `equal`, `mapOf`; a map whose keys hold no closure, built outside a program (a JSON object's, a regex's named groups) → `closureFreeMap`
- look up an entry in a runtime `MapValue`, or build one → `entryPosition`, `entryValue`, `mapOf`; set or delete an entry of a map nothing else holds, keeping its table → `setEntryInPlace`, `deleteEntryInPlace`; copy a map with its table → `copiedMap`; forget what was derived from a value changed in place → `forget`, all of the program's `RuntimeValues` (`src/definition/values/equality.ts`), and `forgetDepth` (`src/definition/values/depth.ts`)
- compute a module constant or annotation, including constituent struct and enum defaults → `computeConstant` (`src/compiler/checker/rules/computation/index.ts`); the forms a call binds its callee's parameters to, a method's receiver first → `boundForms` (`rules/computation/constructors.ts`)
- run a constant's call of a function at build time → the checker's `ConstantEvaluator` seam, given by `checkerOf` (`src/compiler/compile.ts`) from the program's side runner (`src/compiler/checker/surface/declared/constants/constant-evaluator.ts`; the runner, `Program.sideRunner`, `src/compiler/program/program.ts`); a body reading a constant checks against `constantTypeNamed`, never its value, so checking runs no call
- a compile-time constant's value as plain data for tooling, its struct and variant fields named, and a path to one of its parts → `ConstantData`, `DataPath`, `DataStep` (`src/foundation/language/values/constant-data.ts`), made from a form by `dataOf` (`src/compiler/checker/surface/declared/constants/constant-data.ts`)
- compare compile-time `ConstantForm`s with `==` or build constant maps → `formSemantics` (`src/compiler/checker/surface/declared/constants/constant-form.ts`)
- visit every part of a compile-time `ConstantForm` at any depth (a map's keys and values included) → `formsIn` (`src/compiler/checker/surface/declared/constants/constant-form.ts`); never a recursion of your own
- tell whether a constant computed again has the form lowering emits alike (map order and lambdas by identity) → `sameForm` (`src/compiler/checker/surface/declared/constants/constant-form.ts`)
- define `==` and structural map hashing over a value representation → `ValueSemantics` (`src/foundation/language/values/index.ts`)
- order two `bigint`s or UTF-16 `string`s → `compareOrdered` (`src/foundation/language/values/order.ts`)
- find the `json.Json` type entry, the variant each of its union's members is (found by what the variant holds) → `jsonTypeOf` (`src/definition/values/json-values.ts`)
- convert between `json.Json` values, JSON text, and host JS values → `jsonText`, `jsonOfText`, `plainOfJson` (deeply frozen, the same object for an array or map it met before; `forgetPlainOf` as one changes in place), `jsonOfPlain` (`src/definition/values/json-values.ts`)
- give the `Json` an instance wrote a value as before, per type, held for good and forgotten as the value changes in place → `WrittenJson` (`src/runtime/run/holders/lifetimes/written-json.ts`), a run's as `Lifetimes.written`, reached by natives as `NativeEncodings` (`src/runtime/natives/run-capabilities.ts`)

## One-way rules

- Build and read structs, variants, `Optional`, `Result` and `Error` by declared name (`declared-values.ts`, `values/arguments.ts`, `values/results.ts`), never by positional index.
- Narrow closures with `closureOf` and handles with `handleTarget` (`src/definition/values/kinds.ts`), and make handles with `handleTo`, extern values with `externValue` and every other composite with its builder (`src/definition/values/builders.ts`), never with ad-hoc `isComposite(v) && v.kind === ...` checks or `{ kind: … }` literals, emitted code included.
- Values are immutable to everything but `Lifetimes.owned` (`src/runtime/run/holders/lifetimes/index.ts`) and `mapOf`'s own build: never mutate `fields`, `elements`, `entries` or `captures` elsewhere; write what `owned` gives, or rebuild with `withChildValues`.
- Data keyed by a node's identity (summaries, hashes, maps' tables, the JSON written of it, the host's object of it) is forgotten by `Lifetimes.owned` as it gives a node to change in place: a new cache keyed by a composite joins it there, and a cache keeping values holds them for good (`WrittenJson`, which shares them).
- A composite is shared by identity: a copy, a part a rebuild kept, a constant every instance reads, and a value in a snapshot restored twice in memory can be one object. Data keyed by a composite's identity (a `WeakMap`, as `values.ts`'s summaries) describes the value wherever it is; what describes one place or one instance's use of it is kept per instance, never on the value.
- Handles compare and hash by the object id they name (`equality.ts`): `==` on handles is identity, never their objects' contents. A closure compares by the body its entry runs (`bodyOf`, `src/definition/tables/functions.ts`, §6.4), so equality is per program: one `RuntimeValues` per function table, which every map of a run is hashed by.
- Built-in `==` and map hashing live in `ValueSemantics` (`src/foundation/language/values/index.ts`), shared by `definition/values/equality.ts` and `checker/surface/declared/constants/constant-form.ts`. A head compares no instantiated type id: a value converted part by part keeps its own where its layout stays (§8.1). A converted function value is seen as the value it converts (`seenAs`, §6.4), in every representation.
