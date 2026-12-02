---
description: proposal 22 of docs/proposals, type conditions — one condition grammar for every place a type variable is bound (type parameters, associated types, infer, mapped and loop keys, type match cases): `extends` (fits a type, meets a trait or a struct constraint), `in` (exactly one member), struct-constraint entries `:` (fits, read-only) and `:=` (exact, writable), conditions as type-match patterns, a shape where a condition stands read as the struct constraint, and `where` as the general condition clause; read before specifying or implementing a constraint, bound, member parameter or type match case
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

| Where | Takes today |
| --- | --- |
| a type parameter | `is`, or `in` (never both) |
| an associated type | `is`, or `in` (never both) |
| an `infer` variable | `is` only |
| a mapped or loop key | `in` only |
| a type `match` case | a form, `struct {…}` (with no `is`), `_` |
| a pack | nothing |

The compiler mirrors this: a type parameter's syntax is built by hand in four places, a type's bounds
have four records, and four checkers each judge a different part of a bound
(`docs/work/type-conditions/research-raw/report-code.md`). This proposal gives every place one
grammar and one meaning per word. The evidence is in `docs/work/type-conditions/research-raw/`
(spec inventory `report-spec.md`, compiler and corpus `report-code.md`). Section numbers refer to
the spec (`docs/spec/`).

```ista
fn sort<T extends Comparable>(xs: Array<T>) -> Array<T>           # meets a trait
fn pick<T extends Status>(a: T, b: T) -> T                         # fits a type: any subset of Status
fn describe<S in Status>() -> String: S                            # exactly one member, a value
fn total<S extends { price: Number }>(s: S) -> Number:            # fits, read-only
    s.price
fn reset<S extends { price := Int }>(s: &S):                      # exact, writable
    s.price = 0

trait Keyed:
    type Key extends Stringable & Encodable

type IdOf<T> = match T:
    case { id: infer K }: K                                        # a condition as a pattern
    case _ extends Number: T                                       # fits Number
    case Box<infer V extends String>: V                            # a condition on a variable
```

## Rules

### 1. One binder grammar

- **Every place a type variable is bound** takes the same conditions: a type parameter (of a
  function, struct, enum, trait, alias or extern struct), an associated type in a trait, an `infer`
  variable, a mapped-type key, a type field loop's key, and `_` in a type `match` pattern.
- **Form:** `Name [in U] [extends C] [= D]`, each part optional, in that order. `extends` and `in`
  are the loosest operators in a type (§4.2), as `is` is today.
- **One exception stays, until proposal 12:** a pack (`...A`) takes no condition and no default. On
  a pack a condition would mean "each element", a different quantifier. Proposal 12 replaces packs
  by type parameters constrained to tuples (`A extends tuple { [_]: Stringable }`, in this
  proposal's grammar), which takes the exception away.
- **Removed exceptions:** a member parameter or member bound now takes `extends` beside its union
  (`K in keyof(S) extends Stringable`); `infer` takes `in` and `extends`; associated types take all
  three forms (`type Kind extends Mark`).
- **A default meets its own conditions,** checked where it is declared: `<T extends Stringable = Int>`
  is valid, `<T extends Stringable = Socket>` an error there. The spec says nothing about this today.
- **`extends` is a contextual word,** a keyword only after a binder's name, `_` or `infer T`, as
  `gives` and `takes` are before one; a variable may still be named `extends`.

### 2. `extends C`: at least `C`

One word for every "at least" condition, as every peer language has one form for interface and
supertype bounds (Java and TypeScript `extends`, Kotlin and Swift `:`, Scala `<:`, Rust `:`). What
`C` names decides what it asks:

| `C` | `T extends C` means | Inside a generic body |
| --- | --- | --- |
| a type, `Int?`, `Status`, `any(Stringable)` | every value of `T` is a value of `C` (§4.1 "below") | a `T` value goes where a `C` is expected, as it is |
| a trait, `Comparable` | `T` meets the trait (§8.2), as `is` does today | the trait's requirements, as today |
| a struct constraint, `{ … }` | as Rule 4 says | its fields, as Rule 4 says |
| `A & B` | both conditions | both |

- **`&` is "and".** For two types it is exactly the meet: every value of `T` is in `A` and in `B`
  exactly when it is in `A & B`. So mixed conditions need no rule of their own:
  `T extends Int? & Stringable`.
- **Below is set inclusion,** never a conversion that rebuilds a value (§4.1): a declared struct
  doesn't fit under a shape, nor `(T,)` under `T`.
- **A type bound admits `Never` and unions,** since both are subsets: `T extends Status` stands for
  `"draft"`, `"draft" | "sent"`, `Status` or `Never`. A type `match` on it distributes and stays
  unreduced in a generic body, as for an unconstrained parameter (§4.6). For exactly one member,
  write `in`.
- **`extends any(C)` and `extends C` differ,** and both stay: `any(C)` is a type, so the first also
  admits `any(C)` itself, a box of mixed types on which no static requirement is called; the second
  is the trait condition.
- **Braces where a condition stands are the struct constraint** with the same entries, written
  either way: `T extends { x: Int }` and `T extends struct { x: Int }` are one condition, open as a
  TypeScript reader expects. This holds
  through aliases, since an alias is the type it names: with `type P = { x: Int }`, `T extends P` is
  the same condition. Read as a type, the bound would admit only that closed shape and narrower ones
  (no declared struct fits under a shape, §5.2), all of which the struct constraint admits too, so
  nothing useful is lost. `:=` and `[_]` entries are valid inside the braces only there.
  - `ista fmt` writes it as bare braces, `{ … }`, and the shape type as `struct { … }` (Rule 8), so
    the keyword shows the reader the exact, closed form.
  - A union holding a shape where a condition stands, `T extends { x: Int } | None`, is an error: a
    struct constraint is no type, so it can't be a member, and reading the braces as a shape there
    would give them two meanings in one position.
  - A shape nested deeper, `T extends Array<struct { x: Int }>`, is a type as everywhere.

```ista
fn label<T extends Status>(s: T) -> String: s         # a T is a Status, a Status a String
fn first<T extends Int?>(xs: Array<T>) -> Int?: xs[0] # an Array<T> item is an Int?
```

### 3. A type bound is an upper bound for inference

Today a constraint is checked after inference and never steers it. A type bound now joins inference
as any upper bound does (§8.1 rules 3 and 4); a trait or struct condition stays a check.

| Call | Today's rule would give | Now |
| --- | --- | --- |
| `tag("draft")`, `fn tag<T extends Status>(s: T) -> Box<T>` | `String`, then the bound fails | `T = "draft"`: the base is refused by the bound, so the literal stays (rule 3) |
| `pick("draft", "sent")`, `fn pick<T extends Status>(a: T, b: T) -> T` | `String`, then the bound fails | `T = Status`: no join of the two literals fits, so the bound settles it (rule 4) |
| `first([1, 2])`, `fn first<T extends Int?>(xs: Array<T>)` | `Int` | `Int`, unchanged |

### 4. Struct constraints: `:` fits, `:=` is exact

A struct constraint keeps its meaning and its limits: only a struct type meets one (a struct
declaration's or a shape, not a shared or extern struct's), a struct may have fields it doesn't
name (width is open), it is never a type, and it stands after `extends` (or as a pattern, Rule 6).
Its entries change. A struct constraint stands only after `extends` (or as a pattern, which means
`_ extends` it), and `extends` reads "at least", so each entry inherits that reading: `x: Int`, as in
TypeScript, is a field fitting `Int`. `:=` reverses the reading for one field, to exactly that type.

| Entry | The field's type must | Generic code may |
| --- | --- | --- |
| `x: Int` | fit `Int`: `Int`, `1`, `Int - 0` | read `s.x` as an `Int` |
| `x: Stringable` | meet the trait | read it, call the trait's functions |
| `x: { … }` | meet the nested struct constraint | read it, and its fields as that says |
| `x := Int` | be exactly `Int`, after aliases | read and write `s.x` |
| `x := V` (`V` a type parameter) | be exactly `V` | read and write it with `V` values |
| `x in Status` | be exactly one member of `Status` | read it; write it with values of that member |
| `[_] …` | the same, for each field no other entry names | the same |

- **Why two forms.** Generic code writes through struct constraints (ten functions in the corpus
  take `&S` and assign fields). A write is sound only into a field of exactly the written type: with
  `struct Box<T> { v: T }`, a value `Box{v: "a"}` is in both `Box<"a">` and `Box<String>`, so no set
  of values can tell the two apart, and writing `"x"` into a `Box<"a">` through a fitting entry would
  break it. TypeScript's `{ v: string }` accepts both and allows the write, unsoundly. So `:` is the
  familiar read-only fitting form, and `:=` the exact one that also writes. No peer language has
  both, so the new spelling has no meaning to collide with.
- **`:=` takes a type,** never a trait or a struct constraint: `x := Stringable` is an error.
- **Implication** between entries follows fitting: `x := Int` implies `x: Int` and every `x: U` with
  `Int` fitting `U`; `x: 1` implies `x: Int`; `x := Int` implies no other `:=`. A meet's field (§4.2)
  meets `x: C` when its parts' field types meet to a type fitting `C`, and `x := T` when they meet to
  exactly `T`.
- **Width stays open.** A closed struct constraint, met only by a struct with exactly the named
  fields, stays future work (§21), with its own word if ever needed, never `[_]: Never`, which would
  make "a field with no value" also mean "no field".

### 5. `in U`: exactly one member, unchanged

`S in U` keeps every rule of §8.1's member parameters: one member, never several; a literal member
is a value in the body; one instantiation per member; invariant; literal patterns over it can be
exhaustive. `extends U` can't replace it, since a type bound admits unions. A mapped-type key and a
type field loop's key are member parameters too, `[F in keyof(S)]` as `for K in keyof(S)` (§5.2
calls the first only "a type" today).

- **A union in a trait's argument is one type.** `T is DataKind<"live" | "simple">` meaning "either"
  only where no requirement mentions the parameter (§8.1) goes: `DataKind` declares
  `K extends Mark`, so `DataKind<"live" | "simple">` is that one type, the kind being among it, and
  `DataKind<K1>` implies `DataKind<K2>` when `K1` fits `K2`. A union given for an `in` parameter is
  always an error, `Tagged<"draft" | "sent">` included.

### 6. Type `match`: patterns take apart, conditions test

- **`case P:`** keeps its meaning: `P`'s form, its parts matched exactly, `infer` binding them
  (§4.6). Under subtyping `infer` would have several answers, so destructuring stays exact.
- **`case _ extends C:`** tests the subject (each member of a union subject): fits a type, meets a
  trait or a struct constraint. It differs from `case P:` where a part is narrower: `Box<"a">` meets
  `case _ extends Box<String>:` but not `case Box<String>:`.
- **`_` stands anywhere in a pattern** as a variable no case's type reads, so a condition can stand
  inside: `case Box<_ extends Number>:`. `infer V extends C` and `infer V in U` bind and test
  together.
- **A condition written where a type pattern stands means `_ extends` it,** at the top of the case
  or inside it. A trait and a struct constraint are never types, so this reads one way:
  `case { id: infer K }:` is `case _ extends { id: infer K }:`, `case Comparable:` is
  `case _ extends Comparable:`, and `case Box<{ id: infer K }>:` is
  `case Box<_ extends { id: infer K }>:`. Any other type written there keeps meaning its form.
- **Braces and `struct` mean the same everywhere.** Today `case { id: Int }:` matches only that
  exact anonymous shape while `case struct { id: Int }:` is the struct constraint, the keyword alone
  telling them apart. Now both are the struct constraint in a pattern, as after `extends` (Rule 2),
  so `case { id: infer K }: K` reads as TypeScript's `T extends { id: infer K } ? K : never`. As a
  type, both are the shape (§5.2): after `==`, as a type argument of a bound
  (`T extends Array<struct { x: Int }>`), and in every type position.
- **`case _ == T:`** matches a subject that is exactly `T`, the exact counterpart of `extends` as in
  `where` (Rule 7). Its operand is a type, so `case _ == struct { id: Int }:` is the one way to match
  exactly that anonymous shape.
- **The grid.** Equality and fitting, for values and for types:

  | | equal | fits |
  | --- | --- | --- |
  | values | `x == 1` | `x is Int` |
  | types | `T == U` | `T extends U` |

  A test on a value is `extends` asked of the type holding only that value: `x is String` holds for
  `x: "a"` as `"a" extends String` does. So `is` is the value-level `extends`, never the exact
  relation, and the type-level exact relation is `==`, as for values.
- **`ista fmt` writes the short form:** `_ extends C` with `C` a trait or a struct constraint is
  written `C`: `case _ extends struct { id: infer K }:` becomes `case { id: infer K }:` (Rule 8).
- With exit-outcomes' §4.6 rule that a member no case matches gives `Never`,
  `type Strings<T> = match T: case _ extends String: T` filters a union, TypeScript's `Extract`.

### 7. `where`: conditions on a written subject

Proposal 12 (variadic tuples, approved, not built) adds a `where` clause after a declaration's
header for one relation, `keyof(A) == keyof(B)`. It becomes the general home of a condition whose
subject is not a fresh binder, in the form Rust, Swift, Kotlin and C# give it:

```ista
fn index<C extends Container>(c: C) -> String where C.Key extends Stringable:
fn pairs<A extends tuple, B extends tuple>(...a: A, ...b: B) -> ( [I in keyof(A)]: (A[I], B[I]) )
    where keyof(A) == keyof(B):
```

- **Placement** is proposal 12's: before the body's `:` or an alias's `=`, or ending a declaration
  with neither; its scope is the whole declaration. Conditions are joined by `and`.
- **Forms:** `X extends C`, `X in U`, and `X == Y`, which is `X extends Y and Y extends X`.
- **A binder's conditions are the inline form** of the same clause: `<T extends Stringable>` is
  `where T extends Stringable`. `ista fmt` moves a condition on one of the declaration's own type
  parameters inline, so inline stays canonical and `where` holds only what can't stand there.
- **Subjects, for now:** the declaration's type parameters, their associated types (`T.Key`, a
  bound the body then knows, as an associated type's bound in its trait is known, §8.2), and
  `keyof(X)` as proposal 12 defines it. Each is a fact the body can use. A computed subject such as
  `X[K] | Y[K]` would need fitting under assumptions, which proposal 12 already leaves for later.
- **Checked** wherever the parameters get arguments, as a binder's conditions are.

### 8. Spelling: the keyword marks the exact form

Braces and `struct { … }` mean the same in every position (Rule 6); `ista fmt` picks the spelling
by meaning, so a reader sees which one it is. `struct` already names struct types (a declaration
`struct Name { … }`, a literal `struct{…}`), and an anonymous struct type is their closed, exact
relative, so it keeps the keyword; the open condition reads as TypeScript's `{ … }` does.

| Meaning | `ista fmt` writes | Accepted and rewritten |
| --- | --- | --- |
| struct constraint (open): after `extends`, as a case pattern, as an entry `x: …` | `{ … }` | `struct { … }` |
| any struct | `struct` | — (`{}` would read as TypeScript's "any non-null value") |
| shape type (exact): every type position, after `==`, nested in a bound | `struct { … }` | `{ … }` |
| shape literal | `struct{…}` | — (bare braces in an expression are a block) |

```ista
fn total<S extends { price: Number }>(s: S) -> Number: s.price     # open
fn norm(p: struct { x: Int, y: Int }) -> Float                     # exact
type Point = struct { x: Int, y: Int }
type IdOf<T> = match T:
    case { id: infer K }: K                                        # open
    case _ == struct { id: Int }: "exact shape"                    # exact
```

- **The cost** is the keyword on shape types: aliases, parameters and mapped types
  (`struct { [F in keyof(S)]: … }`), about as many sites as constraints in the corpus. The formatter
  writes it.
- **A hint where the habit fails.** A struct with fields beyond a shape parameter's, passed to it,
  is refused as today (§5.2), and the error suggests the open form:
  `fn norm<P extends { x: Int, y: Int }>(p: P)`.

### 9. Unchanged

- **Value tests** keep `is`: `x is Int`, `x is any(Stringable)`, `case Box{v}` (§11.3). It is the
  value-level `extends` (Rule 6's grid), spelled as every peer spells it (Kotlin, Swift, Dart `is`;
  TypeScript `x is T`; Java `instanceof`), none using `extends` on values. It also takes a pattern,
  destructuring and binding (`x is Point{x, y}`, `x is 0`, `x is none`), which `extends` never
  does: its type-level counterpart is a type `match` case.
- **`gives` and `takes`** stay: TypeScript's and Kotlin's `out`/`in` would collide with `in`.
- **No lower bounds** (`super`, `>:`): no use case, and Kotlin, Swift, Rust and TypeScript have none
  on declarations.

## What changes in behaviour

| Code | Today | Proposed |
| --- | --- | --- |
| `fn f<T is Stringable>` | constraint | written `fn f<T extends Stringable>`; `is` here is an error suggesting it |
| `fn f<T extends Int?>(x: T)`, `f(1)` | not expressible | `T = Int` |
| `tag("draft")`, `fn tag<T extends Status>(s: T) -> Box<T>` | not expressible | `Box<"draft">` |
| `S is struct { x: Int }` given `struct P { x: 1 }` | refused: the entry is exact | `S extends { x: Int }` accepts it, read-only |
| `s.x = 0` for `S is struct { x: Int }`, `s: &S` | accepted | written `x := Int`; with `x: Int` an error: a fitting field is read-only |
| `S is struct { title is Stringable }` | entry meets a trait | written `title: Stringable` |
| `T extends { x: Int }` | — | the struct constraint, open |
| `fn norm(p: { x: Int, y: Int })` | the shape | the shape, unchanged; `ista fmt` writes `p: struct { x: Int, y: Int }` |
| `norm(Point3{x: 1, y: 2, z: 3})` | error 5001 | error 5001, hinting `<P extends { x: Int, y: Int }>(p: P)` |
| `T extends { x: Int } \| None` | — | error: a struct constraint is no union member |
| `case { id: infer K }:` on `struct U { id: Int, name: String }` | no match: not that exact shape | matches, `K = Int` |
| `case { id: Int }:` meant as exactly that shape | the one test using it | written `case _ == struct { id: Int }:` |
| `fn f<C extends Container>(c: C) where C.Key extends Stringable` | not expressible | the body knows `C.Key` meets `Stringable` |
| `<S in Status is Stringable>` | error: no constraint beside a union | `<S in Status extends Stringable>` valid |
| `case Box<infer V in Status>:` | parse error | binds a member |
| `case _ extends Number:` on `Int \| String` | — | `Int`'s case only |
| `case Comparable:` | parse error | matches a type meeting `Comparable` |
| `<T extends Stringable = Socket>` | (`is`) no check at the declaration | error at the default |
| `T is DataKind<"live" \| "simple">` | "either", by a special rule | the same, as one type fitting `Mark` |

## What changes in power

- **New:** a type upper bound, in every binder; trait and member conditions on `infer` and on member
  parameters; whole-subject trait and fitting tests in a type `match`; read-only struct-constraint
  entries accepting narrower field types.
- **Removed:** nothing expressible today becomes inexpressible. Every `is` constraint becomes an
  `extends` one, every exact entry a `:=` one.
- **Enabled next:** marks as sets of kinds over `extends` (proposal 23, below).

## Spec changes

- **§0.** The cheat sheet's constraints, struct constraints and type `match` rows.
- **§2.2.** `extends` joins the contextual words, a keyword after a binder's name, `_` or
  `infer T`.
- **§4.2.** Precedence: `extends` and `in` loosest, in place of `is`. `any(X & Y)` joins traits "as
  after `extends`".
- **§4.6.** Rule 6: `case _ extends C:`, `case _ == T:`, `_` anywhere, `infer V extends C` /
  `infer V in U`, braces as the struct constraint in a pattern, a
  condition as a pattern; `case struct …:` restated as that rule's instance.
- **§5.2.** A mapped-type key is a member parameter (Rule 5); a shape type is written
  `struct { … }` and "a formatter can pick one style" becomes Rule 8's spelling; a shape parameter
  refusing a wider struct hints the open form.
- **§8.1.** Constraints, struct constraints, member parameters and defaults restated as Rules 1–5;
  the trait-argument "any of" exception removed; `where` (Rule 7) as the general clause, binder
  conditions its inline form. `where` joins the contextual words (§2.2).
- **§8.2, §8.3.** `is` → `extends` in associated-type bounds and every example; the three binder
  forms on associated types.
- **§8.4.** `DataKind<K extends Mark>`, implication by fitting.
- **§11.2.** A type field loop's key takes Rule 1's conditions.
- **§19.** Every std declaration's `is` → `extends`.
- **§21.** Closed struct constraints and pack conditions stay future work; add a trait name as a
  value pattern.

## Implementation notes

The plan (`docs/work/type-conditions/plan.md`, after approval) owns the phases; what the proposal
fixes:

- **One binder node.** `TypeParameter` carries `memberOf`, `constraints` and `defaultType`;
  `RequiredAssociatedType` repeats two of them and four parsers build `TypeParameter` by hand with
  different subsets. One parse function reads Rule 1's form for every binder, `_` included.
- **One conditions record and one check.** `ConstraintSet`, `AssociatedBounds`, `ParameterBounds`,
  the requirement's ad hoc record and `InferVariable`'s constraints become one record (member union,
  type bound, traits, struct constraints), resolved once by one resolver (type parameters today use
  two tables and two resolvers, `infer` is resolved twice), and judged by one satisfaction check in
  place of `boundWitnesses`, `boundShortfall`, `admitting` and `variableMeets`, which check
  different subsets in different orders. The kind bound, added today for associated types and
  entries only, is added in that one place.
- **Inference:** the type bound is added where upper bounds are collected; no new settling rule.
- **Type match:** `type-matches.ts` is over the 400-line limit already; the case-pattern union
  (`type | struct | wildcard`) becomes `form | condition`.
- **Migration** is mechanical and in the same change: `is` constraints (about 213 in `.ista`, 323
  test strings), `is struct` (about 63 and 298), entries `name is C` → `name: C`, entries written
  `name: T` read today as exact become `name := T` only where code writes the field (ten functions)
  or a test asserts exactness; the rest keep `:` with the looser meaning.
- **Order:** after `exit-outcomes` merges, whose §4.6 change Rule 6 builds on, and before proposal
  12, which is then restated in this grammar (`A extends tuple { … }`, `:`/`:=` entries, `where` as
  Rule 7) before its plan resumes.

## Left for later

- **Marks as sets of kinds** (proposal 23): `simple` as `Never`, `M extends Persistence`, `Fn`'s mark
  covariant instead of "ordered", removing the private mark order and its rules
  (`git show exit-outcomes:docs/work/exit-outcomes/research-raw/report-marks.md`). It changes what
  marks mean across `Fn`, futures and lifetimes, and its settling policy is unproven, so it is its
  own proposal on top of this one.
- Closed struct constraints.
- Conditions on packs ("each element").
- A trait name as a value pattern, `x is Stringable` for `x is any(Stringable)`.

## Open questions

None.

## Decisions (the human's)

2026-12-02, in conversation.

1. **One keyword, `extends`,** for every type-level "at least" condition: types, traits and struct
   constraints (Rule 2). `is` stays the value test.
2. **`extends U` is set inclusion,** admitting `Never` and unions (Rule 2).
3. **A type bound steers inference** as an upper bound (Rule 3).
4. **One binder grammar everywhere,** packs excepted (Rule 1).
5. **Struct-constraint entries: `:` fits and is read-only, `:=` is exact and writable** (Rule 4).
6. **Braces where a condition stands are the struct constraint,** through aliases and in case
   patterns; a union holding one there is an error (Rule 2, Rule 6).
7. **`in` stays exactly one member** (Rule 5); a union in a trait's argument is one type.
8. **Type `match`: `case _ extends C`, `_` anywhere, conditions on `infer`,** and a condition
   written as a pattern means `_ extends` it, `ista fmt` writing the short form (Rule 6).
9. **`extends any(C)` and `extends C` both stay** (Rule 2).
10. **No lower bounds; `gives`/`takes` stay** (Rule 9).
11. **Marks as sets is a separate proposal 23** after this one.
12. **`where` is the general condition clause** (Rule 7): binder conditions are its inline form,
    `ista fmt` moving them inline; subjects are type parameters, their associated types and `keyof`.
13. **This proposal lands before proposal 12,** which is restated in its grammar.
14. **Braces and `struct { … }` never differ in meaning;** position decides: a condition in a
    pattern or after `extends`, the shape as a type. Exact matching is `case _ == T:` (Rule 6).
15. **Values keep `is`,** the value-level `extends`; `==` is the exact relation for values and
    types alike (Rule 6, Rule 9).
16. **`ista fmt` spells the meaning:** bare braces for the open struct constraint, `struct { … }` for
    the exact shape type, bare `struct` for any struct; a shape parameter refusing a wider struct
    hints the open form (Rule 8).
