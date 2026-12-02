---
description: proposal 22 of docs/proposals, type conditions — one condition grammar for type parameters, associated types, infer variables, case wildcards and `where`: `extends` (has at least: a trait, a struct's fields, a type), `within` (every value is a value of a type), `in` (exactly one member), `==` (exactly); struct-constraint entries as conditions on a field's type (`:` fits, `:=` exact); a type match case as `_ extends` its pattern; read before specifying or implementing a constraint, bound, member parameter, `where` or type match case
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-02
last_updated: 2026-12-02
tags: [proposal, language, types, generics, type-conditions]
---

# Proposal: type conditions

Istalang states conditions on types with two words that don't line up. `is` constrains by a trait or
a struct constraint (`T is Stringable`, `S is struct { … }`) and also tests a value (`x is Int`);
`in` stands for exactly one member (`S in Status`). No form says "any type fitting `U`", and each
place a condition can stand takes its own subset:

| Where | Takes in the spec |
| --- | --- |
| a type parameter | `is`, or `in` (never both) |
| an associated type | `is`, or `in` (never both) |
| an `infer` variable | `is` only |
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
    type Key extends Stringable & Encodable                       # an associated type's condition
    fn key(self: Self) -> Self.Key

fn sort<T extends Comparable>(xs: Array<T>) -> Array<T>           # meets a trait
fn pick<T extends Status>(a: T, b: T) -> T                         # fits a type: any subset of Status
fn describe<S in Status>() -> String: S                            # exactly one member, a value
fn total<S extends { price: Float }>(s: S) -> Float: s.price      # any struct with a price
fn reset<S extends { price := Float }>(s: &S): s.price = 0.0      # a field exactly Float
fn upcast<U, T within U>(t: T) -> U: t                            # every T value is a U value
fn show<K extends Keyed>(k: K) -> String where K.Key extends Comparable:
    `${k.key()}`

type IdOf<T> = match T:
    case _ == struct { id: Int }: "exactly that shape"             # exact
    case _ within struct { id: Int }: "that shape, or narrower"    # inside the exact shape
    case { id: infer K }: K                                        # any struct with an id
    case Box<infer V extends String>: V                            # a condition on a variable
    case Int | Float: T                                            # fits Int | Float
```

## Rules

### 1. One binder grammar

- **Binders.** A type parameter (of a function, struct, enum, trait, alias or extern struct), an
  associated type in a trait, an `infer` variable and `_` in a type `match` pattern take the same
  form: `Name [in U] [extends C | within U] [= D]`, each part optional, in that order. `where`
  (Rule 7) takes the same conditions with the subject written out, and more than one.
- **What a condition does where:**

  | Where | A condition is | `= D` |
  | --- | --- | --- |
  | a type parameter, an associated type, `where` | a requirement: an argument not meeting it is a compile error | on a type parameter, as in the spec |
  | `infer`, `_` in a case | a test: the case doesn't match | no |
  | a mapped-type key, a type field loop's key | not allowed (Left for later: key filters) | no |
  | a pack (`...A`) | not allowed, until proposal 12 replaces packs by tuple-constrained parameters | no |

- **Removed exceptions:** a member parameter or member bound takes `extends` beside its union, with
  a trait or a struct constraint (`<S in Status extends Encodable>`; a type there, or `within`,
  would only narrow the union, so it is an error suggesting the narrower union); `infer` takes every
  form; an associated type takes them all (`type Kind extends Mark`).
- **What a condition may name.** A type bound names only earlier parameters, never its own (as
  `in U` does, §8.1); a trait condition may name its own (`T extends Into<T>`), as in the spec.
- **A default meets its own conditions:** checked where it is declared when neither names another
  parameter (`<T extends Stringable = Socket>` is an error there), and otherwise where an
  instantiation fills it. The spec says nothing about this.
- **The implicit kind bound** (`DataKind<"simple">` where no `DataKind` is written, §8.2, §9.2)
  stays where the spec puts it: associated types and struct-constraint entries, never type
  parameters or `infer` variables.
- **`extends` and `within` are contextual words,** keywords only after a binder's name, `_`,
  `infer T` or a `where` subject, as `gives` and `takes` are before a binder; a variable may still be
  named `within` (std's `testing` and an example have one).

### 2. Two relations: `extends C` has at least `C`, `within U` stays inside `U`

Two words, each with one meaning wherever it stands, and spelling, position, aliases and
substitution never change which one is asked:

- **`T extends C`: `T` has at least what `C` has.** TypeScript's reading, and every peer's one form
  for interface and supertype bounds (Java and TypeScript `extends`, Kotlin and Swift `:`, Rust `:`).
- **`T within U`: every value of `T` is a value of `U`** (§4.1 "below"), Scala's `<:`. It pairs with
  `in`: `S in Status` is one member, `S within Status` any part.

| `C` (after aliases and substitution) | `T extends C` | `T within C` | Inside a generic body |
| --- | --- | --- | --- |
| a trait, `Comparable` | `T` meets it (§8.2), as `is` does in the spec | error: a trait is no set of values | the trait's requirements |
| braces, `{ x: Int }` | any struct with a field `x` fitting `Int` (Rule 4): `Point3` qualifies | inside the exact shape: `struct { x: 1 }`, never extra fields | `extends`: the fields, as Rule 4 says; `within`: a value of the shape |
| any other type, `Int?`, `Status`, `Box<{ x: Int }>`, `any(Stringable)` | the same as `within` | inclusion | a `T` value goes where a `C` is expected, as it is |
| `A & B`, `A \| B` | both, either, per member of `T` | both, either | `&`: both; a union holding a trait or braces: nothing beyond `T` |

- **A type bound** is `within U`, or `extends U` where `U` holds no trait or braces at its top, the
  two being one condition there. Most code writes only `extends`; `within` matters where shapes do.
- **`extends` looks through `C`'s top only:** its union members, its `&` parts and a shape's
  fields, each field's entry being an `extends` itself (Rule 4). A type argument is compared as a
  type, by inclusion and the argument's variance: `T extends Box<{ x: Int }>` asks for a `Box` of
  that exact shape. A `Box` of any struct with `x` takes a second parameter,
  `<E extends { x: Int }>(b: Box<E>)`.
- **A type parameter or an alias is read as what it stands for.** `fn f<P, T extends P>(t: T) -> P:
  t` is an error: `T` having at least what `P` has doesn't make `t` a `P`, so the hint suggests
  `T within P`, which is valid. `f<struct { x: Int }, Point3>` is then refused, and under `extends`
  the body never assumed it. `type P = { x: Int }` makes `T extends P` the open constraint and
  `T within P` the exact one.
- **`&` is "and", `|` is "or",** over conditions as over types: `T extends Int? & Stringable` needs
  no rule of its own, and `T extends Stringable | None` takes a type whose members each meet
  `Stringable` or are `None`. A body knows a union holding a trait or braces only as `T`; narrowing a
  generic value by it is left for later.
- **Below is set inclusion,** never a conversion that rebuilds a value (§4.1): a declared struct is
  not within a shape, nor `(T,)` within `T`.
- **A type bound admits `Never` and unions,** since both are subsets: `T extends Status` stands for
  `"draft"`, `"draft" | "sent"`, `Status` or `Never`. A type `match` on it distributes and stays
  unreduced in a generic body, as for an unconstrained parameter (§4.6). For exactly one member,
  write `in`.
- **Trait arguments follow the trait's variance,** as `any(C)` already does (§8.3): `T extends
  Source<Int?>` is met by a type meeting `Source<Int>` when `Source` only gives its argument. The
  spec's "`T is Source<Int?>` takes exactly that instantiation" goes.
- **`extends C` and `extends any(C)` both stay.** `any(C)` meets its own traits (§8.3), so both admit
  it. They differ in two ways: `any(C)` is a type bound, which steers inference (Rule 3), so
  `f(1, "a")` for `fn f<T extends any(Stringable)>(a: T, b: T)` boxes both into an
  `any(Stringable)` where `extends Stringable` reports that `Int` and `String` differ; and a static
  requirement is called only through `extends C`. A body using neither gets a hint suggesting
  `extends C`.
- **Braces** are written `{ … }` or `struct { … }`, never differing in meaning (Rule 8 for the
  spelling). `T extends {}` and `T extends struct {}` are errors suggesting `T extends struct`, any
  struct (`{}` is TypeScript's "any non-null value").

```ista
fn label<T extends Status>(s: T) -> String: s         # a T is a Status, a Status a String
fn first<T extends Int?>(xs: Array<T>) -> Int?: xs[0] # an Array<T> item is an Int?
fn keep<T within { x: Int }>(t: T) -> { x: Int }: t   # a T value is a value of the shape
```

### 3. A type bound is an upper bound for inference

In the spec a constraint is checked after inference and never steers it. A type bound now joins
inference as an upper bound (§8.1 rules 3 and 4), with one limit: a parameter's own bound settles it
(rule 4) only when the call gives the parameter some other bound. So a default stays reachable and a
call giving nothing still asks for type arguments. A trait or struct condition stays a check.

| Call | Gives |
| --- | --- |
| `first([1, 2])`, `fn first<T extends Int?>(xs: Array<T>)` | `T = Int` (rule 3) |
| `tag("draft")`, `fn tag<T extends Status>(s: T) -> Box<T>` | `Box<Status>`: the literal gives its base, `String`, which the bound refuses, so rule 4 settles on the bound, as §8.1's `h(1, …)` example does |
| `pick("draft", "sent")`, `fn pick<T extends Status>(a: T, b: T) -> T` | `T = Status` (rule 4) |
| `make()`, `fn make<T extends Int?>() -> Array<T>` | error asking for the type argument: no bound but its own |
| `make2()`, `fn make2<T extends Status = "draft">() -> Array<T>` | `Array<"draft">`, its default |

A call that should keep the literal takes one member: `fn tag<S in Status>(s: S) -> Box<S>` gives
`Box<"draft">`.

### 4. Struct constraints: an entry is a condition on its field's type

A struct constraint keeps its meaning and its limits: only a struct type meets one (a struct
declaration's or a shape, not a shared or extern struct's), a struct may have fields it doesn't
name (width is open), and it is never a type. Each entry is a condition whose subject is the field's
type, `S["x"]`, written with TypeScript's `:` for fitting and `:=` for exact:

| Entry | Is the condition | In the body, `s.x` |
| --- | --- | --- |
| `x: Int` | `S["x"] extends Int`: `Int`, `1`, `Int - 0` | a value of the opaque `S["x"]`, read as an `Int` |
| `x: Stringable` | `S["x"] extends Stringable` | a value of `S["x"]`, meeting the trait |
| `x: { … }` | `S["x"] extends { … }`, a nested struct constraint | a value of `S["x"]`, its fields as that says |
| `x := Int` | `S["x"] == Int` | an `Int` |
| `x in Status` | `S["x"] in Status` | a value of one member of `Status` |
| `[_] …` | the same, for each field no other entry names | the same |

- **Reads and writes follow from `S["x"]`,** as §5.2 already types `S[K]`; there is no separate
  "read-only" rule. A place takes a value of its own type: `s.x = 0` needs `x := Int`;
  `s.title = t.title` works for `s, t: S` under any entry, both being `S["title"]`; a nested place
  works as its own type says (`s.inner.n = 0` under `inner: { n := Int }`); a borrow `&s.x`, a
  compound assignment and a `&self` call take `S["x"]` as it is, so `s.items.push(none)` under
  `items: Array<Int?>` is refused (the field may be an `Array<Int>`) and allowed under
  `items := Array<Int?>`.
- **Why both forms.** With `struct Box<T> { v: T }`, a value `Box{v: "a"}` is in both `Box<"a">` and
  `Box<String>`, so no set of values tells them apart, and writing `"x"` through a field known only to
  fit `String` could break a `Box<"a">`. TypeScript's `{ v: string }` accepts both and allows the
  write, unsoundly. So `:` is the familiar fitting form, and `:=` the exact one that lets a value of
  the written type in. No peer language has both, so the spelling has no meaning to collide with.
- **`:=` takes a type,** never a trait or a struct constraint: `x := Stringable` is an error.
- **Implication** follows from the conditions: `x := Int` implies `x: U` for every `U` that `Int`
  fits, and no `:=` but itself; `x: 1` implies `x: Int`; `x := "draft"` implies `x in Status`, and
  `x in Status` implies `x: Status`. A meet's field (§4.2) is exact where a part's entry is
  exact, the parts agreeing, and otherwise bounded by the meet of the parts' bounds.
- **Trait fields are unchanged.** A trait's field requirement (§8.2), `price: Int`, keeps the spec's
  meaning: exactly that type, met by a stored field or a getter. A trait is a declaration with its
  own rules, not braces after `extends`.
- **Width stays open.** A closed struct constraint, met only by a struct with exactly the named
  fields, stays future work (§21), with its own word if ever needed, never `[_]: Never`, which would
  make "a field with no value" also mean "no field".

### 5. `in U`: exactly one member, unchanged

`S in U` keeps every rule of §8.1's member parameters: one member, never several; a literal member
is a value in the body; one instantiation per member; invariant; literal patterns over it can be
exhaustive. `extends U` can't replace it, since a type bound admits unions. A mapped-type key and a
type field loop's key are member parameters too, `[F in keyof(S)]` as `for K in keyof(S)` (§5.2
calls the first only "a type").

- **A union in a trait's argument is one type.** The spec's rule that `T is DataKind<"live" |
  "simple">` means "either" only where no requirement mentions the parameter (§8.1) goes:
  `DataKind` declares `K extends Mark`, so `DataKind<"live" | "simple">` is that one type, the kind
  being among it. `DataKind<K1>` implying `DataKind<K2>` when `K1` fits `K2` is then the trait's
  derived covariance in `K` (Rule 2; a parameter no requirement names is covariant, §8.1), not a
  rule of its own. A union given for an `in` parameter is always an error, `Tagged<"draft" | "sent">`
  included.

### 6. Type `match`: a case is `_ extends` its pattern

- **`case P:` is `case _ extends P:`,** for every `P`: a type, a trait, a struct constraint, a
  union. The subject (each member of a union subject, §4.6) fits `P`. `case Box<String>:` matches
  `Box<"a">` when `Box` gives its argument, `case Int?:` matches the `Int` and `None` members,
  `case Comparable:` a type meeting `Comparable`, and `case { id: infer K }:` any struct with an
  `id` field, as TypeScript's `T extends { id: infer K } ? K : never` and Scala 3's match types do.
  The spec's exception that "a type matched whole meets a case the type it refines meets" (`true`
  meets `case Bool:`) is now the rule, not an exception.
- **`infer` binds the part standing at its position, as it is:** `case Box<infer V>:` against
  `Box<"a">` gives `V = "a"`, and `case { id: infer K }:` gives `K` the field's own type. That is
  always a valid answer and the most precise one, so fitting leaves `infer` one answer. The spec's
  rules for `infer` beside a union's members (§4.6) stay.
- **`_` stands anywhere in a pattern,** a variable no case's type reads, so a condition can stand
  inside: `case Box<_ extends Number>:` is a `Box` of some type fitting `Number`, which differs from
  `case Box<Number>:` where `Box`'s argument is invariant. `infer V extends C` and `infer V in U`
  bind and test together.
- **`_ within U`** tests inclusion: `case _ within struct { id: Int }:` matches that shape and
  narrower ones (`struct { id: 1 }`), never a struct with more fields.
- **`_ == T`** tests that the part is exactly `T` (the checker's type identity, Rule 9), at the top
  (`case _ == struct { id: Int }:`) or inside (`case Box<_ == struct { id: Int }>:`). A union
  subject distributes before any case is tried, so `case _ == U` with `U` a union never matches: an
  error suggesting `match (T,)`, which matches the union whole.
- **Braces in a pattern** follow Rule 2 with no rule of their own: `case { x: Int }:` is
  `_ extends { x: Int }`, the open constraint; `case Array<{ x: Int }>:` compares `Array`'s argument
  as a type, the exact shape. The open constraint inside is written with `_`:
  `case Array<_ extends { x: Int }>:`.
- **What the case's type knows.** The subject, written as the alias's type parameter, meets the
  case's condition inside the case's type, as §4.6 says for `case struct …:` today: after
  `case Stringable:`, `Show<T>` takes `T` as `Stringable`; after `case Int?:`, `T` is below `Int?`.
- **Reduction in a generic body** keeps §4.6's rule: a use reduces when its first case that could
  match matches whatever its type parameters become.
- **`ista fmt` writes the short form:** `case _ extends P:` becomes `case P:`.
- With exit-outcomes' §4.6 rule that a member no case matches gives `Never`,
  `type Strings<T> = match T: case String: T` filters a union, TypeScript's `Extract`.

**The grid.** Equality, inclusion and "at least", for values and for types:

| | equal | inside | has at least |
| --- | --- | --- | --- |
| values | `x == 1` | `x is Int`, `x is struct { id: Int }` | `x is any(Stringable)` |
| types | `T == U` | `T within U` | `T extends C` |

A test on a value is inclusion asked of the type holding only that value: `x is String` holds for
`x: "a"` as `"a" within String` does, and `x is struct { id: Int }` refuses a `Point3`. So `is` is
the value-level `within`; the type-level exact relation is `==`, as for values.

### 7. `where`: conditions on a written subject

Proposal 12 (variadic tuples, approved, not built) adds a `where` clause after a declaration's
header for one relation, `keyof(A) == keyof(B)`. It becomes the general home of a condition whose
subject is not the binder being declared, in the form Rust, Swift, Kotlin and C# give it:

```ista
fn show<K extends Keyed>(k: K) -> String where K.Key extends Comparable:
fn same<A extends Keyed, B extends Keyed>(a: A, b: B) -> Bool where A.Key == B.Key:
```

- **Placement** is proposal 12's: before the body's `:` or an alias's `=`, or ending a declaration
  with neither; its scope is the whole declaration. Conditions are joined by `and`.
- **Forms:** `X extends C`, `X within U`, `X in U`, and `X == Y`, the type identity of Rule 9.
- **A binder's conditions are the inline form** of the same clause: `<T extends Stringable>` is
  `where T extends Stringable`. `ista fmt` moves a `where` condition inline where Rule 1 can express
  it: an `extends`, `within` or `in` on one of the declaration's own type parameters, naming only earlier
  ones. `==` between two of them has no inline form and is an error suggesting one parameter
  instead of two.
- **Subjects:** the declaration's type parameters and their associated types (`K.Key`, which the
  body then knows as it knows an associated type's bound in its trait, §8.2). Proposal 12 adds
  `keyof(X)` with its facts (`Y[I]` defined for `I in keyof(X)`), and its "one home for each kind of
  requirement" bullet is replaced by this rule. A computed subject such as `X[K] | Y[K]` would need
  fitting under assumptions, left for later.
- **Checked** wherever the parameters get arguments, as a binder's conditions are.

### 8. Spelling: `struct` marks a shape read exactly

The keyword decides the relation (Rule 2), so the spelling only helps the reader. `struct` already
names struct types (a declaration `struct Name { … }`, a literal `struct{…}`), so `ista fmt` writes
it where braces are read as the closed, exact shape, and TypeScript's bare `{ … }` where they are
read open. Both spellings are accepted everywhere and mean the same.

| Braces written | `ista fmt` writes |
| --- | --- |
| right after `extends`, as a case's whole pattern, or after an entry's `:`: read open | `{ … }` |
| anywhere else (`within`, `==`, `:=`, a type argument, an alias, a parameter's type): read exact | `struct { … }` |
| any struct | `struct` |
| a shape literal | `struct{…}` (bare braces in an expression are a block) |

- **An alias is spelled as a type,** `type P = struct { x: Int }`, though `T extends P` reads it
  open: the keyword at the use says which.
- **The cost** is the keyword on shape types: aliases, parameters and mapped types
  (`struct { [F in keyof(S)]: … }`), about as many sites as constraints in the corpus. The formatter
  writes it.
- **A hint where the habit fails.** A struct with fields beyond a shape parameter's, passed to it,
  is refused as in the spec (§5.2), and the error suggests the open form:
  `fn norm<P extends { x: Int, y: Int }>(p: P)`.

### 9. Unchanged, and one definition of "exactly"

- **Value tests** keep `is`: `x is Int`, `x is any(Stringable)`, `case Box{v}` (§11.3). It is the
  value-level `extends` (Rule 6's grid), spelled as every peer spells it (Kotlin, Swift, Dart `is`;
  TypeScript `x is T`; Java `instanceof`), none using `extends` on values. It also takes a pattern,
  destructuring and binding (`x is Point{x, y}`, `x is 0`, `x is none`), which `extends` never
  does: its type-level counterpart is a type `match` case.
- **"Exactly" is the checker's type identity,** after aliases, one definition for `==` in a case and
  in `where` and for `:=` in an entry. It is not "each within the other": two spellings of one set
  that a conversion rebuilds (§4.2) are not identical, and a `:=` write depends on that.
- **`gives` and `takes`** stay: TypeScript's and Kotlin's `out`/`in` would collide with `in`.
- **No lower bounds** (`super`, `>:`): no use case, and Kotlin, Swift, Rust and TypeScript have none
  on declarations.

## What changes in behaviour

| Code | In the spec | Proposed |
| --- | --- | --- |
| `fn f<T is Stringable>` | a constraint | written `fn f<T extends Stringable>`; `is` here is an error suggesting it |
| `fn f<T extends Int?>(x: T)`, `f(1)` | not expressible | `T = Int` |
| `fn make<T extends Int?>() -> Array<T>`, `make()` | not expressible | error asking for the type argument |
| `S is struct { x: Int }` given `struct P { x: 1 }` | refused: the entry is exact | `S extends { x: Int }` accepts it |
| `s.x = 0` for `S is struct { x: Int }`, `s: &S` | accepted | written `x := Int`; under `x: Int` an error: `S["x"]` may be narrower |
| `s.title = t.title`, `s, t: S` | accepted | accepted under any entry |
| `S is struct { title is Stringable }` | the entry meets a trait | written `title: Stringable` |
| `T extends Source<Int?>` given a type meeting `Source<Int>`, `Source` covariant | refused (`is`) | accepted |
| `T extends { x: Int }` | not expressible | the struct constraint |
| `T extends { x: Int } \| None` | not expressible | each member a struct with `x`, or `None`; the body knows only `T` |
| `fn f<P, T extends P>(t: T) -> P: t` | not expressible | error: `t` is no `P`; hint `T within P` |
| `T within { x: Int }` given `Point3` / `struct { x: 1 }` | not expressible | refused / accepted |
| `fn norm(p: { x: Int, y: Int })` | the shape | the shape; `ista fmt` writes `p: struct { x: Int, y: Int }` |
| `norm(Point3{x: 1, y: 2, z: 3})` | error 5001 | error 5001, hinting `<P extends { x: Int, y: Int }>(p: P)` |
| `case Box<String>:` on `Box<"a">` | no match: exact form | matches, `Box` being covariant |
| `case Int?:` on a subject `Int \| String \| None` | never matches | the `Int` and `None` members |
| `case { id: infer K }:` on `struct U { id: Int, name: String }` | no match: not that exact shape | matches, `K = Int` |
| `case { id: Int }:` meant as exactly that shape | the one test using it | written `case _ == struct { id: Int }:` |
| `case _ within struct { id: Int }:` | parse error | that shape and narrower ones |
| `case Comparable:` | parse error | matches a type meeting `Comparable` |
| `case Box<infer V in Status>:` | parse error | binds a member |
| `fn show<K extends Keyed>(k: K) where K.Key extends Comparable` | not expressible | the body knows `K.Key` meets `Comparable` |
| `<S in Status is Encodable>` | error: no constraint beside a union | `<S in Status extends Encodable>` valid |
| `<T extends Stringable = Socket>` | (`is`) no check at the declaration | error at the default |
| `T is DataKind<"live" \| "simple">` | "either", by a special rule | the same, as one type fitting `Mark` |

## What changes in power

- **New:** a type upper bound (`within`, or `extends` a type) and `where` conditions on associated types; trait and member
  conditions on `infer` and on member parameters; whole-subject trait and fitting tests in a type
  `match`, and exact tests anywhere in a pattern; struct-constraint entries accepting narrower field
  types; trait arguments in conditions related by variance.
- **Removed:** exact form matching in a case, `case Box<String>:` refusing `Box<"a">`, which no code
  uses; `case Box<_ == String>:` says it now. Every `is` constraint becomes an `extends` one, and
  every exact entry a `:=` one.
- **Enabled next:** marks as sets of kinds over `extends` (proposal 23, below).

## Spec changes

- **§0.** The cheat sheet's constraints, struct constraints and type `match` rows.
- **§2.2.** `extends` and `within` join the contextual words (Rule 1), and `where` with proposal 12.
- **§4.2.** Precedence: `is` leaves the type operators; `extends`, `within`, `in` and `==` are condition
  syntax (§8.1), not type operators. `any(X & Y)` keeps "traits". A meet's field is written where a
  part's entry is exact (`:=`), in place of "unless a struct constraint names the field".
- **§4.6.** Rule 6 in place of exact form matching and the "refines" exception: `case P:` as
  `_ extends P`, `infer` binding the part as it is, `_` anywhere, `_ within U`, `_ == T`, conditions on `infer`,
  what the case's type knows; `case struct …:` restated as an instance.
- **§5.2.** A mapped-type key is a member parameter (Rule 5); `S[K]` under fitting entries stays
  opaque, known to fit its entry (Key types); a shape type is written `struct { … }` and "a
  formatter can pick one style" becomes Rule 8; a shape parameter refusing a wider struct hints the
  open form.
- **§8.1.** Constraints, `within`, struct constraints, member parameters and defaults as Rules 1–5; the
  settling limit of Rule 3; the trait-argument "any of" exception removed; `where` as Rule 7.
- **§8.2.** `is` → `extends` in associated-type bounds and examples, the three binder forms there;
  the sentence contrasting trait fields with struct constraints ("which generic code may also
  write") restated for `:=`.
- **§8.3.** Trait arguments in a condition relate by variance (Rule 2).
- **§8.4.** `DataKind<K extends Mark>`, its implication as derived covariance.
- **§9.2.** Struct-constraint entries' kinds restated for `:` and `:=`.
- **§19.** Every std declaration's `is` → `extends`.
- **§21.** Closed struct constraints, pack conditions and key filters stay future work; add a trait
  name as a value pattern.

## Implementation notes

The plan (`docs/work/type-conditions/plan.md`, after approval) owns the phases; what the proposal
fixes:

- **One binder node.** `TypeParameter` carries `memberOf`, `constraints` and `defaultType`;
  `RequiredAssociatedType` repeats two of them, and four parsers build `TypeParameter` by hand with
  different subsets. One parse function reads Rule 1's form for every binder, `_` included, and
  `where` reads the same conditions after a subject.
- **One conditions record and one check.** `ConstraintSet`, `AssociatedBounds`, `ParameterBounds`,
  the requirement's ad hoc record and `InferVariable`'s constraints become one record (member union,
  type bound, traits, struct constraints), resolved once by one resolver, and judged by one
  satisfaction check in place of `boundWitnesses`, `boundShortfall`, `admitting` and
  `variableMeets`, which check different subsets in different orders. Struct-constraint entries are
  conditions in the same record, with `S["x"]` as subject. An `extends` whose operand is a type
  parameter or an alias is split by Rule 2's table once resolved or substituted, so the record holds
  the relation, never a pre-sorted kind.
- **Inference:** the type bound is added where upper bounds are collected; rule 4 skips a
  parameter's own bound when the call gave it no other bound.
- **Type match:** a case becomes one condition test; `type-matches.ts` is over the 400-line limit
  already.
- **Migration** is mechanical and in the same change: `is` constraints (about 213 in `.ista`, 323
  test strings), `is struct` (about 63 and 298), entries `name is C` → `name: C`. An entry written
  `name: T`, exact in the spec, becomes `name := T` where code writes the field or uses it where
  its type must be exact (a `&`, a map key, a handle, equality with a concrete type, `S[K]` read as
  that type), or a test asserts exactness; the rest keep `:` with the looser meaning.
- **Order:** after `exit-outcomes` merges, whose §4.6 change Rule 6 builds on, and before proposal
  12, which is then restated in this grammar (its open question 2) before its plan resumes.

## Left for later

- **Marks as sets of kinds** (proposal 23): `simple` as `Never`, `M extends Persistence`, `Fn`'s mark
  covariant instead of "ordered", removing the private mark order and its rules
  (`git show exit-outcomes:docs/work/exit-outcomes/research-raw/report-marks.md`).
- **Key filters:** a condition on a mapped or loop key skipping the keys it refuses, as TypeScript's
  `as` clause does.
- Closed struct constraints.
- Conditions on packs, until proposal 12.
- A trait name as a value pattern, `x is Stringable` for `x is any(Stringable)`.
- Open conditions in a bound's type arguments, `T extends Box<_ extends { x: Int }>` (Java's
  wildcards); a second parameter says it meanwhile.
- Narrowing a generic value by a union condition (`T extends { x: Int } | None`).

## Decisions (the human's)

2026-12-02, in conversation and on the reviews.

1. **Two relations, two words** (Rule 2): `extends C` is "has at least" (TypeScript's reading: a
   trait, a struct's fields, a type), `within U` is inclusion. The word alone decides; spelling,
   position, aliases and substitution never do, so `fn f<P, T extends P>(t: T) -> P: t` is an error
   and needs `within`. `is` stays the value test.
2. **A type bound is set inclusion,** admitting `Never` and unions (Rule 2).
3. **A type bound steers inference** as an upper bound, settling a parameter only beside another
   bound; the spec's literal rule stands, so `tag("draft")` gives `Box<Status>` (Rule 3).
4. **One binder grammar,** with a table of what a condition does where; none on keys or packs
   (Rule 1).
5. **Struct-constraint entries are conditions on the field's type:** `:` fits, `:=` is exact, reads
   and writes following from `S["x"]` (Rule 4).
6. **Braces after `extends` are the struct constraint, after `within` the exact shape** (Rule 2),
   through aliases and type parameters alike; unions of conditions are allowed.
7. **`in` stays exactly one member** (Rule 5); a union in a trait's argument is one type.
8. **A case is `_ extends` its pattern,** `infer` binding the part as it is; `_` anywhere;
   conditions on `infer`; `_ == T` the exact test; `ista fmt` writing the short form (Rule 6).
9. **`extends any(C)` and `extends C` both stay** (Rule 2).
10. **No lower bounds; `gives`/`takes` stay** (Rule 9).
11. **Marks as sets is a separate proposal 23** after this one.
12. **`where` is the general condition clause** (Rule 7): binder conditions are its inline form,
    `ista fmt` moving them inline where they fit.
13. **This proposal lands before proposal 12,** which is restated in its grammar; the tuple
    constraint's spelling is proposal 12's open question 2.
14. **Braces and `struct { … }` never differ in meaning;** the keyword decides (Rule 2, Rule 6).
15. **Values keep `is`,** the value-level `within`; `==` is the exact relation for values and
    types alike (Rule 6, Rule 9).
16. **`ista fmt` spells the reading:** bare braces where read open, `struct { … }` where read exact,
    bare `struct` for any struct; a shape parameter refusing a wider struct hints the open form
    (Rule 8).
17. **Trait fields keep the spec's meaning** (Rule 4).
18. **Trait arguments in conditions follow the trait's variance** (Rule 2).
