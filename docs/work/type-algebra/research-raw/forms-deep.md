---
description: verified research — every type form the checker represents, with parameters, variance, identity, construction paths and normalization, and where the preliminary scout was wrong; read when designing or reviewing the type-algebra proposal
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, research]
---

# Type forms in the checker, verified

An inventory, not a design. It supersedes `forms.md` (the scout's), whose errors are listed in §7.

- **Tags.** [V] verified by reading the code. [E] verified by a probe run through the CLI (§6). [I] inferred, with the reasoning given.
- **Paths.** Relative to `src/compiler/checker/` unless they start with `src/` or `docs/`. Line numbers are given only for raw construction sites, which have no symbol of their own.
- **Counts.** Counted with `rg`, leaving out `*.test.ts` and `*test-kit*`.

## 0. The findings that matter most

1. **The order of a union's members changes what inference finds** [E]. The type banner says only the type's text reads that order (`types/type/index.ts`). In fact `equalUnion` (`types/inference/equal.ts`) pairs the members that hold variables with the given members by position. So `take<A, B>(s: Shared<Box<A> | Array<B>>)` accepts a `Shared<Box<String> | Array<Int>>` but rejects a `Shared<Array<Int> | Box<String>>`, which is the same type by key.
2. **A mapped struct type's named fields are not put in name order, and its key depends on their order** [E]. `{ b: Int, a: Int, [K in keyof(S)]: S[K] }` is a different type from `{ a: Int, b: Int, [K in keyof(S)]: S[K] }`. Three things combine:
   - `structWritten` (`types/written/key-types.ts`) passes `named` in declaration order;
   - `mappedTypeOf` (`types/traits/struct-keys.ts`) stores it as given;
   - `mappedKeyOf` (`types/identity/type-keys.ts`) keys it without sorting.
3. **Widening is unsound in contravariant positions** [E]. `plainFunctionsWidened` (`types/unions/widening.ts`) makes every function type plain at any depth, a function's parameters included. After `let g = f` with `f: fn(sendable fn() -> Int) -> Int`, the checker accepts `g(k)` with a plain `k`, although `f(k)` is rejected. The checker itself then reports `g = f` as a mismatch.
4. **A union may hold a member that another member already holds** [E]. Normalization merges literals into their base, but never a `keys` type into `String`. So `String | keyof(S)` stays a two-member union and is refused where a `String` is expected, though each of its values is a `String`.
5. **"Invariant" in fitting is not identity** [E]. An invariant position is judged by `isAssignableInvariantly`, which accepts `Never`, the error type and a future of `Never`. So `Shared<Never>` fits `Shared<Int>`.
6. **The alias a type was written through is read as meaning in at least 6 places**, though the type banner says it is carried "only so its text reads as written" [V] (§5.4).
7. **The error type has at least 11 meanings, all under one key, `?`** [V] (§2.16).
8. **About 16 exhaustive switches over the type kinds exist, in 13 files**, not "at least 7" [V] (§4.3).

## 1. The `Type` union

`Type` in `types/type/index.ts` has **16 kinds** [V]:

`primitive | nominal | anonymous | tuple | function | parameter | any | literal | union | associated | field | keys | mapped | match | recursive | error`.

- **The alias every kind carries.** Every kind extends `WrittenThrough { alias?: AliasUse }`. `AliasUse` (`types/type/alias-uses.ts`) is one of:
  - `DeclaredAliasUse {kind:'alias', declaration, arguments}`;
  - `AssociatedUse {kind:'associated', of, name}`;
  - `KeysUse {kind:'keys', of}`.
- **Named groups in the code** [V]:
  - `ComputedType = associated | field | keys | mapped | match` (`isComputed`, `types/type/computed-types.ts`);
  - `isOpaque` = `parameter` or a computed type;
  - `StructValueType = nominal | anonymous`;
  - `PackType = parameter | error`, the type of a function type's `pack`;
  - `Rebuilt = union | recursive | ComputedType`, the kinds `mapChildren` rebuilds through the rules (`types/parts/type-parts.ts`).

### Summary table

Below, "raw" means an object literal of that kind written outside its constructor. Copies made by spreading an existing type (`{...t, alias}`) are left out unless they change the type's structure.

| Kind | Fields | Constructor | Raw sites | Identity key | Substitution | Users write it |
|---|---|---|---|---|---|---|
| primitive | `name` (7) | `primitiveType` + constants | 0 | name | unchanged | yes |
| literal | `value: bigint\|string\|boolean` | `literalType` (also `markType`, `sendType`) | 0 | `=` + `literalText` | unchanged | `"a"`, `-1`, `true`; no Float |
| nominal | `entity`, `arguments` | `nominalType` | 2 | `#<entity id><args>` | arguments mapped | yes |
| anonymous | `origin`, `fields: FieldMember[]` | `shapeType` | 0 | `{name:key,…}` | field types mapped | `{…}`, `struct{…}`; also internal |
| tuple | `elements` | `tupleType` | 3 | `(k,…)` | elements mapped | `(A, B)` |
| function | `mark`, `send`, `parameters: ParameterSlot[]`, `pack?`, `result` | `functionType` (branded) | 0 | `fn<mark,send>(&p,…,...pack)->r` | rebuilt by `functionType` | `fn…`, `Fn<…>` |
| parameter | `declaration: ParameterKey`, `within?`, `meeting?` | `parameterType`, `keyParameter` | 7 + 2 spreads | `'<id>[in within][@meeting]` or `$pos` | replaced; else `within` mapped | `T`, `Self`, `infer T` |
| any | `constraints: {trait, arguments}[]` | none | 3 | `any{…}`, sorted | `substituteAny`, never its own `Self` | `any(A & B)` |
| union | `members` | `unionOf` (rules), `unionOfNormalized` | 1 | `\|<sorted keys>` | `unionOf` again | `A \| B`, `T?` |
| associated | `of`, `name` | `rules.associatedType` | 2 | `<of>.<name>` | reduced again | `T.Data` |
| field | `of`, `key` | `rules.fieldType` | 1 + 2 inside the rule | `<of>[<key>]` | reduced again | `S[K]` |
| keys | `of`, `without` | `rules.keysOf` | 1 + 1 inside the rule | `keyof(<of>)-<JSON without>` | reduced again | `keyof(S)` (with `without` empty) |
| mapped | `origin`, `named`, `parameter`, `keys`, `value` | `rules.mappedType` | 0 + 1 inside the rule | `*{named…,[keys]:value}` | `substituteMapped` | `{[K in …]: …}`; a rest is one too |
| match | `declaration`, `arguments`, `owner?` | `matchUse` | 0 | `match:<decl id><args>`, owner ignored | reduced again | through alias uses |
| recursive | `graph`, `node` | `closeRecursive` | 0 | canonical graph key | `mapRecursive` | indirectly |
| error | `unreduced?` | `errorType` | 3 | `?` | unchanged | no |

## 2. Each form

### 2.1 `primitive`: `{name: PrimitiveName}`

- **Names.** Seven: `Int, Float, Bool, String, Unit, Never, None` (`src/foundation/language/primitives.ts` `primitiveNames`) [V]. They are bound in the binder's universe scope (`src/compiler/binder/module/scope.ts` `primitives`) [V].
- **Constructor.** `primitiveType(name)` (`types/type/primitives.ts`) builds a fresh object on every call, beside the shared constants (`intType`, `neverType`, `noneType`, …). `baseOf` and `mergedLiterals` (`types/unions/union-members.ts`) call it ad hoc, so nothing compares types by object identity [V].
- **Normalization.** None. `Unit` is what `tupleType([])` gives (§2.4).
- **Two representations of one set, which normalization joins one way only** [V]:
  - `Bool` is a primitive, while §4.1 of the spec says "`Bool` is `true | false`". `mergedLiterals` turns `true | false` into `Bool`. Exhaustiveness splits `Bool` back into the constructors `true` and `false` (`ownConstructors` in `constructs/patterns/exhaustiveness/shapes.ts`).
  - `Unit` and `()` work the same way: `tupleType` folds `()` into `Unit`, and exhaustiveness gives `Unit` a tuple constructor.
- **Never.** It is a primitive, not a kind of its own. It is the empty type everywhere, and the empty union is `Never` (`unionOfNormalized([])`).
  - It is special-cased in **28** `isPrimitive(…, 'Never')` calls and **24** uses of `neverType`, not counting its definition or imports [V].
  - Constructors never collapse a product holding `Never`: `(Int, Never)` and `{x: Never}` stay as they are [V].
  - Joining only `Never`s gives `undefined` (no common type), not `Never` (`commonType`, `types/unions/common-type.ts`) [V].
- **None.** Special-cased in **11** `isPrimitive(…, 'None')` calls and **10** uses of `noneType`, not counting its definition or imports [V]. `hasOneValue` treats it as a literal does [V].
- **Variance, substitution.** It has no parameters, and substitution leaves it unchanged (`partsMapped`) [V].
- **Identity key.** The name (`structureKeyOf`) [V].

### 2.2 `literal`: `{value: bigint | string | boolean}`

- **Constructor.** `literalType` normalizes nothing. Its base is derived on demand, never stored (`literalBase`, `baseOf`) [V].
- **Users write it.** Through `LiteralType` nodes. The parser accepts string, integer, `true`, `false` and a negated integer (`parseLiteralType`, `src/compiler/parser/grammar/types.ts`). Resolving one goes through `writtenLiteral(node.value) ?? errorType` (`types/written/resolve-type.ts`), so a Float literal type doesn't exist [V].
- **Merging happens in unions only.** A literal merges into its base when the base is a member, and `true | false` becomes `Bool` (`mergedLiterals`) [V].
- **Marks and sendabilities are literal types, by the spec.** The prelude declares `type Mark = "simple" | "live" | "ista"` and `type Sendability = "sendable" | "inert" | "plain"` (`src/stdlib/prelude/prelude.ista:26`, `:557`), and `markType` and `sendType` are `literalType` [V].
  - Their orders (`markOrder`, `sendabilityOrder`, `types/type/mark-orders.ts`) apply only where a mark or a sendability is compared: a function type's slots, and a qualifier variable. Anywhere else the same literals are unordered values. The banner says so: "They order these two types alone, not their members as subtypes" [V].
- **Identity key.** `=` followed by `literalText`, which quotes a string as JSON, so `="true"` and `=true` never collide [V].

### 2.3 `nominal`: `{entity: NominalEntity, arguments}`

- **What it covers.** A `StructDeclaration`, `SharedStructDeclaration`, `EnumDeclaration` or `ExternStructDeclaration` (`isNominalEntity`) [V]. The well-known types are nominal, recognized by entity (`types/type/well-known.ts`):
  - `Array<gives T>`, `Map<K, gives V>`, `Future<T, K in Persistence>`, `Resolver`, `_Wait`, `Slot<T>`, `Shared<T>`, `_Cell<T>`, `Instance<T>`, `WeakRef`, `Deferred<M in Mark>`, `Result<T, E = Error>`, `Step<T>` and `Range` (prelude);
  - `Holder<M in Mark>` (`src/stdlib/lifetimes/lifetimes.ista:22`);
  - `Set`: not found in `src/stdlib` [V].
- **Fn is never nominal.** `typeOfEntity` turns the prelude's `Fn` into a `function` type (`isFnType`, `fnType`). No path that builds a nominal `Fn` was found [V].
- **Constructor.** `nominalType(entity, args)` checks only the entity's kind. It checks neither the number nor the kinds of the arguments [V].
  - The number of arguments is enforced, and defaults filled, by callers: `typeArgumentsFor` for written types (`types/written/type-arguments.ts`).
  - `substitutionFor` fills a missing argument with `errorType` (`types/parts/substitution.ts`) [V].
- **Raw sites** [V]:
  - `wiring/program/program-checker.ts:430` (`wellKnownType`);
  - `constructs/expressions/structs/structs.ts:222` (`declaredShape`).

  Both have the entity typed `NominalEntity` already, so the check they skip is static [I].
- **A nominal with no arguments stands in for its declaration** [V]. `wellKnownType(declaration, typeArguments = [])` builds `Array`, `Future`, … with no arguments. Two callers use the result only to reach the entity: `wellKnownArguments` (`types/type/well-known.ts`) and `joinedCollection` (`constructs/expressions/collections/joining-literals.ts`).
- **Identity key.** `#<identityOf(entity)><args>` [V]. The binder makes one entity per declaration (`memo(types, declaration, …)` at `src/compiler/binder/entities.ts:265`), so keying by entity agrees with code that compares declarations (`argumentsFit` in `types/fitting/fit/parts.ts`) [V].
- **Variance.** `varianceOf(declaration)` in `types/variance/variance.ts`, kept per declaration in the `variances` entry table (`wiring/program/program-type-rules.ts`) [V]:
  - derived by a fixpoint for structs, enums, aliases and traits (`isDerived`);
  - written for an extern value's type: `gives` is covariant, `takes` contravariant, and no word invariant (`writtenVariance`, `markerVariances`);
  - invariant for a handle (`isHandleDeclaration`) and for a member parameter (`reach` starts it at `'invariant'`);
  - a parameter never used is settled **covariant**: `usages.map(usage === 'unused' ? 'covariant' : …)`. There is no bivariance, so `Phantom<Int>` never fits `Phantom<String>` [V].
  - On a struct or an enum, a written word only asserts the derived variance (`checkVarianceMarkers`, `constructs/declarations/variance-markers.ts`) [V].
- **Substitution.** `partsMapped` maps the arguments and normalizes nothing. Fields and variants are derived on demand (`Checker.fieldsOf`, `variantsOf` in `check.ts`) [V].

### 2.4 `tuple`: `{elements}`

- **Constructor.** `tupleType` (`types/type/primitives.ts`) makes `[]` into `Unit` and keeps a one-element tuple as it is. `tupleElements(Unit)` gives `[]` [V].
- **Raw sites** [V]:
  - `constructs/expressions/literals/tuples.ts:29` (`checkTuple`). It returns `unitType` first for no elements, so it keeps the invariant. The scout called it "a node or form"; it is a `Type`.
  - `wiring/body/constraint-scope.ts:298` (`inputsOf`). It may build `{kind:'tuple', elements: []}`, whose key is `()`, not `Unit`. It uses the tuple as a bag of types: it puts a function's parameter types **and its pack** in it as elements, and hands it to `waitsOn(inputs: Type, given: readonly Type[])` (`types/inference/system-reading.ts`), which only walks `parametersIn`. The `Type`-versus-`Type[]` asymmetry of that signature is the receipt [V]. The effect is harmless, since only the parameters inside are read [I].
  - `src/compiler/lowering/functions/fits/index.ts:100` (`tupled`): one element, built in lowering.
- **The one-element conversion.** `(T,)` and `T` convert into each other, as a whole value only (`tupled` and `untupled` in `types/fitting/fit/index.ts`; spec §4.5) [V].
- **Variance.** Covariant per element, hard-coded in three places, each of the same length [V]:
  - `UsageWalk` (`#each(…, at)`);
  - `fitsByParts` (`sameItems(relation.fits)`);
  - `partPairs` (`zipped`).

  Inference equality compares element by element (`equalParts`).
- **Users write it.** `(A, B)`, `()`. There are no names and no rest items (spec `docs/spec/04-types/05-tuples.md`: "No named tuples"). A pack may stand where a tuple can (spec §8.1) [V].

### 2.5 `anonymous`: `{origin, fields: FieldMember[]}`

- **Constructor.** `shapeType` sorts the fields with `inFieldOrder`, by name. It doesn't check for duplicate names [V]. `origin` is one of `StructType | StructLiteral | DeclaredStruct | RestPattern`, and only the spelled key reads it (`@identityOf(origin)`) [V].
- **`FieldMember`.** It is `{name, type, declared?: {node, module, type}}`, where `declared.type` is documented as "its type there, before any substitution" [V]. The two rebuilders disagree on it [V]:
  - `partsMapped` keeps `declared` as it is;
  - `withPartsTaken` (`types/parts/type-children.ts`), used when closing recursive graphs (`rebuiltFrom`), sets `declared.type` to the rebuilt field type.

  `spelledFieldKey` and `layout/index.ts` read `declared.type`.
- **Variance.** Covariant per field, with the same field names on both sides (no width subtyping) [V]:
  - `UsageWalk` (`#each(…, at)`);
  - `fitsByParts` (`fieldsFit`);
  - `partPairs` (`paired`).

  A nominal struct converts into its shape (`Fitting.shapeOf`); a shape never converts into a nominal struct (fit banner).
- **Users write it.** `{x: Int}` and `struct{…}` literals. Internally it is also the value behind a shared struct, the shape a nominal struct converts into, a reduced mapped type, and a reduced rest [V].

### 2.6 `function`: `{mark, send, parameters: {type, reference}[], pack?: PackType, result}`

- **Constructor.** `functionType` (`types/type/function-types.ts`) is the only builder; the brand `[builtFunctionType]` holds it to that, with one `as FunctionType` cast. Every other site copies an already-built value (`aliasedAs`, `unaliased`, `widened`, `withTypeChildren`) [V].
  - **Normalizes:** a pack bound to a tuple flattens into parameters taken by value; `Unit` flattens into none; anything else that is not a pack or the error type leaves `pack: errorType` [V].
  - **Doesn't normalize:** it never checks that `mark` and `send` are members of `Mark` and `Sendability` or variables. `fnType` defaults a missing `Kind` or `Send` to `errorType` [V].
- **Async.** No field holds it: `async fn(A) -> R` is `fn(A) -> Future<R, K>` (`headResult`) [V].
- **`&T` is not a type.** `ReferenceType` resolves to its referent (`ReferenceType: referent`, `types/written/resolve-type.ts`), and the `&` lives in `ParameterSlot.reference` [V].
- **Variance per slot, encoded in five places** [V]:

  | Slot | `UsageWalk.#function` | `fitsByParts` (`functionFitsByParts`) | `partPairs` (`functionPairs`) | identity (`assignableWith`) | inference (`equalParts`) |
  |---|---|---|---|---|---|
  | parameter by value | contravariant | contravariant (`fits(taken, given)`) | other's into own | `sameType` | equal |
  | `&` parameter | invariant | `same` | skipped | `sameType` | equal |
  | pack | contravariant (`flipped(at)`) | the whole function compared with `same` when either side has a pack | n/a | `sameType` | equal |
  | result | covariant; for a future, its value covariant and its mode invariant | `resultFitOf` | value, or into the future's value | `resultAssignable` | equal, or the given result is `Never` |
  | mark | invariant | ordered by `markOrder` | n/a | `kindAdmits` (`isAssignable`) or `sameType` (`isAssignableInvariantly`) | equal |
  | send | invariant | ordered by `sendabilityOrder` | n/a | `sendFits` or `sameType` | equal |

  - `UsageWalk` treats a pack as contravariant, while fitting requires it to be the same. The difference is dead code [I]: the spec says "a struct, enum, trait or alias takes none" pack (`docs/spec/08-generics-and-traits/01-generics.md`), and `#meet` counts only the declaration's own `TypeParameter`s.
  - Inference equality takes a result of `Never` where another result is expected (`results: equalTypes || isPrimitive(other, 'Never')`), while `sameType` does not [V].
- **Identity key.** `fn<mark,send>(&p,…,...pack)->result`, the mark and sendability keyed whole [V].

### 2.7 `parameter`: `{declaration: ParameterKey, within?: Type, meeting?: {pattern, constraint}}`

- **`ParameterKey`.** One of six kinds [V]:
  - `TypeParameter`, including a pack, a member parameter, and an `infer` variable (`InferType.parameter`);
  - `TraitDeclaration`, standing for `Self`;
  - `FieldHeader`, a field loop's key;
  - `RestPattern`, a rest's key;
  - `TypeAliasDeclaration`, a recursive alias's placeholder while its group closes (`namedType`);
  - `Placeholder {kind:'Placeholder', node}`, a constraint scope's variable.
- **Inference variables are a seventh, unnamed key: a shallow copy of a declaration node** [V].
  - `twinOf` builds `{...parameter}`, so the copy keeps `kind: 'TypeParameter'`, `isPack` and `memberOf`. The module-level WeakMaps `twins` and `standing` (`types/inference/variables.ts`) map it back (`standingFor`).
  - Code that reads a key by its shape therefore takes a variable for its parameter. `isPack` reads `declaration.isPack`, and `isMemberParameter` reads `declaration.memberOf`.
- **Constructors** [V]:
  - `parameterType` (`types/written/resolve-type.ts:162`) and `keyParameter` (`types/type/index.ts:252`, which sets `within`);
  - **7 raw literals:** `types/properties/value-kinds.ts:62`, `rules/kinds/data-kinds.ts:210`, `types/inference/variables.ts:81`, `:82`, `:156`, `types/written/written-matches.ts:113`, `rules/placeholders.ts:30`;
  - **2 spreads that add a field:** `variables.ts:90` (`{...variable, within}`) and `written-matches.ts:98` (`{...type, meeting}`).
- **The same type is spelled in many places** [V]. "A declaration's own type with its parameters open" is written out by hand in at least 6 places, with no helper:
  - `resolution/conformance/met-instantiations/index.ts:162`;
  - `rules/kinds/data-kinds.ts:210`;
  - `types/properties/value-kinds.ts:62`;
  - `lookup/denotations/named.ts:93`;
  - `constructs/declarations/functions/signatures.ts:284`;
  - `constructs/declarations/aliases/recursive-bodies.ts:70`.
- **Identity key.** `'<identityOf(declaration)>` followed by `in <key(within)>` and `@<identityOf(meeting.pattern)>`. Where `positions` are given (comparing overload signatures, `clashes.ts`), the key is `$<position>`, which **drops `within` and `meeting`** [V].
- **Substitution.** The parameter is replaced if the substitution has it; otherwise `within` is mapped (`mapChildren`).
  - `meeting` is never substituted, and `typeChildren` never yields the types inside `meeting.constraint`. Those types are hidden from `parametersIn`, `errorIn` and keys. The banner justifies it: "Every use of the alias substitutes the subject" [V].
  - `restored` (`variables.ts`) maps a variable back to a bare `{kind:'parameter', declaration}`, without the parameter's `within` [V].
- **Variance.** `UsageWalk.#meet` joins the usage into the declaration's own `TypeParameter` only. It never walks `within` [V].
- **Member-ness has three readers** [V]:
  - `isMemberParameter` (`types/type/index.ts`, private): `within`, or `declaration.memberOf`;
  - `Fitting.memberUnionOf` (`wiring/program/program-type-rules.ts`): `within`, else the checker's union for a `TypeParameter`, else an associated type's member union;
  - `variance.ts` `reach`: `parameter.memberOf`.

  The reuse index says readers holding the type use `Fitting.memberUnionOf`, "never the declaration's or its node kind". The first and third readers break that rule, as `types/` cannot reach `Fitting` [I].

### 2.8 `any`: `{constraints: {trait: TraitDeclaration, arguments}[]}`

- **No constructor.** It has 3 raw sites [V]:
  - `types/traits/any-types.ts:46` (`resolveAnyType`), which rejects a repeated trait and a trait that is not object safe, then returns `errorType`;
  - `types/traits/constraints.ts:164` (`traitAsAny`), which turns an argument equal to `on` into `Self`;
  - `resolution/conformance/union-traits.ts:136` (`traitCallsOn`).

  The second and third check neither duplicates nor object safety, and both build one constraint.
- **Users write it.** The parser always reads at least one trait (`parseAnyType`), so an `any` with no constraint (a top type) cannot be written [V].
- **Normalization** [V]:
  - The set is normalized only by the key, which sorts the `trait<args>` strings. It never deduplicates.
  - The spelled key keeps the written order.
  - In a union, an `any` member never absorbs another `any` (`absorbingMember` returns `undefined` for an `any` member), so `any(A) | any(A & B)` stays two members.
- **Binding.** Each `trait` is also the `ParameterKey` of that trait's `Self`. `boundParameters` returns them, `parametersIn` leaves them out, and `substituteAny` removes them from the substitution [V].
- **Variance.** Each trait's derived variance, composed (`UsageWalk.#arguments`; `argumentsFitAs` through `constraintFits` in `types/fitting/fit/index.ts`). A trait's receiver is invariant (`HeldPart.at`, `partsOf`) [V].

### 2.9 `union`: `{members}`

- **Constructors** [V]:
  - `unionOf(members, rules)` (`types/unions/unions.ts`): flattens nested unions, and a recursive type whose body is a union (`memberTypesOf`); then `normalizedMembers`; then `unionOfNormalized`; then `folded`.
  - `unionOfNormalized(members)`: no rules. It gives `Never` for no member, the member for one, and the raw `{kind:'union', members}` for more (`unions.ts:63`). It trusts its caller that the members are normalized against each other.
  - The raw `{kind:'union', members: children}` at `types/identity/recursive-types.ts:375` (`rebuiltFrom`), when the children hold recursion; closing normalizes it later.
- **`normalizedMembers` does, in order** (`types/unions/union-members.ts`, one home also run on term-graph slots by `TermGraph#flatten`) [V]:
  1. The first error member becomes the whole union.
  2. Duplicates by key go, and so does `Never`.
  3. A literal merges into its primitive base when the base is a member; `true | false` becomes `Bool`.
  4. An `any` member absorbs every non-`any` member it `absorbs`, or whose base it absorbs, through a memoized entry whose stand-in on a cycle is `false`.
- **It doesn't** [V]:
  - merge `keys` into `String` (`mergedLiterals` returns any non-literal member as it is; [E] §6.4);
  - merge subtypes: `fn() | sendable fn()`, a nominal struct and its shape, `any(A)` and `any(A & B)`, a member parameter `K in "a" | "b"` and `"a"`;
  - collapse `Never` products.
- **Order.** Members keep the order they were first written in. `typeKey` sorts them; `spelledKey` keeps them.
  - Code that reads the order as meaning: `equalUnion` pairs positionally ([E] §6.2); `normalizedMembers` keeps the *first* error, with its `unreduced` cause; `absorbingMember` finds the *first* absorbing `any` [V].
- **Optional.** `optionalOf(t) = unionOf([t, None])` [V]. Six functions read optionals:
  - `optionalInner`, `presentType` (`unions.ts`);
  - `presentPart`, `optionalOver`, `withinOptional` (`types/unions/common-type.ts`);
  - `insideOptional` (`types/unions/inside-optional.ts`).

  `optionalInner(` is called **10** times (11 lines with its definition). `presentType` and `presentPart` disagree (§5.1).
- **Variance.** Covariant per member (`UsageWalk`). In fitting, a union fits member by member [V].

### 2.10 `associated`: `{of, name}`

- **Rule.** `associatedTypeOf` (`types/traits/known-constraints.ts`). On a known nominal, the declaration's alias is substituted and written through `AssociatedUse`. On an opaque type it is the raw `{kind:'associated', of, name}` (`:207`). It is the error type when `of` declares none. Expanding one that is under way again gives `{kind:'error', unreduced:{use, cause:'expandsItself'}}` (`:218`) [V].
- **Raw sites outside the rule** [V]:
  - `constructs/declarations/type-parameters.ts:235` (`self` of an associated bound, built around `associatedType` entirely);
  - `wiring/program/program-type-rules.ts:176` (`openWhileUnsolved`).
- **One object is both a type and a spelling** [V]. At `known-constraints.ts:212`, `const use = { kind: 'associated', of, name } as const` serves as an `AssociatedUse` alias (`aliasedAs(instance(), use)`) and as `UnreducedUse.use`. `AssociatedOfType`, the `Type`, has the very same fields.
- **Entry key.** The entry table keys an associated type by **spelling**, `${spelledKey(of)}.${name}`. Its cycle stand-in is `errorType` (`program-type-rules.ts`) [V].
- **Substitution.** Reduced again through the rules. A type whose *alias* is an `AssociatedUse` is substituted by recomputing it from the alias: the top of `substitute` returns `rules.associatedType(substitute(alias.of), alias.name)` and discards the type's own structure [V].

### 2.11 `field`: `{of, key}`

- **Rule.** `fieldTypeOf` (`types/traits/struct-keys.ts`) gives [V]:
  - a known struct's field type;
  - the union of the field types for a union key;
  - `Never` for a `Never` key;
  - the exact type the constraint gives, or else the opaque `{kind:'field'}` (`:235`, `:261`, `opaqueFieldType`);
  - error otherwise.
- **Raw site outside the rule.** `program-type-rules.ts:180` [V].

### 2.12 `keys`: `{of, without}`

- **Rule.** `keysOf` (`struct-keys.ts`) [V]:
  - On a struct type (a `StructDeclaration` or a shape; never a shared or extern one) it gives a union of String literals, aliased `{kind:'keys', of}` only when `without` is empty.
  - On a mapped type, its named literals and its keys less `without`.
  - On an opaque type with struct constraints, the named literals plus `{kind:'keys', of, without: inNameOrder([...named, ...without])}` (`:97`).
  - Otherwise the error type.
- **Raw site outside the rule.** `program-type-rules.ts:186` builds `{kind:'keys', of, without}` with the caller's `without`, unsorted [V]. The banner says "in name order", and the key is `JSON.stringify(without)`, which depends on order. Callers such as `withoutKeys` pass `[...member.without, ...names]` unsorted. So two equal `keys` types reached that way may get different keys [I: needs a variable left open; not probed].
- **A literal-like form.** `baseOf(keys) = String`; `literalsBase`, `isLiteralLike` (`types/unions/equality.ts`) and fitting (`fit/index.ts`) treat it as a set of String literals. `kind === 'keys'` appears 14 times [V].
- **Users write it.** `keyof(S)`. A non-empty `without` is internal; `typeText` prints it `keyof(S) except "a" | "b"`, and the parser has no `except` [V].

### 2.13 `mapped`: `{origin: StructType | RestPattern, named, parameter: TypeParameter | RestPattern, keys, value}`

- **Rule.** `mappedTypeOf` (`struct-keys.ts:290`). With keys that are all String literals or `Never`, it gives `shapeType(origin, [...named, ...mapped])`, sorted. Otherwise it gives the raw `{kind:'mapped', ...parts, value}` (`:301`) with `named` **as given** [V].
- **Builders.** `structWritten` (`types/written/key-types.ts:94`) passes `named` from `declaredFields`, which keeps declaration order (`validFields`). `restType` (`constructs/patterns/walk/kinds/struct-fields.ts`) passes `named: []` [V].
- **Identity key.** `mappedKeyOf` keys `named` in stored order, and its own parameter by binding depth (negative positions). So a renamed parameter makes the same type ([E]), and reordered named fields make another ([E] §6.1).
- **Substitution.** `substituteMapped` removes the parameter it binds, then calls `rules.mappedType(parts, outer)`. The `parts` it passes is `{...type, …}`, so its `kind` and `alias` also reach the rule's spread [V].

### 2.14 `match`: `{declaration: AliasDeclaration, arguments, owner?: NominalEntity}`

- **Constructor.** `matchUse` (`types/written/type-match.ts:105`) is the only builder. `AliasDeclaration` is `TypeAliasDeclaration | AssociatedType` [V].
- **Reduction.** `TypeMatchReductions.reduce` (`resolution/type-matches/type-matches.ts`), through `rules.matchType`. It gives:
  - the first case that matches, unions distributed;
  - the opaque `match` type while undecided;
  - `{kind:'error', unreduced}` for `unmatched`, `itself` (`:381`) and `holdsItself` (`:389`).

  Its recursive uses close into `recursive` types [V].
- **Identity key.** `match:<identityOf(declaration)><args>`. It **ignores `owner`** (`useKeyOf`) [V]. `owner` follows from the declaration: an associated type's declaring entity [I], so it is derived data stored beside the declaration.
- **"A use of a match alias" has three shapes** [V]:
  - `MatchType` (`declaration, arguments, owner`);
  - `RecursiveUse` (`types/type/index.ts`: `declaration, arguments`), carried in `UnreducedUse`;
  - `MatchUse` (`type-matches.ts`: `declaration, typeArguments`).

  `unreducedUse` and `holdingItself` convert `typeArguments` into `arguments`. `RecursionVerdict {kind:'recursive', origin, use}` (`type-matches.ts:82`) is no `Type`; it only reuses the word.

### 2.15 `recursive`: `{graph: {nodes, types, labels}, node}`

- **Constructor.** `closeRecursive` (`types/identity/recursive-types.ts`) is the only place a graph is built (`types.push({kind:'recursive', …})` at `:293`). The graph is minimized and equi-recursive; its computed types over nodes are reduced and closed again, with a limit of `mostReducedTerms = 256` [V].
- **Copies with an alias.** `folded` (`types/identity/folding.ts:24`) and `mapRecursive` (`:362`) copy a node with an alias [V].
- **Identity key.** The canonical key of a minimized term graph (`canonicalKey`, `types/identity/recursive-terms.ts`), kept per pre-key per graph (`keptCanonicalKey`). `structureKeyOf` refuses a `recursive` type (`unreachable`), so every key goes through `holdsRecursion` first [V].
  - `canonicalKey` normalizes unions **again** while keying, with `absorbs: () => false`. So a type holding recursion keys up to union normalization, while one holding none keys its stored members as they are [V]. The two differ only for unions that were not normalized, such as raw ones [I].
- **Unfolding.** `unfolded(` is called **44** times (45 lines with its definition); a caller must unfold before it reads the kind [V].
- **Substitution.** `mapRecursive` maps the graph's parts and labels, then closes again [V].
- **Variance.** `UsageWalk.#recursive` walks the unfolded body once per node and position [V].

### 2.16 `error`: `{unreduced?: UnreducedUse}`

- **Sites.** The constant `errorType`, and raw literals at `known-constraints.ts:218` and `type-matches.ts:381` and `:389` [V].
- **Identity key.** Always `?`; the spelled key adds the cause [V]. `aliasedAs` never aliases it [V]. `kind === 'error'` appears **84** times [V].
- **Meanings found** [V]:
  1. A diagnostic explained it (the banner).
  2. `unmatched`.
  3. `itself`.
  4. `holdsItself`.
  5. `expandsItself`.
  6. A missing type argument (`substitutionFor`; `fnType` defaults).
  7. A pack bound to something that is no tuple (`functionType`).
  8. No associated type, field or keys (the rules' `errorType`).
  9. **Not known yet**: `openWhileUnsolved` (`program-type-rules.ts:200`) reads a rule's `error` as "inputs hold open variables" and gives back the unreduced type.
  10. The cycle stand-in of the associated-types entry (`cyclic: { standIn: () => errorType }`).
  11. "Names one type, bounds nothing" (`memberUnionOf` in `struct-keys.ts`).
  12. No prelude (`wellKnownOf` gives `errorType` with no report).

  Meaning 9 contradicts the banner's "a type a diagnostic has already explained" [V]; meanings 6 and 12 need no diagnostic [I].
- **Normalization.** It absorbs a whole union [V].

## 3. Other things acting as types

| Thing | Where | Role | Notes |
|---|---|---|---|
| `Constraint {trait, arguments}` | `types/type/index.ts` | a bound, and an `any`'s element | both `sameConstraint` (identity) and `sameConstraintSpelled` exist [V] |
| `StructConstraintModel {named, others}`, `EntryRule`, `ConstraintSet`, `AssociatedBounds` | `types/type/struct-constraint.ts` | struct bounds, and intersections as bounds | `named` is put in field order at `traits/struct-constraints.ts:66`. **Only spelled equality exists** (`sameStructConstraint` uses `sameTypeSpelled`); there is no identity-level comparison [V] |
| `AliasUse`, `RecursiveLabel` | `types/type/alias-uses.ts` | spelling, read as meaning (§5.4) | `DeclaredAliasUse.arguments: []` means both "a non-generic alias" and "a generic alias named whole, its parameters open" (`typeOfEntity`) [V] |
| `UnreducedUse`, `RecursiveUse`, `MatchUse` | `types/type/index.ts`, `type-matches.ts` | why a use names no type | see §2.14 |
| `ParameterSlot {type, reference}` | `types/type/index.ts` | `&T` | the reference lives only here [V] |
| `PackType`, `RestSlot {array\|pack}` | `index.ts`, `function-types.ts` | variadics | a pack is a `parameter` whose `declaration.isPack` is set [V] |
| `AwaitedType {value, mode}` | `function-types.ts` | what awaiting a future gives | read by `UsageWalk` too [V] |
| `QualifierOrder`, `QualifierParameter` | `types/type/mark-orders.ts` | the orders of marks and sendabilities | `sameMark` is a second identity for marks, called from `type-text.ts` and `function-kinds.ts` [V] |
| `FieldPassType`, `PassVisits` | `contexts/passes.ts` | types per pass of a field loop | — |
| `CasePatternForm {any\|type\|struct}` | `types/written/type-match.ts` | a type `match` case's pattern | — |
| `ConstructorOf`, `WitnessShape` | `constructs/patterns/exhaustiveness/` | a type as a sum of constructors | `Bool` gives true and false; `Unit` and tuples give `tuple`; a union gives `member:<typeKey>`; an `Array` gives lengths. This is a parallel decomposition [V] |
| `Variance`, `Usage` | `types/variance/lattice.ts` | `unused ⊏ co, contra ⊏ invariant` | no bivariant [V] |
| `DerivedForm` | `surface/json-form.ts` | codec forms | — |
| lowering's `TypeReference`, extern key types | `src/compiler/lowering/tables/type-table/index.ts`, `extern-keys.ts` | the Definition's types | two more full switches over the kinds; `extern-keys` names a recursive type by its alias or label [V] |

## 4. Cross-cutting machinery

### 4.1 Identity

- **One key.** `sameType` is `a === b || typeKey(a) === typeKey(b)` (`types/identity/identity.ts`) [V].
- **Four ways to key a type, all through `structureKeyOf`** [V]:
  - `typeKey`;
  - `typeKey` with `positions`, not memoized;
  - `keyWith` with an `IdentitySpelling` (lowering's table keys);
  - `spelledKey`, through `spelledKindKey`, which overrides `recursive|error|anonymous|any|union|mapped`.
- **Other equalities beside the key** [V]:
  - `equalTypes`, structural with variables (`types/inference/equal.ts`);
  - `sameMark`;
  - `UnfoldingPairs.relate`;
  - `isKeyWithin`, a subset test over `keys.without`;
  - `sameStructConstraint`, spelled only.
- **Module-level state** [V]:
  - `type-keys.ts`: `identities` and the counter `numbered`, plus caches `ownKeys`, `canonicalKeys`, `spelledKeys`, `spelledGraphs`;
  - `type-text.ts`: `printing` and `let together`;
  - `inference/variables.ts`: `twins` and `standing`, which give a variable its identity, not merely a cache. The scout missed these.

### 4.2 Substitution and rebuilding

- **`substitute`** (`types/parts/substitution.ts`) dispatches on [V]:
  1. an associated alias: recompute from the alias;
  2. `parameter`;
  3. `any`;
  4. `mapped`;
  5. anything else, through `mapChildren`, which goes through `rebuiltBy` (`union` to `unionOf`, `recursive` to `mapRecursive`, computed to `reducedComputed`) or `mapParts`.
- **Re-reduction.** A computed type is reduced again even when no part changed [V].
- **Two rebuild switches that disagree** [V]:

  | | `partsMapped` (`types/parts/type-parts.ts`) | `withPartsTaken` / `withListedParts` (`types/parts/type-children.ts`) |
  |---|---|---|
  | alias | kept | stripped |
  | `FieldMember.declared.type` | kept | replaced |
  | a function's pack rebuilt as a tuple | flattened by `functionType` | `unreachable` |
  | union | not handled (`mapChildren` does) | `unreachable` |

  The reuse index records this as known debt (finding 12).

### 4.3 Exhaustive switches over the kinds

Files with 8 or more `case '<kind>':` labels [V]:

| File | Labels | Switches |
|---|---|---|
| `types/parts/type-children.ts` | 31 | 3 |
| `types/identity/type-keys.ts` | 24 | 2 |
| `types/type/type-text.ts` | 18 | |
| `types/parts/type-parts.ts` | 18 | |
| `src/compiler/lowering/tables/extern-keys.ts` | 18 | |
| `rules/boundary/json-forms.ts` | 17 | |
| `types/traits/disposable.ts` | 16 | |
| `types/properties/held.ts` | 16 | |
| `types/properties/finiteness.ts` | 16 | |
| `src/compiler/lowering/tables/type-table/index.ts` | 14 | |
| `types/variance/usage-walk.ts` | 8 | |
| `types/traits/known-constraints.ts` | 8 | |

`types/parts/computed-reduction.ts` also switches over the computed kinds. Counting the Type-kind switches in these files (`typeChildren`, `withPartsTaken` and `withListedParts`; `structureKeyOf` and `spelledKindKey`; one or two in each other file), that makes about 16 switches in 13 files that a new kind must touch.

### 4.4 Variance, per form

- **Declared or derived** only for declarations: `varianceOf` (§2.3).
- **Hard-coded per form in five encodings** [V]:
  - `UsageWalk.walk`, which derives variance;
  - `fitsByParts`, which fits;
  - `partPairs`, which lowering and lifetimes rebuild values by;
  - `equalParts`, inference equality;
  - `assignableWith` and `functionFits`, identity.
- **Where they agree.** On tuple, shape and union covariance [V].
- **Where they disagree** [V]:
  - a mark or a sendability is invariant in `UsageWalk` and ordered in fitting;
  - a pack is contravariant in `UsageWalk` and "same" in fitting.
- **A computed type is invariant.** `UsageWalk`'s default case; fitting compares it only exactly [V].
- **"Invariant" in fitting** means `isAssignableInvariantly`: error, `Never`, a future of `Never`, `sameType`, or `functionFits` with marks and sendabilities exact (`types/fitting/fit/index.ts:183`, `:423`, `:494`) [V, E §6.3].

## 5. Flags

### 5.1 Duplicated logic: two ways to answer one question

1. **The join of a union** is built four ways [V]:
   - `unionOf`;
   - `TermGraph#flatten` (the same rules, over slots);
   - `unionOfNormalized`, which trusts its caller;
   - a raw union in `rebuiltFrom`.
2. **What a type holds beside `none`** has two answers that disagree [V]:

   | | `presentType(t, rules)` (`unions.ts`) | `presentPart(t)` (`common-type.ts`) |
   |---|---|---|
   | `None` | `Never` | `undefined` |
   | `Int` | `undefined` | `Int` |
   | inner type | unfolded | not unfolded |
   | `None` taken by an `any` member | handled | not handled |
3. **`insideOptional` is exported twice with two meanings** [V]: a diagnostic in `types/unions/inside-optional.ts`, and code emission in `src/compiler/lowering/values/optionals.ts`. The AGENTS rule is "an exported name has one meaning".
4. **Widening has at least four entry points with different depth rules** [V]:
   - `widened`: a top-level literal, and functions at any depth;
   - `joinWidened`: a literal union or a member parameter to its base, plus `widened`, inside an optional;
   - `deeplyWidened`, `insideWidened` and `wholeWidened` (`rules/agreement.ts`): literals at any depth except a union's members;
   - `literalOrBase`.
5. **The variance of each form** is encoded five times (§4.4).
6. **A type is rebuilt from its parts** by two switches (§4.2), and switched over by kind about 16 times (§4.3).
7. **"A use of a match alias"** has three shapes (§2.14). **"The associated type `name` of `of`"** has two (`AssociatedOfType` and `AssociatedUse`) of identical fields (§2.10).
8. **"A declaration's own type with its parameters open"** is written out in at least 6 places (§2.7).
9. **The `true | false` and `()` sets.** Each is joined into a primitive by normalization and split again by exhaustiveness (§2.1).
10. **"Is a member parameter"** has three readers (§2.7).

### 5.2 Punning

1. **`ParameterKey`.** Six declaration kinds, plus inference variables, which are shallow copies of syntax nodes impersonating their originals (§2.7).
2. **`error`.** At least 11 meanings under one key (§2.16), "not known yet" among them.
3. **`AliasUse`.** Spelling, read as meaning (§5.4).
4. **A nominal type with no arguments** stands for its declaration (§2.3).
5. **A tuple as a bag of types**, a pack among its elements (`inputsOf`, §2.4).
6. **`DeclaredAliasUse.arguments: []`** means two things (§3).
7. **A literal type** is a plain value in one position and an ordered qualifier in a function slot (§2.2). This is by spec; the pun is in the orders.
8. **One object literal** is both an `AssociatedUse` and an `UnreducedUse.use` (`known-constraints.ts:212`).
9. Not puns, though the scout listed them [V]:
   - `Never` has one meaning throughout, the empty type;
   - `RecursionVerdict.kind: 'recursive'` only shares a word.

### 5.3 Normalization split between a constructor and its callers

| Form | Constructor does | Left to callers, or not done at all |
|---|---|---|
| nominal | entity kind | argument count (`typeArgumentsFor`); missing arguments become error (`substitutionFor`); 2 raw sites |
| tuple | `()` to `Unit` | 3 raw sites, one of which can give `()` |
| any | — | deduplication and object safety only in `resolveAnyType`; set semantics only in the key |
| parameter | — | `within` and `meeting` added by spreads at 2 sites; 7 raw sites |
| keys | name order in `struct-keys.ts:97` | not in `openWhileUnsolved` |
| mapped | name order only once reduced to a shape | not while opaque (§2.13) |
| computed | the rule reduces | the opaque type is built at 2–4 sites per kind, and the `open` fallback by `program-type-rules.ts` |
| union | `unionOf` | `unionOfNormalized` callers; `rebuiltFrom` normalizes later at closing; keying normalizes again (§2.15) |

### 5.4 Invariants a banner claims but the code doesn't enforce

1. **"no value sits in two members"** (`types/type/index.ts`, `unions.ts`): fails for `keys` and `String` [E], for `fn` and `sendable fn`, for a nominal and its shape, for `any(A)` and `any(A & B)` [V].
2. **"Its members keep the order they were first written in, which only its text reads"** (`types/type/index.ts`): `equalUnion` reads it [E]; `normalizedMembers` keeps the first error; `absorbingMember` finds the first `any` [V].
3. **"every type carries the alias … only so its text reads as written"** (`types/type/index.ts`). The alias is read as meaning by [V]:
   - `substitute`, which recomputes from an associated alias;
   - `givesNothing`, which makes inference blind behind an associated alias;
   - `keysOwner` (`types/written/key-types.ts`), which reads a `keys` alias;
   - `usesIn` (`resolution/type-matches/implied-constraints.ts`), where alias arguments imply constraints;
   - `folded`, which folds only into labelled nodes;
   - lowering's `extern-keys.ts`, which names a key type by alias.

   `alias-uses.ts`'s own banner admits the inference case, so the two banners contradict each other.
4. **"`error` stands for a type a diagnostic has already explained"**: broken by `openWhileUnsolved` and `wellKnownOf` (§2.16) [V].
5. **MappedType "its `named` fields, in name order"**: broken [E].
6. **KeysType "`without` … in name order"**: broken at `openWhileUnsolved` [V].
7. **FieldMember "its type there, before any substitution"**: `withPartsTaken` overwrites it [V].
8. **`tupleType` "`()` and `Unit` are one type wherever either is written"**: holds for written types. `inputsOf` builds `()` internally [V].
9. **Widening (§4.3): "A refined value is a value of the widened type as it is"**: false for a function type in a contravariant position [E].
10. **Hold** [V]:
    - `FunctionType`'s "Only `functionType` builds one";
    - `RecursiveType`'s "Only closing … builds one";
    - lowering never meets an opaque kind (`type-table/index.ts` calls `unreachable` for `parameter|associated|field|keys|mapped|match|error`).

## 6. Probes

The CLI is `node dist/cli/main.js check main.ista`. `dist` was built 2026-11-19 18:38 local time, after the last commit touching `src/compiler/checker` (2026-11-19 13:37 +0300). The working tree changes docs only.

1. **Mapped named order** (§0.2).

   ```ista
   fn swapped<S is struct { a: Int, b: Int }>(x: { b: Int, a: Int, [K in keyof(S)]: S[K] }) -> { a: Int, b: Int, [K in keyof(S)]: S[K] }:
     return x
   ```

   It gives `error 5001: Expected { a: Int, b: Int, [K in keyof(S) except "a" | "b"]: S[K] }, found { b: Int, a: Int, …: S[K'] }`. As controls, these pass:
   - the same order with the parameter renamed `J`;
   - `{b, a}` against `{a, b}` as shapes;
   - `true | false` against `Bool`;
   - `()` against `Unit`;
   - `keyof(S)` against `keyof(S)`.
2. **Union order and inference** (§0.1).

   ```ista
   fn take<A, B>(s: Shared<Box<A> | Array<B>>) -> Int
   ```

   Given `Shared<Box<String> | Array<Int>>` it passes. Given `Shared<Array<Int> | Box<String>>` it gives `error 5002: No 'take' takes (Shared<Array<Int> | Box<String>>)`.
3. **Never in an invariant position.** `fn f(s: Shared<Never>) -> Shared<Int>: return s` reports nothing.
4. **`keys` and `String`.** `fn g<S is struct>(x: String | keyof(S)) -> String: return x` gives `error 5001: Expected String, found String | keyof(S)`.
5. **Widening a parameter** (§0.3).

   ```ista
   fn widenParam(f: fn(sendable fn() -> Int) -> Int, k: fn() -> Int) -> Int:
     let g = f
     g = f
     return g(k)
   ```

   - `let g = f` reports nothing.
   - `g = f` gives `Expected fn(fn() -> Int) -> Int, found fn(sendable fn() -> Int) -> Int`.
   - `g(k)` is accepted, while the control `f(k)` gives `Expected sendable fn() -> Int, found fn() -> Int`.

## 7. Where the scout (`forms.md`) was wrong or incomplete

**Wrong**

- **`type-match.ts:105/118` as raw opaque constructions.** `:105` is `matchUse`, the constructor itself. `:118` builds a `RecursiveLabel`, an `AssociatedUse`, which is no `Type`.
- **`literals/tuples.ts:29` as "a node or form".** It is a `Type` construction, with `Unit` guarded.
- **`partPairs` as fitting's second encoding of variance.** Fitting uses `fitsByParts` (`fit/parts.ts`); `partPairs` is what lowering and lifetimes read. Inference adds `equalParts`. That makes five encodings, not two.
- **`argumentsFitAs` at `fitting/fit/index.ts:499`.** It is defined in `fit/parts.ts`; `constraintFits`, at `fit/index.ts:490`, uses it.
- **The union key "sorted member keys, `|`-joined".** It is `|<k1,k2>` (`unionKeyOf`).
- **"Adding a kind touches at least 7 switches".** It touches about 16, in 13 files (§4.3).
- **Users writing a `parameter`: "only TypeParameter / Self".** `infer T` is one too.
- **`Never` as a pun.** Its meaning is consistent; the problem is spread special-casing, with no central rule for the bottom type.
- **Counts.** `kind === 'error'` appears 84 times, not 83. `Never` is 28 `isPrimitive` calls and 24 uses of `neverType`, not "31". `None` is 11 `isPrimitive` calls and 10 uses of `noneType`, not 12. `unfolded(` is 44 calls; the scout's 45 counted the definition.
- **`Slot` and `Resolver`.** Through the reuse line it quoted, it implied both are `extern shared struct`. Both are `shared struct` (`prelude.ista:592`, `:199`).

**Missed**

- §0.1 through §0.5, with probes;
- the `match` key ignoring `owner`;
- the three shapes of "a match use";
- the `AssociatedUse` and `AssociatedOfType` pun;
- the nominal with no arguments as an entity handle;
- `inputsOf` as a bag of types, and `waitsOn`'s asymmetry;
- `withPartsTaken` overwriting `declared.type`;
- `presentType` against `presentPart`;
- `insideOptional` exported twice;
- the six alias readers that read it as meaning;
- struct constraints having spelled equality only;
- `keys.without` unsorted in `openWhileUnsolved`;
- `any` never absorbing `any`;
- `commonType(Never…)` giving `undefined`;
- the `twins` and `standing` global state;
- no bivariance;
- the pack branch of `UsageWalk` being dead;
- `parameterKeyOf` with `positions` dropping `within` and `meeting`;
- `meeting`'s types hidden from every walk;
- `canonicalKey` normalizing unions again;
- the raw parameter at `rules/kinds/data-kinds.ts:210` and the 2 spreads;
- the lowering raw tuple;
- the error meanings: cycle stand-in, no prelude, "names one type";
- the duplicated "own type with its parameters open".

## 8. Not found, explicitly

[V] for each:

- A top type: `any` takes at least one trait, and there is no `unknown`.
- Intersection, complement or difference forms. `withoutMembers` and `hasMember` subtract members by key only.
- A meet function in `types/`.
- Named tuples, and rest items in tuples. Proposal 12 is a proposal only [I].
- A placeholder or inference variable as a kind of its own.
- `&T` as a type.
- An enum variant as a type.
- `Set`.
- A Float literal type.
- A path that builds a nominal `Fn`.
- An `any` written with no constraint.
