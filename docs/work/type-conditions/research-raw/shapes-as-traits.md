---
description: consequences of a model that merges struct constraints (shapes) into traits — braces as an anonymous trait with stored-field, get, fn, static and associated-type members — across coherence, identity, any, derived traits, kinds, the checker's split, migration, unions/Never/type match/keyof; three alternatives and peers; evidence only, no decision; input for proposal 22 (type conditions)
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [research, spec, traits, structs, shapes, type-conditions]
---

# Shapes as anonymous traits: evidence and trade-offs

The model under consideration:

1. `{ … }` in a condition is an **anonymous trait**. Its members can be:
   - `x: C`, a stored field;
   - `get x: C`, a provided member: a field or a getter;
   - `fn f(self: Self, …) -> R`;
   - `fn Self.make() -> Self`;
   - `type Key`.
2. A **stored** requirement is met only by a struct type, declared or a shape (not shared or extern), that stores the field. Wherever one is required, the storage operations apply: `keyof`, `S[K]`, mapped types, field loops, `[_]`, spreads, update copies, literals building `S`, and writes under `exactly`.
3. A **`get`** requirement is met by a field or a getter and is read-only. This is today's trait field (§8.2 "Fields"). Existing trait fields are rewritten as `get x: T`.
4. A union never meets a stored requirement. It meets the other members per member.
5. `any(C)` takes anonymous traits, under object safety, extended so that a field requirement gives one type.
6. `extends Point` reads Point's stored fields as a shape.
7. Planned beside the model: `x as { … }`, a projection by copy (see width-subtyping.md, option C). `some({ … })` is left for later.

Sources: `docs/spec/`, `docs/proposals/done/22-type-conditions.md` ("P22"), `docs/work/type-conditions/proposal-review-ruvoge.md` ("ruvoge"), `research-raw/report-code.md`, and `src/` on the type-conditions worktree. The report gives evidence and trade-offs, not a decision.

## 0. Baseline: what is merged already, what is not

| Aspect | Struct constraint (today) | Trait (today) | P22 as written |
| --- | --- | --- | --- |
| Relation keyword | `is struct { … }` | `is C` | both `extends`: "a trait, or a struct type known where it is written … read as its fields" (P22:129) |
| Identity | structural, no entity; `StructConstraintModel {named, others}` (src/compiler/checker/types/type/fields/struct-constraint-model.ts:14-17) | nominal: `Constraint { trait: TraitDeclaration, arguments }` (types/type/index.ts:97-100) | unchanged |
| Members | stored fields (`name: T`, `name is C`, `[_]`) | fns, static fns, assoc types, read-only fields (met by a field or a getter) | entries become conditions; trait fields become entries with `within`/`in` (P22 §4 "Trait fields are entries") |
| Met by | struct types only, not shared or extern (§8.1:41) | any type, unions per member (§8.2 "Unions") | unchanged |
| Usable after `any` | no; parse error `structConstraintAfterAny` (report-code §1.2) | yes, when object safe (§8.3) | unchanged |
| Bound record | `ConstraintSet { traits, structs }` (struct-constraint-model.ts:26) | the same record, `traits` side | unchanged; P22 notes four bound records and four satisfaction checkers (P22:20-22; report-code §1.4-1.6) |

Traits already conform **structurally**: "A type satisfies a trait when functions with the required signatures exist for it. There are no `impl` blocks" (§8.2 "Structural conformance"). The only nominal parts of a trait are its **identity** and its **module**, which is a home for witnesses. An anonymous trait gives up both. Most of the consequences below follow from that.

## 1. Coherence and where witnesses may be declared

Evidence:
- "The required functions must be declared beside the types they take or beside the trait: in the module declaring one of those types … or in the trait's own module … So a module declaring a trait can declare its functions for types it doesn't own, such as primitives, and no caller has to import them" (§8.2 "Structural conformance").
- Coherence: "the functions found are the same in every module" (§8.2 "Coherence").
- Lookup: "A witness … is chosen among the functions declared beside the types it takes, which argument-dependent lookup finds, or beside the trait, never among what the use site sees … the coherence Rust's orphan rule gives" (src/compiler/checker/resolution/choosing/candidates.ts:21-26).
- A shape or a union "has no module" (§13.1 ADL; §8.2: "A shape has no module, so it meets a trait through functions declared in the trait's module, or in the module of another type they take").

Consequences:
- An anonymous trait has **no module**, and it cannot be given the module it is written in. Two modules writing `{ fn size(self: Self) -> Int }` must name one trait (§2), so a written-site home would let them find different witnesses for one type. That breaks coherence, the property §8.2 states.
- So a `fn` requirement of an anonymous trait is met only by functions in the **modules of the types the function takes**. That is Go's rule (methods only in the type's package).
- What becomes unreachable:
  - **Primitives, `Array`, `Map`** and other std types meet an anonymous `fn` requirement only through std's own functions. A user module can't add `fn size(self: Int)` for it, though it can for a named trait it declares.
  - **Shapes and unions** have no module at all. Their only route is a function also taking another nominal type, as §8.2 says. A shape `Self` with a pure `fn size(self: Self) -> Int` requirement is never met.
  - **Static requirements** `fn Self.make()`: "for a static function also its own type's" module (§8.2). Shapes have none, so a shape never meets an anonymous static requirement.
- `get` and stored members need no witness home. A field is found on the type itself, and a getter is found "as methods are, by the type of `self`" (§5.2 "Getters"), through ADL. So **field-only anonymous traits lose nothing to coherence**. The loss is confined to `fn`, static and associated-type members.
- Associated types are "declared only by its type … so it is the same in every module" (§8.2). An anonymous `type Key` requirement keeps that.

## 2. Identity and normalization

Evidence:
- Shapes are structural: "Two with the same fields, written anywhere and in any order, are one type" (§5.2 "Anonymous structs").
- `any` types are keyed by their constraints' traits, sorted: `any{${constraints.sort().join('&')}}`, where each trait is spelled by its declaration's identity number (src/compiler/checker/types/identity/type-keys.ts:227-231, :258).
- Requirements are syntax nodes: `Requirement { declaration: FunctionDeclaration, … }` (types/traits/constraints/index.ts:56-61). Fields are read off `TraitDeclaration.members` (constraints/required-members.ts:17-19).
- Lowering's dispatch entries are built per required function and constraint (src/compiler/lowering/synthesized/trait-objects.ts:58-114).

Consequences:
- An anonymous trait needs a **normal form**, as a shape has. Each written occurrence is a different syntax node, so `Constraint.trait: TraitDeclaration` becomes `TraitDeclaration | AnonymousTrait`. 32 non-test checker and lowering files name `TraitDeclaration` (grep count). `Requirement.declaration`, dispatch keys and `type-keys.ts` must key by the normal form, not the node.
- What the normal form must decide:
  - **Parameter names.** "A call through a constraint or an `any` value binds its arguments against the required function's own parameters (§6.1): names are its parameters'" (§8.2 "Calls through a requirement"). So `{ fn f(self: Self, n: Int) }` and `{ fn f(self: Self, m: Int) }` are either two traits, or one trait whose named-argument calls are refused or ambiguous. Go leaves parameter names out of interface identity because it has no named arguments.
  - **Generic requirements.** These are equal "up to the names of its type parameters" (§8.2 "Generic requirements"). That already exists for witness matching, but now it decides identity too.
  - **Marks** (`Self.Mode fn`) and member order (sorted, as fields are).
- `&` of anonymous traits: `any(A & B)` normalizes by dropping "a trait another of its traits implies" (§8.3 "Conversion"). Implication between traits today is identity plus the well-known Sendable/Inert/DataKind rules: "Traits declare no supertraits, so this is all one implies of another" (types/traits/constraint-implication.ts:1-8). Anonymous traits need **structural implication**: `{ get a: Int, get b: Int }` implies `{ get a: Int }`. For `fn` members that means signature subsumption. Struct constraints already have it for fields (`rulesImply`, types/traits/fields/common-entry-rules.ts:51). For functions it is new. Then `{ get a } & { get b }` either merges into `{ get a, get b }` or stays a set; one canonical form must be picked.
- **Aliases.** "A trait is no type" (§8.3: `any((A))` is an error), and an alias names a type (§4.6). `type Sized = { fn size(self: Self) -> Int }` is then an alias of a non-type. Either aliases learn to name conditions (a new kind of alias), or anonymous traits get no name short of a `trait` declaration. P22 already lets `extends` read "an alias of [a struct type]" as its fields (P22:129, :162-163), because a shape alias names a type. A `fn`-bearing alias would not.
- **Printing and errors.** A named trait prints as its name. An anonymous one prints its whole body, as `structConstraintText` does today (types/parts/struct-constraint.ts). Diagnostics would read "`Int` doesn't meet `{ fn size(self: Self) -> Int, get name: String }`", with the shortfall per member, as `shortfalls/index.ts` already words a struct constraint's ("it needs …"). Editor features keyed by a declaration (go-to-definition, hover, rename) have nothing to point at.
- **One spelling, two meanings.** In a type position `{ x: Int }` is a shape type (§5.2: "a `{` there can only be a field list"). In the model it is also a trait. And `{}` is the empty shape type (`keyof({})` is `Never`, §5.2) but, as an anonymous trait with no members, is **met by every type**. P22 deliberately makes `T extends {}` an error suggesting `struct` (P22:226). The model has to choose between `{}`-as-top-trait and that rule.

## 3. `any`, object safety, derived traits

Evidence:
- An `any` value is "the variant of that type's enum holding it, one variant per type converted into it". Calls switch over the variants (lowering/synthesized/trait-objects.ts:1-6). Its enum is keyed by the `any` type's table key (lowering/tables/type-table/index.ts:216-226; any-entries.ts:16-40).
- Object safety: each function takes `Self` first and nowhere else, none is static, and "No required field mentions `Self`" (types/traits/object-safety.ts:1-14).
- A field through `any` "is read the same way and can't be written through the `any` value" (§8.3 "Calls").
- Derived traits: `Sendable`, `Inert`, `DataKind` and the codecs come from one table, by rule over what a type is (resolution/conformance/derived/derived-traits.ts:1-14). `Sendable`, `Encodable` and `Decodable` "are derived for [a shape] as for any struct" (§8.2).

Consequences:
- **Representation needs nothing new.** The enum-of-converted-types scheme does not depend on the trait being nominal, only on the `any` type's key, which becomes the normal form (§2). A `get` member read through `any` is a switch whose arms read a field at that variant's own index, or call its getter. That is how a trait field is read today.
- **A stored requirement after `any`.** `any({ x: Int })` admits only struct types, yet reads `x` exactly as `any({ get x: Int })` does: read-only, through a switch. Through `any` there is no `keyof`, no write, no spread, so storage buys nothing. The only difference is that it refuses getters and non-structs. It also sits one keyword away from the shape **type** `{ x: Int }`, a closed value type that copies. `p: { x: Int }` and `p: any({ x: Int })` would differ in width, copying, writability, union membership and `==` (by member type, then value, §10.2). The model can refuse stored members after `any`, or keep them with that difference stated.
- **"Must give one type".** P22 reads a trait field's `x: Int` as `within Int` (P22 §4 table), so instances may give `1` or `Int - 0`. Through `any` the read converts to the bound, as P22 says a field read does. `get k: in Status` gives one member per type, not one type, so the proposed rule refuses it. The existing variance rules already cover `get x: T` in a generic trait: required fields are covariant (§8.3 "Variance").
- **Derived traits on shapes stay as they are.** Shapes are types and derive `Sendable`, `Inert`, codecs and `DataKind` by rule. An **anonymous trait** is not a type and derives nothing. `any({ get size: Int })` is sendable or inert only when bounded so, `any(Sendable & { get size: Int })`, as `any` types are today (§7.4: "`any` types not bounded by `Inert`" are not inert). That needs `&` across a named and an anonymous trait (§2).

## 4. Marks and kinds

Evidence:
- "What a type parameter computes has its bounds' kind": an associated type of a parameter, and "a field a struct constraint names (`S["k"]`) … of the kinds its entry allows … `DataKind<"simple">` where there is none … A struct constraint is open, so the fields it doesn't name are held to those kinds too" (§9.2:15).
- The code adds the kind bound to associated types and struct-constraint entries (`withKindBound`, `entryTraitsOf`), not to parameters (types/traits/derived/data-kind.ts:7-15; types/traits/struct-constraints.ts:10-15; report-code §1.4 "Kind bound for assoc and entries … not params").
- A trait field today has a written, concrete type, `value: Int`, so its kind is that type's. No implicit bound is involved.

Consequences:
- Stored members keep the entry rule: implicit `DataKind<"simple">` unless written, other fields held to it. That rule exists because generic code can **move and write** `S["k"]` and no caller names it.
- `get` members, written with a condition (`get x: Stringable`, now allowed by P22's entry grammar), raise the same question for a **read-only** member. The type a generic body sees is opaque, so it needs a kind. Either the implicit simple bound extends to `get` members, so getters giving live data fail unless `DataKind<…>` is written, or `get` members take their kind from the condition alone. Today no trait field needs this, since its type is concrete.
- `type Key` in an anonymous trait keeps §8.2's associated-type bound unchanged (`DataKind<"simple">` where none is written).
- Function **marks** on `fn` members (`Self.Mode fn`, §9.3) need an associated `type Mode in Persistence` in the same braces. That works, but only within one anonymous trait. Witness kinds are judged per requirement (`resolution/conformance/witness-kinds.test.ts`), which keys by requirement node (§2).

## 5. The checker's split, the cost of unifying, compile time

Evidence (report-code §1.4-1.6, verified paths):
- Records:
  - `Constraint`, a trait (type/index.ts:97);
  - `StructConstraintModel` (struct-constraint-model.ts:14);
  - `ConstraintSet { traits, structs }` (:26);
  - `AssociatedBounds` (:35);
  - `ParameterBounds` (resolution/conformance/parameter-bounds.ts:50);
  - an ad hoc `{traits, structs, memberOf}` in required-members.ts;
  - `InferVariable`.
- Two resolver tables per parameter, `#constraints` and `#structConstraints` (constructs/declarations/type-parameters/index.ts:60-110).
- Four satisfaction checkers judging different subsets: `boundWitnesses`, `boundShortfall`, `admitting`, `variableMeets` (report-code §1.5).
- Usage: `StructConstraintModel` appears in 17 non-test files, `ConstraintSet` in 10, `.structs` reads in 9 (grep counts).
- Struct-only machinery, about 1,240 lines:
  - `shortfalls/index.ts` 294
  - `fields/struct-keys.ts` 241
  - `fields/field-types.ts` 189
  - `fields/field-reads.ts` 169
  - `parts/struct-constraint.ts` 131
  - `fields/mapped-fields.ts` 107
  - `struct-constraints.ts` 89
  - `fields/field-bounds.ts` 83
  - `common-entry-rules.ts` 65
  - `struct-constraint-model.ts` 64
- Trait-only machinery:
  - `conformance.ts` 476
  - `witnesses/*` ~900
  - `object-safety.ts` 92
  - `constraint-implication.ts` 162
  - `trait-objects.ts` 182
  - `union-traits.ts` 206

What a merge removes and what it doesn't:
- **Removable**: the outer split. `ConstraintSet.structs` folds into `traits`, the two resolver tables become one, and `ParameterBounds`/`AssociatedBounds`/`InferVariable` share one record. P22 already targets this ("a type's bounds have four records, and four checkers each judge a different part", P22:20-22). Most of it follows from P22's single condition grammar **without** making braces a trait: `extends` takes either a trait or braces, and one record can hold `traits` and `structs` side by side.
- **Not removable**: the storage machinery (keys, mapped types, field loops, writes, `[_]`, rests). The model keeps every storage operation for stored members (model rule 2). Those ~1,240 lines stay and become a branch inside trait handling ("does this trait have stored members?").
- **New**:
  - structural identity and normalization of anonymous traits (§2);
  - structural implication over `fn` members (§2);
  - `Constraint.trait` widened across 32 files;
  - `Requirement` keyed by normal form;
  - object safety extended to fields;
  - a "has stored members" predicate wherever struct-ness gates something today: `keyof`, `S[K]`, field loops, `Never` and union exclusion (§7), and type-match reduction (`mayBecomeUnion` reads `structConstraintsOf`, report-code §1.5).
- **Compile time**:
  - Struct constraints are judged without witness search. Each entry is an exact type or a constraint set per field (`meetsStructModel`, shortfalls/index.ts).
  - Folding them into traits routes field checks through conformance's search stack. That path is already coinductive for structs (conformance.ts header, "Struct-constraint field checks … are coinductive"), so it adds no new search.
  - Structural implication between anonymous traits costs O(members × signature comparison) per pair, where today it is an identity test. It needs memoization by normal form, which `memo` supports (`docs/reuse/structures-and-invariants.md`).
  - `any` keys and dispatch entries keyed by normal-form text add a normalization pass per written anonymous trait. Shapes already pay the equivalent.

## 6. The `get`/stored split and the migration

Counts. `.ista` files were scanned per trait body (scratch script). TS test strings are regex-approximate.

| Where | Traits | Traits with fields | Field requirements | Met by a getter |
| --- | --- | --- | --- | --- |
| std (`src/stdlib/**/*.ista`, 39 files) | 25 | 0 | 0 | 0 |
| examples (FormBuilder, 21 files) | 1 (`FormNode`: fns and assoc types only) | 0 | 0 | 0 |
| test corpus (`test/**/*.ista`, 401 files) | 69 | 10 (9 files: `generics/{traits,invalid-bodies,invalid-required-field-changes}`, `trait-objects/{fields,generic-fields,variance,invalid-fields,required-function-fields,object-safety}`) | 10 | 0 (these files declare no getter) |
| TS test sources (`*.test.ts`/`*.test-kit.ts`) | n/a | n/a | ≈71 in 32 files (most in `rules/lifetimes/witnesses.test.ts` 12, `members/getters.test.ts` 6, `variance.test.ts` 5) | getters next to trait fields in 6 files: `resolution/conformance/field-getters.test.ts` (6 getters), `members/getters.test.ts` (31), `access/keyed-reads.test.ts` (4), `narrowing/path-reads.test.ts` (2), `lifetimes/witnesses.test.ts` (1), `synthesized/trait-objects.test.ts` (1) |

Getters in `.ista` exist only in FormBuilder (3, `fn get params`), and none meets a trait field.

Consequences:
- The migration `x: T` → `get x: T` in named traits touches no std or example code: 10 corpus lines and about 71 TS-embedded sources. It is mechanical (the formatter can write it). Because every corpus trait field is met by a stored field, rewriting them as **stored** instead (`x: T`) would also pass, except in the getter tests.
- The `get` keyword already exists on getters, `fn get name` (§5.2), so `get x: T` reads as "a getter or a field", which is what §8.2 "Fields" says a trait field means ("found and judged as the witness of an unmarked requirement `fn get value(self: Self) -> Int`").
- A shared struct, a primitive or an enum meets a field "through a getter" (§8.2, §5.4). Under the model these meet `get` members only, never stored ones (model rule 2). That matches today's struct-constraint rule ("not a shared or extern struct's", §8.1:41).
- ruvoge #10 recommends that `T["x"]` over a trait field not exist: reading one gives its bound, "and `T["x"]` stays a struct-constraint and stored-field form". The model's split is the same line: `S[K]` and `keyof` for stored members only.

## 7. Unions, `Never`, type `match`, `keyof` and field loops with only `get` known

- **Unions.** Today a union meets a trait when each member does and the trait is object safe (§8.2 "Unions"), trait fields included, read per member. A struct constraint is never met by a union (§8.1:41; P22 §4 "never a union"). The model keeps both (rule 4). As a result, an anonymous trait's union-acceptance depends on its **content**: adding one stored member to `{ get a: Int, fn f(self: Self) }` stops every union from meeting it.
- **`Never`.**
  - A trait whose requirements all take a value is met by `Never`, and "A required field is read off a value, so it is met" (§8.2 "`Never`").
  - A struct-constrained parameter "stands for neither" `Never` nor a union (§4.6 "Reduction"). Type-match reduction relies on that: a use whose subject "may stand for `Never` or a union … stays unreduced" (§4.6).
  - So whether `T: { … }` can be `Never` again depends on content, stored members or not. Reduction must ask "has stored members" instead of "has a struct constraint" (`mayBecomeUnion`, report-code §1.5).
- **Type `match` cases.**
  - Today `case struct { id: infer K }:` matches a struct type meeting the constraint (§4.6 "`case struct …:`"). `infer T is C` already runs trait conformance during reduction (`variableMeets`, report-code §1.5).
  - Anonymous traits allow `case extends { fn size(self: Self) -> infer K }:`. Inferring from a **witness's signature** at reduction time is new: reduction would depend on which functions the subject's modules declare. That is coherent (§1), but it adds witness search to type reduction.
  - `case extends { get id: infer K }:` binds the readable member's type, so a getter's result enters type matching. ruvoge #10's narrowing would keep `T["id"]` out, but `infer` would still need it.
- **`keyof`, `S[K]`, field loops, mapped types** are defined over **stored** fields only (§5.2 "Never stored": "`keyof`, spreads, field loops, shapes and struct constraints see the stored fields only"). Model rule 2 keeps that. Under `T: { get size: Int }` alone, `keyof(T)` is undefined (T may be an `Int` with a getter), a field loop has no fields, and `[_]` has no meaning. So `keyof(T)` and `for k, v in ...t` become legal **only when T's bounds include a stored member or bare `struct`**, a check that today is "has a struct constraint". With a mix, `{ x: Int, get size: Int }`, `keyof(T)` holds `"x"` opaquely and never `"size"`. The two kinds of member look alike in braces but differ in whether they are keys.
- **`[_]` beside `fn` members**, `{ [_]: Stringable, fn size(self: Self) -> Int }`, implies storage (struct only) and so also rules out unions and `Never`.

## 8. The three alternatives

| | **A. Keep shapes and traits separate** (P22 as written) | **B. Merge only fields** (stored + `get` in braces; `fn`/static/`type` stay in named traits) | **C. Merge fully** (the model) |
| --- | --- | --- | --- |
| Braces mean | a struct type, or after `extends` its fields | an anonymous record of field requirements, stored or `get` | an anonymous trait |
| Witness homes (§1) | unchanged | unchanged: fields need no witness, getters found by ADL | `fn`/static members met only from the types' modules; shapes, unions and primitives can't gain a witness outside std |
| Identity (§2) | shapes structural, traits nominal | anonymous field sets structural, like shapes; no parameter-name question | structural, including parameter names, generic requirements and marks of `fn` members; structural implication over signatures |
| `any(…)` | named traits only | `any({ get x: Int })` with fields only: read through the existing switch | anonymous traits with `fn` members too; stored members after `any` read like `get` (§3) |
| Aliases | shape aliases are types | a field-requirement alias is still a non-type (§2) | the same, plus `fn` bodies |
| Unions / `Never` (§7) | struct constraint never; trait per member | per member when `get`-only, never with stored; content-dependent | the same split, also driven by `fn`/static members (a static requirement already rules out unions, §8.2) |
| Checker (§5) | P22 unifies records and grammar; storage machinery stays | one record, one implication rule over fields (existing `rulesImply`); `get` entries join | as B, plus normalization and implication over functions, `Constraint.trait` widened (32 files), requirements keyed by normal form |
| Migration (§6) | none for fields | trait fields → `get x: T`: 0 std, 0 examples, 10 corpus, ≈71 TS strings | the same |
| Gains | smallest change; P22 is already reviewed in five rounds; struct-ness stays one concept | one place for "has these fields"; `any` over read-only fields with no trait declaration; ruvoge #10's split made explicit | TS-like inline constraints (`T: { fn size(self: Self) -> Int }`); no need to declare a one-use trait |
| Losses | a one-use trait still needs a declaration; field requirements live in two forms (trait fields, struct constraints) | `{ x: Int }` vs `{ get x: Int }` look alike and differ in keys, unions, `Never` and writability; `{}` meaning (§2) | everything in B, plus inline `fn` requirements that primitives, shapes, unions and std types can't meet outside std (§1); identity questions for `fn` members; errors print bodies; no navigation target |

Points that hold whatever the choice:
- P22's `extends` already joins traits and braces **as conditions** (P22:129). B and C change what braces **are**, not which keyword takes them.
- P22's bare-form reading is "by what `X` is": braces are a type, so `within`. If braces can hold `get`/`fn` members, a braces body with only stored fields reads `within` (closed) while one with a `get` member reads `extends` (open), unless braces always read `extends` at a condition's top. That is ruvoge's root-cause proposal ("bare `X` reads `extends X` wherever `extends` accepts `X`"). Without it, adding one member flips a constraint between closed and open.
- `x as { … }` (model rule 7) is width-subtyping.md's option C. It works under A, B and C, since it relates types, not conditions.

## 9. Peers

| Language | Anonymous constraint | Fields in it | Stored vs. provided | Witness home | Notes |
| --- | --- | --- | --- | --- | --- |
| **TypeScript** | object type literals `{ … }`; interfaces are the named form, with the same structural meaning plus declaration merging and `extends` | yes, properties and methods mixed | none: a property can be met by an accessor; `readonly` restricts writes only; interface `get x(): T` accessors since 4.3 | none: structural on values; no ad hoc functions | `{}` is "any non-null value" (P22:226); `keyof` of an interface includes accessor-backed properties, since no stored/provided split exists |
| **Go** | interface literals `interface{ Size() int }`, identical by method set (parameter names not part of identity) | no (fields-in-interfaces proposals not accepted); generic code can't access struct fields of a type parameter, even with a core type | n/a | methods only in the type's own package: the rule an anonymous trait forces (§1) | Since 1.18, constraints *are* interfaces (method sets plus type sets, `~int \| ~string`): Go merged constraints into interfaces but kept fields out |
| **Scala** | structural refinements `{ def size: Int }`, also `Foo { val x: Int }` | yes: `val` (a stable member) and `def` | `val` vs `def` is the closest peer to stored vs `get`, but both are members, never storage layout | n/a: members are on the value; Scala 2 via reflection, Scala 3 via `Selectable` | Structural refinements are slow or opt-in; given instances (type classes) stay named |
| **OCaml** | object types `< size : int; .. >` (row variable), identity structural; class types are named abbreviations | no: instance variables never appear in types, methods only | n/a | methods live in the object | Records stay a separate nominal form: OCaml keeps "records" and "object interfaces" apart (alternative A's split) |
| **Swift** | no anonymous protocols; compositions `P & Q` only | property requirements `var x: Int { get }` / `{ get set }` | `{ get }` met by stored or computed, `{ get set }` not by `let` or read-only computed; no way to require **storage** | extensions anywhere, but conformance is declared (`extension T: P`) and must be unique per program | Swift's `{ get }` is the model's `get`; Swift has no stored-only requirement and no `keyof` over protocol members |
| **Rust** | none; `impl Trait` is anonymous use of a named trait; `Fn` sugar is the only inline bound | no (fields-in-traits RFC 1546 postponed) | n/a | orphan rule: the trait's or the type's crate | Istalang's coherence rule cites it (candidates.ts:24) |

Pattern across peers:
- Languages that **merged** constraints into one anonymous, structural form (TypeScript, Go) either have no storage operations over the members (TS has `keyof` but no stored/provided split, so layout is never exposed) or **exclude fields** from the merged form (Go).
- Languages with a **provided-member** requirement (Swift `{ get }`, Scala `def`) don't let it imply storage.
- No surveyed language has one anonymous form mixing **storage-implying** members (keys, layout, writes) with method requirements. That mix is the combination the model proposes.
