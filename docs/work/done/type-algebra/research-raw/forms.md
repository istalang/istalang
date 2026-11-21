---
description: raw research — every type form the checker represents, with its parameters, variance, identity and normalization; read when designing or reviewing the type-algebra proposal
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, research]
---

# Type forms in the checker

Inventory only. Paths are under `src/compiler/checker/types/` unless absolute-looking (`wiring/…` is `src/compiler/checker/wiring/…`). Evidence is read from the code at the time of writing; "not found" means a grep and a read of the type model found nothing.

## 1. The Type union

`type/index.ts` `Type` has **16 kinds**:

`primitive | nominal | anonymous | tuple | function | parameter | any | literal | union | associated | field | keys | mapped | match | recursive | error`

Every kind extends `WrittenThrough` (`alias?: AliasUse`), so each carries an optional spelling that identity ignores.

Grouping the code itself uses:

| Group | Kinds | Where defined |
|---|---|---|
| leaves | primitive, literal, error | `type/index.ts`, `type/primitives.ts` |
| structural | tuple, anonymous, function, union, any | `type/index.ts` |
| by declaration | nominal, parameter | `type/index.ts` |
| computed (`ComputedType`, `isComputed`) | associated, field, keys, mapped, match | `type/computed-types.ts` |
| cyclic | recursive | `type/computed-types.ts` |

### Not found as Type kinds

Each is listed explicitly because the task named it.

- **Array, Map, Set, Future, Optional, Result, Step, Range, Fn, Holder, Deferred, Shared, Slot**: all are `nominal`.
  - Declared in `src/stdlib/prelude/prelude.ista` (`extern struct Array<gives T>`, `extern struct Map<K, gives V>`, `extern shared struct Future<T, K in Persistence>`, `shared struct Deferred<M in Mark>`, `enum Result<T, E = Error>`).
  - `Holder` is `shared struct Holder<M in Mark>` in `src/stdlib/lifetimes/lifetimes.ista`.
  - `Set` is not found in the prelude. A grep for `Set<` and `struct Set` in `src/stdlib/*/*.ista` gave nothing.
  - They are recognized by entity through `type/well-known.ts` (`wellKnownArguments`, `futureOf`, `awaitedOf`, `arrayOf`, `resolvedThrough`, `outcomeOf`) and the `wellKnown` table in `src/foundation/language/well-known/index.ts`. No kind carries them.
- **Optional**: `T?` is `union[T, None]`. `type Optional<T> = T?` is an alias in the prelude. `wellKnown.optional` exists only so statics on `Optional` resolve.
- **Top type** (`unknown`, `Any`, `Object`): not found. `Never` (primitive) is the only extremal element. Grepped the spec (`docs/spec/04-types`, `08-*`) for "top type" / "unknown type" / "bottom type": nothing.
- **Enum variant types**: not found. A variant is not a Type. `variantsOf(type: NominalType)` (`check.ts:149`) is derived on demand, and an enum is one `nominal`.
- **Named tuples, rest or variadic tuple items**: not found. `TupleType` is `{elements}` only. Spec `04-types/05-tuples.md:35`: "No named tuples". Packs exist only as a `parameter` standing at the end of a function type's parameters (`FunctionType.pack`). Proposal 12 (`docs/proposals/12-variadic-tuples.md`) is unimplemented.
- **Reference type `&T`**: not a Type. `ReferenceType` resolves to its referent (`written/resolve-type.ts` `referent`). The flag lives in `ParameterSlot.reference` and is read back from syntax (`referenceItems`).
- **Placeholder / inference variable as a Type kind**: not found. Both are `parameter` types (section 2.6).

## 2. Forms in detail

### 2.1 `primitive` (`PrimitiveType`: `name`)

- **Names**: `Int, Float, Bool, String, Unit, Never, None` (`src/foundation/language/primitives.ts`, 7 names).
- **Constructor**: `primitiveType(name)` (`type/primitives.ts`). It allocates a fresh object per call. `intType`, `neverType`, `noneType`, … are shared constants, but `primitiveType('String')` is called ad hoc in `unions/union-members.ts` `baseOf` and `mergedLiterals`. Identity is therefore never by object.
- **Identity key**: the name (`structureKeyOf` case `primitive`).
- **Variance**: no parameters.
- **Substitution**: unchanged (`partsMapped`).
- **Users write it**: yes, all seven. `None` and `Never` are ordinary primitives.
- **`Never` is a primitive named "Never", not a distinct kind**. It is special-cased by `isPrimitive(x, 'Never')` / `neverType` in **31** non-test lines. The 5 hottest files are `traits/struct-keys.ts`, `patterns/walk/index.ts`, `loops/field-passes.ts`, `collections/literals.ts`, `unions/unions.ts`.
  - Union drops it (`distinctMembers`).
  - `assignableWith` makes it a subtype of everything (`identity/identity.ts`).
  - A future of `Never` is a future of anything (`neverFutureFits`).
  - `commonType` filters it out (`unions/common-type.ts`).
  - `comparable` treats it like error (`unions/equality.ts` `unchecked`).
  - `stoppedOperation` gives it back for operations on it.
  - An empty `keyof` is `Never` (`struct-keys.ts` `keysOf`, `unionOfNormalized([])` returns `neverType`).
  - **Absorption by Never**: a union drops it; tuple, struct, function and nominal types do not collapse to Never when a part is Never (no such rule found). `(Int, Never)` stays a tuple.
- **`Unit`**: `tupleType([])` returns `unitType`, and `tupleElements(Unit)` returns `[]`. The constructor enforces this, but there are raw tuple constructions that bypass it (section 4, item 6).
- **`None`**: the one-value primitive. `hasOneValue` treats it like a literal. `optionalInner`, `presentType`, `presentPart` and `optionalOver` each hard-code `isPrimitive(_, 'None')`: **12** `'None'` sites.

### 2.2 `literal` (`LiteralType`: `value: bigint | string | boolean`)

- **Constructor**: `literalType(value)`. Base is derived by `literalBase(value)` and `baseOf(type)` (`unions/union-members.ts`) and never stored.
- **Identity key**: `=` + `literalText(value)` (JSON-quoted string).
- **Variance**: none.
- **Substitution**: unchanged.
- **Users write it**: `"draft"`, `-1`, `true` (`writtenLiteral`: String, Bool, signed Int literals only; no Float).
- **Normalization**: only through the union constructor.
  - A literal merges into its base when the base is a member.
  - `true | false` becomes `Bool` (`mergedLiterals`).
- **Punning**: marks and sendabilities are literal types. `markType(mark)` and `sendType(s)` return `literalType(…)` (`type/primitives.ts`), so a function's `mark` slot `"simple"` is the user-writable `String` literal type `"simple"`. `isSimpleMark` tests `kind === 'literal' && value === 'simple'`. Whether a literal is a mark is known only from where it stands, or from a parameter's union members (`properties/qualifiers.ts` `qualifierParameterOf`).
- `widened`/`baseOf` map `keys` to `String` too (`baseOf` has a `keys` case): the keys type is treated as a literal-like.

### 2.3 `nominal` (`NominalType`: `entity: NominalEntity`, `arguments`)

- **Covers**: declared struct, shared struct, enum, extern struct (`isNominalEntity`).
- **Constructor**: `nominalType(entity, args)` checks the entity kind and does nothing else. No arity check, no normalization.
- **Bypasses** (raw `{kind:'nominal', …}`):
  - `wiring/program/program-checker.ts:430` (`wellKnownType`);
  - `constructs/expressions/structs/structs.ts:222`.
- **Identity key**: `#<identityOf(entity)><args…>`. `identityOf` is a module-global `WeakMap` counter (`identity/type-keys.ts`). Entity identity is by object, and the lowering table key spells it by qualified name through `IdentitySpelling`.
- **Params and variance**:
  - Per declaration parameter, from `varianceOf(declaration)` (`variance/variance.ts`), cached in the checker's `variances` entry table (`wiring/program/program-type-rules.ts`).
  - Struct, enum, alias and trait: derived by a fixpoint over the lattice `unused ⊏ {covariant, contravariant} ⊏ invariant` (`variance/lattice.ts`, `usage-walk.ts`).
  - Extern: written (`gives` = covariant, `takes` = contravariant, none = invariant; `markerVariances`).
  - Handles (shared struct, extern shared struct): always invariant (`writtenVariance`, `isHandleDeclaration`).
  - Written markers on struct/enum only assert the derived one (`checkVarianceMarkers`).
- **Substitution**: `mapParts` replaces `arguments`. No normalization. Fields and variants are never stored per instantiation (`fieldsOf`/`variantsOf` substitute on demand).
- **Users write it**: yes.
- **Related type-level state outside the Type**: type-parameter bounds (`T is Disposable`, `K in Persistence`, `memberOf`) live on the `TypeParameter` declaration. They are read through the checker (`memberUnionOf`, `structConstraintsOn`), not carried by `parameter` types, except `within` and `meeting`.
- **`Fn`**: the prelude declares `extern struct Fn<Args, Result, Kind, Send>`, but `typeOfEntity` turns it into a `function` type (`isFnType`, `fnType`). A nominal `Fn` is never built, though `Fn<…>` and `fn(…)` are two spellings (section 2.5).

### 2.4 `anonymous` (`AnonymousStructType`: `origin`, `fields: FieldMember[]`)

- **Constructor**: `shapeType(origin, fields)` sorts fields by name (`inFieldOrder`, `type/field-order.ts`).
- **Bypass**: `partsMapped` spreads `{...type, fields}` after mapping, which is fine since names don't change; no other raw construction found.
- **Identity key**: `{name:key,…}` in name order. `origin` is spelling only, and appears in `spelledKey` (`@identityOf(origin)`).
- **Variance**: usage-walk treats fields as covariant (`case 'anonymous'` walks children at the current variance). Fitting a nominal struct into a shape is a conversion (`Fitting.shapeOf`), and shape into nominal is refused. Exact assignability is `sameType`.
- **Substitution**: `mapParts`.
- **Users write it**: `{x: Int}` (`StructType`) and `struct{…}` literals. It is also internal: the value behind a shared struct, a pattern rest, and the reduction of a mapped type (`mappedTypeOf` → `shapeType`).
- **`FieldMember`** has `name`, `type`, optional `declared {node, module, type}`. `declared` is spelling and annotation provenance and is part of `spelledKey` (`spelledFieldKey`) but not of identity.

### 2.5 `tuple` (`TupleType`: `elements`)

- **Constructor**: `tupleType(elements)` (`type/primitives.ts`): empty gives `Unit`. Nothing else is normalized: one-element tuples stay.
- **One-element tuples**: `fit` converts `(T,)` and `T` into each other (`tupled`/`untupled` in `fitting/fit/index.ts`, `retuples`). The two types are distinct by key; the conversion is implicit.
- **Raw constructions** of `{kind:'tuple', …}`:
  - `wiring/body/constraint-scope.ts:300` (`inputsOf`) can produce `elements: []`. That is a tuple whose key `()` differs from `Unit`'s key `Unit`, violating the `tupleType` invariant. It is possibly harmless, but unverified.
  - `constructs/expressions/literals/tuples.ts:29` is a different `kind:'tuple'` (a node or form); not checked.
- **Identity key**: `(k1,k2,…)`.
- **Variance**: covariant per element in `UsageWalk`.
- **Substitution**: `mapParts`. Substituting a tuple for a pack: `functionType` flattens it into parameters. A tuple with no elements that arrives via substitution is not re-normalized to `Unit` (`partsMapped` spreads `{...type, elements}`), though elements can't become zero by substitution.
- **Users write it**: `(A, B)`, `()`; no names, no rest.

### 2.6 `function` (`FunctionType`: `mark`, `send`, `parameters: ParameterSlot[{type, reference}]`, `pack?`, `result`; branded `[builtFunctionType]`)

- **Constructor**: `functionType(parts)` (`type/function-types.ts`) is the only builder; the brand enforces it, and its single `as FunctionType` cast is the one hole.
  - A pack bound to a tuple is flattened into by-value parameters, and `Unit` flattens into none.
  - A pack bound to something else becomes the `error` type.
  - `fnType` builds from `Fn<Args, Result, Kind, Send>`. `async fn(A) -> R` is `fn(A) -> Future<R, K>` (`headResult`), so async is not a field.
- **Params and variance**: `usage-walk.ts` `#function`:
  - parameters contravariant, `&` parameters and the `pack` flipped or invariant;
  - result covariant, except a future result, where the future's awaited value is covariant and the future's mode is invariant;
  - `mark` and `send` walked **invariant** in the variance walk. They are compared by their own orders in fitting (`mark-orders.ts`: Mark `"simple"` below `"live"`/`"ista"`, which are unordered; Sendability chain `sendable < inert < plain`; `sendFits`, `kindAdmits`). So a slot is invariant to variance but ordered to fit.
- **Identity key**: `fn<mark,send>(&p1,p2,...pack)->result`. The mark and send are keyed whole. `async` does not appear (keys the same as the future-returning type).
- **Function relation has several homes**: `isAssignable`/`assignableWith` in `identity/identity.ts`; `functionFits` in `type/function-types.ts`; usage-walk `#function`; `functionPairs` in `fitting/part-pairs.ts`; lowering's `lowering/functions/fits/parts.ts` (named in the banners, not read here).
- **Substitution**: `mapParts` → `functionType`, re-flattening packs.
- **Users write it**: `fn(A, &B, ...P) -> R`, with `sendable`/`live`/`ista`/`async` heads and `Fn<…>`. Packs only on a parameter declared `isPack`.
- **Special-case**: `plainFunctionsWidened` (`unions/widening.ts`) rewrites `send` to `plain` at any depth: widening is a type transformer separate from fit.

### 2.7 `union` (`UnionType`: `members`)

- **Constructors**:
  - `unionOf(members, rules)` (`unions/unions.ts`) is the declared one: flatten (also through recursive unions), `normalizedMembers`, then `folded`.
  - `unionOfNormalized(members)`: no rules; 0 members gives `Never`, 1 gives the member.
  - Raw `{kind:'union', members}` at `identity/recursive-types.ts:375` (`rebuiltFrom`): a union holding recursion is built as a plain set, "which closing normalizes". This is a second constructor with deferred normalization, and `recursive-terms.ts` runs `normalizedMembers` on slots.
- **Normalization done** (`unions/union-members.ts` `normalizedMembers`):
  1. If any member is `error` the whole union is that error member.
  2. Duplicates are dropped by `typeKey`, and `Never` is dropped.
  3. A literal is merged into its base if the base is a member; `true | false` becomes `Bool`.
  4. An `any` member absorbs every other member that `rules.absorbs(any, member)` or `absorbs(any, baseOf(member))`, the rule being conformance in `resolution/conformance/trait-objects.ts`, memoized per `(any, member)` key with a `false` stand-in on cycles.
  5. One member gives that member; none gives `Never`.
  6. A recursive type equal to the union folds into the recursive alias (`folded`).
- **Not normalized** (banner claims "no value sits in two members", the code does not enforce it for these):
  - a nominal struct and its anonymous shape (`Point | {x:Int,y:Int}`) stay two members;
  - subtype pairs other than literal/base and any/member (`Child | Parent`, a function and a plain function) are kept;
  - member order is first-written.
- **Order**: `members` keep written order. Identity sorts the keys (`unionKeyOf(members.map(key).sort())`), so two unions in different orders are one type but print and spell differently (`spelledKey` keeps order).
- **Optional**: `optionalOf(t)` is `unionOf([t, None])`, so `T??` is `T?`, `None?` is `None`, `Never?` is `None`. Inspection is hard-coded: `optionalInner` (`union` containing primitive `None`), `presentType`, `presentPart`, `optionalOver`, `withinOptional`, `insideOptional`.
- **Variance**: covariant per member in `UsageWalk`.
- **Substitution**: `mapChildren` → `unionOf` (rebuild; may collapse): `T | any(Stringable)` with `T=String` becomes `any(Stringable)`.
- **Users write it**: `A | B`, `T?`.

### 2.8 `any` (`AnyType`: `constraints: Constraint[{trait, arguments}]`)

- **Constructor**: no dedicated one. Raw `{kind:'any', constraints}` at `traits/any-types.ts:46` (`resolveAnyType`, which checks duplicate traits and object safety and returns `error` on failure), `traits/constraints.ts:164` (`traitAsAny`), `resolution/conformance/union-traits.ts:136`. Constraints keep written order. The set is normalized only by the key (`any{…}` with sorted `trait<args>` strings) and by the duplicate-trait check in one of the three sites.
- **Binding**: each constraint's `trait` is a `ParameterKey`, the trait's `Self`. `boundParameters` returns the traits; `substituteAny` deletes them from the substitution; `parametersIn` excludes them.
- **Identity key**: `any{trait1<args>&trait2<args>}`, sorted.
- **Variance**: composed through each trait's own variance (`usage-walk` case `any`).
- **Substitution**: `substituteAny` (special; `Self` never replaced).
- **Users write it**: `any(A & B)`. Zero constraints: not found written (not verified).

### 2.9 `parameter` (`TypeParameterType`: `declaration: ParameterKey`, `within?`, `meeting?`)

`ParameterKey` is a union of **six** key kinds (`type/index.ts`):

| Key | Meaning |
|---|---|
| `TypeParameter` | a declared type parameter, which may be `isPack`, `memberOf` (member parameter `K in U`), or `variance`-marked |
| `TraitDeclaration` | a trait's `Self` |
| `FieldHeader` | a field loop's key |
| `RestPattern` | a struct pattern's rest key |
| `TypeAliasDeclaration` | a recursive alias placeholder while its group closes |
| `Placeholder` | an expression's variable in a constraint scope (`{kind:'Placeholder', node}`) |

- **Inference variables** are another overload: `twinOf` in `inference/variables.ts` makes `{...parameter}`, a shallow clone of the declaration object, as a new key, remembered in a `standing` WeakMap. A variable is therefore a `parameter` type whose `declaration` is a copy of a declaration; `mentionsAnyVariable` tests `standing.has(key)`.
- **Parameter-ness is read by shape**: `isPack` (`declaration.kind === 'TypeParameter' && declaration.isPack`), `isMemberParameter` (`within !== undefined || declaration.memberOf`), `qualifierParameterOf` (mark/send parameter, by what the union holds).
- **Constructors**: `parameterType(decl)` (`written/resolve-type.ts`); `keyParameter(decl, keys)` for `within`; raw `{kind:'parameter', declaration}` in 6 more places (`properties/value-kinds.ts:62`, `inference/variables.ts:81/82/156`, `written/written-matches.ts:113`, `rules/placeholders.ts:30`).
- **Identity key**: `'<identityOf(declaration)>[in <within>][@<identityOf(meeting.pattern)>]`, or `$<position>` where a position map is given (comparing generic signatures up to parameter names, `clashes.ts`).
- **Variance**: `#meet` joins the position's variance into the declaration's parameter usage (only if the key is one of the declaration's own `TypeParameter`s).
- **Substitution**: `substitution.get(declaration)`, else `mapChildren` (which maps `within`). `meeting` is never substituted ("Every use of the alias substitutes the subject").
- **Users write it**: only `TypeParameter` / `Self`. The other keys are internal.

### 2.10 Computed forms (`ComputedType`)

All five are "opaque until an instantiation allows" and reduced by `TypeRules` (`type/type-rules.ts`, implemented once in `wiring/program/program-type-rules.ts`), through the single dispatch `reducedComputed` (`parts/computed-reduction.ts`). They are passed `rules` at each build and never store them. Variance: all computed types are walked **invariant** (`usage-walk` default case). Spelled key: via `structureKeyOf`, except `mapped`/`match`, which go through `IdentitySpelling.unreduced`.

| Kind | Fields | Reduces to | Identity key | Users write it |
|---|---|---|---|---|
| `associated` | `of`, `name` | `rules.associatedType(of, name)`: the known type's own associated type, written through; opaque if `of` is unknown and a constraint requires it; `error` if none | `<of>.<name>` | `T.Data` |
| `field` | `of`, `key` | `rules.fieldType`: a known struct's field type, a union of them for a union key, `Never` for `Never` key; opaque while `of` unknown | `<of>[<key>]` | `S["meta"]` |
| `keys` | `of`, `without: string[]` | `rules.keysOf`: a known struct's names as a union of String literals (aliased as `keyof`), `Never` for none; an unknown one's named literals plus opaque `keys` | `keyof(<of>)-<json without>` | `keyof(S)` |
| `mapped` | `origin`, `named`, `parameter`, `keys`, `value` | `rules.mappedType`: when keys are all String literals (or `Never`) a `shapeType`; else opaque | `*{named,[keys]:value}` with its own parameter keyed by binding depth (negative positions) | `{[K in keyof(S)]: …}` and struct rests |
| `match` | `declaration`, `arguments`, `owner?` | `rules.matchType` → `TypeMatchReductions.reduce` (`resolution/type-matches/type-matches.ts`): first case that matches, unions distributed; opaque while undecided; `error` if no case matches | `match:<identityOf(decl)><args>` | `type X<T> = match T …` alias uses |

- **Constructor homes**:
  - the rules (`keysOf`, `fieldTypeOf`, `mappedTypeOf` in `traits/struct-keys.ts`; `associatedTypeOf` in `traits/known-constraints.ts`; `reductions.reduce`);
  - each also builds raw opaque objects at the point of "cannot reduce": `struct-keys.ts:97`, `:235`, `:261`, `:301`; `known-constraints.ts:207/212`; `type-match.ts:105/118`; `constructs/declarations/type-parameters.ts:235`; and `program-type-rules.ts:176/180/186`, which re-creates an `{kind:'keys'|'field'|'associated'}` as the "open" fallback in `openWhileUnsolved`. 2 to 4 homes per kind.
- **`openWhileUnsolved`** (`program-type-rules.ts`): a reduction that gives `error` only because inputs hold an inference variable gets back the unreduced type. The error type is thus overloaded as "no such member" and "not yet known".
- **Substitution**: `mapChildren` → `reducedComputed`, so substitution re-reduces (substituting `T` in `T.Data` calls `rules.associatedType`). `mapped`: `substituteMapped` removes the bound `parameter` from the substitution, then `rules.mappedType(parts, outer)`.
- **Alias spelling on associated**: `alias.kind === 'associated'` types are re-reduced in `substitute` from `alias.of` (special case at the top of `substitute`).

### 2.11 `recursive` (`RecursiveType`: `graph: RecursiveGraph{nodes, types, labels}`, `node`)

- **Constructor**: `closeRecursive(group)` (`identity/recursive-types.ts`) is the only builder of graphs (`types.push({kind:'recursive', …})` at `:293`). Minimized, equi-recursive term graph (`identity/recursive-terms.ts`, 432 lines); each node's body holds no other graph's recursive type.
- **Related**: `mapRecursive` (substitution: close again), `folded` (`identity/folding.ts`: a union or type equal to a labelled node becomes that node), `unfoldRecursive` / `unfolded`, `holdsRecursion`.
  - `unfolded(` appears in **45** non-test lines. Callers must remember to unfold before inspecting a kind: `partPairs`, `keysOf`, `presentType`, patterns.
  - `type-matches.ts:252` builds a separate `{kind:'recursive', origin, use}` object that is not a Type: a second use of the same word.
- **Identity key**: canonical spelling of the minimized graph (`~[…]#node`, `@<graph id>#<node>` pre-key). Pre-key → canonical key is memoized per graph in `canonicalKeys`. `structureKeyOf` for `recursive` is `unreachable`; every key walk must check `holdsRecursion` first.
- **Variance**: `UsageWalk.#recursive` walks the unfolded body once per (graph, node, position).
- **Substitution**: `typeChildren(recursive)` returns the graph's "parts" (maximal sub-types not referring to a node or to a bound parameter), substitution replaces them, and the graph is closed again.
- **Users write it**: indirectly: recursive aliases (`type Json = … | Array<Json>`) and recursive type-match uses. No syntax names it.

### 2.12 `error` (`ErrorType`: `unreduced?: UnreducedUse`)

- **Constructors**: `errorType` constant; raw `{kind:'error', unreduced}` at `traits/known-constraints.ts:218`, `resolution/type-matches/type-matches.ts:381/389`.
- **Identity key**: `?` (even when `unreduced` is set, so all error types are one type). `spelledKey` adds the unreduced use.
- **Role**: `error` is compatible with everything (`assignableWith`, `comparable`, `expectsError`), makes a whole union the error (`normalizedMembers`), and is not given an alias (`aliasedAs`).
- **Overloaded meanings**:
  - "a diagnostic explained this";
  - "no case of a type match matched" (`unreduced.cause: 'unmatched'`);
  - "reached itself" (`'itself'`, `'holdsItself'`, `'expandsItself'`);
  - "missing type argument" (`substitutionFor` fills a missing argument with `errorType`);
  - "pack bound to a non-tuple" (`functionType`);
  - "no associated type / no field / not a struct" from the rules;
  - the not-yet-known case above.
  - The causes are separated only in the optional `unreduced` payload, which identity ignores.
- **Counts**: `kind === 'error'` appears in **83** non-test lines. `mentionsError` / `errorIn` walk types for it.
- **Variance / substitution**: none. Unchanged.
- **Users write it**: no.

## 3. Cross-cutting machinery

### 3.1 Identity (`identity/type-keys.ts`, 434 lines; `identity/identity.ts`)

- `sameType(a, b)`: `a === b || typeKey(a) === typeKey(b)`. Identity is one string key, memoized per type object (`ownKeys` WeakMap), canonical (via term graph) where a type holds recursion.
- **Keys**:
  - `typeKey` (identity; no alias, no origin, no `declared`);
  - `spelledKey` (everything: alias, origin, `declared`, union order, any order, error's unreduced use), used for caches and "alike in every part" (`sameTypeSpelled`);
  - table keys for lowering, via `IdentitySpelling`;
  - positional keys (`positions` map) for generic-signature comparison.
- **Four key flavors** are built by one structural walk (`structureKeyOf`), with `spelledKindKey` overriding the kinds `recursive|error|anonymous|any|union|mapped`.
- **Exact relations beside identity**: `isAssignable` and `isAssignableInvariantly` (`identity.ts`) widen `sameType` with error, `Never`, `neverFutureFits` and `functionFits`. `sameConstraint`.
- **Global state**: `identities` WeakMap and `numbered` counter are module-level, shared by every checker. `typeText` also keeps module-level mutable state (`together`, `printing`).

### 3.2 Alias (`type/alias-uses.ts`)

- `AliasUse = DeclaredAliasUse | AssociatedUse | KeysUse`: three spellings, carried on `type.alias`.
- Excluded from identity and kept in `spelledKey`.
- `aliasedAs(type, alias)`: spread `{...type, alias}` (error excluded). Substitution keeps the alias and substitutes its arguments (`asWritten`, `mapAliasUse`). Widening drops it (`{...wider, alias: undefined}`). `unaliased()` strips it at every level (memoized).
- **Two aliasing mechanisms for associated types**: a computed `associated` kind (unknown `of`) and an `associated` alias on a known type's type.
- Aliases for `keys`: a `keys` alias on the `union` of String literals that `keysOf` returns, so `keyof(S)` on a known struct is a `union` with `alias.kind === 'keys'`, and on an unknown one is a `union` containing a `keys` kind.

### 3.3 Substitution (`parts/substitution.ts`, `parts/type-parts.ts`, `parts/type-children.ts`)

- Single function `substitute(type, substitution, rules)`; a `Substitution` is `Map<ParameterKey, Type>`.
- Dispatch inside it: associated-alias special case; `parameter`; `any` (`substituteAny`); `mapped` (`substituteMapped`); everything else `mapChildren` → `rebuiltBy` (union → `unionOf`, recursive → `mapRecursive`, computed → `reducedComputed`) else `mapParts` → `partsMapped` (exhaustive `switch`, `never`-checked).
- Unchanged parts return the identical object (`mapParts` `changed` flag), so memoization by object survives.
- **`typeChildren`** (`type-children.ts`) is a second exhaustive switch over kinds; so are `partsMapped`, `structureKeyOf`, `spelledKindKey`, `usage-walk` (`default` case catches the computed ones), `reducedComputed` and `typeText`. Adding a kind touches **at least 7** switches.
- `substituteKept` (`Exclude<Type, parameter|union|recursive|computed>`) is a typed fast path used by callers that know the kind.
- Where rules are needed: `rules: TypeRules` is passed down every build. `substitute` has `rules` as the third parameter and every constructor that normalizes takes one.

### 3.4 Variance (`variance/`)

- Declared or computed for **nominal / alias / trait declarations only**. Other forms have none declared; their variance is fixed in `UsageWalk.walk` (section 2). The `Variance` values live in `variance/lattice.ts`; there is no per-form variance table.
- `fit` consumes `varianceOf` (`Fitting.varianceOf`) when fitting nominal and `any` arguments (`argumentsFitAs`, `fitting/fit/index.ts:499`). For tuple, union, shape and function parts there is no variance lookup: they are converted part by part by `partPairs` (`fitting/part-pairs.ts`), a second encoding of the same per-form rules as `UsageWalk.walk`. Both must agree because lowering rebuilds values by `partPairs` (the `variance.ts` banner says so).
- `HeldPart` and `VarianceReading.partsOf` supply struct fields / enum variants / alias body / trait requirements (`wiring/program/program-type-rules.ts` `partsOf`).

### 3.5 Normal form: what each constructor normalizes

| Constructor | Normalizes | Does not |
|---|---|---|
| `tupleType` | `()` becomes `Unit` | one-element tuples |
| `shapeType` | field sort | duplicate field names (not checked here) |
| `functionType` | pack flattening, bad pack becomes `error` | mark/send values not validated |
| `unionOf` | flatten, dedupe by key, Never, error, literal into base, `true|false`, `any` absorption, fold into recursive | subtype members, nominal vs shape, order |
| `unionOfNormalized` | arity 0/1 | everything else |
| `optionalOf` | via `unionOf` | |
| `nominalType` | entity kind check | arity, argument kinds |
| `literalType`, `primitiveType` | nothing | |
| raw `any`, `parameter`, `keys`, `field`, `mapped`, `match`, `error` | nothing | |
| `closeRecursive` | minimize graph, flatten recursive unions, reduce computed types over nodes | |
| `rules.*` (computed) | reduce when known | |

## 4. Flags

1. **Two ways to normalize a union**: `unionOf` over types and `normalizedMembers` over term-graph slots (`recursive-terms.ts`); plus a raw `{kind:'union'}` at `recursive-types.ts:375`. The banner justifies it ("only closing flattens recursive members"), but there are 3 code paths for one rule.
2. **Normalization split between constructor and callers**:
   - `nominal`: 3 construction sites (`nominalType`, `program-checker.ts:430`, `structs.ts:222`);
   - `any`: 3 raw sites, with the duplicate-trait and object-safety checks in only one;
   - computed kinds: reduce in `rules`, raw opaque object created at 2 to 4 places each (section 2.10);
   - `parameter`: 8 raw constructions beside `parameterType`.
3. **Punning**:
   - `parameter` serves six key kinds plus clones for inference variables plus `within`/`meeting` markers;
   - `error` serves at least 7 meanings (section 2.12);
   - `literal` doubles as mark and sendability value;
   - `Never` as a primitive name: "no value", "stops here", "empty keys", "future that never resolves", "joins with anything";
   - `Unit` as the empty tuple, `None` as a primitive that `T?` inspects by name;
   - `keys` kind treated as a literal-like (`isLiteralLike`, `baseOf`, `literalsBase`);
   - `recursive` as a Type kind and as a differently shaped object at `type-matches.ts:252`;
   - the `pack` field on `FunctionType` and the `isPack` parameter (a parameter standing for a tuple of types, not a type).
4. **Duplicated per-form logic**: function relation (5 homes, 2.6); per-form variance (`UsageWalk.walk` vs `partPairs` vs the `fit` argument rules); the "kind switch" in 7 files (3.3); optional inspection (`optionalInner`, `presentType`, `presentPart`, `optionalOver`, `withinOptional`, `insideOptional`, 11 `optionalInner(` calls); `Never` special cases (31); `unfolded(` (45 sites).
5. **No top type, no complement/difference form, no intersection form** other than `any(A & B)`: not found. `withoutMembers` / `hasMember` (`unions/unions.ts`) subtract by key only, with no relation (no subtype-based difference). `case` narrowing relies on this (`unionOfNormalized` "what a case leaves to the cases after it").
6. **Possible invariant break**: `wiring/body/constraint-scope.ts:300` `inputsOf` may build an empty `tuple` (not `Unit`).
7. **Global mutable state**: `identity/type-keys.ts` module-level numbering and caches; `type/type-text.ts` `together`/`printing`.
8. **Join/meet inside constructors**: `unionOf` is the only join; no `meet`/`intersection` function exists in `types/` (not found; `any(A & B)` is a constraint set, not a meet of types). `commonType` is a join over `holds` (`unions/common-type.ts`, relations are another agent's scope).

## 5. Table

Legend: key = `typeKey` shape. Variance = the position's variance as `UsageWalk` (`variance/usage-walk.ts`) walks it; "per decl" = from `varianceOf`. Written = users can write it.

| Form | Params | Variance | Identity | Normalized at construction | Substitution | Notes |
|---|---|---|---|---|---|---|
| `primitive` | name | none | `name` | nothing; fresh object per `primitiveType` call | unchanged | `Never`/`None`/`Unit` special-cased by name in 31/12 sites; written |
| `literal` | value (bigint/string/bool) | none | `=` + quoted value | nothing (merges happen in `unionOf`) | unchanged | doubles as mark/send value; Int/String/Bool only; written |
| `nominal` | entity, args | per decl: derived (struct/enum/alias/trait), written (extern `gives`/`takes`), handle = invariant | `#<entity#>` + args | entity-kind check only; 2 raw bypasses | `mapParts` on args | covers Array/Map/Future/Optional-alias/Result/Fn-sugar-excluded/Holder/Deferred; fields and variants derived on demand; written |
| `anonymous` | fields (name, type, declared?), origin | fields covariant | `{name:key,…}` name order | field sort by `shapeType` | `mapParts` on field types | origin and `declared` are spelling only; also internal (shared-struct value, rest, reduced mapped); written |
| `tuple` | elements | covariant per element | `(k,…)` | `()` becomes `Unit`; 1 raw empty construction | `mapParts` | one-element tuple converts to/from its element; no names or rest; written |
| `function` | mark, send, parameters (type, reference), pack?, result | params contravariant (`&` invariant), result covariant (future: value covariant, mode invariant), mark/send invariant in the walk but ordered in fit | `fn<mark,send>(&p,…,...pack)->r` | `functionType` flattens pack, bad pack becomes error; brand | `mapParts` then `functionType` | async not a field; `Fn` nominal is converted into it; written |
| `union` | members | covariant per member | sorted member keys, `|`-joined | flatten, dedupe, Never, error, literal into base, bool pair, any absorption, fold; arity 0/1 | `mapChildren` then `unionOf` (re-normalizes) | order kept for text only; 3 build paths; `T?` is `union[T, None]`; written |
| `any` | constraints (trait, args), each trait's `Self` bound | per trait variance, composed | `any{trait<args>&…}` sorted | dup-trait and object-safety only in `resolveAnyType`; 3 raw sites | `substituteAny`: never replaces bound `Self` | constraint set; written |
| `parameter` | declaration key (6 kinds + inference-variable clones), within?, meeting? | position joined into the declaring decl's usage; member parameter invariant | `'<id>[in within][@meeting]` or `$pos` | nothing; 8 raw sites | replaced by map, else `within` mapped; `meeting` kept | pack, member, mark, send parameters are known by declaration shape; bounds live on the declaration; written only as TypeParameter/Self |
| `associated` | of, name | invariant (computed) | `<of>.<name>` | reduced via `rules.associatedType` when `of` known | re-reduced through rules | opaque; also an alias spelling on known types; written (`T.Data`) |
| `field` | of, key | invariant | `<of>[<key>]` | reduced via `rules.fieldType` | re-reduced | opaque; written (`S[K]`) |
| `keys` | of, without | invariant | `keyof(<of>)-[…]` | reduced via `rules.keysOf` (known gives literal union) | re-reduced | literal-like (`baseOf` gives String); written as `keyof(S)` |
| `mapped` | origin, named, parameter, keys, value | invariant | `*{named,[keys]:value}` (bound param by depth) | reduced via `rules.mappedType` once keys are literals | `substituteMapped`: bound param excluded | struct rest is one too; written |
| `match` | declaration, args, owner? | invariant | `match:<decl#><args>` | reduced via `rules.matchType`; error if no case | re-reduced | opaque while undecided; recursive uses close into `recursive`; alias uses only |
| `recursive` | graph, node | walks the unfolded body per (node, position) | canonical minimized graph (`~[…]#n`) | `closeRecursive` only | graph parts replaced, graph closed again | equi-recursive; `unfolded` needed in 45 sites; never written directly |
| `error` | unreduced? | none | `?` (all errors are one type) | nothing; no alias allowed | unchanged | 7+ meanings; absorbs a union; 83 `kind === 'error'` sites; internal |
