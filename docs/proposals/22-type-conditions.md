---
description: proposal 22 of docs/proposals, type conditions — one condition grammar for type parameters, associated types, infer variables, struct-constraint entries, trait fields and type match patterns: `extends` (has at least: a trait, a struct's fields), `within` (every value is a value of a type), `in` (exactly one member), `exactly` (type identity), joined by `and`; a bare form `: X` read by what X is; `_` an unnamed type anywhere a condition stands; read before specifying or implementing a constraint, bound, member parameter, entry, `where` or type match case
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [proposal, language, types, generics, type-conditions]
---

# Proposal: type conditions

Istalang states conditions on types with two words that don't line up. `is` constrains by a trait or
a struct constraint (`T is Stringable`, `S is struct { … }`) and also tests a value (`x is Int`);
`in` stands for exactly one member (`S in Status`). No form says "any type inside `U`", and each
place a condition can stand takes its own subset:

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
every place one grammar and one meaning per word. The evidence is in
`docs/work/type-conditions/research-raw/` (spec inventory `report-spec.md`, compiler and corpus
`report-code.md`); the reviews it answers are `docs/work/type-conditions/proposal-review-*.md`.
Section numbers refer to the spec (`docs/spec/`); "the spec" means the language before this
proposal.

```ista
trait Keyed:
    type Key: Stringable & Encodable                                    # bare: traits, extends
    fn key(self: Self) -> Self.Key

fn sort<T: Comparable>(xs: Array<T>) -> Array<T>                        # bare: a trait, extends
fn pick<T: Status>(a: T, b: T) -> T                                     # bare: a type, within
fn total<S extends { price: Float }>(s: S) -> Float: s.price            # any struct with a price
fn reset<S extends { price: exactly Float }>(s: &S): s.price = 0.0      # a field exactly Float
fn upcast<U, T: U>(t: T) -> U: t                                        # bare: a parameter, within
fn least<U, T within U and extends Comparable>(xs: Array<T>) -> U
fn describe<S in Status>() -> String: S                                 # exactly one member
fn show<K: Keyed>(k: K) -> String where K.Key extends Comparable:
    `${k.key()}`

type IdOf<T> = match T:
    case exactly struct { id: Int }: "exactly that struct type"
    case struct { id: Int }: "that struct type, or narrower"            # bare: a type, within
    case extends { id: infer K }: K                                     # any struct with an id
    case Box<infer V within String>: V
    case Box<Comparable>: "a Box of something comparable"               # nested bare: extends
    case struct { x: Int, y: _ }: "x inside Int, y anything"
    case Int | Float: T
```

## Rules

### 1. One condition grammar, at every site

- **A condition** is `extends C`, `within U`, `in U` or `exactly T`. Several are joined by `and`:
  at most one of `within` and `in` (the two set relations; `in U and within V` is an error
  suggesting the narrower union), and `exactly` stands alone, since beside a known type any other
  condition is redundant, and on a parameter it belongs on that parameter's own binder. Two
  conditions of one relation are one condition joined by `&`.
- **The bare form** `X`, with no keyword, is sugar read by what `X` is (Rule 2). It stands wherever
  a condition does.
- **The same condition follows every subject:**

  | Site | Keyword form | Bare form |
  | --- | --- | --- |
  | a type parameter (function, struct, enum, trait, alias, extern struct) | `T extends C`, `T within U` | `T: X` |
  | an associated type | `type Key within Mark` | `type Key: X` |
  | an `infer` variable | `infer V within U` | `infer V: X` |
  | a struct-constraint entry (Rule 4) | `x: extends C`, `x: exactly T` | `x: X` |
  | a trait field (Rule 4) | `x: within U`, `x: in U` | `x: X` |
  | a type `match` pattern, at its top or nested (Rule 6) | `case extends C:`, `Box<within Int?>` | `case X:`, `Box<X>` |

  A binder's full form is `[gives | takes] Name [: X | conditions] [= D]`; a pack `...A` takes
  none. The `:` of an entry belongs to the field, as `case` belongs to the case; neither is part of
  the condition, so `x: within Int` reads as `T within Int` does. `where` (Rule 7) keeps its own
  expression grammar.
- **`_` is an unnamed type the checker finds,** an `infer` nobody names, the meaning it already has
  in a return type (`fn x(): _ = …`). It stands in any type position of a condition's operand or a
  pattern: `T within struct { x: Int, y: _ }` takes some `struct { x: Int, y: Y }`; `case Box<_>:`
  any `Box`. Being "some `Y`", not a top type, it is right in an invariant position:
  `T within Cell<_>` takes every `Cell`. The body knows the part as an opaque type (`t.y` is a
  `T["y"]`); `infer Y` names it. `[_]` keeps its meaning, every field no other entry names. On a
  binder, `T: _` is no condition and `ista fmt` drops it; an entry's `x: _` requires the field.
- **What a condition does where:**

  | Where | A condition is | `= D` |
  | --- | --- | --- |
  | a type parameter, an associated type, an entry, a trait field, `where` | a requirement: an argument not meeting it is a compile error | on a type parameter, as in the spec |
  | `infer`, a pattern position | a test: the case doesn't match | no |
  | a mapped-type key, a type field loop's key | not allowed (Left for later: key filters) | no |
  | a pack (`...A`) | not allowed, until proposal 12 replaces packs by tuple-constrained parameters | no |

- **`exactly` on a type parameter or an associated type** is an error suggesting the type itself:
  it would make the binder a second name. It tests in a pattern and requires in an entry.
- **Removed exceptions:** a member parameter or member bound takes `extends` beside its union
  (`<S in Shape and extends Comparable>`); `infer` takes every condition; an associated type takes
  them all.
- **What a condition may name.** A binder's `within` and `in` name only earlier parameters, never
  their own (as `in U` does, §8.1). Anywhere inside an `extends` operand the binder may name
  itself, in a trait's arguments (`T extends Into<T>`) or in an entry (`S extends { next: S? }`,
  Rule 4), as in the spec.
- **A default meets its own conditions:** checked where it is declared when neither names another
  parameter (`<T: Stringable = Socket>` is an error there), and otherwise where an instantiation
  fills it. The spec says nothing about this.
- **The implicit kind bound** (`DataKind<"simple">` where no `DataKind` is written, §8.2, §9.2)
  stays where the spec puts it: associated types and struct-constraint entries, never type
  parameters or `infer` variables.
- **`extends`, `within` and `exactly` are contextual words,** keywords only where a condition
  starts: after a binder's name, `infer T`, an entry's `:`, `case`, a pattern's type position, a
  `where` subject or `and`, as `gives` and `takes` are before a binder; a variable may still be
  named `within` (std's `testing` and an example have one).

### 2. Two relations and identity, chosen by what is written

Each keyword asks one thing and takes a fixed kind of operand, known where it is written, never by
what a parameter later becomes:

| | `T extends C`: `T` has at least `C` | `T within U`: every value of `T` is a value of `U` (§4.1 "below") | `T exactly U`: `T` is `U` (Rule 9) |
| --- | --- | --- | --- |
| takes | a condition: a trait, or a struct type known where it is written (braces, a declared struct, an alias of either), read as its fields | a type | a type |
| a trait, `Comparable` | `T` meets it (§8.2), as `is` does in the spec | error: "a trait: `extends Comparable`" | the same error |
| braces, `{ x: Int }` | any struct with a field `x` inside `Int` (Rule 4): `Point3` qualifies | the struct type: `struct { x: 1 }` qualifies, `Point3` not | that struct type only |
| a declared struct or an alias of one, `Point`, `Pt` | its fields, each read through `within`, as TypeScript reads `extends Point` | `Point`, or a narrower instance of it | `Point` |
| another type, `Status`, a parameter `P` | error: "a type: `within Status`" | inclusion | identity |
| inside a generic body | the trait's requirements; the fields, as Rule 4 says | a `T` value goes where a `U` is expected, as it is | `T` is `U` |

- **The bare form** reads by what follows, the same at every site:

  | `X` | Reads |
  | --- | --- |
  | a trait | `extends X` |
  | a type: `Int`, `Status`, `None`, a declared struct, braces, an alias, `any(C)`, an enum, a tuple, a type parameter, an associated type (`K.Key`), `S["x"]`, an `infer` variable | `within X` |
  | a union | each member by the rows above |

  A bare type nested in another is compared as its argument's variance compares it, wherever it
  stands and whatever its siblings hold: by inclusion where the argument is given, by identity
  where it is invariant, reversed where it is taken. So `case Box<Int?>:` matches what
  `case within Box<Int?>:` does, and with `Conv<A, B>` invariant, `case Conv<Int?, infer B>:`
  refuses `Conv<Int, String>` as `case Conv<Int?, String>:` does. A keyword states its own relation
  at its position (`Box<within Int?>`). A trait has no variance reading, so in a nested position it
  is a bare condition: `Box<Comparable>` is `Box<extends Comparable>`. A name is a trait or a type by its declaration,
  and no substitution turns one into the other, so the reading never depends on the site or on
  what a parameter becomes: `<U, T: U>` is `T within U`, as Kotlin's `<U, T : U>` is. A bare
  non-generic declared struct, `T: Point`, admits only `Point` (and `Never`), so it gets a hint
  suggesting `Point` itself, or `extends Point` for its fields.
- **`ista fmt` writes the bare form** wherever it reads the same, and the keyword only where the
  bare form would read otherwise: `extends` before a struct type, `exactly`, `in`, and conditions
  joined by `and`. It decides by the declarations the names resolve to (trait or type), so it
  formats over resolved names; where a name doesn't resolve, it keeps the form written.
- **Why two relations.** One word for both would leave the reader to guess which a name stands for:
  `fn f<P, T extends P>(t: T) -> P: t` would ask "has at least `P`'s fields" if `P` became a struct
  type and "inside `P`" otherwise, so its body could assume neither. Here it is an error naming
  `T within P`, which is valid and refuses `f<struct { x: Int }, Point3>`. An alias is resolved
  where it is written, so `extends` reads an alias of a struct type as the struct type's fields,
  as it reads the braces it names. A named open set of fields is a trait with fields (Rule 4).
- **`extends` follows TypeScript and every peer's interface bound** (Java `extends`, Kotlin and
  Swift `:`, Rust `:`), and so does the bare form. **`within` is Scala's `<:`,** and pairs with
  `in`: `S in Status` is one member, `S within Status` any part.
- **`&` joins inside one relation:** `T extends Stringable & Encodable`,
  `T within Status & ("draft" | "sent")`. A type and a trait are joined by `and`,
  `T within Int? and extends Comparable`. `|` is "or" inside one relation, with one exception: an
  `extends` operand may hold a type as a union member beside a condition, since there is no `or`:
  `T extends { x: Int } | None`. Every member of an `extends` operand is read as its top is: a
  trait as itself, a struct type known where it is written (braces, a declared struct, an alias,
  directly or through an alias of the union) as its fields, any other type by inclusion. So
  `T extends Point | None` takes `Point3`. `T extends Int | None`, with no condition, is the "a
  type" error.
- **A union condition is met member by member:** each member of the subject meets one of its
  members, and each struct constraint among them is met by one member of the subject at most, so
  narrowing to it leaves a struct type. `Item | None` meets `{ id: Int } | None`;
  `Point3 | Pixel | None` doesn't. A struct constraint is not met by a union (Rule 4); a union's
  members sharing a field share it through a trait with fields, which a union meets per member
  (§8.2).
- **Implication.** `exactly U` implies `within U`; `in U` implies `within U`; `within U` implies
  `within V` when `U` is within `V`; `extends A & B` implies `extends A`; entries imply as Rule 4
  says. A generic body passing its own parameters on proves the callee's conditions by this chain.
- **What a body knows.** What holds under every argument the conditions admit: an `extends`, its
  requirements and fields; a `within U`, that a value is a `U`. A union condition narrows by the
  tests a body already writes (`is none`, `?.`, `??`, a literal pattern), each member left keeping
  its condition: `s.meta?.id` reads `id` as an `Int` under `meta: extends { id: Int }?`. A field
  every member of a union condition names reads as the union of their entries, and a literal test
  on it narrows to the members whose entry admits the literal:

  ```ista
  fn area<S extends { kind: "circle", r: Float } | { kind: "rect", w: Float, h: Float }>(s: S) -> Float:
      if s.kind == "circle": 3.14 * s.r * s.r else: s.w * s.h
  ```

  Every other use of the subject (`keyof`, `S[K]`, a field loop, a spread) needs a member first.
- **`extends` looks through fields, never into type arguments.** A field's entry is a condition
  itself (Rule 4); a type argument written as a type is compared by inclusion and the argument's
  variance: `T within Box<struct { x: Int }>` asks for a `Box` of that struct type, and
  `T within Box<extends { x: Int }>` for a `Box` of some struct with `x`.
- **Below is set inclusion.** Where an instantiation needs a value rebuilt to be seen as another
  type (`Array<Int>` as `Array<Int?>`, §8.1), the per-instantiation code inserts the conversion;
  the relation itself is inclusion: a declared struct is not within a struct type, nor `(T,)` within
  `T`.
- **`within` admits `Never` and unions,** since both are subsets: `T within Status` stands for
  `"draft"`, `"draft" | "sent"`, `Status` or `Never`. A type `match` on it distributes and stays
  unreduced in a generic body, as for an unconstrained parameter (§4.6); so does one on a parameter
  with only trait conditions, which a union meets per member. §4.6's "stands for neither `Never`
  nor a union" stays for `in` and for a parameter whose condition is a struct constraint, not a
  union holding one, since only a struct type meets it (Rule 4). A `within`
  whose operand is `Never` though not written so, as
  `within struct { x: Int } & struct { y: Int }`, is an error suggesting the struct type with both
  fields.
- **Trait arguments follow the trait's variance,** as `any(C)` already does (§8.3): `T extends
  Source<Int?>` is met by a type meeting `Source<Int>` when `Source` only gives its argument. Where
  a type meets several instantiations that qualify, §8.3's closest-one rule picks the witness. The
  spec's "`T is Source<Int?>` takes exactly that instantiation" goes.
- **`T extends C` and `T within any(C)` both stay.** `any(C)` meets its own traits (§8.3), so both
  admit it. They differ in two ways: `within any(C)` steers inference (Rule 3), so `f(1, "a")` for
  `fn f<T within any(Stringable)>(a: T, b: T)` boxes both into an `any(Stringable)` where
  `extends Stringable` reports that `Int` and `String` differ; and a static requirement is called
  only through `extends C`. A body using neither gets a hint suggesting `extends C`.
- **Braces** are written `{ … }` or `struct { … }`, never differing in meaning (Rule 8 for the
  spelling). `T extends {}` is an error suggesting `T extends struct`, any struct (`{}` is
  TypeScript's "any non-null value"). Parentheses around braces after `extends`,
  `T extends ({ x: Int })`, are an error: parentheses group types (§8.3).

```ista
fn label<T: Status>(s: T) -> String: s                # a T is a Status, a Status a String
fn first<T: Int?>(xs: Array<T>) -> Int?: xs[0]        # an Array<T> item is an Int?
fn keep<T: struct { x: Int }>(t: T) -> struct { x: Int }: t
```

### 3. A `within` bound joins inference

In the spec a constraint is checked after inference and never steers it. A `within` bound now
joins inference (§8.1 rules 3 and 4), with one limit: a parameter's own bound settles it (rule 4)
only when the call gives the parameter some other bound, an expected result type included. So a
default stays reachable and a call giving nothing still asks for type arguments. A `within` naming
another parameter bounds both: `T within U` gives `U` the lower bound `T`, and `T` the upper bound
`U`, as a function type's parameter does (§8.1). An entry's `within` joins inference the same way,
and `exactly` gives its parameter as both bounds. A trait condition never adds a bound.

| Call | Gives |
| --- | --- |
| `first([1, 2])`, `fn first<T: Int?>(xs: Array<T>)` | `T = Int` (rule 3) |
| `tag("draft")`, `fn tag<T: Status>(s: T) -> Box<T>` | `Box<Status>`: the literal gives its base, `String`, which the bound refuses, so rule 4 settles on the bound, as §8.1's `h(1, …)` example does |
| `pick("draft", "sent")`, `fn pick<T: Status>(a: T, b: T) -> T` | `T = Status` (rule 4) |
| `upcast(1)`, `fn upcast<U, T within U>(t: T) -> U` | `T = Int`, `U = Int` |
| `make()`, `fn make<T: Int?>() -> Array<T>` | error asking for the type argument: no bound but its own |
| `const xs: Array<Int?> = make()` | `T = Int?`, from the expected type |
| `make2()`, `fn make2<T: Status = "draft">() -> Array<T>` | `Array<"draft">`, its default |
| `get(Item{value: 1})`, `fn get<V, S extends { value: V }>(s: S) -> V` | `V = Int`: the entry bounds `V` from below |
| `get2(Item{value: 1})`, `fn get2<V, S extends { value: exactly V }>(s: S) -> V` | `V = Int`: the entry gives `V` as both bounds |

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

### 4. Struct constraints: an entry is a condition on its field's type

A struct constraint keeps its meaning and its limits: only a struct type meets one (a struct
declaration's or a struct type written in braces, not a shared or extern struct's, never a union;
proposal 12 may widen this to tuples), a struct may have fields it doesn't name (width is open), and
it is never a type. Each entry is a field's name, its `:`, and a condition of Rule 1 whose subject
is the field's type, `S["x"]`:

| Entry | Is the condition | In the body, `s.x` |
| --- | --- | --- |
| `x: Int`, `x: within Int` | `S["x"] within Int`: `Int`, `1`, `Int - 0` | a value of the opaque `S["x"]`, read as an `Int` (a `let` of it decided by use, Rule 3) |
| `x: Stringable`, `x: extends Stringable` | `S["x"] extends Stringable` | a value of `S["x"]`, meeting the trait |
| `x: extends { … }` | a nested struct constraint | a value of `S["x"]`, its fields as that says |
| `x: struct { id: Int }` | `S["x"] within` that struct type | a value of it, or of a narrower one |
| `x: extends { … }?` | each member: braces as `extends`, `None` as `within` | narrowed by `?.` and `is none` (Rule 2) |
| `x: exactly Int` | `S["x"]` is `Int` | an `Int` |
| `x: in Status` | `S["x"] in Status` | a value of one member of `Status` |
| `x: _` | the field exists, of any type | a value of the opaque `S["x"]` |
| `[_]: …` | the same, for each field no other entry names | the same |

- **A struct type's field is a type position,** as a type argument is: it holds a type, and in a
  condition's operand or a pattern also a condition, `_` or `infer`:
  `T within struct { x: Int, y: within Int? }`, `case struct { id: infer K }:`. So a struct type
  and `extends { … }` differ in width and in what they admit: the struct type has exactly its
  fields and admits only struct types written in braces, never a declared struct (Rule 2), while
  `extends` admits any struct with the fields.
- **Reads and writes follow from `S["x"]`,** as §5.2 already types `S[K]`; there is no separate
  "read-only" rule. A place takes a value of its own type: `s.x = 0` needs `x: exactly Int`;
  `s.title = t.title` works for `s, t: S` under any entry, both being `S["title"]`; a nested place
  works as its own type says (`s.inner.n = 0` under `inner: extends { n: exactly Int }`); a borrow
  `&s.x`, a compound assignment, a `&self` call, an update copy (`struct{...s, x: 5}`) and a literal
  building an `S` take `S["x"]` as it is, so `s.items.push(none)` under `items: Array<Int?>` is
  refused (the field may be an `Array<Int>`) and allowed under `items: exactly Array<Int?>`.
- **Why both `within` and `exactly`.** With `struct Box<T> { v: T }`, a value `Box{v: "a"}` is in
  both `Box<"a">` and `Box<String>`, so no set of values tells them apart, and writing `"x"`
  through a field known only to be inside `String` could break a `Box<"a">`. TypeScript's
  `{ v: string }` accepts both and allows the write, unsoundly. So the bare `:` is the familiar
  form, and `exactly` the one that lets a value of the written type in.
- **An entry may name its own subject,** checked assuming itself while the fields are checked, as
  §8.1 checks a recursive struct: `S extends { next: S? }` is a list, `s.next` an `S?`.
- **Implication** follows from the conditions: `x: exactly Int` implies `x: U` for every `U` that
  `Int` is within, and no `exactly` but itself; `x: 1` implies `x: Int`; `x: exactly "draft"`
  implies `x: in Status`, and `x: in Status` implies `x: Status`. A meet's field (§4.2) is exact
  where a part's entry is exact, the parts agreeing, and otherwise bounded by the meet of the parts'
  bounds.
- **Trait fields are entries,** taking `within` and `in`, bare or written: `trait Priced { price:
  Int }` requires `Self["price"] within Int`, met by a stored field or a getter, read-only as the
  spec has it. `T["price"]` for `T extends Priced` is the type of the readable member, a getter's
  result included; `keyof`, mapped types and field loops stay over stored fields (§5.2), so they
  are not defined through a trait's fields. `exactly` and `extends` in a trait field are errors, the latter suggesting
  `any(C)` or an associated type: a value of `any(Priced)` must give the field one type. So a trait
  with fields is the named form of a read-only open set of fields (conformance being structural,
  §8.2).
- **Width stays open.** A closed struct constraint, met only by a struct with exactly the named
  fields, stays future work (§21), with its own word if ever needed, never `[_]: Never`, which would
  make "a field with no value" also mean "no field".

### 5. `in U`: exactly one member, unchanged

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
  §8.3, which says only "invariant otherwise"), not a rule of its own. A union given for an `in`
  parameter is always an error, `Tagged<"draft" | "sent">` included.
- `Box<in Status>` in a pattern reads like Kotlin's or C#'s use-site variance; Istalang has none, so
  it means one member there too.

### 6. Type `match`: a case is a condition on its subject

- **A case is Rule 1's condition with the subject left out:** `case X:` bare, or a keyword form,
  `case extends { id: infer K }:`, `case within Int?:`, `case exactly struct { id: Int }:`,
  `case in Status:`. The subject (each member of a union subject, §4.6) meets it. The subject is
  already named, and narrowed inside the case, so a case never renames it: `case _ extends C:` is
  an error suggesting `case extends C:`, and `_` alone is the default case.
- **Read by Rule 2:** `case Box<String>:` matches `Box<"a">` when `Box` gives its argument,
  `case Int?:` matches the `Int` and `None` members, `case Comparable:` a type meeting
  `Comparable`, and `case struct { id: Int }:` that struct type or a narrower one. The open test,
  TypeScript's `T extends { id: infer K } ? K : never` and Scala 3's match types, is
  `case extends { id: infer K }:`. The spec's exception that "a type matched whole meets a case the
  type it refines meets" (`true` meets `case Bool:`) is now the rule.
- **Every type position in a pattern takes a condition,** as the top does: `case Box<within Int?>:`
  is a `Box` of some type inside `Int?`, which differs from `case Box<Int?>:` where `Box`'s argument
  is invariant; `case (within Int, exactly String):`; `case Box<_>:` any `Box`. `infer V within U`,
  `infer V in U` and `infer V extends C` bind and test together.
- **A bare struct type holding `infer` or `_` in a case is a warning,** suggesting
  `case extends { … }:`: TypeScript reads `{ id: infer K }` open, and a struct type of unknown
  field types matched by its exact width is rarely meant. `case within struct { … }:` states the
  intent and silences it.
- **`infer` binds the part standing at its position, as it is:** `case Box<infer V>:` against
  `Box<"a">` gives `V = "a"`, and `case extends { id: infer K }:` gives `K` the field's own type,
  always a valid answer and the most precise one. Inside a trait's arguments, where the subject has
  no such part, `infer` binds among the instantiations the subject's own declarations give it
  (§8.2, "only with its own functions"), not those variance derives: the one standing for every
  other, the most precise, two with neither standing for the other being an error:
  `type ItemOf<C> = match C: case Iterable<infer T>: T` gives `ItemOf<Array<Int>> = Int`. A bound
  variable is a type, so naming it again is a condition like any other, compared by its position's
  variance. A variable named at several positions binds to what all of them give, as §8.1 rule 3
  joins a parameter's bounds: with `Pair` covariant, `case Pair<infer T, T>:` gives `T = Int` for
  both `Pair<Int, 1>` and `Pair<1, Int>`; at an invariant position the parts must be identical;
  `case Pair<infer T, exactly T>:` asks for identity anywhere. The spec's rules for `infer` beside a union's members (§4.6) stay.
- **`exactly`** tests the checker's type identity (Rule 9), at the top or inside
  (`case Box<exactly struct { id: Int }>:`). A union subject distributes before any case is tried,
  so `case exactly U` with `U` a union never matches: an error suggesting `match (T,)` with
  `case (exactly U,):`, which matches the union whole.
- **What the case's type knows.** The subject, written as the alias's type parameter, meets the
  case's condition inside the case's type, as §4.6 says for `case struct …:` today: after
  `case Comparable:`, `Show<T>` takes `T` as `Comparable`; after `case Int?:`, `T` is within `Int?`.
- **An unreachable case is a warning,** as §11.4 warns of a value `match` case no value reaches,
  with its exception for cases that collapse in one instantiation: `case Box<"a">:` after
  `case Box<String>:`.
- **Reduction in a generic body** keeps §4.6's rule: a use reduces when its first case that could
  match matches whatever its type parameters become.
- With exit-outcomes' §4.6 rule that a member no case matches gives `Never`,
  `type Strings<T> = match T: case String: T` filters a union, TypeScript's `Extract`.

**The grid.** Identity, inclusion and "at least", for values and for types:

| | equal | inside | has at least |
| --- | --- | --- | --- |
| values | `x == 1` | `x is Int`, `x is any(Stringable)`, `x is struct { id: Int }` | later: `x is Stringable` (Left for later) |
| types | `T exactly U` (`where`: `T == U`) | `T within U` | `T extends C` |

A test on a value is inclusion asked of the type holding only that value: `x is String` holds for
`x: "a"` as `"a" within String` does, and `x is struct { id: Int }` refuses a `Point3`. So `is` is
the value-level `within`.

### 7. `where`: conditions on a written subject

Proposal 12 (variadic tuples, approved, not built) adds a `where` clause after a declaration's
header for one relation, `keyof(A) == keyof(B)`. It becomes the general home of a condition whose
subject is not the binder being declared, in the form Rust, Swift, Kotlin and C# give it:

```ista
fn show<K: Keyed>(k: K) -> String where K.Key extends Comparable:
fn same<A: Keyed, B: Keyed>(a: A, b: B) -> Bool where A.Key == B.Key:
```

- **Its own grammar.** `where` is an expression language over types, not Rule 1's condition:
  `X extends C`, `X within U`, `X in U` and `X == Y`, the type identity of Rule 9, joined by `and`.
  It has no bare form.
- **Placement** is proposal 12's: before the body's `:` or an alias's `=`, or ending a declaration
  with neither; its scope is the whole declaration.
- **Why its own grammar.** A `where` condition relates two written types, often both computed
  (`A.Key == B.Key`, `keyof(A) == keyof(B)`), as an expression relates two values, so identity is
  `==` there, as for values (Rule 6's grid); a binder's condition has its subject fixed and reads
  as the subject's description, where `exactly` and the bare form fit.
- **Inline form.** `<T extends Stringable>` and `where T extends Stringable` ask the same;
  `ista fmt` moves a `where` condition inline where Rule 1 can express it: a condition on one of the
  declaration's own type parameters, naming only earlier ones. `==` with an own parameter on either
  side has no inline form and is an error, suggesting one parameter instead of two, or the type
  instead of the parameter (`where T == Int`).
- **Subjects:** the declaration's type parameters and their associated types (`K.Key`, which the
  body then knows as it knows an associated type's bound in its trait, §8.2). Proposal 12 adds
  `keyof(X)` with its facts (`Y[I]` defined for `I in keyof(X)`), and its "one home for each kind of
  requirement" bullet is replaced by this rule. A computed subject such as `X[K] | Y[K]` would need
  reasoning under assumptions, left for later.
- **Checked** wherever the parameters get arguments, as a binder's conditions are.

### 8. Spelling: `struct` marks braces that are a type

The keyword decides what braces are (Rule 2), so the spelling only helps the reader. `struct`
already names struct types (a declaration `struct Name { … }`, a literal `struct{…}`), so
`ista fmt` writes it where braces are a type, and TypeScript's bare `{ … }` where they are a
condition. Both spellings are accepted everywhere and mean the same.

| Braces written | `ista fmt` writes |
| --- | --- |
| a condition: after `extends` (its union members and `&` parts included: `{ x: Int } \| None`, `meta: extends { id: Int }?`) | `{ … }` |
| a type: anywhere else (bare, `within`, `exactly`, a type argument, an alias, a parameter's type) | `struct { … }` |
| any struct | `struct` |
| a struct literal | `struct{…}` (bare braces in an expression are a block) |

- **The cost** is the keyword on struct types: aliases, parameters and mapped types
  (`struct { [F in keyof(S)]: … }`), about as many sites as constraints in the corpus. The formatter
  writes it.
- **A hint where the habit fails.** TypeScript reads `meta: { id: number }` and
  `T extends { id: infer K }` open; here bare braces are a type. A struct with fields beyond a
  struct type's, passed to it, is refused as in the spec (§5.2), and the error suggests the open
  form: `fn norm<P extends { x: Int, y: Int }>(p: P)`, `meta: extends { id: Int }`.

### 9. Unchanged, and one definition of "exactly"

- **Value tests** keep `is`: `x is Int`, `x is any(Stringable)`, `case Box{v}` (§11.3). It is the
  value-level `within` (Rule 6's grid), spelled as every peer spells it (Kotlin, Swift, Dart `is`;
  TypeScript `x is T`; Java `instanceof`). It also takes a pattern, destructuring and binding
  (`x is Point{x, y}`, `x is 0`, `x is none`), whose type-level counterpart is a type `match` case.
- **"Exactly" is the checker's type identity,** after aliases, one definition for `exactly` in a
  condition and `==` in `where`. It is not "each within the other": two spellings of one set that a
  conversion rebuilds (§4.2) are not identical, and an `exactly` entry's write depends on that.
- **`gives` and `takes`** stay: TypeScript's and Kotlin's `out`/`in` would collide with `in`.
- **No lower bounds** (`super`, `>:`): no use case, and Kotlin, Swift, Rust and TypeScript have none
  on declarations.

## What changes in behaviour

| Code | In the spec | Proposed |
| --- | --- | --- |
| `fn f<T is Stringable>` | a constraint | `fn f<T: Stringable>` or `fn f<T extends Stringable>`; `is` here is an error suggesting them |
| `fn f<T extends Status>` | — | error: "a type: `T within Status`" |
| `fn f<T: Int?>(x: T)`, `f(1)` | not expressible | `T = Int` |
| `fn make<T: Int?>() -> Array<T>`, `make()` | not expressible | error asking for the type argument |
| `fn f<P, T extends P>(t: T) -> P: t` | not expressible | error: "a type: `T within P`"; `T within P` valid |
| `fn f<P, T: P>` | — | `T within P` |
| `fn f<T: Point>(t: T): t.norm()` | not expressible | `T within Point`; `norm` applies; a hint suggests `Point` itself, or `extends Point` |
| `type Pt = Point`, `fn f<T extends Pt>` | — | `Point`'s fields, as `extends Point` |
| `S is struct { x: Int }` given `struct P { x: 1 }` | refused: the entry is exact | `S extends { x: Int }` accepts it |
| `S extends { x: Int }` given `Point3 \| Pixel` | refused: no union | refused: a union meets a trait with the field per member |
| `S extends { x: Int } \| None` given `Point3 \| Pixel \| None` | — | refused: two members meet one struct constraint |
| `s.x = 0` for `S is struct { x: Int }`, `s: &S` | accepted | written `x: exactly Int`; under `x: Int` an error: `S["x"]` may be narrower |
| `let p = s.price; p = p + 1` under `price: Int` | accepted | accepted: the `let` is decided by use, an `Int` |
| `let tmp = s.a; s.a = t.a; t.a = tmp` | accepted | accepted: `tmp` stays `S["a"]` |
| `let best = xs[0]` over `xs: Array<T>` | a `T` | a `T`: a type parameter never widens |
| `s.title = t.title`, `s, t: S` | accepted | accepted under any entry |
| `S is struct { title is Stringable }` | the entry meets a trait | `title: Stringable` |
| `S is struct { meta: struct { id: Int } }` | exact | `meta: struct { id: Int }`, inclusion; exact is `meta: exactly struct { id: Int }` |
| `S is struct { next: S? }` | a list | `S extends { next: S? }` |
| `s.meta?.id` under `meta: extends { id: Int }?` | — (exact entry) | reads `id` as an `Int` |
| `if s.kind == "circle"` on a union condition | — | narrows to the `"circle"` member |
| `trait Priced { price: Int }` given a field `price: 1` | refused: exact | accepted |
| `T extends Source<Int?>` given a type meeting `Source<Int>`, `Source` covariant | refused (`is`) | accepted |
| `T: struct { x: Int }` given `Point3` / `struct { x: 1 }` | not expressible | refused / accepted |
| `T within struct { x: Int, y: _ }` | — | some two-field struct with `x` inside `Int` |
| `T within struct { x: Int } & struct { y: Int }` | — | error: only `Never` meets it |
| `fn norm(p: { x: Int, y: Int })` | the struct type | the same; `ista fmt` writes `p: struct { x: Int, y: Int }` |
| `norm(Point3{x: 1, y: 2, z: 3})` | error 5001 | error 5001, hinting `<P extends { x: Int, y: Int }>(p: P)` |
| `case Box<String>:` on `Box<"a">` | no match: exact form | matches, `Box` being covariant |
| `case Int?:` on a subject `Int \| String \| None` | never matches | the `Int` and `None` members |
| `case { id: infer K }:` on `struct U { id: Int, name: String }` | no match: not that exact form | no match: a struct type, with a warning suggesting `case extends { id: infer K }:`, which gives `K = Int` |
| `case { id: Int }:` meant as exactly that struct type | the one test using it | `case exactly struct { id: Int }:` |
| `case Iterable<infer T>:` on `Array<Int>` | no match | `T = Int` |
| `case Pair<infer T, T>:` on `Pair<Int?, Int>`, `Pair` covariant | no match: the same part | matches, `T = Int?`; identity is `exactly T` |
| `case Conv<Int?, infer B>:` on `Conv<Int, String>`, `Conv` invariant | — | no match, as `case Conv<Int?, String>:` |
| `case Comparable:`, `case Box<Comparable>:` | parse error | a type meeting `Comparable`; a `Box` of one |
| `case Box<infer V in Status>:` | parse error | binds a member |
| `fn show<K: Keyed>(k: K) where K.Key extends Comparable` | not expressible | the body knows `K.Key` meets `Comparable` |
| `<S in Shape is Comparable>` | error: no constraint beside a union | `<S in Shape and extends Comparable>` valid |
| `<T: Stringable = Socket>` | (`is`) no check at the declaration | error at the default |
| `T is DataKind<"live" \| "simple">` | "either", by a special rule | the same, as one type within `Mark` |

## What changes in power

- **New:** type bounds (`within`) and `where` conditions on associated types; trait and member
  conditions on `infer` and on member parameters; whole-subject trait and inclusion tests in a type
  `match`, conditions in every pattern position, `infer` through a trait's arguments, and exact
  tests; `_` as an unnamed type in conditions (`T within Cell<_>`); struct-constraint entries and
  trait fields accepting narrower field types; narrowing union conditions in a body, a literal
  field included; trait arguments in conditions related by variance; one condition grammar at every
  site, with a bare form.
- **Removed:** exact form matching in a case, `case Box<String>:` refusing `Box<"a">`, which no code
  uses; `case Box<exactly String>:` says it now. Every `is` constraint becomes an `extends`, a
  `within` or a bare one, and every exact entry an `exactly` one where exactness is used.
- **Enabled next:** marks as sets of kinds over `within` (proposal 23, below).

## Spec changes

- **§0.** The cheat sheet's constraints, struct constraints and type `match` rows.
- **§2.2.** `extends`, `within` and `exactly` join the contextual words (Rule 1), and `where` with
  proposal 12.
- **§4.2.** Precedence: `is` leaves the type operators; `extends`, `within`, `in`, `exactly` and
  `and` in a condition are condition syntax (§8.1), not type operators. `any(X & Y)` keeps
  "traits". A meet's field is written where a part's entry is exact, in place of "unless a struct
  constraint names the field".
- **§4.6.** Rule 6 in place of exact form matching and the "refines" exception: a case as a
  condition with the subject left out, bare or keyword, conditions in every pattern position,
  `infer` binding the part as it is or through a trait's arguments, a repeated variable binding to
  what all its positions give (identity at an invariant position or under `exactly`), in place of
  "a later bare `T` in `P` must be that same part",
  `_` an unnamed type, `exactly`, what the case's type knows, unreachable cases;
  `case struct …:` restated as an instance; "stands for neither `Never` nor a union" kept for `in`
  only.
- **§5.2.** A mapped-type key is a member parameter (Rule 5); `S[K]` under `within` entries stays
  opaque, known to be within its entry (Key types); a struct type is written `struct { … }` and "a
  formatter can pick one style" becomes Rule 8; a struct type refusing a wider struct hints the open
  form; `T[K]` over a trait's fields (a stored field or a getter, read-only), `keyof`, mapped types
  and field loops staying over stored fields.
- **§7.1.** A `let` of an entry's opaque type decided by its uses; a type parameter never widens
  (Rule 3).
- **§8.1.** Constraints, the bare form, `within`, `exactly`, `and`, `_`, struct constraints, member
  parameters and defaults as Rules 1–5; the inference of Rule 3; the trait-argument "any of"
  exception removed; `where` as Rule 7.
- **§8.2.** `is` → bare, `extends` or `within` in associated-type bounds and examples; trait field
  requirements as entries (Rule 4), `T["x"]` over a trait field; the sentence contrasting trait
  fields with struct constraints ("which generic code may also write") restated for `exactly`.
- **§8.3.** Trait arguments in a condition relate by variance, the closest witness chosen (Rule 2);
  a trait parameter no requirement names is covariant.
- **§8.4.** `DataKind<K within Mark>`, its implication as covariance.
- **§9.2.** Struct-constraint entries' kinds restated for the new entries.
- **§11.3.** `is` as the value-level `within`.
- **§19.** Every std declaration's `is` → bare, `extends` or `within`.
- **§21.** Closed struct constraints, pack conditions, key filters, `_` in parameter and `let`
  types, a named writable set of fields and a trait name as a value pattern as future work.

## Implementation notes

The plan (`docs/work/type-conditions/plan.md`, after approval) owns the phases; what the proposal
fixes:

- **One condition node and one binder node.** `TypeParameter` carries `memberOf`, `constraints` and
  `defaultType`; `RequiredAssociatedType` repeats two of them, and four parsers build
  `TypeParameter` by hand with different subsets. One parse function reads Rule 1's condition,
  bare or keyword, after every subject: a binder, `infer`, an entry's `:`, `case` and a pattern's
  type position. `where` has its own parser over the same records.
- **One conditions record and one check.** `ConstraintSet`, `AssociatedBounds`, `ParameterBounds`,
  the requirement's ad hoc record and `InferVariable`'s constraints become one record (member union,
  `within` bound or identity, traits, struct constraints), resolved once by one resolver, and judged
  by one satisfaction check, applying Rule 2's implication chain, in place of `boundWitnesses`,
  `boundShortfall`, `admitting` and `variableMeets`, which check different subsets in different
  orders. Entries and trait fields are conditions in the same record, with `S["x"]` as subject;
  `_` is an anonymous `infer` variable. Whether an operand is a type or a condition, and so how a
  bare form reads, is known after name resolution, at the declaration; the wrong keyword is
  reported there.
- **Inference:** a `within` bound is added where bounds are collected, in both directions when it
  names another parameter; rule 4 skips a parameter's own bound when the call gave it no other; a
  `let` of an entry's type goes through the same decided-by-use step as a `let`'s type arguments.
- **The formatter reads names through its existing seam.** Choosing the bare form needs to know
  whether a condition's operand is a trait or a type. That fact joins what `compile.ts`'s
  `formattingOf` already gives `formatCheckedModule` (bare-`any` groupings, alias spellings), keyed
  by syntax node; where a program holds no module, there is no fact and the written form stays, as
  for a bare `any` today.
- **Type match:** a case becomes one condition test; `type-matches.ts` is over the 400-line limit
  already.
- **Migration** is mechanical and in the same change: `is` constraints (about 213 in `.ista`, 323
  test strings) → the bare form; `is struct` (about 63 and 298) → `extends { … }`; entries
  `name is C` → `name: C`, or `name: extends { … }` for a struct constraint; `in U is C` →
  `in U and extends C`; `case { … }:` → `case extends { … }:` where the case means the open test,
  and `case exactly struct { … }:` where it means that struct type (the one corpus test using it);
  a repeated `infer` variable → `exactly T` where identity is meant.
  An entry written `name: T`, exact in the spec, becomes `name: exactly T` where code writes the
  field or uses it where its type must be exact (a `&`, a map key, a handle, equality with a
  concrete type, `S[K]` read as that type), or a test asserts exactness; the rest keep `name: T`
  with the looser meaning, a `let` of it decided by use.
- **Order:** after `exit-outcomes` merges, whose §4.6 change Rule 6 builds on, and before proposal
  12, which is then restated in this grammar (its open question 2) before its plan resumes.

## Left for later

- **Marks as sets of kinds** (proposal 23): `simple` as `Never`, `M within Persistence`, `Fn`'s mark
  covariant instead of "ordered", removing the private mark order and its rules
  (`git show exit-outcomes:docs/work/exit-outcomes/research-raw/report-marks.md`).
- **Key filters:** a condition on a mapped or loop key skipping the keys it refuses, as TypeScript's
  `as` clause does.
- Closed struct constraints.
- Conditions on packs, until proposal 12.
- **`_` in parameter and `let` types** (`fn f(p: Box<_>)`): it would make a function generic with
  no type parameter.
- **A named writable set of fields,** `exactly` or `extends` in a trait field; meanwhile the
  struct constraint is repeated.
- A trait name as a value pattern, `x is Stringable` for `x is any(Stringable)`.

## Decisions (the human's)

2026-12-02 and 2026-12-03, in conversation and on three rounds of reviews.

1. **Two relations, two words, by what is written** (Rule 2): `extends` takes a trait or a struct
   type known where it is written (braces, a declared struct, an alias), "has at least"; `within`
   takes a type, inclusion. The wrong one is an error
   naming the other, so no reader guesses which a name stands for: `fn f<P, T extends P>` is an
   error, `T within P` valid. `is` stays the value test, the value-level `within`.
2. **A `within` bound is set inclusion,** admitting `Never` and unions (Rule 2).
3. **A `within` bound steers inference,** settling a parameter only beside another bound (the
   expected type counting); the spec's literal rule stands, so `tag("draft")` gives `Box<Status>`
   (Rule 3).
4. **One condition grammar at every site,** joined by `and`: type parameters, associated types,
   `infer`, entries, trait fields and type match patterns, top and nested; `where` keeps its own
   expression grammar; none on keys or packs (Rule 1).
5. **Entries are conditions on the field's type,** written after the field's `:`; reads and writes
   follow from `S["x"]`; an entry may name its own subject (Rule 4).
6. **Braces after `extends` are the open struct constraint; braces anywhere else are a type,**
   whose fields are type positions; the two differ in width and in admitting declared structs
   (Rule 2, Rule 4).
7. **`in` stays exactly one member** (Rule 5); a union in a trait's argument is one type.
8. **A case is a condition with the subject left out,** bare or keyword; the subject is never
   renamed, so `case _ extends C:` is gone; `infer` binds the part as it is, or among the
   subject's declared instantiations of a trait (Rule 6).
9. **`T extends C` and `T within any(C)` both stay** (Rule 2).
10. **No lower bounds; `gives`/`takes` stay** (Rule 9).
11. **Marks as sets is a separate proposal 23** after this one.
12. **`where` is the general condition clause, with its own grammar** (Rule 7): `==` for identity,
    no bare form; a condition on an own parameter moves inline.
13. **This proposal lands before proposal 12,** which is restated in its grammar; the tuple
    constraint's spelling is proposal 12's open question 2.
14. **Braces and `struct { … }` never differ in meaning;** the keyword decides, never the spelling
    (Rule 2, Rule 8).
15. **`exactly` is the identity condition,** replacing `:=` and a case's `== T`; it takes any type,
    struct types included, never condition braces, and stands alone (Rule 1, Rule 9).
16. **`ista fmt` spells the reading:** bare braces where they are a condition, `struct { … }` where
    they are a type, bare `struct` for any struct; a struct type refusing a wider struct hints the
    open form (Rule 8). It writes the bare form wherever it reads the same, deciding by the
    resolved names (Rule 2).
17. **Trait fields are entries** taking `within` and `in` (Rule 4).
18. **Trait arguments in conditions follow the trait's variance** (Rule 2).
19. **Union conditions narrow in a body** by the tests it already writes, a literal test on a field
    every member names included (Rule 2).
20. **A union never meets a struct constraint;** a union's members share a field through a trait
    with fields (Rule 2, Rule 4).
21. **The bare form is sugar read by what follows:** a trait `extends`, any type `within`, a
    declared struct and a type parameter included; the same at every site (Rule 2).
22. **`_` is an unnamed type the checker finds,** anywhere a condition's operand or a pattern has a
    type position (Rule 1).
23. **A `let` of an entry's opaque type is decided by its uses;** a type parameter never widens
    (Rule 3).
