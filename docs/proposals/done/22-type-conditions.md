---
description: proposal 22 of docs/proposals, type conditions — three kinds converting one way (struct type → shape → trait), one condition grammar for type parameters, associated types, infer variables, shape members and type match patterns: `extends` (meets a shape or a trait), `within` (every value is a value of a type), `in` (exactly one member), `exactly` (type identity); a bare form `: X` read by what X is; braces and indented blocks take the kind their site assigns (a shape where a condition stands, a struct type where a type does), `struct { … }` always a type; `_` an unnamed type; read before specifying or implementing a constraint, bound, shape, getter requirement, member parameter or type match case
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-05
last_updated: 2026-12-05
tags: [proposal, language, types, generics, type-conditions, shapes]
---

# Proposal: type conditions

Istalang states conditions on types with two words that don't line up. `is` constrains by a trait or
a struct constraint (`T is Stringable`, `S is struct { … }`) and also tests a value (`x is Int`);
`in` stands for exactly one member (`S in Status`). No form says "any type inside `U`", a struct
constraint can't be named, and each place a condition can stand takes its own subset:

| Where | Takes in the spec |
| --- | --- |
| a type parameter | `is`, or `in` (never both) |
| an associated type | `is`, or `in` (never both) |
| an `infer` variable | `is` only |
| a struct-constraint entry | `name: T` (exact), `name is C` |
| a type `match` case | a form, `struct {…}` (with no `is`), `_` |
| a pack | nothing |

The compiler mirrors this: a type parameter's syntax is built by hand in four places, a type's bounds
have four records, and four checkers each judge a different part of a bound. This proposal gives
every place one grammar, one meaning per word and one home per concept. The evidence is in
`docs/work/type-conditions/research-raw/` (spec inventory `report-spec.md`, compiler and corpus
`report-code.md`, `width-subtyping.md`, `shapes-as-traits.md`); the reviews it answers are
`docs/work/type-conditions/proposal-review-*.md`. Section numbers refer to the spec (`docs/spec/`);
"the spec" means the language before this proposal.

```ista
shape Priced:                                                           # stored fields
    price: Float

trait Keyed:                                                            # what a type offers
    fn get label(self: Self) -> String                                 # a getter or a stored field
    type Key: Stringable & Encodable
    fn key(self: Self) -> Self.Key

fn sort<T: Comparable>(xs: Array<T>) -> Array<T>                        # a trait: extends
fn pick<T: Status>(a: T, b: T) -> T                                     # a type: within
fn keep<T: Status | { id: Int }>(t: T) -> T                              # each part by its kind
fn total<S: Priced>(s: S) -> Float: s.price                             # a shape: extends
fn reset<S: { price: exactly Float }>(s: &S): s.price = 0.0             # braces: a shape
fn norm<P extends Point>(p: P) -> Float                                 # Point's fields: Point3 too
fn upcast<U, T: U>(t: T) -> U: t                                        # a parameter: within
fn least<U, T: U & Comparable>(xs: Array<T>) -> U                       # & read part by part
fn tagOf<T: None or extends Point>(t: T) -> String                       # or: None, or Point's fields
fn describe<S in Status>() -> String: S                                 # exactly one member
fn show<K: Keyed>(k: K) -> String: `${k.key()}`

type IdOf<T> = match T:
    case exactly { id: Int }: "exactly that struct type"
    case struct { id: Int }: "that struct type, or a narrower one"
    case { id: infer K }: K                                             # any struct with an id
    case Box<infer V within String>: V
    case Box<Comparable>: "a Box of something comparable"
    case Int | Float: T
```

Examples use `struct Point { x: Int, y: Int }`, `struct Point3 { x: Int, y: Int, z: Int }` and
`struct Pixel { x: Int, y: Int }` (§5.2's), all declared, so each is its own type.

## Rules

### 1. Three kinds: struct type → shape → trait

| | Declares | Is | Met by | Named | Inline |
| --- | --- | --- | --- | --- | --- |
| **struct type** | what a value stores, exactly | a type | its values (`within`), itself (`exactly`) | `struct Point { … }` | `struct { x: Int }` |
| **shape** | stored fields, open | a condition | a struct storing them, never a union | `shape Priced { … }` | `{ x: Int }` |
| **trait** | functions (getters among them), static functions, associated types | a condition | any type, a union member by member (§8.2) | `trait Keyed { … }` | left for later |

- **The site assigns the kind; nested braces inherit it.** Bare braces `{ … }` and an indented
  block of fields are one construct, read the same way: each site assigns them a kind, and braces
  or a block nested inside inherit it, type arguments included, until `struct` switches it.
  - **Type sites assign a struct type:** a field of a struct or a struct type, a parameter, a
    `let`, a result, an alias's body, a case's type, and the operands of `within`, `exactly` and
    `in`, which take types. A type argument is no site: it takes its enclosing site's kind. `p: { x: Int }`, `type P = { … }`,
    `struct R { data: { a: Int } }` (or `data:` over an indented block), `{ [F in keyof(S)]: S[F]? }`
    and `keyof({})` are struct types, as in the spec.
  - **Condition sites assign a shape:** a binder's `:`, the operand of `extends`, a case's pattern,
    `any(…)`, a shape's entry. `T: { x: Int }`, `any({ x: Int })`, `case { id: infer K }:`,
    `shape S { meta: { id: Int } }` (or `meta:` over a block, under `shape S:`) are shapes, and
    `T: Box<{ x: Int }>` is a `Box` of some struct with `x`.
  - **`struct` is the one explicit switch,** needed only where a condition stands:
    `T: Box<struct { x: Int }>` is a `Box` of that struct type, and in
    `shape S { meta: struct { a: { b: Int } } }`, `{ b: Int }` is a struct type too. No switch the
    other way exists, since no type site takes a shape. `ista fmt` drops `struct` where the site
    already assigns it (Rule 3, spellings).

  The site is always the nearest enclosing one, so the kind is read locally. The one line where two
  kinds stand side by side is a case: in `case { a: Int }: { b: Int }` the pattern is a condition
  and the case's type a type. `{}` is the empty shape where a condition stands, met by every struct
  (TypeScript's `{}` is any non-null value; a non-struct argument's error says so), and the empty
  struct type where a type does. A shape has no mapped entry: `T: { [F in keyof(S)]: Int }` is an
  error suggesting `T: struct { … }`. A named shape where a type stands, `p: Priced`, is an error
  suggesting a type parameter `<S: Priced>`, and last `any(Priced)`, labelled "read-only: any type
  with a getter `price`". A bare `struct`, with no braces, is no type and no condition.
- **Each kind converts to the next, never back.** Where a shape is expected, a struct type or a
  shape is given; where a trait is expected, any of the three; where a type is expected (`within`,
  `exactly`), only a type:

  | Given | as a shape | as a trait |
  | --- | --- | --- |
  | a struct type known where it is written (declared, `struct { … }`, an alias of either) | its own fields, one level, each read through `within`: `extends Point` is `extends { x: Int, y: Int }`; a field of a struct type stays that type, so with `struct Line { a: Point, b: Point }`, `extends Line` is `{ a: Point, b: Point }`, and `{ a: extends Point, b: extends Point }` opens them | its shape's |
  | a shape | itself | each entry `x: U` the getter requirement `fn get x(self: Self) -> U` |
  | a trait | error: "a trait stores nothing" | itself |

  A struct type's shape is its fields visible where the conversion is written, with their types
  after type arguments are substituted; annotations (§5.5) play no part. A shared or extern struct
  converts to neither: its fields aren't read with `.` (§5.4), so `extends Lease`,
  `extends Array<Int>` and `any(Lease)` are errors. A shape entry converts to a trait only when it
  gives one type (`within`, `in`, `exactly` or a bare type, not `extends`) not built from `Self`;
  `[_]` never does. This is object safety (§8.3), and the error names the entry.
- **`any(X)` is a trait object** (§8.3) over the trait `X` converts to: `any(Point)` and
  `any({ size: Int })` hold any type with a getter (or `.`-read field) `x` and `y`, or `size`. It
  meets that trait, never the shape: a boxed value stores nothing, so `keyof`, `S[K]` and writes
  never reach one.
- **A struct type** is as the spec has it (§5.2), declared or anonymous. Width stays exact: a value
  fits a struct type only with exactly its fields (`width-subtyping.md`: projection by copy loses
  data silently, and positional layout, equality, codecs and derived kinds rely on it).
- **A shape** is today's struct constraint, named or inline: its members are `x: C` (Rule 5) and
  `[_]: C`, every stored field no other entry names. It is met by a struct storing the fields
  (declared or anonymous, not a shared or extern struct), so wherever one is required the subject
  is a struct type, and `keyof`, `S[K]`, mapped types, field loops, spreads, update copies, literals
  building `S` and writes under `exactly` apply, as over a struct constraint in the spec. It may
  take type parameters, each varying as its members use it (a `within` member gives it, an
  `exactly` one is invariant, `extends C<T>` varies as `C` does), with no `gives` or `takes`
  written, as for a trait; it may name `Self`, the type meeting it (`next: Self?`). Conformance is
  structural, needing no declaration and no witness module, so shapes raise no coherence questions
  (§8.2).
- **A trait** keeps §8.2's functions, static functions and associated types, and **has no fields**:
  what §8.2 calls a field requirement is a getter requirement, `fn get label(self: Self) -> String`.
  It is met by a getter (§5.2) or by a field read with `.`, never by a shared struct's field (read
  with `->`) or a keyed read (§10.2). A witness meets a requirement, a getter included, when it fits
  the requirement's function type as any function value fits one (§6.4): its parameters
  contravariant, its result covariant, a future's value followed, each nested position by its
  composed variance (§8.1). So `async fn next(self: Feed) -> Int` meets `async fn next(self: Self)
  -> Int?`, and `fn put(self: P, x: Int?)` meets `fn put(self: Self, x: Int)`. The owner's parameter
  alone is exact, the receiver, else the first parameter of the type itself (an operator's `left`):
  a witness's owner is the type itself, so `fn describe<T>(self: T?)` makes `T?` meet a trait,
  never `T`, while `fn op_add(self: P, other: P?)` meets `fn op_add(self: Self,
  other: Self) -> Self`; a `&` parameter, a place, is exact as everywhere. Where several
  witnesses fit, §8.3's closest one is taken, and two of which neither is closer are ambiguous, an
  error (5101), as `fn f(self: P, x: Int?)` beside `fn f(self: P, x: Int | String)` for `x: Int`. So `struct { price: 1 }` meets `fn get
  price(self: Self) -> Int`, and a shape implies the trait it converts to. A body reads a getter
  with `.`, never writes, indexes or loops over it. `price: Int` in a trait is accepted as that
  getter requirement (a type only, no condition), and `ista fmt` writes the getter: the shorter form
  is no field, but reads as one. A type needing stored fields and functions is written `T: Keyed &
  Priced`.
- **`shape` is a contextual word,** a keyword only before a declaration's name:
  `fn measure(shape: Figure)` stays valid.

### 2. One condition grammar, at every site

- **A condition** is `extends C`, `within U`, `in U`, `exactly T` or a bare `X` (Rule 3).
  - **Joining:** `&` and `|` join operands, the parts of one bare form or of one keyword's operand;
    `and` and `or` join conditions. A bare `&` or `|` reads part by part: `T: U & Comparable` is
    `within U` and `extends Comparable`, `T: Status | { id: Int }` is either part, so joining never
    asks the writer what each name is. Inside `extends`, `|` is "either condition". `and` and `or`
    join conditions, bare or keyword: `S in Status and Comparable`, `T: None or extends Point` (`None`, or
    `Point`'s fields). `and` binds tighter than `or`, as for `Bool` (§10.3), and parentheses group.
  - **A union condition** is one joined by `|` or `or`; it is met member by member (Rule 3):
    `Point3 | None` meets `None or extends Point`.
  - **An alternative without its `in` or `exactly` is an error:** each is asked of the subject
    whole, so it is said once, outside the `or`: `S in A or in B` would take a different union per
    alternative for one member (Rule 6), and `T exactly Int or exactly String` a different type per
    alternative for one subject (2026-12-05). The error suggests `in A | B`. An `or` every distributed alternative of which keeps the `in` is valid:
    `S: in Status and (Named or Tagged)` is `(in Status and Named) or (in Status and Tagged)`.
  - **Other joins stay as written** where no form met by the same subjects is shorter:
    `in U and within V` and `exactly T and C` are valid (`&` cuts members, so `in U & V` would
    differ), and an error only where no inhabited type meets them (below).
  - **A condition no inhabited type meets is an error,** decided by the checker's emptiness
    algebra: `T: { x: Int } & { x: String }` (only `struct { x: Never }` stores both) is one.
    Where one form says what was meant, the error suggests it:
    `T: struct { x: Int } & struct { y: Int }` suggests the struct type with both fields.
  - **A condition with more than 256 alternatives once its groups are distributed is an error**
    (2026-12-05), a limit the checker works within, as proposal 21 budgets a question: six groups
    of three `or`ed alternatives joined by `and` make 729.
- **The same condition follows every subject:**

  | Site | Keyword form | Bare form |
  | --- | --- | --- |
  | a type parameter (function, struct, enum, trait, shape, alias, extern struct) | `T extends C`, `T within U` | `T: X` |
  | an associated type | `type Key within Mark` | `type Key: X` |
  | an `infer` variable | `infer V within U`, `infer V extends C` (canonical, Rule 3) | `infer V: X` (accepted) |
  | a shape entry (Rule 5) | `x: extends Point`, `x: exactly T` | `x: X` |
  | a type `match` pattern, at its top or nested (Rule 7) | `case extends Point:`, `Box<within Int?>` | `case X:`, `Box<X>` |

  A binder's full form is `[gives | takes] Name [: X | conditions] [= D]`; a pack `...A` takes
  none. The `:` of an entry belongs to the field, as `case` belongs to the case; neither is part of
  the condition, so `x: within Int` reads as `T within Int` does.
- **`_` is an unnamed type the checker finds,** an `infer` nobody names, the meaning it already has
  in a return type (`fn x(): _ = …`). It stands in any type position of a condition's operand or a
  pattern: `T: struct { x: Int, y: _ }` takes some `struct { x: Int, y: Y }`; `case Box<_>:` any
  `Box`. Being "some `Y`", not a top type, it is right in an invariant position: `T: Cell<_>` takes
  every `Cell`, and a union of `Cell`s member by member. The body reaches the part only by naming it
  with `infer`; a field's part is the opaque `T["y"]`. `[_]` keeps its meaning, every stored field
  no other entry names. On a binder, `T: _` is no condition; an entry's `x: _` requires the
  field.
- **What a condition does where:**

  | Where | A condition is | `= D` |
  | --- | --- | --- |
  | a type parameter, an associated type, a shape entry | a requirement: an argument not meeting it is a compile error | on a type parameter, as in the spec |
  | `infer`, a pattern position | a test: the case doesn't match | no |
  | a mapped-type key, a type field loop's key | no condition beyond its `in` (Left for later: key filters) | no |
  | a pack (`...A`) | not allowed, until proposal 12 replaces packs by tuple-constrained parameters | no |

- **`exactly` on a type parameter or an associated type** is an error suggesting the type itself:
  it would make the binder a second name. It tests in a pattern and requires in an entry.
- **Removed exceptions:** a member parameter or member bound takes a trait beside its union
  (`<S in Figure and Comparable>`); `infer` takes every condition; an associated type takes them
  all.
- **What a condition may name.** A binder's `within` and `in` name only earlier parameters, never
  their own (as `in U` does, §8.1). Anywhere inside an `extends` operand the binder may name itself,
  in a trait's arguments (`T: Into<T>`) or in an entry (`S: { next: S? }`), as in the spec.
- **A default meets its own conditions:** checked where it is declared when neither names another
  parameter (`<T: Stringable = Socket>` is an error there), and otherwise where an instantiation
  fills it. The spec says nothing about this.
- **The implicit kind bound** (`DataKind<"simple">` where no `DataKind` is written, §8.2, §9.2)
  stays on associated types and shape entries; never type parameters or `infer` variables.
- **`extends`, `within` and `exactly` are contextual words,** keywords only where a condition
  starts: after a binder's name, `infer T`, an entry's `:`, a type `match`'s `case`, a pattern's
  type position, `and` or `or`, as `gives` and `takes` are before a binder. A
  variable may still be named `within` (std's `testing` and an example have one), and a value
  `match`'s `case within:` binds one.

### 3. The relations, and the bare form

Each keyword asks one thing and takes a fixed kind of operand, known where it is written:

| | `T extends C`: `T` meets `C` | `T within U`: every value of `T` is a value of `U` (§4.1 "below") | `T exactly U`: `T` is `U` (Rule 8) |
| --- | --- | --- | --- |
| a trait, a shape (named, or braces) | `T` meets it | error: "a condition: `T: Comparable`" | the same error |
| a struct type: `Point`, `struct { x: Int }`, an alias of one | its shape (Rule 1): `Point3` qualifies for `Point` | `Point`, or a narrower instance of it | `Point` |
| another type: `Status`, a parameter `P` | error: "a type: `T: Status`" | inclusion | identity |
| inside a generic body | the trait's requirements; the shape's entries (Rule 5) | a `T` value goes where a `U` is expected, as it is | `T` is `U` |

- **The bare form reads by what `X` is,** never by the site or by what a parameter becomes:

  | `X` | Reads |
  | --- | --- |
  | a trait, or a shape (named, or braces where a condition stands) | `extends X` |
  | a type: `Int`, `Status`, `None`, an enum, a tuple, a struct type (declared, `struct { … }`, an alias of one), `any(C)`, a type parameter, an associated type (`K.Key`), `S["x"]`, an `infer` variable | `within X` |
  | `A & B`, `A \| B` | each part by the rows above |

  A name is a trait, a shape or a type by its declaration, and braces by their site (Rule 1), so
  the bare form is never ambiguous: `T: Point` is `T within Point`, as Kotlin's `T : Point` and
  Swift's are, and `T: { x: Int }` is the shape, as TypeScript's `T extends { x: number }` is. The
  fields of a declared struct, open, are written `T extends Point`, the one place a keyword is
  needed for a struct type.
- **Nested bare types read by variance.** A bare type nested in another is compared as its
  argument's variance compares it, wherever it stands and whatever its siblings hold: by inclusion
  where the argument is given, by identity where it is invariant, reversed where it is taken. So
  `case Box<Int?>:` matches what `case within Box<Int?>:` does, and with `Conv<A, B>` invariant,
  `case Conv<Int?, infer B>:` refuses `Conv<Int, String>` as `case Conv<Int?, String>:` does. A
  keyword states its own relation at its position (`Box<within Int?>`). A trait or a shape has no
  variance reading, so in a nested position it is a bare condition: `Box<Comparable>` is
  `Box<extends Comparable>`, `Box<{ id: Int }>` a `Box` of a struct with `id`. A nested position
  takes a whole condition, `and` and `or` included (2026-12-04): `Box<None or extends Point>` is a
  `Box` whose argument meets either, so `Box<Point?>` meets it member by member, which `Box<None> or
  Box<extends Point>` doesn't; an `infer` name stands in every alternative (decision 33).
- **Spellings.** Every spelling the compiler reads one way is accepted, and `ista fmt` rewrites each
  condition to its canonical form of exactly the same meaning: the bare form where one exists, else
  the keyword form. It rewrites a condition only to one met by the same subjects, which the plan's
  property test checks for every rewrite (Rule 2): `T extends Comparable`, `<T: extends C>` and `T within U` become
  `T: Comparable`, `<T: C>` and `T: U`; `T: A and B` and `T: A or B` of bare parts become `T: A & B`
  and `T: A | B`; `T within A and within B` becomes `T: A & B`; `case _ extends C:` becomes
  `case extends C:`; `T: _` goes; a binder's `:` before a keyword goes, unlike an entry's, which
  belongs to the field (`<T: extends Point>`, `<T: in Status>` become `<T extends Point>`,
  `<T in Status>`). So a keyword stays only where it says what the bare form doesn't:
  `extends` before a struct type, `exactly`, `in`, and `and`/`or` beside one of those. Two
  exceptions are deliberate, each where the shorter form reads wrongly to a developer though the
  compiler reads it one way: a trait's `x: T` reads as a field, and `ista fmt` writes the getter
  (Rule 1); `infer K: Int` inside an entry chains colons (`{ id: infer K: Int }`), and `ista fmt`
  writes the keyword after `infer V` for every relation. An operand of the wrong kind for its
  keyword (`T extends Status`) is an error: no form means the same. `ista fmt` decides by the
  declarations names resolve to (Implementation notes); where a name doesn't resolve, it keeps the
  form written.
- **Why the keywords.** One word for both relations would leave the reader to guess which a name
  stands for: `fn f<P, T extends P>(t: T) -> P: t` would ask "has at least `P`'s fields" if `P`
  became a struct type and "inside `P`" otherwise, so its body could assume neither. Here it is an
  error naming `T: P`, which is valid and refuses `f<struct { x: Int }, Point3>`.
- **`extends` follows TypeScript and every peer's interface bound** (Java `extends`, Kotlin and
  Swift `:`, Rust `:`). **`within` is Scala's `<:`,** and pairs with `in`: `S in Status` is one
  member, `S within Status` any part.
- **`extends`'s operand** holds traits, shapes and struct types, joined by `&` and `|`: `|` inside
  it is "either condition". Another type in it is the "a type" error: `T extends Point | None`
  reads "meets `None`", and the error suggests `T: None or extends Point`.
- **A union condition is met member by member:** each member of the subject meets one of its
  members, and each shape among them is met by one member of the subject at most, so narrowing to
  it leaves a struct type. `Item | None` meets `{ id: Int } | None`; `Point3 | Pixel | None`
  doesn't. `exactly U` fixes the subject to `U` whole, and `U` meets every relation beside it but `in`,
  an `or` included, member by member: `Int | String` meets `exactly Int | String and (Int or String)`
  (2026-12-05).
- **A union never meets a shape,** since a union stores nothing; it meets a trait member by member
  (§8.2): `Point3 | Pixel` meets a trait requiring the getter `x`, never the shape `{ x: Int }`.
  The error suggests such a trait, or `S: any({ x: Int })`.
- **Only a struct type meets a shape;** `Never` doesn't either, so every operation a shape allows
  (`keyof`, `S["x"]`, a field loop, a literal building `S`) has a struct behind it. `within U`
  therefore never implies `extends U`'s shape, as unions already show. A body that only passes its
  value on still type-checks: under `fn f<T: Point>(t: T) -> Int: g(t)` with
  `fn g<S extends Point>(s: S) -> Int`, `S` settles on `Point` (Rule 4); only a call that must keep
  `T` itself is refused, with a hint for `T extends Point`.
- **Implication.** `exactly U` implies `within U`; `in U` implies `within U`; `within U` implies
  `within V` when `U` is within `V`; `extends A & B` implies `extends A`; a shape implies another
  whose every member one of its members implies (Rule 5), and every trait whose getter requirements
  its conversion meets (Rule 1). A generic body passing its own parameters on proves the callee's
  conditions by this chain.
- **What a body knows.** What holds under every argument the conditions admit: an `extends`, the
  trait's requirements and the shape's entries; a `within U`, that a value is a `U`. A union
  condition narrows by the tests a body already writes (`is none`, `?.`, `??`, a literal pattern),
  each member left keeping its condition: `s.meta?.id` reads `id` under `meta: { id: Int }?`. A
  field every member of a union condition names reads as the union of their members, and a literal
  test on it narrows to the union members whose entry admits the literal; a union type reads and
  narrows alike (decision 35), so `x.kind == "circle"` narrows an `x: Circle | Rect` to `Circle`:

  ```ista
  fn area<S: { kind: "circle", r: Float } | { kind: "rect", w: Float, h: Float }>(s: S) -> Float:
      if s.kind == "circle": 3.14 * s.r * s.r else: s.w * s.h
  ```

  Every other use of the subject (`keyof`, `S[K]`, a field loop, a spread) needs a union member first.
- **`extends` opens a struct type's own fields, never its fields' types or type arguments.** An
  entry is a condition itself (Rule 5); a type argument written as a type is compared by inclusion and the argument's
  variance: `T: Box<struct { x: Int }>` asks for a `Box` of that struct type, and
  `T: Box<{ x: Int }>` for a `Box` of some struct with `x`.
- **Below is set inclusion.** Where an instantiation needs a value rebuilt to be seen as another
  type (`Array<Int>` as `Array<Int?>`, §8.1), the per-instantiation code inserts the conversion;
  the relation itself is inclusion: a declared struct is not within an anonymous struct type, nor
  `(T,)` within `T`. A `Pixel` value is a `Pixel`, which §5.2 rebuilds as a `struct { x: Int, y: Int }`
  when one is expected, never a value of that type. So for `fn f<T: struct { x: Int, y: Int }>(p: T)`,
  `f(pixel)` settles `T` on the struct type and converts the argument, as `tag("draft")` settles on
  `Status` (Rule 4), and the body sees no `Pixel`; `f<Pixel>` is refused, its error naming
  `T: { x: Int, y: Int }` for a body that keeps the `Pixel`. Admitting it would break checked
  bodies: in `f`, `match T: case struct { x: Int, y: Int }: …` reduces to its first case, which
  `Pixel` doesn't match.
- **A `within` bound with no narrower type than its operand** but `Never`, as `T: Point` for a
  non-generic declared `Point`, gets a warning (5841) suggesting the plain parameter type `p: Point`, or
  `T extends Point` for its fields.
- **`within` admits `Never` and unions,** since both are subsets: `T: Status` stands for `"draft"`,
  `"draft" | "sent"`, `Status` or `Never`. A type `match` on it distributes and stays unreduced in a
  generic body, as for an unconstrained parameter (§4.6); so does one on a parameter with only
  traits, which a union or `Never` may meet. §4.6's "stands for neither `Never` nor a union" stays for
  `in` and for a parameter whose condition is a shape (not a union holding one), which only a struct
  meets.
- **Overloads.** §6.3's clash rule takes a bound "as meeting whatever the other's bounds ask". Two
  `within` bounds overlap only where their meet is more than `Never`: `f<T: Int>` and
  `f<T: String>` don't clash. Specificity follows the implication chain: `f<T: Int>` beats
  `f<T: Int?>` for `f(1)`.
- **Trait and shape arguments follow variance,** as `any(C)` already does (§8.3): `T: Source<Int?>`
  is met by a type meeting `Source<Int>` when `Source` only gives its argument. Where a type meets
  several instantiations that qualify, §8.3's closest-one rule picks the witness. The spec's
  "`T is Source<Int?>` takes exactly that instantiation" goes.
- **For a trait, `T: C` and `T: any(C)` both stay.** `any(C)` meets `C` (§8.3), so both admit it.
  They differ in two ways: `within any(C)` steers inference (Rule 4), so `f(1, "a")` for
  `fn f<T: any(Stringable)>(a: T, b: T)` boxes both into an `any(Stringable)` where `T: Stringable`
  reports that `Int` and `String` differ; and a static requirement is called only through `T: C`. Where
  neither can matter, because `T` is the whole type of just one parameter and nothing else names it, a hint suggests `T: C`. For a shape the two admit different types
  (Rule 1): that is the point of two kinds.

```ista
fn label<T: Status>(s: T) -> String: s                # a T is a Status, a Status a String
fn first<T: Int?>(xs: Array<T>) -> Int?: xs[0]        # an Array<T> item is an Int?
fn keep<T: struct { x: Int }>(t: T) -> { x: Int }: t
```

### 4. A `within` bound joins inference

In the spec a constraint is checked after inference and never steers it. A `within` bound now
joins inference (§8.1 rules 3 and 4), with one limit: a parameter's own bound settles it (rule 4)
only when the call gives the parameter some other bound, an expected result type included. So a
default stays reachable and a call giving nothing still asks for type arguments. A `within` naming
another parameter bounds both: `T within U` gives `U` the lower bound `T`, and `T` the upper bound
`U`, as a function type's parameter does (§8.1). An entry's `within` joins inference the same way,
and `exactly` gives its parameter as both bounds. A trait or shape condition never adds a bound.

| Call | Gives |
| --- | --- |
| `first([1, 2])`, `fn first<T: Int?>(xs: Array<T>)` | `T = Int` (rule 3) |
| `tag("draft")`, `fn tag<T: Status>(s: T) -> Box<T>` | `Box<Status>`: the literal gives its base, `String`, which the bound refuses, so rule 4 settles on the bound, as §8.1's `h(1, …)` example does; a hint points at `S in Status` |
| `pick("draft", "sent")`, `fn pick<T: Status>(a: T, b: T) -> T` | `T = Status` (rule 4) |
| `upcast(1)`, `fn upcast<U, T: U>(t: T) -> U` | `T = Int`, `U = Int` |
| `make()`, `fn make<T: Int?>() -> Array<T>` | error asking for the type argument: no bound but its own |
| `const xs: Array<Int?> = make()` | `T = Int?`, from the expected type |
| `make2()`, `fn make2<T: Status = "draft">() -> Array<T>` | `Array<"draft">`, its default |
| `get(Item{value: 1})`, `fn get<V, S: { value: V }>(s: S) -> V` | `V = Int`: the entry bounds `V` from below |
| `get2(Item{value: 1})`, `fn get2<V, S: { value: exactly V }>(s: S) -> V` | `V = Int`: the entry gives `V` as both bounds |
| `get3(Wrap{value: [1]})`, `fn get3<V, S: { value: Array<V> }>(s: S) -> V` | `V = Int`: the field's type is matched against the entry's as an argument's against a parameter's (decision 36) |

A call that should keep the literal takes one member: `fn tag<S in Status>(s: S) -> Box<S>` gives
`Box<"draft">`.

- **A `let` of an entry's opaque type is decided by its uses,** as §7.1 decides a `let`'s type
  arguments. `let p = s.price` under `price: Int` keeps `S["price"]` while only `S["price"]` values
  reach `p`, so a swap through it (`let tmp = s.a; s.a = t.a; t.a = tmp`) and
  `let x = t.title; s.title = x` work; it takes the bound once a value of the bound is assigned, so
  `p = p + 1` holds; it is an error only when both happen and `p` is also written back into an
  `S["price"]` place. A type parameter never widens: `let best = xs[0]` over `xs: Array<T>` is a
  `T`.
- **Inference falls back to a bound** where the type itself fails a condition, as `tag("draft")`
  does: in `fn top<T: Int>(xs: Array<T>) -> Int?: max(xs)`, with `max<X: Comparable>`, `X = Int`.
  The fallback never reasons "`within U` implies `extends C`", which is false for a trait taking
  `Self`.

### 5. Shape entries: each is a condition on its field's type

Each entry is a field's name, its `:`, and a condition of Rule 2 whose subject is the field's
type, `S["x"]`:

| Entry | Is the condition | In the body, `s.x` |
| --- | --- | --- |
| `x: Int`, `x: within Int` | `S["x"] within Int`: `Int`, `1`, `Int - 0` | a value of the opaque `S["x"]`, read as an `Int` (a `let` of it decided by use, Rule 4) |
| `x: Stringable` | `S["x"]` meets the trait | a value of `S["x"]`, meeting the trait |
| `x: { … }` | a nested shape | a value of `S["x"]`, its fields as that says |
| `x: struct { id: Int }`, `x: Point` | `S["x"]` within that struct type | a value of it, or of a narrower one |
| `x: extends Point` | `S["x"]` meets `Point`'s shape | a value of `S["x"]`, with `Point`'s fields |
| `x: { … }?` | each member by its kind: braces a shape, `None` a type | narrowed by `?.` and `is none` (Rule 3) |
| `x: exactly Int` | `S["x"]` is `Int` | an `Int`, writable |
| `x: in Status` | `S["x"] in Status` | a value of one member of `Status` |
| `x: _` | of any type | a value of the opaque `S["x"]` |
| `[_]: …` | the same, for each stored field no other entry names | the same |

- **A struct type's field is a type position,** as a type argument is: it holds a type, and in a
  condition's operand or a pattern also a condition, `_` or `infer`:
  `T: struct { x: Int, y: exactly Int? }`, `case struct { id: infer K }:`. So a struct type and a
  shape differ in width and in what they admit: the struct type has exactly its fields and admits
  only anonymous struct types, never a declared struct (Rule 3), while the shape admits any struct
  storing the fields.
- **Reads and writes follow from `S["x"]`,** as §5.2 already types `S[K]`; there is no separate
  "read-only" rule. A place takes a value of its own type: `s.x = 0` needs `x: exactly Int`, and the
  error under `x: Int` suggests it; `s.title = t.title` works for `s, t: S` under any entry, both
  being `S["title"]`; a nested place works as its own type says (`s.inner.n = 0` under
  `inner: { n: exactly Int }`); a borrow `&s.x`, a compound assignment, a `&self` call, an update
  copy (`struct{...s, x: 5}`) and a literal building an `S` take `S["x"]` as it is, so
  `s.items.push(none)` under `items: Array<Int?>` is refused (the field may be an `Array<Int>`) and
  allowed under `items: exactly Array<Int?>`. A getter is never a place.
- **Why both `within` and `exactly`.** With `struct Box<T> { v: T }`, a value `Box{v: "a"}` is in
  both `Box<"a">` and `Box<String>`, so no set of values tells them apart, and writing `"x"`
  through a field known only to be inside `String` could break a `Box<"a">`. TypeScript's
  `{ v: string }` accepts both and allows the write, unsoundly. So the bare `:` is the familiar
  form, and `exactly` the one that lets a value of the written type in.
- **Indexing and keys are stored-only.** `S[K]`, `keyof`, mapped types and field loops are over
  stored fields (§5.2 "never stored": they see stored fields only), so they are defined through
  shapes and never through getters.
- **An entry may name its own subject,** checked assuming itself while the fields are checked, as
  §8.1 checks a recursive struct: `S: { next: S? }` is a list, `s.next` an `S?`;
  `shape List { next: Self? }` names it.
- **Implication** follows from the conditions: `x: exactly Int` implies `x: U` for every `U` that
  `Int` is within, and no `exactly` but itself; `x: 1` implies `x: Int`; `x: exactly "draft"`
  implies `x: in Status`, and `x: in Status` implies `x: Status`. A meet's field (§4.2) is exact
  where a part's entry is exact, the parts agreeing, and otherwise bounded by the meet of the
  parts' bounds.
- **Width stays open.** A shape is met by a struct with fields it doesn't name. A closed shape, met
  only by a struct with exactly the named fields, stays future work (§21), never `[_]: Never`,
  which would make "a field with no value" also mean "no field".

### 6. `in U`: exactly one member, unchanged

`S in U` keeps every rule of §8.1's member parameters: one member, never several; a literal member
is a value in the body; one instantiation per member; invariant; literal patterns over it can be
exhaustive. `within U` can't replace it, since it admits unions. A mapped-type key and a type field
loop's key are member parameters too, `[F in keyof(S)]` as `for K in keyof(S)` (§5.2 calls the first
only "a type").

- **A union in a trait's argument is one type.** The spec's rule that `T is DataKind<"live" |
  "simple">` means "either" only where no requirement mentions the parameter (§8.1) goes:
  `DataKind` declares `K within Mark`, so `DataKind<"live" | "simple">` is that one type, the kind
  being among it. `DataKind<K1>` implying `DataKind<K2>` when `K1` is within `K2` is then the
  trait's covariance in `K`, a trait parameter no requirement names being covariant (added to
  §8.3, which says only "invariant otherwise"), not a rule of its own.
- **Diagnostics for the near-synonyms.** A union given for an `in` parameter (`Tagged<"draft" |
  "sent">` included) is an error suggesting `within`; a `within` parameter used as a value
  (`fn d<S: Status>() -> String: S`) or in an exhaustive literal `match` is an error suggesting
  `in`.
- `Box<in Status>` in a pattern reads like Kotlin's or C#'s use-site variance; Istalang has none, so
  it means one member there too.

### 7. Type `match`: a case is a condition on its subject

- **A case is Rule 2's condition with the subject left out:** `case X:` bare, or a keyword form,
  `case extends Point:`, `case within Int?:`, `case exactly { id: Int }:`,
  `case in Status:`. The subject (each member of a union subject, §4.6) meets it. The subject is
  already named, and narrowed inside the case, so a case never renames it: `case _ extends C:` is
  rewritten to `case extends C:` (Rule 3), and `_` alone is the default case.
- **Read by Rule 3:** `case Box<String>:` matches `Box<"a">` when `Box` gives its argument,
  `case Int?:` matches the `Int` and `None` members, `case Comparable:` a type meeting
  `Comparable`. The open test, TypeScript's `T extends { id: infer K } ? K : never` and Scala 3's
  match types, is `case { id: infer K }:`; the inclusion test `case struct { … }:`; the identity
  test `case exactly { … }:`.
- **An `infer` name may stand in several `or` alternatives,** as an or-pattern's binding does in
  Rust, Swift, Python and C#: every alternative binds the same names, and the case body's `V` is what
  the alternative that matched bound. `case Box<infer V> or Array<infer V>: V`; `case Box<infer V> or
  Array<infer W>:` is an error naming `W`.
- **Every type position in a pattern takes a condition,** as the top does: `case Box<within Int?>:`
  is a `Box` of some type inside `Int?`, which differs from `case Box<Int?>:` where `Box`'s argument
  is invariant; `case (within Int, exactly String):`; `case Box<_>:` any `Box`. `infer V within U`,
  `infer V in U` and `infer V extends C` bind and test together.
- **A pattern position's condition joins its parameter's constraints.** §4.6's "a pattern is a type,
  so its type arguments meet their parameters' constraints" becomes: at a position whose parameter
  is constrained, the part meets both, so with `struct Field<T: Encodable>`, `case Field<Comparable>:`
  matches a `Field` whose argument meets `Encodable` and `Comparable`, as `infer` already does
  ("beside any it is written with").
- **`infer` binds the part standing at its position, as it is:** `case Box<infer V>:` against
  `Box<"a">` gives `V = "a"`, and `case { id: infer K }:` gives `K` the field's own type, always a
  valid answer and the most precise one. Inside a shape's arguments it binds through the shape's
  members, as `{ id: infer K }` does. Inside a trait's arguments, where the subject has no such
  part, it binds among the instantiations the subject's own declarations give it (§8.2, "only with
  its own functions"), not those variance derives: the one standing for every other, the most
  precise, two with neither standing for the other being an error:
  `type ItemOf<C> = match C: case Iterable<infer T>: T` gives `ItemOf<Array<Int>> = Int`. A bound
  variable is a type, so naming it again is a condition like any other, compared by its position's
  variance. A variable named at several positions binds to what all of them give, as §8.1 rule 3
  joins a parameter's bounds: with `Pair` covariant, `case Pair<infer T, T>:` gives `T = Int` for
  both `Pair<Int, 1>` and `Pair<1, Int>`; at an invariant position the parts must be identical;
  `case Pair<infer T, exactly T>:` asks for identity anywhere. The spec's rules for `infer` beside
  a union's members (§4.6) stay.
- **`exactly`** tests the checker's type identity (Rule 8), at the top or inside
  (`case Box<exactly { id: Int }>:`). A union subject distributes before any case is tried,
  so `case exactly U` with `U` a union never matches: an error suggesting `match (T,)` with
  `case (exactly U,):`, which matches the union whole.
- **What the case's type knows.** The subject, written as the alias's type parameter, meets the
  case's condition inside the case's type, as §4.6 says for `case struct …:` today: after
  `case Comparable:`, `Show<T>` takes `T` as `Comparable`; after `case Int?:`, `T` is within `Int?`.
- **An unreachable case is a warning,** as §11.4 warns of a value `match` case no value reaches,
  as `case Box<"a">:` after `case Box<String>:` is, with §11.4's exception for cases that collapse
  in one instantiation.
- **Reduction in a generic body** keeps §4.6's rule: a use reduces when its first case that could
  match matches whatever its type parameters become.
- With exit-outcomes' §4.6 rule that a member no case matches gives `Never`,
  `type Strings<T> = match T: case String: T` filters a union, TypeScript's `Extract`.

**The grid.** Identity, inclusion and "meets", for values and for types:

| | equal | inside | meets |
| --- | --- | --- | --- |
| values | `x == 1` | `x is Int`, `x is any(Stringable)` | later: `x is Stringable` (Left for later) |
| types | `T exactly U` | `T within U` | `T extends C` |

A type pattern (§11.3) tests membership, as `within` does for types: `x is String` holds for
`x: "a"` as `"a" within String` does. It keeps §11.3's own naming rules (`x is Box` matches every
`Box<…>`).

### 8. Unchanged, and one definition of "exactly"

- **Value tests** keep `is`: `x is Int`, `x is any(Stringable)`, `case Box{v}` (§11.3), spelled as
  every peer spells it (Kotlin, Swift, Dart `is`; TypeScript `x is T`; Java `instanceof`). It also
  takes a pattern, destructuring and binding (`x is Point{x, y}`, `x is 0`, `x is none`), whose
  type-level counterpart is a type `match` case.
- **"Exactly" is the checker's type identity,** after aliases. It is not "each within the other":
  two spellings of one set that a conversion rebuilds (§4.2) are not identical, and an `exactly`
  entry's write depends on that.
- **A struct literal** stays `struct{…}`: bare braces in an expression are a block.
- **`gives` and `takes`** stay: TypeScript's and Kotlin's `out`/`in` would collide with `in`.
- **No lower bounds** (`super`, `>:`): no use case, and Kotlin, Swift, Rust and TypeScript have none
  on declarations.

## What changes in behaviour

| Code | In the spec | Proposed |
| --- | --- | --- |
| `fn f<T is Stringable>` | a constraint | `fn f<T: Stringable>`; `is` here is an error suggesting it |
| `fn f<T extends Status>` | — | error: "a type: `T: Status`" |
| `fn f<T: Int?>(x: T)`, `f(1)` | not expressible | `T = Int` |
| `fn make<T: Int?>() -> Array<T>`, `make()` | not expressible | error asking for the type argument |
| `fn f<P, T extends P>(t: T) -> P: t` | not expressible | error: "a type: `T: P`" |
| `fn f<P, T: P>`, `fn f<T: Point>`, `case Box<String>:` | — | `within`: a type, a struct type included |
| `fn f<T extends Point>`, `type Pt = Point`, `fn f<T extends Pt>` | — | `Point`'s fields, open: `Point3` qualifies |
| `fn f<T extends Lease>`, `any(Array<Int>)` | — | error: a shared or extern struct's fields aren't read with `.` |
| `fn f<T: U & Comparable>` | — | `within U` and `extends Comparable` |
| `fn f<T: U and Comparable>`, `<T: extends C>`, `T within A and within B` | — | accepted; `ista fmt` writes `T: U & Comparable`, `<T: C>`, `T: A & B` |
| `fn f<T: None or extends Point>` | — | `None`, or a struct with `Point`'s fields; `Point3 \| None` qualifies |
| `T extends Point \| None` | — | error: "meets `None`", suggesting `T: None or extends Point` |
| `S is struct { x: Int }` given `struct P { x: 1 }` | refused: the entry is exact | `S: { x: Int }` accepts it |
| `S: { x: Int }` given `Point3 \| Pixel` | refused: no union | refused; a trait requiring the getter `x` accepts it, per member |
| `S: { x: Int } \| None` given `Point3 \| Pixel \| None` | — | refused: two members meet one shape |
| `s.x = 0` for `S is struct { x: Int }`, `s: &S` | accepted | written `x: exactly Int`; under `x: Int` an error suggesting it |
| `let p = s.price; p = p + 1` under `price: Int` | accepted | accepted: the `let` is decided by use, an `Int` |
| `let tmp = s.a; s.a = t.a; t.a = tmp` | accepted | accepted: `tmp` stays `S["a"]` |
| `let best = xs[0]` over `xs: Array<T>` | a `T` | a `T`: a type parameter never widens |
| `S is struct { title is Stringable }` | the entry meets a trait | `S: { title: Stringable }` |
| `S is struct { meta: struct { id: Int } }` | exact | `meta: struct { id: Int }`, inclusion; exact is `meta: exactly { id: Int }` |
| `S is struct { next: S? }` | a list | `S: { next: S? }` |
| `trait Priced { price: Int }` | a field requirement, met by a field or a getter of type `Int` | the getter requirement `fn get price(self: Self) -> Int`, which `ista fmt` writes |
| `fn get price(self: Self) -> Int` given a field `price: 1`; `fn cost(self: Self) -> Int` given `fn cost(self: P) -> 1` | refused: exact types and signatures | accepted: a witness meets a requirement as a function value fits its type (§6.4) |
| `shape Priced { price: Float }` | — | a named struct constraint |
| `p: Priced` | — | error suggesting a type parameter, and `any(Priced)` as read-only |
| `p: { x: Int }`, `type P = { … }`, `keyof({})` | the struct type / the struct type / `Never` | unchanged: a type site makes braces a struct type |
| `T: { x: Int }`, `shape S { m: { a: Int } }` | — | shapes: a condition site makes braces a shape, nested ones inheriting |
| `type Data<S is struct> = { [F in keyof(S)]: S[F]? }` | a mapped type | `type Data<S: {}> = { [F in keyof(S)]: S[F]? }`, unchanged but for the condition |
| `T: { [F in keyof(S)]: Int }` | — | error: a shape has no mapped entry, suggesting `struct { … }` |
| `S is struct`, `case struct:` | any struct | `S: {}`, `case {}:`; a bare `struct` is an error |
| `any(Point)`, `any({ size: Int })` | — | an `any` of any type with getters (or `.`-read fields) `x` and `y`, or `size` |
| `fn f<S: Priced>`, `f<any(Priced)>` | — | refused: an `any` meets the converted trait, never the shape |
| `any({ size: extends Stringable })` | — | error: the entry gives no one type |
| `s.meta?.id` under `meta: { id: Int }?` | — (exact entry) | reads `id` |
| `if s.kind == "circle"` on a union condition | — | narrows to the `"circle"` member |
| `T: Source<Int?>` given a type meeting `Source<Int>`, `Source` covariant | refused (`is`) | accepted |
| `T: struct { x: Int }` given `Point3` / `struct { x: 1 }` | not expressible | refused / accepted |
| `f<Pixel>`, `f(pixel)` for `fn f<T: struct { x: Int, y: Int }>(p: T)` | — | refused; `T` settles on the struct type, the argument converted |
| `fn f<T: Point>` for a non-generic `Point` | — | `within Point`, with a warning: `p: Point`, or `T extends Point` |
| `T: struct { x: Int, y: _ }` | — | some two-field struct type with `x` inside `Int` |
| `T: struct { x: Int } & struct { y: Int }` | — | error: no inhabited type meets it |
| `fn f<T: Int>`, `fn f<T: String>` | — | no clash |
| `fn norm(p: { x: Int, y: Int })` given `Point3{x: 1, y: 2, z: 3}` | error 5001 | error 5001, hinting `<P: { x: Int, y: Int }>(p: P)` |
| `case Box<String>:` on `Box<"a">` | no match: exact form | matches, `Box` being covariant |
| `case Int?:` on a subject `Int \| String \| None` | never matches | the `Int` and `None` members |
| `case { id: Int }:` | the exact form | the open test: any struct with `id` inside `Int`; the exact form is `case exactly { id: Int }:` |
| `case struct { tag: infer K }:` | the open test | inclusion in that anonymous struct type, which no declared struct meets; the open test is `case { tag: infer K }:` |
| `case exactly { id: Int }:`, `T within { id: Int }` | — | the struct type: `exactly` and `within` take types, so their braces are one |
| `case _ extends C:`, `infer K: Int` | — | accepted; `ista fmt` writes `case extends C:`, `infer K within Int` |
| `S in A or in B`, `T exactly Int or exactly String` | — | error: an alternative without its `in`/`exactly`; suggests `in A \| B` |
| `case Iterable<infer T>:` on `Array<Int>` | no match | `T = Int` |
| `case Pair<infer T, T>:` on `Pair<Int?, Int>`, `Pair` covariant | no match: the same part | matches, `T = Int?`; identity is `exactly T` |
| `case Conv<Int?, infer B>:` on `Conv<Int, String>`, `Conv` invariant | — | no match, as `case Conv<Int?, String>:` |
| `case Comparable:`, `case Box<Comparable>:` | parse error | a type meeting `Comparable`; a `Box` of one |
| `case Box<infer V in Status>:` | parse error | binds a member |
| `<S in Figure is Comparable>` | error: no constraint beside a union | `<S in Figure and Comparable>` valid |
| `<T: Stringable = Socket>` | (`is`) no check at the declaration | error at the default |
| `T is DataKind<"live" \| "simple">` | "either", by a special rule | the same, as one type within `Mark` |

## What changes in power

- **New:** named and inline shapes; struct types and shapes given where a trait is expected
  (`any(Point)`), witnesses fitting as function values (§6.4); type bounds (`within`) on associated types; trait and member conditions on `infer` and on member parameters; whole-subject
  trait, shape and inclusion tests in a type `match`, conditions in every pattern position, `infer`
  through a trait's arguments, and exact tests; `_` as an unnamed type in conditions
  (`T: Cell<_>`); shape entries accepting narrower field types; narrowing union conditions in a
  body, a literal field included; trait arguments in conditions related by variance; one condition
  grammar at every site, with a bare form, and `or` across relations; covariant results for every
  trait requirement.
- **Removed:** exact form matching in a case, `case Box<String>:` refusing `Box<"a">`, which no code
  uses; `case Box<exactly String>:` says it now. Trait fields, which become getter requirements.
  Bare `struct` as "any struct", which is `{}`. Every `is` constraint becomes a bare or keyword
  condition, and every exact entry an `exactly` one where exactness is used.
- **Enabled next:** marks as sets of kinds over `within` (proposal 23, below).

## Spec changes

**One home for conditions.** A new §8.5 "Type conditions" opens with a fixed vocabulary every later
section uses: the subject (what a condition is about), the operand (what follows its keyword), a
part (of a bare `&` or `|`), a member (of a union, a union condition or an `in`), an entry (of a
shape). It is the only home of: the three kinds,
their spellings and the struct type → shape → trait conversion (`any` following from it); the
four relations and `exactly`'s definition; the bare reading, top and nested; `&`, `|`, `and` and
`or`; the spelling policy; `_`; implication; what a body knows; union conditions. A new
§8.6 "Shapes" holds the `shape` declaration, its members, variance, conformance and storage
operations. Every other section states only what is local to it and links there.

**"Shape" changes meaning.** It now names §8.6's conditions. Its old meaning, an anonymous struct
type, becomes "anonymous struct type" everywhere, in the same change (`grep -w shape` is the
checklist): §3.1, §3.2, §4.1, §4.2, §4.6, §5.2, §5.4, §5.5, §6.2, §6.3, §8.1, §8.2 (Coherence: "A
shape (§5.2) has no module"), §10.2, §10.5, §11.1, §11.3, §11.4, §13.1, §19.2. The spec's example
trait `Shape` becomes `Figure`.

- **§0.** The cheat sheet's constraints, shapes, traits and type `match` rows.
- **§0, §4.6, §5.2.** Brace struct types in type positions stay; braces in a condition
  (`S is struct { … }` → `S: { … }`) and in a case's pattern follow Rule 1. `S is struct` and
  `case struct:` become `S: {}` and `case {}:`. §5.2's "In a type position the keyword may be left
  out … a formatter can pick one style" becomes Rule 1's site rule, with a pointer to §8.5; its
  indented-block sentence says the block is braces' other layout. `grep` for `is struct`,
  `case struct`, `case {` and `struct {` is the checklist.
- **§2.2.** `extends`, `within`, `exactly` and `shape` join the contextual words (Rule 1, Rule 2),
  and `or` gains condition syntax; the word count follows.
- **§4.2.** Using one: a field every member names reads as the union of its types, and a literal
  test on it narrows the union to the members whose field admits the literal (decision 35); no
  other field, method or operator of a member applies. Precedence: `is` leaves the type operators; `extends`, `within`, `in`, `exactly`, `and`
  and `or` in a condition are condition syntax (§8.5), and a bare form's `&` and `|` join conditions
  part by part. Type operators' `x.take` on `any(Takes<Int>) & any(Takes<String>)` is restated with
  a getter requirement, and "unless a struct constraint names the field" with a shape entry under
  `exactly`. `any(X & Y)` takes traits, shapes and struct types. A meet's field is written where a
  part's entry is exact.
- **§4.6.** A case as a condition with the subject left out (§8.5 for the reading), conditions in
  every pattern position joining their parameters' constraints, `infer` binding the part as it is,
  through a shape's entries or a trait's arguments, a repeated variable binding to what all its
  positions give in place of "a later bare `T` in `P` must be that same part", what the case's type
  knows, unreachable cases; exact form matching and the "refines" exception go; "a pattern is a
  type" goes; `case struct …:` restated; "stands for neither `Never` nor a union" kept for `in` and
  shapes.
- **§5.2.** A mapped-type key is a member parameter (Rule 6); `S[K]` under `within` members stays
  opaque; braces and indented blocks take their kind from their site (§8.5); a struct type refusing a wider struct,
  directly or inside an optional, a union or a type argument, hints the open form (a literal with a
  field too many keeps its own error). Getters, "What it is" ("a trait requires a field instead") and "Never
  stored" ("a trait's field requirement … is met by a getter too") restated for getter
  requirements.
- **§5.4.** "A shared struct meets a trait's field requirement only through a getter" becomes a
  link to §8.2's rule.
- **§6.3.** Overlap of `within` bounds by their meet; specificity by implication (Rule 3).
- **§7.1.** A `let` of an entry's opaque type decided by its uses; a type parameter never widens.
- **§8.1.** Struct constraints move to §8.6 as shapes; constraints, member parameters, defaults and
  the inference of Rule 4 stay, linking to §8.5; the trait-argument "any of" exception goes.
- **§8.2.** The intro ("and optionally fields"), the front-matter, the `Never` bullet ("A required
  field is read off a value") and Fields: field requirements become getter requirements, met by a
  getter or a field read with `.`; `x: T` accepted as one. "Functions with the required signatures"
  becomes: a witness fits the requirement's function type as a function value does (§6.4); `is` → the bare form in
  associated-type bounds and examples.
- **§8.3.** `any` of a struct type or a shape is `any` of the trait it converts to (§8.5); Variance
  ("its required fields"), Calls ("a field a trait requires is read the same way") and Object
  safety ("no field it requires is built from `Self`", now covered by the receiver rule) restated
  for getter requirements; "joined by `&` as after `is`", "`T is (A & B)`" and "where `T is
  Notifier` is expected" restated; trait and shape arguments related by variance, the closest
  witness chosen; a trait parameter no requirement names is covariant.
- **§8.4.** `DataKind<K within Mark>`, its implication as covariance.
- **§9.2.** The implicit kind bound on shape entries.
- **§10.2.** "Meets no trait's field requirement" becomes a link to §8.2's rule.
- **§10.5, §11.2, §11.3, §14, §16, §20.** Every `is` bound and struct constraint in rules and
  examples (`op_add<T is Stringable>`, `op_index<S is struct { [_] is FormNode }, …>`,
  `Group.make<S is struct { [_] is Node }>`, field loops over "a struct constraint's `[_]` entry",
  the rest pattern's `struct { [_] is C }`, `delegate<R is Encodable & Decodable>`,
  `WeakRef<T is Disposable>`, `Queue<T is Sendable>`), and every bare `{ … }` struct type in
  examples (`type List = { head: Int, tail: List? }`, `fn f(p: { x: Int, y: Int })`).
- **§19.** Every std declaration's `is` → the bare form, or `extends` before a struct type.
- **§21.** The items under Left for later.

## Implementation notes

The plan (`docs/work/type-conditions/plan.md`, after approval) owns the phases; what the proposal
fixes:

- **One condition node and one binder node.** `TypeBinder` carries `memberOf`, `constraints` and
  `defaultType`; `RequiredAssociatedType` repeats two of them, and four parsers build
  `TypeBinder` by hand with different subsets. One parse function reads Rule 2's condition,
  bare or keyword, after every subject: a binder, `infer`, an entry's `:`, `case` and a pattern's
  type position. Braces and an indented block parse as one node; the binder gives it its kind from
  its nearest site, which `struct` overrides, so no later phase asks where braces stood. The type
  printer writes an anonymous struct type as braces where its text stands for a type and as
  `struct { … }` inside a condition, one rule for `anonymousText` and `mappedText`
  (`checker/types/text/type-text.ts`).
- **"Shape" is renamed in the code first.** Today it names the anonymous struct type: `shapeType`,
  `Fitting.shapeOf`, `Layouts.nominalShapeOf`, the `Fit` kind `'shape'`, `infer.ts`'s
  `{ kind: 'shape' }`, about 27 lines of `docs/reuse/` (19 in `types-and-fitting.md`), and
  `docs/arch/` (`architecture.md`, `definition.md`, `codegen.md`, `runtime.md`, two class-diagram
  JSONs). They become `anonymousStructType`, `anonymousOf`, `Fit` `'anonymous'` and so on, in a
  structural step before the shape record exists, so the checker never holds two "shape"s.
- **Shapes are today's struct constraints, named.** `StructConstraintModel` becomes the shape record
  (entries, `[_]`), declared by `shape` or written inline, its normal form structural as today; a
  named shape resolves like a trait, by declaration. The storage machinery (keys, mapped types,
  field loops, writes, rests) stays as it is. Trait records lose fields: a getter requirement is a
  function requirement whose witness lookup also takes a `.`-read field, as a trait field's does
  today; a witness is compared as a function value fitting the requirement's type (§6.4), the
  per-instantiation code converting its arguments and result where the representation differs
  (§8.3). A struct type or a shape given as a trait converts
  once, at resolution, to a trait record of getter requirements (Rule 1), keyed by its normal form;
  `any` over it reuses the trait-object scheme.
- **One conditions record and one check.** `ConstraintSet`, `AssociatedBounds`, `ParameterBounds`,
  the requirement's ad hoc record and `InferVariable`'s constraints become one record (member union,
  `within` bound or identity, traits, shapes), resolved once by one resolver, and judged by one
  satisfaction check applying Rule 3's implication chain, in place of `boundWitnesses`,
  `boundShortfall`, `admitting` and `variableMeets`. `_` is an anonymous `infer` variable. Whether
  an operand is a trait, a shape or a type, and so how a bare form reads, is known after name
  resolution, at the declaration; the wrong keyword is reported there.
- **Inference:** a `within` bound is added where bounds are collected, in both directions when it
  names another parameter; rule 4 skips a parameter's own bound when the call gave it no other; a
  `let` of an entry's type goes through the same decided-by-use step as a `let`'s type arguments.
- **The formatter reads names through its existing seam.** Choosing the bare form, and writing a
  trait's `x: T` as its getter, needs to know whether a condition's operand is a trait, a shape or
  a type. That fact joins what `compile.ts`'s `formattingOf` already gives `formatCheckedModule`
  (bare-`any` groupings, alias spellings), keyed by syntax node; where a program holds no module,
  there is no fact and the written form stays, as for a bare `any` today.
  `docs/arch/architecture.md`'s format row names it.
- **Type match:** a case becomes one condition test; `type-matches.ts` is over the 400-line limit
  already.
- **Migration** is mechanical and in the same change:
  - `is` constraints (about 213 in `.ista`, 323 test strings) → the bare form, or `extends` before a
    struct type whose fields are meant;
  - `is struct { … }` (about 63 and 298) → `{ … }`; entries `name is C` → `name: C`, a nested struct
    constraint → `name: { … }`, an entry naming a struct type stays bare; `is struct` → `: {}`;
  - an entry `name: T`, exact in the spec, → `name: exactly T` where code writes the field or uses
    it where its type must be exact (a `&`, a map key, a handle, equality with a concrete type,
    `S[K]` read as that type), or a test asserts exactness; the rest keep `name: T`;
  - brace struct types in type positions stay; `ista fmt` drops a written `struct` where the site
    already assigns it;
  - trait fields need no change; `ista fmt` writes them as getters (10 corpus lines, about 71 test
    strings);
  - the two case spellings swap meanings, so they are rewritten in one pass, never one after the
    other: `case struct { … }:` (open today) → `case { … }:`, and `case { … }:` (exact today) →
    `case exactly { … }:`; `case struct:` → `case {}:`. The plan adds a test per migrated case
    asserting the same reductions before and after;
  - `in U is C` → `in U and C`; a repeated `infer` variable → `exactly T` where identity is meant.
  - The language has no users yet, so nothing old is kept or warned about: an old spelling either
    means its new meaning or is an error, except a trait's `x: T`, kept by decision 4.
- **Order:** after `exit-outcomes` merges, whose §4.6 change Rule 7 builds on, and before proposal
  12, which is then restated in this grammar (its open questions 2 and 3) before its plan resumes.

## Left for later

- **Marks as sets of kinds** (proposal 23): `simple` as `Never`, `M within Persistence`, `Fn`'s mark
  covariant instead of "ordered", removing the private mark order and its rules
  (`git show exit-outcomes:docs/work/exit-outcomes/research-raw/report-marks.md`).
- **`where`,** conditions on a subject that is no binder being declared, such as an associated type
  (`where K.Key extends Comparable`): nothing needs it yet; proposal 12 designs it, in this grammar,
  for its own `keyof(A) == keyof(B)` (its open question 3).
- **Inline traits,** `T: trait { fn size(self: Self) -> Int }`: identity would need a normal form
  over function signatures. (A trait converted from a shape has the same lack of a module, met
  only by getters beside the type and by `.`-read fields; that suffices for getters, not for
  arbitrary functions, `shapes-as-traits.md` §1.)
- **`some(C)`,** an anonymous generic parameter (Rust's `impl Trait`, Swift's `some P`):
  `fn area(p: some({ x: Int, y: Int }))`; with it, `_` in parameter and `let` types.
- **Projection by copy,** a wider struct value to a narrower struct type, explicitly
  (`width-subtyping.md` option C).
- **Writes through getters and `any`** (setter requirements, Swift's `{ get set }`).
- **An explicit shape-to-trait conversion** outside `any`, to reuse a shape as a trait for
  non-struct types without declaring a second trait.
- **Key filters:** a condition on a mapped or loop key skipping the keys it refuses, as TypeScript's
  `as` clause does.
- Closed shapes.
- Conditions on packs, until proposal 12.
- A trait or shape name as a value pattern, `x is Stringable` for `x is any(Stringable)`.

## Decisions (the human's)

Approved 2026-12-03, after decisions made in conversation on 2026-12-02 and 2026-12-03, six rounds
of reviews and three cold reviews.

1. **Three kinds, struct type → shape → trait** (Rule 1): struct types (what a value stores, a
   type), shapes (stored fields, a condition) and traits (functions, getters among them, and types,
   a condition). Each converts to the next, never back: a shape is expected → a struct type or a
   shape; a trait → any of the three; a type → a type only. A shared or extern struct converts to
   neither.
2. **The site decides the kind of braces,** amended by decision 32: `struct { … }` is always a
   struct type; a named shape is no type; a bare `struct` is an error (Rule 1).
3. **"Shape" names the new kind;** its old meaning is renamed "anonymous struct type" in the spec,
   the compiler and `docs/reuse/` in the same change.
4. **Shapes hold stored fields; traits have no fields:** a trait requires getters
   (`fn get x(self: Self) -> T`), met by a getter or a `.`-read field; `x: T` in a trait is
   accepted as that requirement and `ista fmt` writes the getter, since the shorter form reads as a
   field (Rule 1).
5. **`any(X)` of a shape or struct type is `any` of the converted trait,** meeting that trait, never
   the shape (Rule 1).
6. **Width stays exact for struct types;** projection by copy and `some(…)` are left for later.
7. **Two relations, two words, by what is written** (Rule 3): `extends` takes a trait, a shape or a
   struct type read as its shape; `within` takes a type. The wrong one is an error naming the
   other. `is` stays the value test.
8. **A `within` bound is set inclusion,** admitting `Never` and unions (Rule 3).
9. **A `within` bound steers inference,** settling a parameter only beside another bound (the
   expected type counting); the spec's literal rule stands, so `tag("draft")` gives `Box<Status>`
   (Rule 4).
10. **One condition grammar at every site:** type parameters, associated types, `infer`, shape
    entries and type match patterns, top and nested; none on keys or packs (Rule 2).
11. **The bare form reads by what `X` is:** a trait or a shape `extends`, every type `within`, a
    struct type included; `&` and `|` part by part; the same at every site; nested bare types read
    by variance (Rule 3).
12. **`&` and `|` join operands, `and` and `or` join conditions;** `and` binds tighter than `or`,
    parentheses group, and a union condition, by `|` or `or`, is met member by member (Rule 2).
13. **Entries are conditions on the field's type,** written after the field's `:`; reads and writes
    follow from `S["x"]`; an entry may name its own subject (Rule 5).
14. **`exactly` is the identity condition,** replacing `:=` and a case's `== T`; it takes any type,
    struct types included, never a shape, and takes no `or` (Rule 2, Rule 8).
15. **`in` stays exactly one member** (Rule 6) and takes no `or`; a union in a trait's argument is one type.
16. **A case is a condition with the subject left out,** bare or keyword; the subject is never
    renamed; `infer` binds the part as it is, through a shape's entries, or among the subject's
    declared instantiations of a trait; a repeated variable binds to what all its positions give
    (Rule 7).
17. **`_` is an unnamed type the checker finds,** anywhere a condition's operand or a pattern has a
    type position (Rule 2).
18. **For a trait, `T: C` and `T: any(C)` both stay** (Rule 3).
19. **No lower bounds; `gives`/`takes` stay,** and a shape's parameters vary as its members use
    them, with neither written (Rule 1, Rule 8).
20. **Marks as sets is a separate proposal 23** after this one.
21. **No `where` in this proposal:** conditions on a subject that is no binder being declared (an
    associated type, `K.Key`) are left for later; proposal 12 designs `where` in this grammar.
22. **This proposal lands before proposal 12,** which is restated in its grammar.
23. **Spellings:** every spelling the compiler reads one way is accepted, and `ista fmt` rewrites
    it to the canonical form of the same meaning, the bare form where one exists, else the keyword
    form, deciding by the resolved names; it rewrites only to a condition met by the same
    subjects; an operand of the wrong kind for its keyword is an error. Two deliberate exceptions,
    where the shorter form reads wrongly to a developer: a trait's `x: T` is written as the getter,
    and `infer V` keeps its keyword (Rule 3).
24. **Trait and shape arguments in conditions follow variance** (Rule 3).
25. **Union conditions narrow in a body** by the tests it already writes, a literal test on a field
    every member names included (Rule 3).
26. **A union never meets a shape,** nor does `Never` (2026-12-03): only a struct type does; a union
    meets traits member by member (Rule 3).
27. **A `let` of an entry's opaque type is decided by its uses;** a type parameter never widens
    (Rule 4).
28. **A struct type's shape is its fields visible where the conversion is written,** annotations
    playing no part (Rule 1).
29. **Conditions get one home in the spec,** §8.5, and shapes §8.6.
30. **A witness meets a requirement as a function value fits its type** (§6.4; amended 2026-12-04):
    parameters contravariant, result covariant, a future's value followed, nested positions by
    composed variance, the owner's parameter alone exact (the receiver, else the first of the type
    itself) so no function written for a wider type makes a type meet a trait; §8.3's closest witness among several, two neither closer ambiguous (Rule 1).
31. **A written type argument outside a `within` bound is refused** even where §5.2 converts its
    values (`f<Pixel>`); an inferred one settles on the bound (Rule 3).
32. **Braces and indented blocks are one construct, and each site assigns their kind** (amending
    decision 2, 2026-12-03): a type site a struct type, a condition site a shape; nested braces and
    blocks inherit their site's kind, type arguments included; `struct` is the one explicit switch,
    used only inside a condition; `ista fmt` drops a `struct` the site already assigns (Rule 1).
33. **An `infer` name in several `or` alternatives** binds as an or-pattern does (2026-12-04): every
    alternative binds the same names, and the body reads what the matching one bound (Rule 7).
34. **`in` and `exactly` beside `or`** are an error only where a distributed alternative lacks them
    (2026-12-04, amending decisions 14 and 15): `S: in Status and (Named or Tagged)` is valid (Rule 2).
35. **A field every member names reads on a union type too, and a literal test on it narrows**
    (2026-12-04, amending §4.2): one mechanism for union conditions and union types, as TypeScript's
    discriminated unions: `x.kind == "circle"` narrows `x: Circle | Rect` to `Circle` (Rule 3).
36. **An entry's type is matched against the field's as a parameter's against an argument's**
    (2026-12-04): `S: { value: Array<V> }` given a field `Array<Int>` infers `V = Int` (Rule 4).
37. **`==` and `!=` against a literal narrow as `is` and `is not` do,** everywhere (2026-12-04,
    amending §11.3): `if k == "a": k` gives `"a"` for `k: "a" | "b"`, and `x.kind == "circle"`
    narrows `x: Circle | Rect` to `Circle`, as TypeScript's `===` does (Rule 3).
38. **A shared struct's field every member names reads with `->` on a union,** as decision 35's
    `.` does (2026-12-04): `x->id` on `x: SharedA | SharedB` both holding `id` (Rule 3). A literal
    test through `->` narrows nothing, since another holder may write the field between the test
    and the next read; a type test on the handle narrows (`x is SharedA`). `->` reads through a bound
    as `.` does: `s->id` under `S: SharedAcc` or `S: SharedAcc | SharedDev`, and writes through a
    bound narrowed to one shared struct, as under `S: SharedAcc`; under a union bound it reads only.
