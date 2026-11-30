---
description: raw research — what the spec promises about types and what proposals 6, 12, 19, 20 and use-decided marks need from a type engine, with contradictions and gaps; read when designing or reviewing the type-algebra proposal
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, research]
---

# Spec and proposals: what a type engine must answer

Inventory only. Spec paths are under `docs/spec/`, abbreviated by section number (`§4.2` is
`04-types/02-unions.md`). Quotes are short. "Not found" means I searched and the documents are
silent. Code was checked only twice (prelude variance words, below).

## 0. Findings that shape the engine

1. **The spec has several relations, not one "fits".** It separates: identity/equivalence (aliases,
   shapes, recursive unfoldings, `T??`), representation-preserving fitting (`Box<"s">` into
   `Box<String>` "stays as it is"), conversion that rebuilds (`Array<Int>` into `Array<Int?>`
   "wraps each item"; nominal struct into shape; `(T,)` and `T`), and type-`match` matching
   ("exact, with no conversion"). Mutual fit is not equality (`(T,)` and `T` fit each other,
   §4.5). Overload ranking (§6.3) and union normal form (§4.2) both depend on *which kind* of
   conversion a fit takes, so a boolean answer is not enough.
2. **`union` and `join` are different operations.** A written union is total and normalized
   (§4.2 "A set"). A *join* ("common type", §8.1 step 3, §4.2 "Never inferred") is partial:
   one type that holds the others, or `None` joined into an optional, or literals widened to a base.
   It is deliberately not a least upper bound (`Box<"a">` and `Box<"b">` values do not agree,
   §4.3, although both fit `Box<String>`).
3. **Difference/complement is already a spec concept** under other names: "remaining type"
   (§11.3), exhaustiveness (§11.4), "fills them with what the union's other members don't take"
   (§8.1), "binds what the type has beyond them" (`infer T | None`, §4.6). It is inexact for `any`
   types (see G6).
4. **Meet/intersection is almost absent as a type form.** `&` only joins traits after `is` or `any`
   (§8.2). Meets appear implicitly: several upper bounds on one parameter, "what a pattern selects"
   from a union, a type parameter meeting several traits' bounds (`T.Data`, §8.2).
5. **Per-type properties are folds over type forms with different union rules**: sendable and
   inert (all members), must-use (any member), kind (join of marks, both kinds an error), object
   safety, finiteness, disposable reach. Recursive types make several of them coinductive
   ("assuming itself").
6. **Several facts depend on a whole-program oracle**, so the engine cannot be pure over types:
   whether a type meets a trait (decides `Int | any(Stringable)` normal form, §4.2), and (proposal 6)
   `Decimal`'s one normal form at compile time.
7. **Types carry metadata that must not affect identity**: display alias (§4.6 "Spelled as the
   alias it was written through"), tuple item names (proposal 20), function parameter names.
   Joins must still merge the metadata (proposal 20 Rule 3).

## 1. What the spec promises

### 1.1 Built-in forms and conversions (§4.1)

- "There are no implicit conversions, with six exceptions": into `any` (§8.3); nominal struct
  into its equal shape (§5.2); function into one giving a future of its result (§6.4);
  one-element tuple and element, each way (§4.5); literal type or union of literals into the base;
  value into a union.
- The six are not the whole fit relation. Also stated elsewhere: `Never` "fits wherever any type is
  expected" (§4.1); variance conversion (§8.1); `any` into another `any` "whose traits are among
  its own" (§8.3); function kind/sendability order (§6.4); `sendable fn` into `inert fn` into `fn`
  (§6.4); function parameter contravariance (§6.4).
- `Unit` "is the empty tuple `()`" (§4.1, §4.5). `T?` "Sugar for `T | None`" (§4.1). `Bool` "is
  `true | false`" (§4.1, §4.3). `Fn<Args, Result, Kind, Send>` is the one function type, every
  other spelling sugar (§6.4). `ista async fn(A) -> R` and `ista fn(A) -> Future<R, "ista">` "are
  one type" (§6.3, §6.4).
- `Never` operations: "reading its members, calling it ... gives `Never` and reports nothing" (§4.1).

### 1.2 Laws about unions (§4.2)

| # | Law | Quote |
|---|---|---|
| U1 | Order irrelevant | "Order doesn't matter" |
| U2 | Flatten | "a member that is a union gives its members" |
| U3 | Idempotent | "duplicates merge" |
| U4 | `Never` is the identity | "`Never` drops out" |
| U5 | Singleton | "a union of one member is that member" |
| U6 | Absorption of literals | "a literal type into its base type (`"a" \| String` is `String`, `true \| false` is `Bool`)" |
| U7 | Absorption into `any` | "a type into an `any` member whose traits it meets (`Int \| any(Stringable)` is `any(Stringable)`)" |
| U8 | Struct and shape never merge | "A struct declaration and its shape stay apart, since the conversion ... rebuilds the value" |
| U9 | Recursive alias absorbs | "A union equal to a recursive alias is that alias: `Json \| Int` and `Json?` are `Json`" |
| U10 | `T??` is `T?` | "`T?` is `T \| None`, so `T??` is `T?`" |
| U11 | Normalization commutes with substitution | "Substituting type arguments merges members again, as the union written with them would: `T \| Int` with `T = Int` is `Int`" |
| U12 | Absorbed value keeps its identity | "A value an `any` member took whole is still a value of its own type inside it ... a pattern naming its type or its literal selects it there" |
| U13 | Precedence | `\|` looser than `?` and type args, tighter than `->`; in the spelling before proposal 21, `any A & B \| C` is `(any A & B) \| C` |
| U14 | Member of a union fits it | "a value is converted into a union wherever one is expected"; the member of its own type, else a type-parameter member it fills, else the one member it converts into; several is an error |
| U15 | Union into union | "A union goes into a union holding each of its members, a literal member's base, or an `any` member that takes it whole" |
| U16 | Union uses | "No field, method or operator of a member applies to a union; a union of literals has its base type's" |
| U17 | Union meets a trait | each member meets it, or functions declared for the union; a recursive union "assuming itself meets it" (§8.2) |

- Not a union law but adjacent: `case v:` after `case None:` binds "the subject's type without
  the members that earlier cases ... covered" (§11.3, Remaining type).

### 1.3 Literal types (§4.3, §4.1)

- Only `String`, `Int`, `Bool` literals are types today: "A `String`, `Int` or `Bool` literal is
  also a type, whose one value it is".
- L1: a literal's type is the literal type "where a literal type of its base, or a union holding
  one, is expected, and its base type elsewhere".
- L2: literal type or union of literals of one base fits the base; "A value of the base never fits
  a literal type".
- L3: join: "values of literal types of one base agree on that base". Inside another type, widening
  only "where a type expects it (§8.1)", and values agree only when each is "a literal of items, a
  tuple, a struct literal or a collection literal", "with every literal type inside it widened".
- L4: `let` "widens a literal type to its base" (§7.1); a sendable function type to the plain one.
- L5: a literal type "meets a trait through its base's functions that take the value itself, and
  through `&`, only through functions declared on the literal type" (§4.3).
- L6: runtime: "a lone literal type's value is its base's"; `Encodable` is derived for "a literal
  type, a union of literals" (§8.4).
- L7: type-level decisions: `==` of a literal and a value "whose type can't hold it" is decided
  (§11.1); patterns "outside the subject's literal types or base" are ruled out (§11.3).
- L8: member parameters: `S in U`, literal type fills it; "a literal type whose base is a member
  fills it with that base"; a union of several members does not (§8.1).

### 1.4 Tuples (§4.5)

- Covariance is not stated in §4.5; it follows from §6.3 (`g((3,))` calls `fn g(x: (Int?,))`) and
  "sendable when all their elements are, and compared structurally".
- `(T,)` and `T` fit each other: "The conversion applies to a whole value, once, before any
  conversion into a union (§4.2), never inside a collection or a function type: an `Array<(T,)>` is
  no `Array<T>`." So conversion is not closed under variance.
- "No named tuples" (§4.5); proposal 20 reverses it.
- `&T` items exist only in `Fn`'s `Args` (§6.4: "which only an `Fn`'s tuple may hold").

### 1.5 Aliases, recursion, computed types (§4.6, §5.2)

- Alias identity: "The alias and the original are the same type and mix freely." A distinct type is
  a single-field struct.
- Shapes: "Two with the same fields, written anywhere and in any order, are one type"; nominal
  declarations "stay nominal". Nominal fits shape: "when its fields, with its type arguments
  substituted, are that shape, and none of its fields is annotated"; "A shape never fits a struct
  declaration".
- Recursive aliases are equi-recursive: "two recursive types whose unfoldings are equal are one
  type, whatever aliases wrote them", "inside containers too"; guarded, finite, regular (each
  reference passes the alias's own parameters in order). A struct or enum "stays a type of its own
  however it refers to itself".
- Finiteness: values must be finite; the rule follows fields "through other structs, tuples and
  anonymous structs", and "a union, an enum or a collection on the way ends the chain".
- Computed types: `Type.Name` associated type (reduces on known types, opaque on type parameters);
  `keyof(S)`, `S[K]`, mapped `{ [F in keyof(S)]: T }` (a shape); type `match` (first matching case,
  exact matching, "Unions distribute", "`Never` ... gives `Never`", reduction only "when the first
  case that could match matches whatever its type parameters become, unions included").
- "Opaque ... equal only to the same alias with the same arguments" (§4.6, §8.1).
- Mapped and key types: `keyof {}` is `Never`; `S[K]` for a union of keys is the union of their
  types; for a key "standing for one of several fields" `S[K]` is opaque unless the constraint gives
  every field the same exact type (§5.2).
- Type `match` laws: `infer T` repeated must be the same part; `infer T is C`; `infer T | None`
  "binds what the type has beyond them"; "a literal type matched whole ... matches a case naming its
  base type: `true` meets `case Bool:`. Inside another type ... `Box<"a">` doesn't meet `case
  Box<String>:`"; a recursive type is matched "as what it unfolds to"; a variable at a constrained
  parameter "meets that parameter's constraints".
- Reduction of unreduced uses has a *kind* (§9.1): "An unreduced use may be any of its cases'
  types ... so its kind is theirs".

### 1.6 Generics, bounds, variance (§8.1)

- Bounds: "What the parameter is given bounds it below, what it gives, a function type's
  parameter, bounds it above, and where a value must have the type exactly ... it must be that
  type."
- Settling order: (1) exactly; (2) expected type or the parameter of a call it is passed to;
  (3) "the common type of what it was given (§4.2), which no upper bound refuses: one of them that
  holds the others, else a type with `None` joined into its optional"; (4) "an upper bound every
  other bound agrees with, a written union among them"; (5) default. "given types that disagree,
  which inference never joins into another union, is a compile error".
- Fill-through-union: "Against a union holding type parameters, an argument fills them with what
  the union's other members don't take": `fn f<T>(x: T?)` with `Int?` gives `T = Int`; with
  `none`, "gives it nothing".
- Constraints: `is` traits joined by `&`; struct constraints `struct { a: T, [_] is C }` ("a type
  parameter meets one when its own struct constraints imply it", with "an entry implying that
  entry"; recursive struct meets "assuming the struct itself meets it").
- Opaque types in generic bodies: `T.Data`, unreduced type `match`, `keyof(S)` over a constrained
  `S`; "Using a generic function therefore never reports an error inside its body".
- Member parameters `S in U`: exactly one member of `U`, invariant, "A value of `S` compares by
  `==` and literal patterns ... always unequal to one no member equals"; its type arguments must be
  members too (`Entry<K>` checks for `K in Status`).
- Variance (§8.1, §8.3):
  - covariant: only gives out; contravariant: only takes in; invariant: both, "the two must be the
    same type".
  - Derived for structs/enums: field covariant, function parameter flips, `any` constraint passes on
    the trait's variance; "a handle's type argument, a `&`, an associated type, a field's type by
    key, `keyof`, a mapped type and a type `match` make it invariant; one occurring nowhere is
    covariant". `gives`/`takes` assert, are errors where wrong.
  - Extern: written: `extern struct Array<gives T>`, `extern struct Map<K, gives V>`; none written
    means invariant.
  - Handles invariant (§7.2, §5.4).
  - Function, trait, alias parameters take neither word; a trait's variance is "derived where it
    is used through `any`" (§8.3: "covariant when it occurs only in what they give").
  - "Conversions compose this way ..., rebuilt where a value's layout changes."
- Compiled per instantiation: endless instantiation (`f<T>` calls `f<Array<T>>`, `struct W<T>` with
  `W<(T,)>?`, type `match` `W<T>` to `W<Array<T>>`) is a compile error. Needs an expansion/growth
  check over type terms.

### 1.7 Traits and trait objects (§8.2, §8.3)

- Structural conformance with argument-dependent lookup: "Only the types themselves count, not
  their type arguments". Coherence: "the functions found are the same in every module".
- "A union has no module either": meets a trait by functions declared for it "found as a shape's
  are" or when each member does; "A call on a union that no function takes whole ... calls the
  requirement of that name in a trait the union meets, among the traits visible at the call".
- Associated types: bounded; kind bound `DataKind<...>`; "`T.Data` is one type: where several traits
  of `T` require `Data`, it meets each one's bound" (a meet). "A union or an `any` type has none".
- `any(A & B)`: set of traits, order irrelevant, duplicate an error; in the spelling before proposal 21, `any T?` is `(any T)?`;
  conversion into `any` "as a value converts into a union"; "an `any` type converts into another
  whose traits are among its own".
- Trait variance and instantiation choice: "Of several instantiations its type meets that stand for
  it, the closest is taken, the one each other stands for; several with none closer are an error."
  "A type meets a trait only with its own functions: an `Array<Int>` never meets one through a
  function declared for `Array<Int?>`".
- Object safety: `Self` first only, not static, no field built from `Self`; `Self.Data` counts as
  `Self`; `any(Comparable)` and `any(Default)` are errors.
- `any` properties: sendable "only when one of its traits is `Sendable`, or `Encodable` or
  `Decodable`"; inert only with `Inert`; `==` "compares the values' types, then the values";
  patterns "can't name a generic type"; "The types an `any` type holds are an open set".

### 1.8 Marks, kinds, sendability, disposal (§9, §7.4, §6.4, §16)

- Marks: `Mark` ordered "`"simple"` below `"live"` and `"ista"`, which are apart"; `Sendability`
  `"sendable"` below `"inert"` below `"plain"`. "They are orders on these two types alone, not
  subtyping between their members: a function fits where one of a mark and sendability at or above
  its own is expected." Closure's `Send`: "the greater of `S` and `"inert"`, which no member names, so
  that closure is `"plain"`."
- Kinded data (§9.1): "A value holding kinded data at any depth is of its kind; a type declared
  holding both kinds is a compile error ... and so is any value of both kinds." "A function value is
  simple data whatever its mark." An `any` type "hides its kind".
- Mark calls: "a mark nothing fixes settles to the least the call's arguments, its expected type
  and that bound allow" (§9.2); "a callee's mark is at most its caller's".
- A type's kinds "are read from its declarations ... never from what meets a trait"; unreduced
  type `match` has the join of its cases' kinds; `T.Data` has "its trait's bounds" kind.
- Sendable (§7.4): primitive, literal type, extern value, "a user struct or enum whose fields are
  all sendable, a tuple whose elements are, or a union whose members are"; "a recursive type is
  sendable unless something in its cycle isn't" (coinductive). Inert: same shape; "`any` types not
  bounded by `Inert`, unconstrained type parameters" are not.
- Must-use (§16): "a union with a must-use member"; "any value holding one of these, at any depth".
- Cycle rule: "No cycle of holding may pass through a value that reaches a disposable"; "A plain
  function value may hold anything"; a `@Holds`/`@Keeps` lifetimes annotation feeds it (§5.5).
- `Encodable`/`Decodable`: "derived for a struct, an enum, a tuple, a literal type, a union of
  literals or a host type declaring neither function"; a union never becomes `Encodable` by members
  alone (§8.2; §21 "JSON for any union" deferred).

### 1.9 Optionals (§10.4)

- `?.`, `??`, `!` work on "a `T?`, any union holding `None`, and ... a type whose `any` member took
  `None` whole (§4.2), such as `any(Sendable)`, which is its own `T`". `??`'s right side "may have type
  `T`, ... or `T?`". The chain "converted into `T?` once, at its end, and `T??` is `T?`".

### 1.10 Patterns and exhaustiveness (§11.3, §11.4)

- Constructors: "A type is made of its constructors: an enum of its variants, a union of its
  members, a literal type of its one value, so `Bool` of `true` and `false`, a tuple or a struct of
  its one shape, field by field, and an `Array` of its lengths". `Int`, `Float`, `String` have no
  list: "their literals never cover them". Alternatives cover the union of what each covers; ranges
  and `==` against a constant act like guards.
- Selection on a union (§11.3, "On a union"): type pattern selects its member; a union alias selects
  every member; a generic by bare name selects the members instantiating it; a literal's base every
  literal member of that base; `none` the `None` member; a variant the enum member declaring it;
  `struct{...}` the shape member having its fields; a tuple/array/range pattern the member of its
  kind; a type no member is "but an `any` member may hold" selects that `any` member. Several
  selected with a taking-apart pattern is an error.
- Ruled-out cases (disjointness): literal outside literal types or base, `none` where no value is
  none, other type, other enum's variant, "a type an `any` value never holds", on a union a pattern
  selecting no member. Only "against a value whose type is known where the pattern is checked (not
  a type parameter's)". Ruled out cases are warned, unchecked, cover nothing.
- Pattern alternatives must bind "the same names, of the same types".
- Type patterns against `any`: "a type not meeting the `any` type's traits is never inside".
- Decided conditions (§11.1): `==`, `!=`, `is` fixed by types; "Nothing narrows: an undecided
  condition leaves its operands' types as they are."
- Equality (§10.2): "They take two values when either fits the other's type, so `s == name` compares
  a `Status` with a `String`".

### 1.11 Functions (§6.3, §6.4)

- Function type: parameters contravariant, result covariant (§6.4 "A function type's parameters
  are contravariant and its result covariant, so `fn(Int?) -> Int` fits where `ista async fn(Int)
  -> Int?` is expected"); `&` parameter "takes exactly its type"; "a function giving a future fits
  where one giving a future of a wider value is expected".
- Overload specificity (§6.3): ranking steps (concrete over generic; fixed arity over rest;
  taking every argument as it is over async/one-element/shape/part-by-part conversions or a literal
  built as another type; then "most specific": "one whose parameter types, as the call instantiates
  them, each fit the other's, and not all the reverse"). Clash: "some call by position could fit
  both and no rule above prefers one", with generic ones "instantiat[ing] its own". This is a
  fit-in-both-directions plus unification query.
- "A union argument takes only an overload whose parameter takes the whole union, or a wider one".

## 2. What each pending proposal needs

### 2.1 Proposal 6, Rules 3 and 20 (`docs/proposals/6-familiar-forms.md`)

Queries added:

- **Literal type is a value-carrying type.** `12.50` and integers are types, not just bases:
  "Fractional literals have literal types too (Rule 20), written as integer ones are (`0.5` as a
  type)". Needs: literal type with digits, spelled and compared.
- **Fit of a literal type into `Float` and `Decimal` by value**, not by base:
  "A value of an integer literal type ... is the `Float` or `Decimal` of that number wherever one
  is expected"; "An integer the nearest `Float` would change is a compile error where a `Float` is
  expected"; "The exactness check is for integers only: `0.1` where a `Float` is expected is the
  nearest `Float`"; "a `Float` never becomes a `Decimal`" (row 19 of the behaviour table).
  Consequence: `1 <= Int`, `1 <= Float`, `Int` not `<= Float`. Fit of `9007199254740993` into
  `Float` fails, of `9007199254740992` succeeds. Fit depends on the literal's value.
- **Same through containers and unions:** "It reaches inside other types as the conversion into a
  union does: `const xs: Array<Float> = [1, 2.5]`" (variance conversion with a literal-valued
  element conversion).
- **Union choice, exact first:** "Where the integer can go as an `Int`, it does: a union holding
  `Int`, such as `Int | Float` and `Json`, takes the `Int` member; ... A union holding `Float` and
  `Decimal` but no `Int` takes neither." Overload: `f(2)` calls `f(Int)` over `f(Float)`; type
  argument inferred from an integer literal "is `Int`".
- **Join with compile-time-ness:** "integers known at compile time join a `Float` as `Float`s:
  `[1, 2.5]` is an `Array<Float>`, `if c: 1 else: 2.5` a `Float`. An `Int` computed at run time
  joins no `Float`." So join reads whether a member is a literal type, not only its base. §4.3's
  L3 (literals of one base agree on the base) needs a cross-base case: Int literal with Float
  literal gives `Float`. Also `1` with `1.5` expected `Decimal`: each is the decimal.
- **Decided literal decisions change:** `x == 1` with `x: Float` "compares with `1.0`, where today it
  is always false" (disjointness of `1` and `Float` goes away); `case 2:` matches `2.0` (a literal
  pattern now selects a `Float` subject).
- **Rule 20: a `const` keeps its literal type** (spec §4.3 L1 says the opposite today; see C2).
  Needs a `widen` query with a context: "It widens to `String`, `Int`, `Float` or `Bool` where it is
  inferred into a place that can change or hold others, unless an expected type keeps the literal:
  a `let`'s type, a collection's item, a struct literal's field without a declared type, and a type
  argument inferred from it." So `widen(T, place)` must recurse through tuples, struct literals,
  collections, but (L3) not through nominal generics' arguments.
- **Decided branches:** "with `const mode = "dev"`, `if mode == "prod":` is decided, so its branch
  is neither checked nor run" (disjointness of two string literal types).
- Implementation note: "`literalOrBase` (`types/unions/unions.ts`) is the one home of a literal's
  type"; `Decimal`'s normal form must reach compile time through a seam, so the engine needs an
  injected `Decimal` normalizer (note 2 of the plan).

Laws assumed: literal type fits its base and, by value, `Float`/`Decimal`; base never fits literal;
join is exact-first and only compile-time numbers cross bases; widening is context-dependent.

### 2.2 Proposal 12, variadic tuples (`docs/proposals/12-variadic-tuples.md`)

- **Tuple as product keyed by position:** `keyof((Int, String))` is `0 | 1`, `keyof(())` is `Never`;
  `T[I]`; item names no keys. Needs `keyof`/index over tuple types with `Int` literal keys.
- **Packs become `A is tuple`** constrained by `tuple { 0: Int, [_] is C }`; a tuple constraint met
  "when its own ... constraints imply it" (as struct constraints do). "A product meets a trait derived
  from its parts, ... exactly when every part does" in both directions: `A is tuple & Sendable`
  gives each element `Sendable`, `A is tuple { [_] is Sendable }` makes `A` itself `Sendable`.
- **Mapped tuple types:** `( [I in keyof(A)]: G<A[I]> )` with variance "passed on as `G`'s variance
  says, instead of making it invariant" (a change to §8.1's "a mapped type ... make it invariant").
- **Type `match` on tuples and functions:** `case tuple { 0: infer H, [_] is C }`, `case
  fn(...infer A) -> infer R`.
- **Comprehension over keys not known** has the type of "the mapping of its subject's keys to its
  expression's type".
- **Inference through a mapping of a parameter's own keys** (§5): relating a known tuple/struct to
  `( [I in keyof(A)]: G<A[I]> )` "binds `A` to a product of fresh variables, one per key, each related
  through `G` as variance says". An inverse of reduction, which §8.1 forbids today ("Inference never
  goes through an associated type or a type `match`").
- **`where keyof(A) == keyof(B)`** (§4): a *fact* inside the declaration ("`keyof(X)` and `keyof(Y)` are
  one type"); candidates named for later: type equality `(X[keyof(X)] | Y[keyof(Y)]) == U`, "In the
  body each side fits the other, which needs fitting under assumptions", narrowing results.
  "There is no arithmetic on lengths."
- **Rests split by equal keys:** "k rests split m values m / k each"; "two tuples have equal keys
  when their segments do, so `(X, ...T)` and `(...U, Y)` are never proven equal". Needs key-equality
  (a congruence over tuple key sets) and segment equality.
- **Spreads in tuple types:** "a tuple type is a list of single elements and opaque spreads,
  normalized at construction: a known spread flattens; a key is a segment and its key inside it";
  "The tail of `(h, ...t)` is its own segment: `t: T`, keeping `T`'s keys". A normal form for
  tuples with opaque segments.
- **Refinement by patterns (§7):** "Shape facts refine the type parameter itself": `()` teaches
  `keyof(A)` is `Never`; `(h, ...t)` teaches `0` is a key and `h: A[0]`; "A failed test teaches its
  complement" ("no key `meta`", "not empty", "not `Awaitable`"); "An early exit teaches the rest of
  the block" (now owned by proposal 19); "the parameter's key-equality class learns them too".
  "Element tests narrow only binders": `h` gets "the part of `A[0]` the pattern matches ... the
  remaining type of §11.3 made lazy", while `A[0]` itself stays.
- **Trait names as patterns:** `h is Awaitable` "matches a value whose type, or member, meets the
  trait"; type `match`'s `infer T is C` "is the same test on types".
- **Exhaustiveness:** "an opaque tuple's cases are its lengths, as an `Array`'s are".
- **Recursion on a strict tail** accepted as shrinking by the expansion rule.
- Facts about a type parameter inside a branch need *assumption-scoped* substitution of
  `A := (A0, ...T)` (existential fresh variables).
- Item names: proposal 12 says "A mapped tuple type keeps each position's name from the tuple it
  maps".

Laws assumed: tuple/struct constraint stands "for one product, never a union or `Never`, so each
instantiation decides the pattern"; equal-keys relation is an equivalence closed under facts;
normalization of spreads is idempotent and commutes with substitution.

### 2.3 Proposal 19, narrowing (`docs/proposals/done/19-narrowing.md`)

- **`select(T, P)` and `remaining(T, P)`** as the single source: implementation note 3 says narrowing
  reads `checker/constructs/patterns/walk/members.ts` (what a pattern selects) and
  `constructs/patterns/exhaustiveness/remaining.ts` (what it leaves), "so no second rule says what a
  pattern selects".
- **Facts per name combined by `not`, `and`, `or`**; "after `if a is None or b is None: return`, both
  `a` and `b` read as non-optional" (the false branch of `or` is the meet of two facts, the true branch
  of `or` the join). "`decidedValue` already composes `not`, `and` and `or`, so share its shape."
- **Equality tests narrow:** `x == none` and `x != none` as `is None`/`is not None`. "Narrowing by
  comparison with any value but `none`, such as `x == 1` reading `x` as the literal type `1`" is
  explicitly not gained.
- **Always-true / always-false from narrowing** (warning 5421), `elif s is "sent"` after
  `s is "draft"` on `"draft" | "sent"`: emptiness of `remaining`. "A `case None` that narrowing has
  made unreachable is warning 5422": emptiness query on the subject's narrowed type.
- **Variant facts** (Rule 3): "a name it proves to hold one variant reads that variant's fields ...
  A variant stays no type (§5.3): the name keeps its enum type". So refinement has a second axis: a
  subset of an enum's constructors that is not a type.
- `??`, `?.`, `x?` on a non-optional warn: needs "is this type optional" (does it contain `None`
  or an `any` member that took `None`) on the narrowed type.
- Narrowing only for names that cannot change: const, by-value parameter, pattern-bound names, "a path
  of stored fields (`.`) or tuple positions", a "constant tuple's positions narrow as a field path
  does" (decision 7). Narrowing of a path: the engine must represent a narrowed *place type*, not
  only a narrowed name.
- Interactions: proposal 12 facts and 19 share one region; proposal 6's decided constants share the
  one message.

### 2.4 Proposal 20, trailing lambdas (`docs/proposals/done/20-trailing-lambdas.md`)

- **Named tuples:** "`(x: Int, y: Int)`, `(it: T,)`, or some of them, `(it: T, Int)`"; errors for a
  duplicate name or a name starting with `_`.
- **Fit/equality ignore names:** "Positions decide fitting; names never do, as in C#. A tuple without
  names fits one with names and the other way round, and two types naming a position differently fit
  each other. Overloads whose parameter types differ only in names clash." Yet a *warning* where names
  disagree: "Where a type naming a position meets one naming that position differently". The fit
  query must return a diagnostic-bearing result, not only a boolean.
- **Joins keep matching names:** "Where two types meet in one value (`if`/`else` branches, an array
  literal's items), each position keeps its name if both name it the same, and loses it otherwise."
- **Names are compile-time only:** `==`, printing and JSON identical; "Its keys stay its positions
  (`0 | 1`)".
- **A function's parameters are one tuple:** `Fn<(acc: A, it: T), A, M>`; "Lambdas and functions named
  as values carry no names in their types, so `xs.map(fn(n): …)` and `xs.map(double)` fit any names
  and never warn" (a name-less type must not trigger the mismatch warning). Short form `M fn(it: T) ->
  U` is `Fn<(it: T,), U, M>`.
- **A named rest is one struct item:** `fn(url: String, opts: RequestOptions)`.
- Expected function type names parameters of a trailing lambda: the expected type is read, so "expected
  type" has to be a first-class query (a union of function types, an `Fn` with open parameters, a
  generic expected type).

### 2.5 Second review, "Your choice 2": marks decided by use (`docs/work/done/familiar-forms/second-review.md`)

- Direction: "the mark is decided where the holder is used, `hold start(job)`, never taken from the
  code around it".
- Mechanism: "the local `hold` keeps its mark open until its scope ends, and each use adds what it
  needs"; "The mark chosen is the least that every use allows; nothing asking for one leaves it
  simple; uses no single mark allows are an error at the later one, naming the earlier."
- Question 2a option A: "any local whose type has a mark nothing fixed at its declaration keeps it
  open, and its uses in its scope decide it". `holder()` is `Holder<M in Mark>` (prelude:
  `shared struct Holder<M in Mark>` in `stdlib/lifetimes/lifetimes.ista`).
- Engine needs: an open type variable of a *mark lattice* (simple below live and ista, live and ista
  apart) that accumulates lower bounds from uses and has upper bounds from context; the join of live
  and ista is an error, not a top element; late binding (a type is not final when its declaration is
  checked); report of an earlier use.
- Overlaps with §9.2's call rule ("a mark nothing fixes settles to the least the call's arguments,
  its expected type and that bound allow"), which is settled per call today; the new rule moves
  settling from call to scope end.

## 3. Contradictions and tensions

- **C1: `Fn`'s variance.** §6.4 says parameters contravariant and result covariant, and `Kind`/`Send`
  covariant in their orders. §8.1 says an extern struct with "neither word is invariant" and
  member parameters are "invariant, each member being its own instance". The prelude declares
  `extern struct Fn<Args, Result, Kind in Mark = "simple", Send in Sendability = "plain">` with no
  `gives`/`takes` (`src/stdlib/prelude/prelude.ista` line 562), so by §8.1's literal reading `Fn` is
  invariant in everything. Function variance is an unwritten special case. Likewise `Future<T, K>`
  is `extern shared` (invariant handle, §7.2), while §6.4 widens a function's future result.
- **C2: `const` literal type.** §4.3: "`const s = "draft"` is a `String`". Proposal 6 Rule 20:
  "`const s = "draft"` is a `"draft"`". Intended change; the engine's `widen` has to follow
  Rule 20 and §4.3 L1 needs rewriting.
- **C3: no named tuples vs proposal 20.** §4.5 "No named tuples". Intended change.
- **C4: mapped types invariant (§8.1) vs proposal 12 Rule 5** (mapping over a parameter's own keys
  passes the variance of `G`). Intended change.
- **C5: "Nothing narrows" (§11.1) vs proposal 19** and §21 "Narrowing from function results" listed as
  future work. Intended change; proposal 19 lists the spec edits.
- **C6: `&T` placement.** §7.3 "`&T` only as a parameter's type; anywhere else ... a compile error"
  vs §6.4 "an item written `&T` is a parameter taken by reference, which only an `Fn`'s tuple may
  hold". Two statements of where `&T` may stand; a tuple type with a by-reference item is a type form
  §4.5 never mentions, and proposal 12/20 treat function parameters as one tuple.
- **C7: "six exceptions" (§4.1)** versus the longer fit relation of 1.1. Not contradictory if
  variance, `Never` and orders count as subtyping, not conversion, but §4.1 never says that.
- **C8: §4.2 U7/U8 normal form depends on trait meeting**, which §8.2 makes global but §8.2 also says
  a union call looks at "the traits visible at the call". Normal form of `Int | any(Stringable)` would
  then depend on visibility if "meets" is judged per module; §8.2's coherence paragraph says the found
  functions are the same everywhere, so only the call lookup is scoped. Worth stating.
- **C9: layout in the merge criterion.** §4.2 merges a member "another member holds whole", and §8.1
  says conversions are "rebuilt where a value's layout changes". Whether `Array<Int> | Array<Int?>`
  merges turns on whether the conversion rebuilds (it does) while `Box<"s"> | Box<String>` "stays as it
  is". The union normal form would depend on a layout fact, against the project principle "Contracts
  carry semantics, never premature layout" (`AGENTS.md`).
- **C10: `T` vs `T?` strictness.** §4.2 "`T | any(Stringable)` with `T = Int` is `any(Stringable)`" and
  §10.4 "`any(Sendable)` ... is its own `T`" imply `any(Sendable)?` is `any(Sendable)`, so `T?` is not
  always a strict supertype of `T`, and `T??` is `T?` only when `T` does not hold `None`.
- **C11: literal bases.** §4.1/§4.3 list String, Int, Bool as the literal types; proposal 6 adds
  fractional (Float) literal types and `Decimal` as a conversion target. §4.1's `Float` row and §3.4
  ("No implicit conversions", `add(Int, Float) -> Float`) stay true only for values not known at
  compile time.
- **C12: member parameters "invariant" (§8.1) and `Fn`'s orders.** Same as C1 from the orders side.

## 4. Gaps (questions the documents do not answer)

- **G1: Is `&` a type form users can write?** Not as an intersection. Documents show: `&T` as a
  parameter type only (§7.3, with the C6 exception); `any(A & B)` and `T is A & B` joining traits
  (§8.1, §8.2, §8.3); `S is struct {...} & Sendable` (§8.1). Struct constraints "never a type"
  (§8.1). Nothing says `A & B` for two struct types or for a struct and a trait is a type. §21
  does not list intersections as future work. "Not found."
- **G2: A union of function types.** §4.2 allows function types as members and shows `(fn() -> A) |
  B`. Not found: whether such a union can be called, whether `fn(Int) -> A | fn(Int) -> B` normalizes,
  whether `fn(Int?) -> Int | fn(Int) -> Int` merges (one holds the other by contravariance), and
  what `x.f(...)` or `f?.(x)` does on one. §4.2 "Using one" says no "field, method or operator" applies,
  which may cover calling.
- **G3: Variance of each built-in.** Written in the prelude: `Array<gives T>`, `Map<K, gives V>`;
  handles invariant (§7.2): `Slot`, `Future`, `Shared`, `Inbox`, `WeakRef`, `Instance` (`extern sendable
  struct`), `Resolver`, `Deferred`. Not found in the spec: tuples (only by example, §6.3), `Range`
  (non-generic), `Result`/`Step`/`Optional` (derived, by §8.1), `Fn` (C1), `Future`'s own result,
  named tuples, `any(T)` per trait. `Instance<T>` is `extern sendable` (a handle by §7.2), so invariant,
  though it only gives out an outcome.
- **G4: Is `Never` allowed as a type argument, and in what variance?** `[]` and `Array<Never>`: the
  empty-array literal's type is not stated in §4 (§3.3 not read in full). `Never` "fits wherever any
  type is expected" but `Slot<Never>` would not fit `Slot<Int>`.
- **G5: Does a type parameter with a trait constraint stand for a union or `Never`?** §4.6 says "an
  unconstrained one may" and "A member parameter or one with a struct constraint stands for neither".
  A trait constraint is silent, yet §8.2 lets a union meet a trait, so `T is Stringable` may be a
  union. Matters for type `match` reduction ("matches whatever its type parameters become, unions
  included").
- **G6: Difference of an `any` type.** `remaining` for `any(Sendable)` after `case None:`, or for
  `Plain | any(Stringable)` after `case Int`: the absorbed member leaves no trace in the type
  (U7, U12). Proposal 19's `x is not None` on an `any(Sendable)` is unspecified. Likewise
  disjointness of a pattern from an `any` type: "a type an `any` value never holds" is decided by trait
  meeting, an open world ("The types an `any` type holds are an open set").
- **G7: Meet of upper bounds.** §8.1 step 4: "an upper bound every other bound agrees with". Two upper
  bounds `Int?` and `Int | String` on one parameter: agree? meet? Not found. Same for a lower bound
  meeting two upper ones. The "closest" instantiation rule (§8.3) is a minimum in a partial order,
  with "several with none closer an error".
- **G8: Equality of fractional literal types.** `12.50` vs `12.5`, `1.0` vs `1`, `1_000` vs `1000`,
  `0x1F` vs `31`: same type or distinct? `Decimal` "has one form, so `==` and map keys compare
  numbers" (§19.2) but a literal type's identity is not stated; proposal 6 says only "keeps its
  digits".
- **G9: Mixed-base literal unions.** `"a" | 1`: is it a type, does it fit anything, does `Bool |
  "a"` fit anything? §4.3 says "union of literals of one base".
- **G10: Whether join widens through nominal generics.** `b1: Box<"a">`, `b2: Box<"b">` do not agree
  (§4.3) though both fit `Box<String>`; this is the one rule saying join is not the variance lub.
  Whether `Array<"a">` and `Array<"b">` values (not literals) agree is the same question.
- **G11: Normal form of unions under variance.** See C9; also `T | U` when `T` fits `U` by variance
  only (`Array<Int>` and `Array<Int?>`), by conversion (`Pixel` and its shape: stays apart, U8), by
  contravariance (functions, G2).
- **G12: Coinductive laws are stated case by case.** "assuming itself" appears for struct
  constraints, union trait meeting, sendable, inert; nothing states a general rule for fixed points,
  and mixed recursive cases (a recursive union inside a recursive struct) are not covered. Equality of
  two recursive types by unfolding (§4.6) is stated; subtyping between recursive types (is `Tree<Int>`
  a `Tree<Int?>`?) is not, though variance conversions "inside containers too" suggest yes.
- **G13: Fit under assumptions.** Proposal 12 §4 states the need and defers it. Not found in the spec:
  any notion of assumptions, `where` facts or refined type parameters.
- **G14: Variant facts as types.** Proposal 19 keeps "A variant stays no type". How the engine stores
  "this `Decision` is `Rejected`" (constructor subset) is not decided; exhaustiveness already treats an
  enum as its variants.
- **G15: Kind of an open mark variable.** What a type holding an open `Holder<M>` is before `M` is
  fixed (kind check "a type declared holding both kinds"): not stated in the second review.
- **G16: Expected-type algebra.** "Expected type" is used across spec (§4.2 "Built from the expected
  type", §8.1 steps 2 and 4, §6.4, proposal 20) as input and as advice ("only advises: where it
  disagrees with the arguments it is set aside"). No single definition of what shapes an expected type
  may take (union, `Fn` with parameter names, open variables) or of how two expected types combine.
- **G17: Type-level operators and comparison laws.** `==` "take[s] two values when either fits the
  other's type" (§10.2): a symmetric overlap-by-fit test, which proposal 6 extends to literals and
  `Float`. Is this "either fits" or "types intersect"? E.g. `Int | String` vs `String | Bool`: not stated
  except "(`u == true` against an `Int | String`)" decided false (§11.1).
- **G18: Distribution of type `match` over unions inside generic bodies** with an opaque union subject:
  stated as "stays unreduced" for unconstrained subjects; no rule on partial reduction when some members
  are known.
- **G19: `Never` kind and absorption** in other properties: sendable/must-use/kind of `Never` (a union
  with `Never` drops it; `Never` alone) not stated.

## 5. Query catalogue with its spec evidence

| Query | Where the spec or proposal asks for it |
|---|---|
| join (common type), partial | §4.2 "Never inferred", §8.1 step 3, §4.3 L3, proposal 6 Rule 3 "Joins", proposal 20 Rule 3 |
| union (normal form) | §4.2 laws U1-U17 |
| meet / intersection | §8.1 step 4 and `T.Data` (§8.2), struct constraints, `any(A & B)`, pattern selection, proposal 12 §7 "Trait names are patterns" |
| difference / complement | §11.3 Remaining type, §11.4, §8.1 fill-through-union, §4.6 `infer T | None`, proposal 12 §7 "complement", proposal 19 Rule 2 |
| subtype/fit (with conversion kind) | §4.1 exceptions, §8.1 variance, §6.3 ranking, §4.2 U14/U15 |
| equivalence | §4.6 aliases, shapes (§5.2), recursive (§4.6), U10, `Unit` = `()` |
| disjointness | §11.3 ruled-out cases, §11.1 decided conditions, §4.6 "could match" |
| emptiness | §11.4 exhaustiveness, §4.6 `Never`, finiteness (§5.2), proposal 19 rules 4, 5422 |
| normal form | §4.2, proposal 12 §7 segments, "Normalize at construction" (`AGENTS.md`) |
| substitution | §4.2 U11, §8.1 per instantiation, §4.6 type `match` |
| reduction of computed types | §4.6 type `match`, `keyof`, mapped, `.Name`, §5.2 |
| widening | §7.1, §4.3 L1/L4, proposal 6 Rule 20 |
| matching (instance of, exact) | §4.6 type `match` patterns, `infer` |
| unification / bound solving | §8.1 settle order, proposal 12 §5 |
| trait meeting (oracle) | §8.2, §8.3, §9.1, §4.2 U7 |
| properties (folds) | §7.4 sendable/inert, §16 must-use, §9.1 kind, §8.3 object safety, §5.2 finiteness, cycles |
| ordered lattices | `Mark`, `Sendability` (§6.4), use-decided marks (second review) |
| assumption-scoped facts | proposal 12 §4 and §7, proposal 19 Rule 2 |
