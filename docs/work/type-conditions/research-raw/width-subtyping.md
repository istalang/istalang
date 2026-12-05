---
description: what would change if a struct value with more fields were assignable to a struct type with fewer (width subtyping), per direction; what blocks it in spec and code, what is lost and gained, the options with costs, and peers; evidence only, no decision; input for proposal 22 (type conditions)
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [research, spec, structs, shapes, subtyping, type-conditions]
---

# Width subtyping for structs: evidence and trade-offs

Question: a struct value fits a struct type today only with exactly its fields. What changes if a value with **more** fields fits (width subtyping, as in TypeScript)? Three directions are kept apart:

- **D→S**: declared struct into a shape (`Pixel3 { x, y, z }` where `{ x: Int, y: Int }` is expected).
- **S→S**: shape into a shape (`{ x, y, z }` where `{ x, y }` is expected).
- **D→D**: declared struct into another declared struct (`Pixel3` where `Pixel` is expected).

Sources: `docs/spec/` and `src/` on the type-conditions worktree, plus `docs/proposals/done/22-type-conditions.md`. The report gives evidence and trade-offs, not a decision.

## 0. What exists today (the baseline)

| Mechanism | Width | Copy | Where |
| --- | --- | --- | --- |
| Shape identity | exact: same names, same types | n/a | §5.2 "Anonymous structs" (02-structs.md:48); `pairedParts` requires `sameNames` (src/compiler/checker/types/fitting/fit/paired-parts.ts:119-121) |
| D→S conversion | exact: "its fields … **are** that shape", no annotated field | yes, rebuilt as the shape | §5.2 "Nominal to shape" (02-structs.md:70); `ownConvertedInto` checks `rules.exact(expected, shape)` (fit/conversion.ts:118-122); lowered by `rebuiltAs` (lowering/values/struct-values.ts:63) |
| S→D | never; "a literal builds one" | n/a | 02-structs.md:70 |
| D→D | never; declarations are nominal even with identical fields | n/a | 02-structs.md:48; `pairedFitParts` requires the same declaration (paired-parts.ts:98-103) |
| Struct constraint `S is struct { x: Int }` | **open**: "A struct may have fields the constraint doesn't name" | no; one instantiation per `S` | §8.1 "Struct constraints" (01-generics.md:41); proposal 22 §4 "Width stays open" (22-type-conditions.md:326) |
| Trait field requirement, `any(Priced)` | open, read-only | no; the value keeps its own type inside the `any` | §8.2 "Fields" (02-traits.md:43); §8.3 |
| Struct-pattern rest `...rest` | projection to the unnamed fields | yes, by `rebuiltAs` | §11.3 (03-patterns.md:21) |
| JSON decode | open: "Unknown fields in inbound objects are ignored" | n/a (decoded value has the exact type) | §17.4 (04-values-at-the-boundary.md:38) |

So the language already has **bounded width polymorphism** (struct constraints compiled per instantiation, proposal 22's `extends { … }`), **read-only width through existentials** (trait fields under `any`), and **projection by copy** in lowering (`rebuiltAs` takes each target field by name from the source and ignores the rest). What it lacks is width as a **relation between types**: a value of a wider struct type fitting a narrower struct type.

## 1. What blocks it today, with evidence

### 1.1 Value representation and codegen (positional, name-sorted)

- A struct value is `{ kind: 'struct', type: number, fields: Child[] }`, its fields positional (src/definition/values/values.ts:31-35). Shapes and declared structs share this form.
- The position is the name-sorted index: `inFieldOrder` sorts by name for every struct, nominal or shape (src/compiler/checker/types/type/fields/field-order.ts:16-20; §5.2 "Field order", 02-structs.md:95). `laidOut` builds a value's fields in that order (field-order.ts:27-34).
- Codegen reads a field by a **static index**: `structField` emits `${src}.fields[${i.field}]` (src/codegen/instructions.ts:249). A place's step into a struct is `['fields', step.field]` (instructions.ts:119).
- The Definition validator rejects a struct built with the wrong number of fields for its entry, and a step into a field its type lacks (src/definition/validation/parts.ts:132, :237; docs/arch/definition.md:55-56).

Consequence per direction, if the value is **not copied**: `{x, y, z}` laid out `[x, y, z]`, read as `{x, z}` (layout `[x, z]`), finds `y` at index 1. Index-based access is wrong whenever the extra field sorts before a used field. A no-copy width relation needs one of the following: name-keyed storage, a per-use offset passed in (dictionary passing), or monomorphizing every function a wider value reaches. The last is what struct constraints already do (§8.1 compiles per instantiation; docs/arch/architecture.md:288 "one entry per instantiation").

If the value **is copied** (projected), nothing below codegen changes. `rebuiltAs` already builds `to` from `from` by name and drops the rest (struct-values.ts:57-78). The precondition it asserts is `to ⊆ from`, not `to = from` (`unreachable` only when a target field is missing).

### 1.2 Equality, map keys, hashing

- `==` is structural and built in (§10.2, 02-operators.md:74). The runtime's view compares only the composite's head and then its parts positionally. A struct's head is its `kind` alone, **not its type** (src/definition/values/equality.ts:63-80, `sameHead` default branch; `headKey` returns `value.kind`).
- The stated invariant: "A head never compares a value's type: two values compared are of one static type, so their declarations agree" (equality.ts:10-14).
- Parts must have equal length (src/foundation/language/values/index.ts:215). The hash covers the head key and the parts count (index.ts:358).

Consequences:
- **No copy**: two values of one static type `{x, y}` may have different runtime widths. Then `==` is false for equal visible fields, by the length check, and a `Map<{x: Int, y: Int}, V>` holds two "different" keys that print alike. Making it name-keyed and visible-fields-only would need the static type at every `==` and hash. Today's design deliberately avoids that.
- **Copy**: `==` "takes two values when either fits the other's type" (02-operators.md:74). So `p3 == p2`, with `p3: {x, y, z}` and `p2: {x, y}`, would type-check by converting `p3`, and would be **true** whatever `z` holds. That is a new surprise of comparing at the narrower type. TS avoids it only because `===` on objects is identity.

### 1.3 Encodable/Decodable, persisted formats, snapshots

- Derived JSON codecs are per type and name-keyed: "object keyed by field name", sorted keys (04-values-at-the-boundary.md:24, :38; lowering/synthesized/boundary/encoder.ts:1-10). They write the **static** type's fields.
  - **No copy**: hidden fields are either invisible to the codec (it walks the static layout, and with positional storage it reads the wrong slots), or emitted if storage became name-keyed and the encoder walked the runtime object. The second is TypeScript's `JSON.stringify` leak (a `User` with `passwordHash` passed as `{ name }` and serialized whole).
  - **Copy**: sound, since what is encoded is exactly the static type.
  - Decode is already width-tolerant: unknown keys are ignored (:38). Inbound width is solved at the boundary.
- `@JsonName` and `@JsonSkip` live on declared fields. D→S refuses any annotated field today ("none of its fields is annotated", 02-structs.md:70) because a shape carries no annotations (§5.2 "Field defaults": anonymous struct types take no annotations). Width does not lift that rule. D→D would need the two declarations' annotations on shared fields to agree, or the codec meaning changes with the static type.
- Snapshots persist `StructOf<ValueOnDisk>` positionally with its type index (values.ts:85-99; docs/arch/definition.md:104-106). The Definition is pinned per instance for its whole life: "An instance's code is fixed for its whole lifetime … nothing crosses between versions" (§14 "Versioning", 00-persistence.md:30). So **snapshots never meet a second layout of one type**. Width subtyping inside one program changes nothing for them as long as every value's layout matches its `type` entry. Under copy it always does. Under no copy, a value's runtime type entry is the wider one, which is still self-consistent.

### 1.4 Shared structs (references)

- A shared struct is a handle; copying copies the handle, `==` compares identity, and `Shared<T>` is invariant in every type parameter "since its fields are read and written through every copy" (§5.4, 04-shared-structs.md "Identity"). `*x` gives the shape of the fields.
- Conversions never reach "through a reference (§7.3) or inside a handle" (§4.2 "Conversion into a union", 02-unions.md:20), and a `&` demands the exact type for inference (01-generics.md:13).

Consequences: **copy-based width cannot apply to handles or references**, since a projected copy is a different cell and identity breaks. `Lease3` would never be a `Lease`, `Shared<{x, y, z}>` never a `Shared<{x, y}>`, `&Pixel3` never a `&{x, y}`. Reading through a handle at a narrower type is only possible with name-keyed or offset-passed access. Even then it must stay **invariant** for writes: writing a whole `{x, y}` value into a cell whose origin is `{x, y, z}` must keep `z`. That is the Java array-covariance / TS property-covariance hole, which proposal 22's `within`/`exactly` split exists to avoid (22-type-conditions.md "Why both `within` and `exactly`").

### 1.5 Sending across boundaries; kinds, sendability, inertness, disposal

These are all derived from a struct's fields:
- Sendable: "a user struct or enum whose fields are all sendable" (§7.4, 04-sendable-and-inert-types.md:17).
- Inert: no disposable at any depth (§7.4:23).
- Data kind (live or simple): "a value holding kinded data at any depth is of its kind" (§9.2, 09-marks/02-mark-parameters.md:15).

The open struct constraint already pays for its openness here: "A struct constraint is open, so the fields it doesn't name are held to those kinds too" (§9.2:15).

- **No copy**: a static `{ a: Int }` is sendable, inert and simple while the runtime value may hide a `Slot`, a `Shared`, a disposable or live data. That would allow sending instance memory to another instance (§14: "Nothing that refers to an instance's memory is sendable"), persisting live data, and miscounting disposal holders (§16 "Holders": a struct field holding a disposable is a holder). This is unsound unless every width step also requires the dropped fields to be sendable, inert and simple, which is what the open constraint does.
- **Copy**: the dropped fields are **released** at the conversion, and dropping the last holder of a disposable disposes it (§16:22). Precedent for refusing it: "Discarding a value whose static type contains a disposable is an error … Each wildcard … including `..._` for the remaining fields" (§16:41). A projection is an implicit `..._`, so the consistent rule would make dropping a disposable-holding field an error.

### 1.6 Pattern matching and exhaustiveness

- Exhaustiveness: "a tuple or a struct of its one shape, field by field" (§11.4, 04-exhaustiveness.md:13). Width does not change this: a value matched at a shape type has that shape, copied or not.
- On a union, "`struct{…}` [selects] the shape member having its fields" (§11.3, 03-patterns.md:57). Under width, `{a, b, c}` *has the fields* of both `{a, b}` and `{a, c}`. Selection and "converting into several members is a compile error" (02-unions.md:20) become ambiguous where they are not today.
- A type pattern on an `any` value is a variant switch: an `any` type's value is "the variant of that type's enum holding it, one variant per type converted into it" (src/compiler/lowering/synthesized/trait-objects.ts:1-6). `case {x: Int}` against an `any(…)` holding a `{x, y}` would need a structural, name-keyed runtime test. Today it is a closed set of type entries.

### 1.7 `keyof`, field loops, mapped types, `s[k]`

- `keyof(S)` is **exactly** S's field names (02-structs.md:74). `s[k]` with `k: keyof(S)` reads `S[K]`. A field loop is "the body written out once per field" of the static type (§11.2, 02-field-loops.md), so it is compile-time unrolled. Mapped types and struct comprehensions build exactly `keyof(S)`'s fields.
- "Whole-value operations such as JSON, equality, spreads and field loops see every field" (02-structs.md:26).
- **No copy**: field loops (static) would see only the static fields, while `==` and spreads see the runtime ones. That breaks the "every field" statement. `keyof` would become a lower bound of the runtime keys. That is why TS types `Object.keys(x)` as `string[]`, not `(keyof T)[]`.
- **Copy**: unchanged and exact.
- Variance note: width is **contravariant** in `keyof`. If `{x, y, z} ≤ {x, y}` then `keyof({x, y}) ⊆ keyof({x, y, z})`. §8.1 already makes a type parameter used under `keyof` or a mapped type **invariant** (01-generics.md:48), so `Box<T>` containing `keyof(T)` stays invariant.

### 1.8 Spreads and update copies

- `Req{...req, amount: 0}` and `struct{...req, amount: 0}`: "The spread comes first and only once, its value has the literal's type" (02-structs.md "Construction"). `new Lease{...*other}` likewise.
- **No copy**: `struct{...s, x: 1}` with `s: {x, y}` holding a hidden `z` either carries `z` (TS object-spread semantics), whose static type then lies, or drops it.
- **Copy**: spreading a wider value into a narrower literal (`Req{...wider}`) is a natural extension, though today it is refused by "has the literal's type".

### 1.9 Literal typing

- A `struct{…}` literal "takes its type from context: the expected type where there is one … and otherwise the shape of its named items" (02-structs.md:68). It is **built as** the expected type, not converted into it. `const p: {x: Int} = struct{x: 1, y: 2}` is an error today, since the literal names a field the type lacks.
- So Istalang already has TypeScript's **excess property check** for free: a literal is fresh by construction. Width subtyping on *values* does not have to weaken it. The literal can keep being built as the expected type, with width applying only to an existing value of another type. In TypeScript the two are separate rules: freshness for literals, assignability for the rest.
- Overload choosing reads literals the same way: "`struct{…}` … takes a struct it gives every field of, but those with a default, or a shape its fields fit" (§6.3, 06-functions/03-overloading.md:23).

### 1.10 Inference and joins

- "A struct's fields fill a shape, so `fn f<T>(p: { x: T, y: T })` called with a `struct Pixel { x: Int, y: Int }` gives `T` an `Int`" (01-generics.md:13). Under width, a `Pixel3` would also infer `T`, and the extra fields would be dropped by the conversion.
- Joins: "Values agree on their join … the one of them … that holds the others" and "A union is a type only where one is written" (02-unions.md:22). Today `if c: {a, b} else: {a, c}` has no join, an error. Under width as a **relation**, the least upper bound is `{a}`, so the branches would silently agree on a type that drops `b` and `c`. TS instead infers the union `{a, b} | {a, c}` (for array literals) or the best common type. Istalang refuses inferred unions, so the LUB would be the outcome. That is a predictability cost OCaml's objects and Scala's `lub` are known for.
- Union collapse: "A member below another … merges into it, so no value sits in two members" (02-unions.md:17). If width makes `{a, b} ≤ {a}`, then `{a, b} | {a}` collapses to `{a}`, and `case struct{a, b}` no longer has a member to select. §4.2 already keeps "a struct declaration and its shape … apart, since the conversion from one to the other rebuilds the value". Width as a **conversion** (rebuilds, applies once) rather than a "below" relation would keep unions uncollapsed, as D→S does today.

### 1.11 Overload resolution

- Ranking: "a function taking every argument as it is beats one that … converts a struct's value into its shape" (03-overloading.md:28). Width-by-conversion would join that tier.
- Clashes: "Shapes are the same type wherever written, so `fn f(p: Point)` and `fn f(p: { x: Int, y: Int })` clash" and "A type beside one holding it … is more specific" (03-overloading.md:34). Under width, `fn f(p: {x: Int})` and `fn f(p: {x: Int, y: Int})` become ordered: the wider-fields one is more specific. A call with `{x, y, z}` fits both, and the most specific wins. Today these two never overlap. Adding a field to a struct could then silently re-route a call to a different overload, a known TS and Java pitfall.

### 1.12 Marks and kinds of functions

A function's mark and sendability are about its code, not its argument widths. They are unaffected except through §1.5: a struct parameter's data kind is derived from its fields, so an un-copied wider argument can smuggle kinded data into a simple function.

### 1.13 Proposal 22 interactions

- §4 of the proposal relies on exact width: "a struct type and `extends { … }` differ in width and in what they admit: the struct type has exactly its fields and admits only struct types written in braces … while `extends` admits any struct with the fields" (22-type-conditions.md:296). Under S→S width, `T within struct { x: Int }` would admit `{x, y}`. For shapes, `within struct {…}` and `extends {…}` would then differ only in admitting declared structs, plus the copy-versus-monomorphize distinction.
- A closed struct constraint is future work (§21, 00-future-work-and-open-questions.md:18). Under width the closed form is what an exact struct type is *not* anymore, so `exactly struct {…}` becomes its spelling.

## 2. What would be lost and what would be gained

### Lost (or put at risk)

| Property | No-copy width | Copy-on-fit width |
| --- | --- | --- |
| Soundness of `keyof` / `s[k]` / field loops | lost: runtime keys ⊇ static keys (§1.7) | kept |
| Sendability, inertness, kinds derived from the static type | lost unless dropped fields are constrained (§1.5) | kept; but drops may dispose (§1.5) |
| `==` and map keys consistent with static type | lost: same visible fields, unequal (§1.2) | kept, but `wide == narrow` compares only the narrow fields (§1.2) |
| Encoded JSON is exactly the static type | lost or leaky (§1.3) | kept |
| Field access is a static array index | lost: name lookup or passed offsets (§1.1) | kept |
| No hidden allocation on pass | kept | lost: O(size) copy at each fit, deep through arrays and maps (§3) |
| Values never lose data silently | kept | lost: a round trip through a `{x, y}` parameter returns a value without `z` |
| Unions of shapes stay distinct; one member per value | at risk if width is "below" (§1.10) | kept if width is a conversion, not "below" |
| Joins never drop fields | at risk (LUB, §1.10) | at risk if joins use the conversion |
| Overload sets stable under adding a field | lost (§1.11) | lost (§1.11) |
| Handles, references, invariant positions | unsound for writes (§1.4) | not applicable; stay exact |

### Gained

- Ergonomics: pass a richer record (`Order`) where a narrower one (`{ id: String, total: Int }`) is expected without writing a generic or a literal. This is TS familiarity, and most target users come from TS.
- API evolution: a library can add a field to a struct without breaking callers that pass it where a shape is expected. Today that is a compile error at every D→S site (exact-shape rule, 02-structs.md:70).
- Fewer instantiations: a plain `fn f(p: {x: Int})` taking any wider struct is one function. The generic `fn f<S extends {x: Int}>(p: S)` compiles one entry per `S` (docs/arch/architecture.md:288). The copy option trades code size for a runtime copy; the no-copy option avoids both but needs name-keyed or offset access.
- Encapsulation by projection (copy): converting a struct with `_`-private fields to a shape of its public fields is an explicit way to hand out a view without them. Today `_` fields travel in every whole-value operation (02-structs.md:26).

## 3. Options and their costs

| Option | Semantics | Spec cost | Code cost | Runtime cost |
| --- | --- | --- | --- | --- |
| **A. Implicit width subtyping, no copy** (TS) | `{x, y, z} ≤ {x, y}` as a "below" relation; the value keeps its fields | Rewrites §5.2 (field order, whole-value ops), §4.2 (collapse, joins, conversion into a union), §10.2 (`==`), §7.4/§9.2 (derived kinds would need open-world rules), §11.2 (field loops vs. hidden fields), §17.4 (encode) | Name-keyed field access or offset dictionaries in codegen (`instructions.ts:249`, places); equality and hashing by static type (`equality.ts`, `values/index.ts:215`); validator relaxed (`validation/parts.ts`); every derived kind check made open | Name lookup (V8 hidden classes help only for monomorphic sites); no copies |
| **B. Implicit width by conversion, copy on fit** | Extends §4.1's existing D→S conversion from "fields are that shape" to "fields include that shape"; applies once, inside other types by variance, never through `&` or handles; not a "below" relation, so unions don't collapse | §5.2 "Nominal to shape" one sentence; S→S added beside it; §4.2 states width conversion never collapses or joins; §16 adds "a fit dropping a disposable is an error"; §6.3 ranking places it in the conversion tier | Checker: `rules.exact(expected, shape)` becomes a subset test plus per-field fit (`fit/conversion.ts:118-122`); `pairedParts` `sameNames` → names of `to` (paired-parts.ts:120). Lowering: none for the top level (`rebuiltAs` already projects); part-by-part conversion entries already rebuild arrays and maps (`lowering/functions/fits/parts.ts`) | One allocation per fit; O(n) for `Array<Pixel3>` into `Array<{x, y}>` (prelude `map`), as D→S already costs today |
| **C. Explicit projection** | Width only where written: `x as {x: Int, y: Int}` (`as` already reads "at a wider type it fits", cheat sheet), or a pattern: `const struct{x, y, ..._} = p3` then `struct{x, y}` (expressible **today**) | Small: `as` admits the width conversion, nothing else changes | Same checker change as B, but behind `as` only | Same as B, only where written |
| **D. Copy-on-assign only at declared sites** | B restricted to argument passing and assignment to an annotated target, never inside `Array<…>`/`Map<…>` | Smaller than B; no variance interplay | Checker as B without part-by-part | O(fields), never O(collection) |
| **E. Name-keyed field storage** (for upgradability) | Fields stored by name; any layout readable by any compatible type | §5.2 "Field order" stays for visiting; §14 "Versioning" untouched (code is pinned per instance, so no upgrade path needs it now) | New IR/Definition version (definition.md:20-29); snapshot format change; codegen field access by name; equality by name | Larger values, slower access; pays for a migration story §14 does not have today |
| **F. Row polymorphism** (generic width, the status quo extended) | `S is struct { x: Int }` / proposal 22's `extends { x: Int }`; returns keep the row (`fn setX<S extends {x: exactly Int}>(s: S) -> S`); extension by mapped type (`{ z: Int, [F in keyof(S)]: S[F] }`, §5.2 mapped types) | Already in the spec; gaps: a heterogeneous collection of different `S` needs `any(Trait)` with field requirements (read-only, §8.2) | Already implemented (monomorphized, §8.1) | No copy, no lookup; code size per instantiation |

Notes on the options:
- B and C share one checker change. Lowering is already projection-ready: `rebuiltAs` builds each target field by name, its only invariant being that `to`'s fields are among `from`'s (struct-values.ts:57-78). It is the same unit that pattern rests use.
- B's cost is semantic, not mechanical. Silent field loss, `wide == narrow` comparing narrow, and disposal on drop are the three effects a user can observe.
- A is the only option that needs representation work. It is also the only one under which the struct-constraint openness rules (§9.2:15) would have to be applied to plain types.
- E has no consumer today. JSON already tolerates width on decode (§17.4:38), and snapshots never meet a second layout (§14:30).
- F already covers "functions that take any struct with these fields and give back the same struct" without copying. B and C add only the non-generic, data-losing form.

### Per direction

| Direction | A (no copy) | B (copy) | C (explicit) | Extra blockers |
| --- | --- | --- | --- | --- |
| D→S | needs name-keyed access | extend 02-structs.md:70's "are that shape" to "include it"; annotated-field rule stays (§1.3) | `as` | private `_` fields: dropping them is fine; keeping them under A leaks them through the shape |
| S→S | needs name-keyed access | add S→S beside D→S; unions must not collapse (§1.10) | `as` | proposal 22's `within struct {…}` vs `extends {…}` distinction narrows (§1.13) |
| D→D | needs name-keyed access **and** a nominal subtype declaration (or structural nominals, which breaks "two declarations are two types", 02-structs.md:48) | needs a declared relation (`struct Pixel3 extends Pixel`), since S→D is refused by design ("a shape never fits a struct declaration; a literal builds one") | `Pixel{...p3}` with a widened spread rule | ADL finds a type's own module's functions (§13.1, §5.4); a method of `Pixel` taking `&self` can't take a projected `Pixel3`; trait conformance is per type, never inherited ("A type meets a trait only with its own functions", §8.3:26); `@JsonName`/defaults per declaration must agree; associated types per declaration; shared structs excluded (§1.4) |

## 4. Peers

| Language | Records/structs | Width | How | Notes |
| --- | --- | --- | --- | --- |
| **TypeScript** | structural object types | implicit, no copy | assignability ignores extra properties; **excess property check** only on fresh object literals | Unsound for writes (property covariance); `Object.keys` returns `string[]` because of width; `JSON.stringify` and spreads carry hidden properties; exact types (issue #12936) were requested for years and never added; `satisfies` checks a literal without widening it |
| **Flow** | object types | was implicit; switched to **exact by default** | `{| |}` exact syntax, later exact as default with explicit `{ ..., ... }` for inexact | Evidence that a TS-like language moved away from implicit width for predictability |
| **Go** | nominal structs | none | assignability needs identical underlying types (names, types, tags, order); conversion between struct types with identical fields (tags ignored since 1.8) | Embedding promotes fields and methods but gives no subtyping; width over behaviour only through interfaces (method sets), never fields |
| **OCaml** | records nominal; objects structural | objects: explicit coercion `(o :> <x: int>)`; open object types `< x: int; .. >` (row variable) for polymorphism | methods looked up by hashed label at run time | No implicit subsumption: width is explicit (C) or row-polymorphic (F); records have neither. Polymorphic variants are the sum-type analog |
| **Elm** | structural records | row polymorphism in functions: `{ r \| x : Int }` | value keeps every field; no subtyping, no projection | A type annotation `{ x : Int }` is closed. Field addition and deletion syntax was removed (0.16) for simplicity |
| **PureScript** | structural records over rows | row polymorphism `{ x :: Int \| r }` | `Record.delete`, `Record.union`, `Lacks` and `Union` constraints | Explicit row ops as library functions; compiled to JS objects (name-keyed) |
| **Roc** | structural records | open records `{ x : I64 }a` (row variable) | monomorphized, fields laid out sorted | Closest to Istalang's struct constraints: sorted layout plus monomorphization instead of name lookup |
| **Scala** | case classes nominal; structural refinement types | `{ def x: Int }` refinements | Scala 2: reflection (`reflectiveCalls`, slow); Scala 3: `Selectable` | Width through structural types costs a lookup per access; named tuples (3.x) don't width-subtype each other |
| **Swift** | nominal structs; labeled tuples | none for structs; protocols with property requirements | generics (`some P`, specialized) or existentials (`any P`, witness tables) | Same split as Istalang's struct constraint / `any(Trait)` with fields |
| **Kotlin** | nominal classes | by declared inheritance only (data classes are final) | interfaces with properties | No structural records |
| **Rust** | nominal structs | none | traits (no fields in traits; RFC 1546 postponed); struct update `..base` needs the same type | Width only through generics over traits, monomorphized |
| **F#** | records nominal; anonymous records `{| x = 1 |}` | none implicit | copy-and-update `{| r with z = 1 |}` can **add** fields; no implicit removal | Explicit, copying, additive only |
| **Dart 3** | records, structural | none on named fields (same shape required); depth only | n/a | A recent structural-record design that chose exact width |

Pattern across peers: languages with **value-semantic, positionally laid out** records (Go, Rust, Swift, Dart, Roc, F#) give exact width plus polymorphism by generics or traits. Width as a **relation** shows up where objects are references with name-keyed access (TS, Scala structural types, OCaml objects, PureScript and Elm on JS objects). Among those, OCaml makes it explicit and Flow moved away from implicit width. No peer surveyed does implicit width **with** a copy that drops fields, which is option B. The closest is a coercive subtyping system such as OCaml's explicit `:>`, but that doesn't copy.
