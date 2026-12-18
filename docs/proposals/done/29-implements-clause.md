---
description: proposal 29 of docs/proposals — an `implements` clause on struct and enum heads asserting, checked where the type is declared, that it meets traits or shapes; `extends` on trait and shape heads as sugar for `&`; the prelude's `todo()` and `@BlocksRelease` failing a release build; the editor's fix declaring missing members; read before changing trait conformance checks, trait or shape heads, `@Warn`, release builds or the stub quick fix
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-17
last_updated: 2026-12-17
tags: [proposal, language, traits, shapes, editor]
---

# Proposal: the `implements` clause and `extends` on traits and shapes

**Motivation.**
- Conformance is structural (§8.2): a type meets a trait when witnesses exist, and nothing says it
  must. A type meant to meet `Comparable` that lacks `op_compare`, or has it with the wrong
  signature, is only found where generic code first asks for it, often in another module, worded
  against the caller.
- Authors want the intent written at the type and checked there, with the error at the type, and
  the editor offering what's missing as stubs to fill in.
- Traits can't say that meeting one means meeting another, so a library can't name a trait made of
  others, and every condition spells the whole list out.

Prior art: TypeScript's `class P implements X`, structural and a check only, and its
`interface A extends B`, which adds B's members to A; Go's `var _ X = P{}` idiom. Section numbers refer to `docs/spec/`.

**Model.** §8.5 names the relation "meets" `extends`. On a trait or shape head, `extends C` says
what the declared condition includes: anything meeting it meets `C`. On a struct or enum head, whose
fields and functions are already written, `implements C` is the asserted form of `extends C`: the
compiler checks that the type meets `C`, and nothing changes if the clause is removed.

## 1. The `implements` clause

```ista
struct Version implements Comparable & Stringable:
    major: Int
    minor: Int

fn op_compare(left: Version, right: Version) -> Int:
    if left.major != right.major:
        return left.major - right.major
    left.minor - right.minor

fn toString(self: Version) -> String: "${self.major}.${self.minor}"

enum Level implements Stringable:
    Low
    High

fn toString(self: Level) -> String:
    match self:
        case Level.Low: "low"
        case Level.High: "high"
```

- **Where.** On a declared struct's head and an enum's, after the name and type parameters, before
  the body's `:` or `{`. A `shared` or `extern` struct takes it too, but no shape in it: a shared or
  extern struct meets no shape (§8.5: its fields aren't read with `.`), and neither does an enum (it
  stores no fields); a shape there is an error at the clause saying so. Not on a type alias, an
  anonymous struct, a trait or a shape (section 4).
- **What follows `implements`** is a condition as §8.5 writes one, made of traits (built-in ones
  included, §8.4) and declared or inline shapes (§8.6), with type arguments
  (`Convertible<String>`), joined by `&` or `and`, which `ista fmt` writes as `&`. A union condition
  (`|`, `or`) and another relation (`within`, `in`, `exactly`) are errors at the clause: the clause
  asserts what the type meets, all of it.
- **It asserts, it doesn't make.** The type meets its traits with or without the clause, through the
  same witnesses, found where §8.2 finds them. Removing a clause changes no program's meaning.
- **The check.** The clause is one more place a bound is judged: the type, at its own type
  parameters, must meet the condition as a type argument meets its parameter's bound (§8.1), and a
  type that doesn't is reported exactly as an unmet bound is, by the same diagnostics (an unmet trait
  as 5101, an unmet shape as 5134, an unconfined witness, a type holding both kinds, …), at the
  clause's part it fails. A trait's `@OnUnmet` words it (§5.5).
- **Generic types** are checked at their own type parameters, each standing for any type its
  declared conditions allow: `struct Box<T: Stringable> implements Stringable` checks `Box<T>` for an
  opaque `T` meeting `Stringable`. A conformance holding only under conditions the type doesn't
  declare (`Box<T>` sendable where `T` is, as derived traits always are) can't be asserted yet: a
  `where` on the clause is left to its own proposal, and fits after the clause without changing it.
- **Keyword.** `implements` after a struct's or enum's name and type parameters is a keyword only
  there (§2.2), an ordinary name elsewhere.
- **Tooling.** `ista fmt` keeps the clause on the head, `&` for `and` in its conditions. Hover,
  go-to-definition, references and rename treat a clause's trait names as a condition's. VS Code's
  grammar colours `implements` and a head's `extends` where they stand.

Rejected:
- `@Implements<Comparable>`: annotations are ordinary structs (§5.5), and a trait is neither a value
  nor a type, so it would be the one annotation whose argument is read as a condition.
  `@Implements<any(Comparable)>` takes only object-safe traits (§8.3), never `Comparable`.
- `struct Version extends Comparable`: on a struct's head it reads as gaining `Comparable`'s
  members, as a TypeScript class gains its base's; a struct declares what it stores.
- `struct Version: Comparable`: `:` opens the body. `struct Version is Comparable`: `is` is the type
  test.

## 2. `todo()` and `@BlocksRelease`

```ista
struct BlocksRelease

@Warn{"not implemented yet"} @BlocksRelease
fn todo() -> Never: panic("not implemented")
```

- The prelude declares both, in `.ista`. `Never` fits every result, so `todo()` is the body of a
  function of any signature, mark or asyncness.
- Each call is warning 5915 (§5.5) in every build, the editor's and the CLI's, so unfinished code
  stays visible.
- **`@BlocksRelease`** on a function also carrying `@Warn` marks its uses as refused by a release
  build: their 5915 says so, and carries it in the diagnostic's data, not only in its wording.
  `ista build --release` (§17.3) reports each such warning the checker reports for the program it
  compiles, its packages included, as an error and builds nothing: the uses `ista check` shows, so
  the checker's diagnostics stay the same in every mode. `@BlocksRelease` without `@Warn` is an error
  at it: a release build never refuses what no other build warned of.
- `@BlocksRelease` follows `@Warn`: it stands only on a function or a trait requirement, goes on a
  function alias's implementation, and an alias's uses inherit it (§5.5, "Function aliases").
- Other uses: a debugging print helper, or a deprecated function past its removal date.
- A module's own top-level `fn todo` joins the prelude's overloads, as any top-level function
  reusing a prelude name does (§13.1); one taking nothing clashes with it.

Rejected: a second field on `Warn` (`blocksRelease: Bool = false`): §5.2's short form takes a value
without its field's name only for a struct of exactly one field, so every `@Warn{"…"}` would break
(error 5204); relaxing §5.2 to "one field without a default" is a language-wide change for its own
proposal. A release build failing on every warning (any warning would block shipping), and failing
on `todo` by name (a rule no other function could use).

## 3. The editor fix: declare missing members

Where an `implements` clause is unmet, the editor offers **Declare missing members**, asking the
checker which requirements the type lacks, all of them, never reading a diagnostic's text:

```ista
struct Version implements Comparable & Stringable & Default:
    major: Int
    minor: Int

fn op_compare(left: Version, right: Version) -> Int: todo()
fn toString(self: Version) -> String: todo()
fn Version.default() -> Version: todo()
```

- **For a trait,** it declares each missing required function, getter (`fn get`) and static function
  (`fn T.name`), after the type's declaration in its module, in the order the condition lists them,
  with `todo()` as its body.
- Each stub's signature is the requirement's with `Self` as the type and the trait's type arguments
  substituted (`Addable<T = Self>`), the type written with its type parameters and their declared
  conditions (`fn toString<T: Stringable>(self: Box<T>) -> String`); it keeps every head
  modifier (§2.2, `confined` included), the parameter names and words, the mark, asyncness and the
  requirement's own type parameters. It is printed as hover prints a signature, and the fix adds
  the imports its types need.
- **For a shape,** it adds each missing field to the struct's body, after its last field, where the
  entry names one type: `x: Int`, `x: exactly Int?`, `x: Point`, `x: struct { … }`. An entry naming a
  condition (`x: Stringable`, `x: _`, `x: { … }`, `x: extends Point`, `x: in Status`, whose field
  must be one member) gets no field: the error names it. The fields come without defaults, so every
  construction of the struct then needs them, as the shape asked.
- A requirement with a witness that fits nothing, an ambiguous one, a field of the wrong type, one
  failing `[_]`, and a missing associated type get no fix: the author mends what exists, and no type
  is right for every bound.
- The fix needs the clause: on a type with none, nothing says which traits it means to meet.

## 4. `extends` on traits and shapes

```ista
trait Ordered extends Comparable & Stringable:
    fn rank(self: Self) -> Int

shape LineItem extends Priced:
    qty: Int

fn top<T: Ordered>(xs: Array<T>) -> T: least(xs)     # least<U: Comparable>: T: Ordered implies it
```

- **Where.** On a trait's or shape's head, after its name and type parameters, before the body's `:`
  or `{`. A trait extends traits, a shape extends shapes, declared ones, joined by `&`, with type
  arguments naming the declaration's own type parameters (`extends Convertible<String>`).
- **Meaning: sugar for `&`.** `trait O extends A & B { own }` is the condition `A & B & O'`, `O'`
  being O's own members; a shape alike. Everything else follows from §8.5's rules for `&`:
  - a type meets `O` when it meets `A`, `B` and `O'`, each part as it is met today, reported as that
    part is, worded by its own `@OnUnmet`;
  - `T: O` implies `T: A` (§8.5: `extends A & B` implies `extends A`), so `top` passes its `T` on;
  - `any(O)` is `any(A & B & O')`, converting into `any(A)` (§8.3), and object-safe when each part
    is;
  - two parts requiring one name are each met, as under `T: A & B` today; parts no type meets
    together make `O` unmet by every type, as such a condition is (§8.5's "no inhabited type" error
    where `O` is written in a condition);
  - an associated type of one name is one type meeting both bounds (§8.2).
- **Expanded once.** A named trait's or shape's parts are derived once, memoized on its declaration,
  and every reader of a condition reads them through that one function: implication, `any`
  normalization (`any(Ordered & Comparable)` is `any(Ordered)`, §8.3), object safety, witness search,
  `@OnUnmet` and the editor's stubs. The bound keeps the name `O` for printing and hover.
- **A shape's `[_]`.** An extended shape's `[_]` covers every field none of the parts' entries
  names, the extending shape's own included: with `shape Priced { price: Float, [_]: Encodable }`,
  `shape LineItem extends Priced { qty: Int }` asks `qty` to be encodable too. Parts no type meets
  together, as `qty: Slot<Int>` there, are an error at the `extends`, by §8.5's one emptiness
  check, which counts a known type surely missing a trait wherever a condition is written:
  `shape Held { qty: Slot<Int> & Encodable }` and `T: Point & Named` are errors alike.
- **Cycles.** A trait or shape extending itself, directly or through others, is an error.
- **The editor fix** (section 3) stubs an extended trait's requirements as any part's.
- **Keyword.** `extends` after a trait's or shape's name and type parameters (§2.2), where it already
  is a condition's word.

## Spec changes

- §2.2: `implements` and head `extends` among the contextual words.
- §5.2, §5.3, §5.4, §17.2: the clause on struct, enum, shared and extern struct heads.
- §5.5: `BlocksRelease`; the prelude's `todo`.
- §8.2: the clause, its check, and that it asserts only; a trait's `extends`.
- §8.3: `any` over an extended trait.
- §8.5: `implements C` as the asserted form of `extends C`; head `extends` as `&`.
- §8.6: a shape's `extends`.
- §17.3: a release build refuses a `@BlocksRelease` use.
- §19: `todo` and `BlocksRelease` in the prelude's listing.

## Out of scope

- `Encodable` and `Decodable` stay as they are: each implies `Sendable` everywhere but at the host
  boundary (§17.2), and the checker keeps that edge. Rejected: `trait Encodable extends Sendable`
  leaves the boundary no name for codecs alone; dropping the implication lets any code decode a
  disposable host handle (`json.parse<Lease>(text)`), minting a second handle to one resource, and
  breaks proposal 27's `encodable` ⇒ `sendable`; a `where` can't express it, since the rule is about
  the site (the host passing back an identity it holds), not the type. Crossing to the host is
  passing an identity, judged by the boundary's own rule.

- `where` on the clause, asserting a conformance under conditions the type doesn't declare:
  proposal 30.

- Declaring derived marker traits (`Sendable`, `Inert`, `DataKind`) in `.ista`: their base cases
  (handles, `dispose`, captures, kinds) stay language rules; only their "every part" step would move
  (research: `docs/work/implements-clause/research/derived-traits-inventory.md`). The implementation
  plan instead unifies the toolchain's walks over a type's parts, which the clause's check reads.
