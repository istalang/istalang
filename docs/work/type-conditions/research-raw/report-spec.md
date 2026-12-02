---
description: evidence inventory of every place the spec (main + exit-outcomes) writes, tests or binds a type condition, with stated exceptions and observed asymmetries; input for proposal 22 (type conditions)
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-02
last_updated: 2026-12-02
tags: [research, spec, generics, type-conditions]
---

# Spec inventory: type conditions

Source: `docs/spec/` on the type-conditions worktree, plus `git diff main exit-outcomes -- docs/spec`. Quotes verbatim (shortened with "…"). Evidence only, no design advice.

## 1. Positions where a type condition or bound is written

### 1.1 Type parameters of functions (§8.1 Generics, 08-generics-and-traits/01-generics.md)
- `is` with traits: "A type parameter can be constrained by traits (§8.2) with `is`: `T is Sendable`. Several traits are joined with `&`" (bullet **Constraints**).
- Self-reference allowed: "`T is Into<T>`, `S is struct { next: S? }`, but not where its bound must be known to read it: `S is struct { b: S["a"] }`, `T is struct { a: keyof(T) }` and `T is Into<any(Into<T>) | T>` are errors."
- Checked everywhere: "Every type argument, written or inferred, is checked against its parameter's constraints wherever it appears: in a call, an annotation, a literal, or a constraint's trait, as `Shown<Bar>` is for `trait Shown<T is Stringable>`."
- Parentheses refused: "`any((A))`, `any((A & B))` and `T is (A & B)` are errors, since parentheses group types and a trait is no type" (§8.3 Trait objects).
- `&` in this position: "`T is X & Y` requires both. In this position `&` joins traits; it never means a reference" (§8.2 **Several traits**).
- Type-level precedence: "`is` loosest … `T is X & Y` constrains `T` by both traits" (§4.2 **Precedence**).
- Unused-parameter rule: "One named only in its own declaration … or `T` in `fn writes<T is Encodable>() -> Int`, which only its own constraint names … is a compile error".

### 1.2 Struct constraints (§8.1 **Struct constraints**)
- Form: "After `is`, `struct { … }` constrains a struct's fields: `S is struct { title: String, [_] is FormNode }`."
- Who meets: "Only a struct type meets one: a struct declaration's, not a shared or extern struct's, or an anonymous struct type (§5.2)."
- Entries: "`name: Type` requires the field with exactly that type, after aliases; `name is C` requires it to meet `C`, traits joined with `&` or a struct constraint; `[_]: Type` and `[_] is C` do the same for every field the constraint doesn't name, one such entry at most."
- Open: "A struct may have fields the constraint doesn't name."
- Two `&` meanings: "Inside the braces `&` constrains each field, outside it the parameter: `T is struct { [_] is A } & Sendable`."
- "Bare `struct` is met by any struct."
- Implication between constraints (type parameters), meets `A & B` meeting one; "A meet never meets one constraining the other fields."
- **"A struct constraint is never a type: it stands only after `is`."**
- Future work: "Closed struct constraints, met only by a struct with exactly the named fields" (§21).

### 1.3 Packs (§8.1 **Packs**)
- "A pack takes no constraint and no default, a struct, enum, trait or alias takes none, and a function has one rest".

### 1.4 Member parameters `S in U` (§8.1 **Member parameters**)
- "stands for exactly one member of the union `U`, never several; `U` may mention only earlier parameters, none a member parameter … (`<S in S>`, `<K in Array<K> | "b">` and `<A in B, B in A>` are errors)."
- Type argument must be one member: "never a type parameter that could be any type: `Entry<T>` is an error for an unconstrained `T`, and `Entry<K>` checks for `K in Status`."
- **"It takes no `is` constraint beside its union, and its default, if any, is one member: `Kind in Mark = "simple"`."**
- "Declarations take one as functions do, `struct Entry<V, K in Status>`." Examples include `struct Entry<S is struct, K in keyof(S)>` (§5.2 **Key types**).
- Value reading: "One whose members are each a literal type is also a value where a body names it … One with a member holding more values, `S in String`, is no value."
- Variance: "A member parameter (`S in U`) is invariant" (§8.1 **Variance**).
- Type `match`: "A member parameter (§8.1) or one with a struct constraint stands for neither [`Never` or a union]" (§4.6 **Reduction**).

### 1.5 Trait type arguments meaning "any of" (§8.1 **Member parameters**)
- "A constraint's trait (§8.2) may give it a union of members, meaning any of them, where none of the trait's requirements mentions it: `T is DataKind<"live" | "simple">` bounds a kind to either. Where a requirement does, it takes one member … `T is Tagged<"draft" | "sent">` is an error."
- Built-in: "`DataKind<K in Mark>` | nothing: derived, met by a type whose kind (§9.1) is among `K`'s marks … `DataKind<K1>` implies `DataKind<K2>` when `K1`'s marks are `K2`'s" (§8.4 table).

### 1.6 Traits' own type parameters (§8.2 Traits, §8.3 Trait objects)
- Defaults: "Trait type parameters may have defaults, so `T is Addable` means `T is Addable<T>`" (`trait Addable<T = Self>`).
- Constraints allowed: `trait Shown<T is Stringable>` (§8.1); `trait Producer<K in Persistence>` (§9.3).
- Variance derived, never written: "A function's, a trait's and an alias's type parameters take neither [`gives`/`takes`]" (§8.1 **Variance**). "One an associated type's bound names is invariant" (§8.3 **Variance**).
- Constraint takes an exact instantiation: "`T is Source<Int?>` takes exactly that instantiation" (§8.3 **Variance**).

### 1.7 Associated types in traits (§8.2 **Associated types**)
- "`type Key`, maybe with a bound: `type Key is Stringable & Encodable`."
- Implicit kind bound: "Its kind is bounded too, `DataKind<"simple">` where no `DataKind` is written".
- Struct constraint in a bound: "`type Child is Link & struct { next: Self.Child }`"; "needing its own bound to read its bound, `Self.Child.Child`, is a compile error."
- **Member bound:** "`type Mode in Persistence`, bounds it to one member of a union instead, as `S in U` does a type parameter (§8.1), with no constraint beside it".
- Never: "A member bound, `type Mode in Persistence`, gets no member from it, so such a trait isn't met" (§8.2 **`Never`**).
- In structs/enums, associated types are only declared (`type Data = T`), never bounded (§5.2 **Associated types**). Defaults for a trait's associated type: not mentioned.

### 1.8 Struct, enum, alias and extern-struct type parameters
- "Defaults. Any type parameter may have a default, on a struct, enum, trait, alias or function alike" (§8.1 **Defaults**).
- Alias with constraint: `type Data<S is struct> = …` (cheat sheet), `type AnyEntry<S is struct>` (§5.2).
- Struct: `struct Field<T is Encodable>` (§4.6 example), `struct Entry<S is struct, K in keyof(S)>`.
- Extern struct: `extern shared struct WeakRef<T is Disposable>`, `Future<T, K in Persistence>`, `extern struct Fn<Args, Result, Kind in Mark = "simple", Send in Sendability = "plain">` (§19.1); `WeakMap<K is Disposable, V>` (§19.2, whose `WeakMap.create<K, V>()` there is written without the bound).
- Variance markers: "`gives` (covariant) or `takes` (contravariant)" on struct/enum parameters, asserted; on extern struct written, "one written with neither word is invariant" (§8.1, §17.2).
- Enum constraint example: none appears; member parameters allowed ("Declarations take one as functions do").

### 1.9 Defaults (§8.1 **Defaults**)
- "It names only the parameters before it … `<T = T>` and `<A = B, B = Int>` are errors"; may be recursive: `struct Tag<T = Array<Tag>>`; "`type S<T = S> = T`, names no type".
- Member parameter's default is one member (1.4). Packs take none (1.3).
- Inference rule 5: "its default."
- Not stated: whether a default is checked against its parameter's `is` constraint; order of constraint vs default when written together (`T is C = D`) — no example.

### 1.10 Type `match` cases and `infer` (§4.6 **Type `match`**)
- "`case P:` matches a type of `P`'s form. In `P`, `infer T` binds a new type variable … `infer T is C` matches only a part meeting `C`".
- "Without `infer`, `P` is matched as the type itself, after aliases. Matching is exact, with no conversion into a union and no one-element tuple (§4.2), except that a type matched whole … meets a case the type it refines meets: … `true` meets `case Bool:`, … `String - ""` meets `case String:`. Inside another type each is a part of a different type: `Box<"a">` doesn't meet `case Box<String>:`".
- Constraint inheritance: "a variable standing at a constrained parameter meets that parameter's constraints … with `struct Field<T is Encodable>`, `case Field<infer T>:` knows `T is Encodable`."
- "**`case struct …:`** matches a struct type meeting the struct constraint (§8.1), binding its entries' variables … **`case _:`** matches any type. **`match (A, B):`**".
- "**`infer`** stands only in a case's pattern, and a type `match` only as the whole body of an alias or an associated type."
- Unions distribute; reduction rule in generic bodies (unconstrained parameters may be `Never` or a union).
- **exit-outcomes:** "**A member no case matches gives `Never`**, as a union subject's members join, so a type `match` filters a union with no `case _: Never` … `Strings<Int>` is `Never`. A use giving `Never` is no error where it is written … a value meets it where one of that type is expected, and is refused there". Replaces main's "A use no case matches is a compile error where it is written". New `@OnEmpty` (on alias) and `@OnUnmet{message, note}` (on trait) hints (§5.5). §12 adds `RowOf<W>` (a type `match`), and "a work whose outer shape a type parameter decides (`T?`, `Future<T, K>` in a generic body)" is a compile error.

### 1.11 Mark and sendability parameters (§6.4, §9)
- "keeps its argument's mark and sendability through written parameters, `M in Mark` and `S in Sendability`" (§6.4 **Keeping an argument's**).
- "`Mark` is ordered … `Sendability` … They are orders on these two types alone, not subtyping between their members" (§6.4 **Two orders**) — the "ordered" variance (§8.1).
- Head marks: "a member parameter of `Mark` … one of `Persistence` on an async head … or, on a trait's requirement, an associated type bounded to one member of `Mark` … `Self.Mode fn`. … A head naming anything else is a compile error" (§9.2).
- Sendability of a type parameter only from its constraint: "a type parameter constrained `is Sendable`" (§7.4); "a type parameter constrained `is Inert`, or by a trait implying it" (§7.4 **Inert types**).
- Kinds: "A type's kinds are read from its declarations … never from what meets a trait" (§9.1). What a parameter computes "has its bounds' kind" (§9.2).

### 1.12 Mapped types (§5.2 **Mapped struct types**)
- "`{ [F in keyof(S)]: T }` … for each String literal of the union after `in` … `S` is a struct type or a type parameter with a struct constraint (§8.1); any other type is a compile error." "`F` is a type, PascalCase" — not called a member parameter here, while `for K in keyof(S)` is (§11.2).

## 2. Value-level type tests

- **Type patterns** (§11.3): "A bare type name tests a value's type … Against an `any` value it matches the values of that type inside … giving no type arguments, it names no generic one, nor against a type parameter's value … such a pattern is a compile error … a generic one by its bare name whatever its type arguments (`case Box` against a `Box<Int>`) … since a test is membership: `x is String` holds for every `x: "a"`." "A type parameter names the type each instantiation gives it … against any other value it tests its meet with `T`". "An alias names the type it stands for … a generic alias stands for no one type, and `Never` … names none."
- Type arguments in a pattern: "with type arguments, `case Box<Int>{value}`, which only a pattern on a union may give".
- **`any(X)` patterns:** "`x is any(X)` and `case any(X) as v` match a value whose type meets `X` … binding it as its own type met with `any(X)` … Only the call-like form is a pattern: a bare `any`, as in `case any:`, is a name". "A bare `any X` is a type only, never a pattern" (§8.3).
- **Traits:** no pattern form accepts a bare trait name ("a trait is no type", §8.3); the only trait test is `any(X)`.
- **Struct constraints:** no value-level form. `case struct{…}` is a shape *pattern* (field patterns), which "matches a value whose own type is that shape, while a struct declaration's value inside keeps its own type, so it doesn't match" (against an `any` value).
- **Ruled-out / meet tests:** "A type pattern whose meet with a value's type only an instantiation decides, as `x is String` with `x: T` … tests that meet, `T & String` … A pattern taking such a value apart, as `case Point{x}` with `x: T`, is a compile error" (§11.3 **Ruled-out cases**).
- **Difference right side** (§4.2 **Type operators**): "`P` is what an `is` test on a value of `A` can check when the program runs (§11.3): a literal, `None`, a type name as a type pattern writes it, an `any(X)`, and tuples and unions of these".
- **Narrowing** (§11.3): "`x` reads as the meet of its type with what `P` covers (§4.2); where it fails … the difference".
- **`is` in expressions** (§10.2, §10.3): comparison level, "`is` doesn't chain, since a pattern follows it"; `is not` binds nothing (4026).
- **Comprehensions** (§10.5): "`is` bindings in the condition flow into the body"; narrowing in "a comprehension's produced expression past its filter" (§11.3).
- **Conditions decided by types** (§11.1): "of a literal and a value whose type can't hold it (a literal type, a union of literals, a member parameter, a struct's keys not known yet but those its constraint names …) … and `x is` a pattern its subject's type rules out". §8.1: a member parameter's value is "always unequal to one no member equals, a condition decided by types".

## 3. Meanings of `in` and `is`

`in`: (1) member type parameter `S in U` (§8.1); (2) member-bound associated type `type Mode in Persistence` (§8.2); (3) mapped-type key `[F in keyof(S)]`, `[K in "retries" | "region"]` (§5.2); (4) `for x in c` over an `Iterable` (§8.4, §11.1); (5) field loop `for key, value in ...x` (§11.2); (6) type-key loop `for K in keyof(S)` declaring a member parameter (§11.2); (7) comprehension headers, array and struct (§10.5); (8) membership operator `x in c`, `x not in c` → `includes` / `Container` (§10.2), chains with comparisons.

`is`: (1) type-parameter constraint `T is C`, incl. `is struct {…}` (§8.1); (2) struct-constraint entries `name is C`, `[_] is C` (§8.1); (3) trait associated-type bound `type Key is C` (§8.2); (4) `infer T is C` (§4.6); (5) value test `x is P`, `x is not P` (§11.3); (6) struct-pattern item `field is Pattern` (§11.3); (7) `case` in a `match` is the pattern form of (5) (no `is` keyword); (8) `case struct …:` in a type `match` is a struct constraint written *without* `is`.

## 4. Fitting rules relevant to a subtype bound

- **Below:** "A type is a set of values, and a type is below another when every value of it is a value of the other. A value fits wherever a type it is a value of is expected, as it is: a literal type's value … a member's where a union holding it is … a value whose type meets a trait where an `any` type of it is" (§4.1).
- **Conversions that build values** (not "below"): "a nominal struct's value is converted into its equal shape wherever that shape is expected (§5.2), a function fits where one of its parameters giving a future … and a one-element tuple and its element" (§4.1).
- **Declared struct vs shape:** "A value of a struct declaration fits where a shape is expected when its fields, with its type arguments substituted, are that shape, and none of its fields is annotated (§5.5) … the conversion copies the value as the shape … A shape never fits a struct declaration" (§5.2 **Nominal to shape**). In unions: "A struct declaration and its shape stay apart, since the conversion from one to the other rebuilds the value as another type" (§4.2 **A set**). Shape identity: exact field equality; no width relation between shapes stated. Inference fills a shape from a struct: "`fn f<T>(p: { x: T, y: T })` called with a `struct Pixel { x: Int, y: Int }` gives `T` an `Int`" (§8.1).
- **`any(C)` vs `T is C`:** "it is below only what every instantiation is, itself, its constraints' `any(…)`s and unions holding it, and its meet with a type it isn't known to be below stays `T & X`, while `T & any(C)` is `T` for `T is C`" (§8.1 **Checked once**). "An `any` type meets its own traits, so its values pass where `T is Notifier` is expected" (§8.3 **Calls**). Object safety restricts `any(C)`, not `T is C`: "`any(Comparable)` … and `any(Default)` … are errors" (§8.3).
- **Unions and traits:** a union "meets a trait as a type, for a bound or a call … its values convert into an `any` type when each member meets the trait instead" (§8.2 **Unions**) — bound rule needs object safety and never yields `Encodable`/`Decodable`.
- **Inference bounds** (§8.1, rules 1–5): "What the parameter is given bounds it below, what it gives, a function type's parameter, bounds it above". Rule 2: "where every other bound and the parameter's constraints agree". Rule 3: "the join of what it was given (§4.2), which no upper bound refuses". Rule 4: "an upper bound every other bound agrees with, a written union among them". Constraints act as a check, not a source: "A generic function matches beside others only where the type arguments the call infers for it meet their bounds … Matching alone, it is chosen, and its unmet bound reported" (§6.3). "Inference never goes through an associated type or a type `match`" (§8.1).
- **Never:** "a type parameter stands for whatever it becomes, `Never` included unless its constraint rules that out" (§8.1). `Never` meets every trait whose requirements need a value (§8.2).

## 5. Inconsistencies, asymmetries and holes observed

1. **No subtype bound exists.** `is` takes traits or a struct constraint; `in` takes "exactly one member". "Any type fitting `U`" has no form, though inference already computes upper bounds (rules 3–4) and "below" is defined (§4.1).
2. **`in` vs "fits":** `S in U` stands for one member, never several, never a subtype of a member that isn't a member — except "a literal type whose base is a member fills it with that base". A union of members doesn't fill it.
3. **Union argument means two things:** in a trait argument under a constraint, `DataKind<"live" | "simple">` = "any of" (only when no requirement mentions the parameter); elsewhere a union argument is one type; `T is Tagged<"draft" | "sent">` is an error.
4. **"Stands only after `is`" vs `case struct …:`** — a struct constraint appears in type `match` cases without `is` (§4.6 vs §8.1).
5. **Exact `case P:` vs "meets":** type `match` cases match exactly ("Without `infer`, `P` is matched as the type itself"), so `case any(X):` is matched exactly, while value-level `x is any(X)` tests "meets". "Meets a trait" in a type `match` needs `infer T is C`; there is no `case is C:` and no `infer T in U`.
6. **Struct constraint (open) vs shape (exact) vs declared struct (converted):** a struct constraint accepts extra fields; a shape type demands an exact field set; a declared struct only converts into an equal shape and stays apart from it in unions. "Only a struct type meets one" — excludes shared/extern structs, `any`, unions, while trait field requirements are met by getters, primitives, shared structs (§8.2 **Fields**).
7. **Constraint exactness vs `any` variance:** "`T is Source<Int?>` takes exactly that instantiation", while "a type meeting `Source<Int>` converts into an `any(Source<Int?>)`" (§8.3).
8. **Object safety** restricts `any(C)` but not `T is C`, so `T is C` doesn't always have an `any(C)` to sit below.
9. **"Bound" names two things:** inference bounds (lower/upper, §8.1) and constraints ("unmet bound", §6.3; associated-type "bound", §8.2).
10. **`&` three meanings:** trait join after `is`; type meet `A & B`; per-field inside struct-constraint braces vs whole parameter outside. Plus reference `&` and bitwise `&` (§8.2 notes "it never means a reference" in constraint position).
11. **Defaults vs constraints:** not stated whether a default is checked against an `is` constraint; only the member default ("is one member") is constrained.
12. **Mapped-type key `F`** isn't called a member parameter (§5.2), while `for K in keyof(S)`'s `K` is (§11.2), and `{ [K in keyof(S)]: Entry<S, K> }` passes it as one.
13. **Variance markers** (`gives`/`takes`) exist only on struct/enum/extern parameters; traits derive; functions/aliases take none; member parameters always invariant.
14. **Union meeting a trait** has two rules: as a type for a bound (each member, object-safe, never `Encodable`) vs its values converting into `any` (each member) (§8.2).
15. **Never vs constraints:** a struct-constrained or member parameter "stands for neither" `Never` nor a union (§4.6), while trait-constrained ones may be `Never`. Field loops still define a pass for "a value of type `Never`" (§11.2).
16. **`WeakMap<K is Disposable, V>`** vs `WeakMap.create<K, V>()` without the bound (§19.2) — bound written on the type, not on the static function's parameter.
17. **exit-outcomes** makes an unmatched type `match` give `Never` (a filter), so a type condition can now produce an empty type silently until a value is needed; `@OnUnmet` hints attach to traits only (not struct constraints or member bounds).
