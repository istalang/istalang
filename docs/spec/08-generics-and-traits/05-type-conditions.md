---
description: type conditions, the one home for constraining a type — the three kinds (struct type, shape, trait) and their conversion, the relations extends/within/in/exactly, the bare form, joining with & | and or, `_`, spellings, implication, what a body knows, union conditions; read before changing conditions, bounds, conformance or type match cases
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-05
last_updated: 2026-12-17
tags: [language, spec, conditions]
---

# 8.5 Type conditions

A **condition** states what a type must be. Every place one stands reads it alike: a type parameter, an associated type, an `infer` variable, a shape's entry (§8.6) and a type `match` pattern (§4.6). The words this section uses: the **subject** is the type a condition is about; the **operand** what follows its keyword; a **part** one side of a bare `&` or `|`; a **member** one of a union's, a union condition's or an `in`'s; an **entry** one of a shape's.

```ista
shape Priced:                                                           # stored fields
    price: Float

trait Keyed:                                                            # what a type offers
    fn get label(self: Self) -> String                                 # a getter or a stored field
    type Key: Stringable & Comparable
    fn key(self: Self) -> Self.Key

fn least<T: Comparable>(xs: Array<T>) -> T:                             # a trait: extends
    xs[0]
fn pick<T: Status>(a: T, b: T) -> T: a                                 # a type: within
fn total<S: Priced>(s: S) -> Float: s.price                             # a shape: extends
fn reset<S: { price: exactly Float }>(s: &S): s.price = 0.0             # braces: a shape
fn upcast<U, T: U>(t: T) -> U: t                                        # a parameter: within
fn describe<S in Status>() -> String: S                                 # exactly one member

type Status = "draft" | "sent"
```

Examples use `struct Point { x: Int, y: Int }`, `struct Point3 { x: Int, y: Int, z: Int }` and `struct Pixel { x: Int, y: Int }`, all declared, so each is its own type.

## Three kinds: struct type → shape → trait

| | Declares | Is | Met by | Named | Inline |
| --- | --- | --- | --- | --- | --- |
| **struct type** | what a value stores, exactly | a type | its values (`within`), itself (`exactly`) | `struct Point { … }` | `struct { x: Int }` |
| **shape** | stored fields, open | a condition | a struct storing them, never a union | `shape Priced { … }` (§8.6) | `{ x: Int }` |
| **trait** | functions (getters among them), static functions, associated types | a condition | any type, a union member by member (§8.2) | `trait Keyed { … }` | none |

- **The site assigns the kind; nested braces inherit it.** Bare braces `{ … }` and an indented block of fields are one construct, read the same way: each site assigns them a kind, and braces or a block nested inside inherit it, type arguments included, until `struct` switches it.
  - **Type sites assign a struct type:** a field of a struct or a struct type, a parameter, a `let`, a result, an alias's body, a case's type, and the operands of `within`, `exactly` and `in`, which take types. A type argument is no site: it takes its enclosing site's kind. `p: { x: Int }`, `type P = { … }`, `struct R { data: { a: Int } }` (or `data:` over an indented block), `{ [F in keyof(S)]: S[F]? }` and `keyof({})` are struct types (§5.2).
  - **Condition sites assign a shape:** a binder's `:`, the operand of `extends`, a case's pattern, `any(…)`, a shape's entry. `T: { x: Int }`, `any({ x: Int })`, `case { id: infer K }:` and `shape S { meta: { id: Int } }` (or `meta:` over a block, under `shape S:`) are shapes, and `T: Box<{ x: Int }>` is a `Box` of some struct with `x`.
  - **`struct` is the one explicit switch,** needed only where a condition stands: `T: Box<struct { x: Int }>` is a `Box` of that struct type, and in `shape S { meta: struct { a: { b: Int } } }`, `{ b: Int }` is a struct type too. No switch the other way exists, since no type site takes a shape. `ista fmt` drops `struct` where the site already assigns it.

  The site is always the nearest enclosing one, so the kind is read locally. The one line where two kinds stand side by side is a case: in `case { a: Int }: { b: Int }` the pattern is a condition and the case's type a type. `{}` is the empty shape where a condition stands, met by every struct (a non-struct argument's error says so), and the empty struct type where a type does. A shape has no mapped entry: `T: { [F in keyof(S)]: Int }` is an error suggesting `T: struct { … }`. A named shape where a type stands, `p: Priced`, is an error suggesting a type parameter `<S: Priced>`, and last `any(Priced)`, labelled "read-only: any type with a getter `price`". A bare `struct`, with no braces, is no type and no condition.
- **Each kind converts to the next, never back.** Where a shape is expected, a struct type or a shape is given; where a trait is expected, any of the three; where a type is expected (`within`, `exactly`), only a type:

  | Given | as a shape | as a trait |
  | --- | --- | --- |
  | a struct type known where it is written (declared, `struct { … }`, an alias of either) | its own fields, one level, each read through `within`: `extends Point` is `extends { x: Int, y: Int }`; a field of a struct type stays that type, so with `struct Line { a: Point, b: Point }`, `extends Line` is `{ a: Point, b: Point }`, and `{ a: extends Point, b: extends Point }` opens them | its shape's |
  | a shape | itself | each entry `x: U` the getter requirement `fn get x(self: Self) -> U` |
  | a trait | error: "a trait stores nothing" | itself |

  A struct type's shape is its fields visible where the conversion is written, with their types after type arguments are substituted; annotations (§5.5) play no part. A shared or extern struct converts to neither: its fields aren't read with `.` (§5.4), so `extends Lease`, `extends Array<Int>` and `any(Lease)` are errors. A shape entry converts to a trait only when it gives one type (`within`, `in`, `exactly` or a bare type, not `extends`) not built from `Self`, its getter giving that type (`Status` for `x: in Status`); `[_]` never does. This is object safety (§8.3), and the error names the entry. The converted trait has one requirement per entry, so `any({ x: Int, y: Int })` is `any({ x: Int } & { y: Int })`.
- **`any(X)` is a trait object** (§8.3) over the trait `X` converts to: `any(Point)` and `any({ size: Int })` hold any type with a getter (or `.`-read field) `x` and `y`, or `size`. It meets that trait, never the shape: a boxed value stores nothing, so `keyof`, `S[K]` and writes never reach one.
- **A struct type** is §5.2's, declared or anonymous. Its width is exact: a value fits a struct type only with exactly its fields, since positional layout, equality, codecs and derived kinds rely on it.
- **A shape** (§8.6) names stored fields, and is met by any struct storing them. It is never a type.
- **A trait** (§8.2) names functions, static functions and associated types, and **has no fields**: its getter requirement `fn get label(self: Self) -> String` is met by a getter (§5.2) or by a field read with `.`. A type needing stored fields and functions is written `T: Keyed & Priced`.

## One grammar at every site

- **A condition** is `extends C`, `within U`, `in U`, `exactly T` or a bare `X` (below).
  - **Joining:** `&` and `|` join operands, the parts of one bare form or of one keyword's operand; `and` and `or` join conditions. A bare `&` or `|` reads part by part: `T: U & Comparable` is `within U` and `extends Comparable`, `T: Status | { id: Int }` is either part, so joining never asks the writer what each name is. `and` and `or` join conditions, bare or keyword: `S in Status and Comparable`, `T: None or extends Point` (`None`, or `Point`'s fields). `and` binds tighter than `or`, as for `Bool` (§10.3), and parentheses group.
  - **A union condition** is one joined by `|` or `or`; it is met member by member (below): `Point3 | None` meets `None or extends Point`.
  - **An alternative without its `in` or `exactly` is an error,** where an `or` has a distributed alternative lacking one: each is asked of the subject whole, so it is said once, outside the `or`: `S in A or in B` would take a different union per alternative for one member, and `T exactly Int or exactly String` a different type per alternative for one subject. The error suggests `in A | B`. An `or` every distributed alternative of which keeps the `in` is valid: `S: in Status and (Named or Tagged)` is `(in Status and Named) or (in Status and Tagged)`.
  - **Other joins stay as written** where no form met by the same subjects is shorter: `in U and within V` and `exactly T and C` are valid (`&` cuts members, so `in U & V` would differ).
  - **A condition no inhabited type meets is an error,** decided by the emptiness of the types it admits: `T: { x: Int } & { x: String }` (only `struct { x: Never }` stores both) is one, and so is one fixing its subject to a known nominal or primitive type, by `within` or `exactly`, beside a trait that type surely doesn't meet: `T: Point & Named`, with no `name` for `Point`, wherever it is written, a bound, a shape's entry or a type `match` case. A trait whose arguments name the subject is left to conformance where the bound is met, and a `Never` an instantiation reaches is no error. Where one form says what was meant, the error suggests it: `T: struct { x: Int } & struct { y: Int }` suggests the struct type with both fields.
  - **A condition with more than 256 alternatives once its groups are distributed is an error,** a limit the checker works within, as it budgets other questions: six groups of three `or`ed alternatives joined by `and` make 729.
- **The same condition follows every subject:**

  | Site | Keyword form | Bare form |
  | --- | --- | --- |
  | a type parameter (function, struct, enum, trait, shape, alias, extern struct) | `T extends C`, `T within U` | `T: X` |
  | an associated type | `type Key within Persistence` | `type Key: X` |
  | an `infer` variable | `infer V within U`, `infer V extends C` | `infer V: X` (accepted) |
  | a shape entry (§8.6) | `x: extends Point`, `x: exactly T` | `x: X` |
  | a type `match` pattern, at its top or nested (§4.6) | `case extends Point:`, `Box<within Int?>` | `case X:`, `Box<X>` |

  A binder's full form is `[gives | takes] Name [: X | conditions] [= D]`; a pack `...A` takes none. The `:` of an entry belongs to the field, as `case` belongs to the case; neither is part of the condition, so `x: within Int` reads as `T within Int` does.
- **`_` is an unnamed type the checker finds,** an `infer` nobody names, the meaning it has in a return type (`fn x(): _ = …`). It stands in any type position of a condition's operand or a pattern: `T: struct { x: Int, y: _ }` takes some `struct { x: Int, y: Y }`; `case Box<_>:` any `Box`. Being "some `Y`", not a top type, it is right in an invariant position: `T: Cell<_>` takes every `Cell`, and a union of `Cell`s member by member. The body reaches the part only by naming it with `infer`; a field's part is the opaque `T["y"]`. `[_]` keeps its meaning, every stored field no other entry names. On a binder, `T: _` is no condition; an entry's `x: _` requires the field.
- **What a condition does where:**

  | Where | A condition is | `= D` |
  | --- | --- | --- |
  | a type parameter, an associated type, a shape entry | a requirement: an argument not meeting it is a compile error | on a type parameter (§8.1) |
  | a type's `implements` clause | an assertion: the type, at its own type parameters, not meeting it is a compile error (§8.2) | no |
  | a trait's or a shape's `extends` clause | its parts: the declaration asks what they ask beside its own, as `&` joins them (§8.2, §8.6) | no |
  | `infer`, a pattern position | a test: the case doesn't match | no |
  | a mapped-type key, a type field loop's key | no condition beyond its `in` | no |
  | a pack (`...A`) | not allowed | no |

- **`exactly` on a type parameter or an associated type** is an error suggesting the type itself: it would make the binder a second name. It tests in a pattern and requires in an entry.
- **Member parameters** take conditions beside their union (`<S in Status and Comparable>`), `infer` takes every condition, and an associated type takes them all.
- **What a condition may name.** A binder's `within` and `in` name only earlier parameters, never their own (§8.1). Anywhere inside an `extends` operand the binder may name itself, in a trait's arguments (`T: Into<T>`) or in an entry (`S: { next: S? }`), but not where its bound must be known to read it: `S: { b: S["a"] }`, `T: { a: keyof(T) }` and `T: Into<any(Into<T>) | T>` are errors.
- **A default meets its own conditions:** checked where it is declared when neither names another parameter (`<T: Stringable = Socket>` is an error there), and otherwise where an instantiation fills it.
- **The implicit kind bound** (`DataKind<Never>` where no `DataKind` is written, §8.2, §9.2) stays on associated types and shape entries; never type parameters or `infer` variables.
- **`extends`, `within`, `exactly` and `shape` are contextual words** (§2.2): `extends`, `within` and `exactly` are keywords only where a condition starts, after a binder's name, `infer T`, an entry's `:`, a type `match`'s `case`, a pattern's type position, `and` or `or`, as `gives` and `takes` are before a binder; `shape` only before a declaration's name. A variable may still be named `within`, and a value `match`'s `case within:` binds one; `fn measure(shape: Figure)` stays valid.

## The relations, and the bare form

Each keyword asks one thing and takes a fixed kind of operand, known where it is written:

| | `T extends C`: `T` meets `C` | `T within U`: every value of `T` is a value of `U` (§4.1 "below") | `T exactly U`: `T` is `U` |
| --- | --- | --- | --- |
| a trait, a shape (named, or braces) | `T` meets it | error: "a condition: `T: Comparable`" | the same error |
| a struct type: `Point`, `struct { x: Int }`, an alias of one | its shape: `Point3` qualifies for `Point` | `Point`, or a narrower instance of it | `Point` |
| another type: `Status`, a parameter `P` | error: "a type: `T: Status`" | inclusion | identity |
| inside a generic body | the trait's requirements; the shape's entries (§8.6) | a `T` value goes where a `U` is expected, as it is | `T` is `U` |

`T in U` stands for exactly one member of `U` (§8.1's member parameters).

- **The bare form reads by what `X` is,** never by the site or by what a parameter becomes:

  | `X` | Reads |
  | --- | --- |
  | a trait, or a shape (named, or braces where a condition stands) | `extends X` |
  | a type: `Int`, `Status`, `None`, an enum, a tuple, a struct type (declared, `struct { … }`, an alias of one), `any(C)`, a type parameter, an associated type (`K.Key`), `S["x"]`, an `infer` variable | `within X` |
  | `A & B`, `A \| B` | each part by the rows above |

  A name is a trait, a shape or a type by its declaration, and braces by their site, so the bare form is never ambiguous: `T: Point` is `T within Point`, as Kotlin's `T : Point` and Swift's are, and `T: { x: Int }` is the shape, as TypeScript's `T extends { x: number }` is. The fields of a declared struct, open, are written `T extends Point`, the one place a keyword is needed for a struct type.
- **Nested bare types read by variance.** A bare type nested in another is compared as its argument's variance compares it, wherever it stands and whatever its siblings hold: by inclusion where the argument is given, by identity where it is invariant, reversed where it is taken. So `case Box<Int?>:` matches what `case within Box<Int?>:` does, and with `Conv<A, B>` invariant, `case Conv<Int?, infer B>:` refuses `Conv<Int, String>` as `case Conv<Int?, String>:` does. A keyword states its own relation at its position (`Box<within Int?>`). A trait or a shape has no variance reading, so in a nested position it is a bare condition: `Box<Comparable>` is `Box<extends Comparable>`, `Box<{ id: Int }>` a `Box` of a struct with `id`. A nested position takes a whole condition, `and` and `or` included: `Box<None or extends Point>` is a `Box` whose argument meets either, so `Box<Point?>` meets it member by member, which `Box<None> or Box<extends Point>` doesn't. Outside a condition, a condition where a type stands is an error (5870).
- **Spellings.** Every spelling the compiler reads one way is accepted, and `ista fmt` rewrites each condition to its canonical form of exactly the same meaning: the bare form where one exists, else the keyword form. It rewrites a condition only to one met by the same subjects: `T extends Comparable`, `<T: extends C>` and `T within U` become `T: Comparable`, `<T: C>` and `T: U`; `T: A and B` and `T: A or B` of bare parts become `T: A & B` and `T: A | B`; `T within A and within B` becomes `T: A & B`; `case _ extends C:` becomes `case extends C:`; `T: _` goes; a binder's `:` before a keyword goes, unlike an entry's, which belongs to the field (`<T: extends Point>`, `<T: in Status>` become `<T extends Point>`, `<T in Status>`). So a keyword stays only where it says what the bare form doesn't: `extends` before a struct type, `exactly`, `in`, and `and`/`or` beside one of those. Two exceptions are deliberate, each where the shorter form reads wrongly though the compiler reads it one way: a trait's `x: T` reads as a field, and `ista fmt` writes the getter (§8.2); `infer K: Int` inside an entry chains colons (`{ id: infer K: Int }`), and `ista fmt` writes the keyword after `infer V` for every relation. An operand of the wrong kind for its keyword (`T extends Status`, `T within Comparable`) is an error: no form means the same. `ista fmt` decides by the declarations names resolve to; where a name doesn't resolve, it keeps the form written.
- **Why the keywords.** One word for both relations would leave the reader to guess which a name stands for: `fn f<P, T extends P>(t: T) -> P: t` would ask "has at least `P`'s fields" if `P` became a struct type and "inside `P`" otherwise, so its body could assume neither. It is an error naming `T: P`, which is valid and refuses `f<struct { x: Int }, Point3>`. `extends` follows TypeScript and every peer's interface bound (Java `extends`, Kotlin, Swift and Rust `:`); `within` is Scala's `<:`, and pairs with `in`: `S in Status` is one member, `S within Status` any part.
- **`extends`'s operand** holds traits, shapes and struct types, joined by `&` and `|`: `|` inside it is "either condition". Another type in it is the "a type" error: `T extends Point | None` reads "meets `None`", and the error suggests `T: None or extends Point`.
- **A union condition is met member by member:** each member of the subject meets one of its members, and each shape among them is met by one member of the subject at most, so narrowing to it leaves a struct type. `Item | None` meets `{ id: Int } | None`; `Point3 | Pixel | None` doesn't. `exactly U` fixes the subject to `U` whole, and `U` meets every relation beside it but `in`, an `or` included, member by member: `Int | String` meets `exactly Int | String and (Int or String)`.
- **Only a struct type meets a shape.** A union stores nothing, so it never meets one; it meets a trait member by member (§8.2): `Point3 | Pixel` meets a trait requiring the getter `x`, never the shape `{ x: Int }`, and the error suggests such a trait, or `S: any({ x: Int })`. `Never` meets no shape either, so every operation a shape allows (`keyof`, `S["x"]`, a field loop, a literal building `S`) has a struct behind it. `within U` therefore never implies `extends U`'s shape. A body that only passes its value on still type-checks: under `fn f<T: Point>(t: T) -> Int: g(t)` with `fn g<S extends Point>(s: S) -> Int`, `S` settles on `Point` (§8.1); only a call that must keep `T` itself is refused, with a hint for `T extends Point`.
- **Implication.** `exactly U` implies `within U`; `in U` implies `within U`; `within U` implies `within V` when `U` is within `V`; `extends A & B` implies `extends A`; a shape implies another by its entries (§8.6), and every trait whose getter requirements its conversion meets. A generic body passing its own parameters on proves the callee's conditions by this chain.
- **What a body knows.** What holds under every argument the conditions admit: under an `extends`, the trait's requirements and the shape's entries; under a `within U`, that a value is a `U`, its fields and items read through `U` (`t.x` under `T: Point`, `s->id` under `S: SharedAcc`, §5.4). A union condition narrows by the tests a body already writes (`is none`, `?.`, `??`, a literal pattern, `==` against a literal, §11.3), each member left keeping its condition: `s.meta?.id` reads `id` under `meta: { id: Int }?`. A field every member names reads per member, and a literal test on it narrows to the members whose field admits the literal, as on a union type (§4.2): `s.kind == "circle"` narrows below. Every other use of the subject (`keyof`, `S[K]`, a field loop, a spread) needs a union member first.

  ```ista
  fn area<S: { kind: "circle", r: Float } | { kind: "rect", w: Float, h: Float }>(s: S) -> Float:
      if s.kind == "circle": 3.14 * s.r * s.r else: s.w * s.h
  ```
- **`extends` opens a struct type's own fields, never its fields' types or type arguments.** An entry is a condition itself (§8.6); a type argument written as a type is compared by inclusion and the argument's variance: `T: Box<struct { x: Int }>` asks for a `Box` of that struct type, and `T: Box<{ x: Int }>` for a `Box` of some struct with `x`.
- **Below is set inclusion.** Where an instantiation needs a value rebuilt to be seen as another type (`Array<Int>` as `Array<Int?>`, §8.1), the per-instantiation code inserts the conversion; the relation itself is inclusion: a declared struct is not within an anonymous struct type, nor `(T,)` within `T`. A `Pixel` value is a `Pixel`, which §5.2 rebuilds as a `struct { x: Int, y: Int }` when one is expected, never a value of that type. So for `fn f<T: struct { x: Int, y: Int }>(p: T)`, `f(pixel)` settles `T` on the struct type and converts the argument, and the body sees no `Pixel`; `f<Pixel>` is refused, its error naming `T: { x: Int, y: Int }` for a body that keeps the `Pixel`.
- **A `within` bound with no narrower type than its operand** but `Never`, as `T: Point` for a non-generic declared `Point`, gets a warning (5841) suggesting the plain parameter type `p: Point`, or `T extends Point` for its fields.
- **`within` admits `Never` and unions,** since both are subsets: `T: Status` stands for `"draft"`, `"draft" | "sent"`, `Status` or `Never`. A type `match` on it distributes and stays unreduced in a generic body, as for an unconstrained parameter (§4.6); so does one on a parameter with only traits, which a union or `Never` may meet. A member parameter (`in`) and a parameter whose condition is a shape (not a union holding one), which only a struct meets, stand for neither `Never` nor a union.
- **Trait and shape arguments follow variance,** as `any(C)` does (§8.3): `T: Source<Int?>` is met by a type meeting `Source<Int>` when `Source` only gives its argument. Where a type meets several instantiations that qualify, §8.3's closest-one rule picks the witness.
- **For a trait, `T: C` and `T: any(C)` both stay.** `any(C)` meets `C` (§8.3), so both admit it. They differ in two ways: `within any(C)` steers inference (§8.1), so `f(1, "a")` for `fn f<T: any(Stringable)>(a: T, b: T)` boxes both into an `any(Stringable)` where `T: Stringable` reports that `Int` and `String` differ; and a static requirement is called only through `T: C`. Where neither can matter, because `T` is the whole type of just one parameter and nothing else names it, a hint suggests `T: C`. For a shape the two admit different types: that is the point of two kinds.

```ista
fn label<T: Status>(s: T) -> String: s                # a T is a Status, a Status a String
fn first<T: Int?>(xs: Array<T>) -> Int?: xs[0]        # an Array<T> item is an Int?
fn keep<T: struct { x: Int }>(t: T) -> { x: Int }: t

type Status = "draft" | "sent"
```

## Exactly, and values

- **"Exactly" is the checker's type identity,** after aliases. It is not "each within the other": two spellings of one set that a conversion rebuilds (§4.2) are not identical, and an `exactly` entry's write depends on that.
- **Value tests** keep `is`: `x is Int`, `x is any(Stringable)`, `case Box{v}` (§11.3). It also takes a pattern, destructuring and binding (`x is Point{x, y}`, `x is 0`, `x is none`), whose type-level counterpart is a type `match` case. A type pattern tests membership, as `within` does for types: `x is String` holds for `x: "a"` as `"a" within String` does.

| | equal | inside | meets |
| --- | --- | --- | --- |
| values | `x == 1` | `x is Int`, `x is any(Stringable)` | none |
| types | `T exactly U` | `T within U` | `T extends C` |

- **No lower bounds** (`super`, `>:`): Kotlin, Swift, Rust and TypeScript have none on declarations either.
