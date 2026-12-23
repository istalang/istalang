---
description: what docs/spec/08-generics-and-traits has and the docs outline lacks, rule by rule, with the sentences to add — read before writing the generic-code and shapes pages
owner: tech-lead
status: active
applies_to: website
last_verified: 2026-12-23
last_updated: 2026-12-23
tags: [docs, outline, coverage]
---

# Coverage: 08-generics-and-traits

113 rules: covered 57, thin 15, missing 31, wrong 1, not for users 9. Gaps by weight: must 2, should 23, skip 22.
The findings are a second reading, to be judged by whoever changes the outline.

| Spec | Rule | Verdict | Outline | Weight |
| --- | --- | --- | --- | --- |
| 8.1 | Type parameters on functions, structs, enums, aliases | covered | reference/generics · A type left open; Structs, enums and aliases |  |
| 8.1 | A function or method on a generic type declares the parameter again; one can serve `Page<Int>` alone; `fn Page.empty<T>()` | missing | reference/generics; reference/methods | must |
| 8.1 | Type arguments are inferred from arguments and from where the result goes | covered | reference/generics · The type is found at the call |  |
| 8.1 | Type arguments are written all or none, but for trailing defaults (5020) | thin | reference/generics · The type is found at the call | should |
| 8.1 | Arguments that disagree are an error; `none` beside a value gives an optional | thin | reference/generics · The type is found at the call ("a union is never invented") | should |
| 8.1 | A written literal gives its base type: `Box{value: "draft"}` is a `Box<String>`, unless a place asks for more | thin | reference/type-inference · From where it goes | should |
| 8.1 | A type inside a longer expression is settled by the whole of it; `[]` learns from use | covered | reference/type-inference |  |
| 8.1 | How a union parameter, a pack, an `any` or an anonymous struct gives bounds; the five settling rules | not for users | (outline leaves out the order of inference) |  |
| 8.1 | `self` gives its type exactly: `xs.includes(none)` on an `Array<Int>` is refused | missing |  | skip |
| 8.1 | A type parameter only its own declaration names is an error (5144) | covered | reference/generics · Must warn |  |
| 8.1 | Defaults for type parameters, trailing ones left out | covered | reference/generics · A default type |  |
| 8.1 | A default names only earlier parameters; may name its own declaration | missing |  | skip |
| 8.1 | `a < B > (c)` reads as type arguments; parentheses for a comparison | missing | (named under Leave out) | skip |
| 8.1 | A named function with its type arguments: `listed<Int>` | covered | reference/closures · Passing a named function |  |
| 8.1 | Conditions after `:` or a word | covered | reference/type-conditions |  |
| 8.1 | A condition as an upper bound in inference; falling back to it | not for users | inference order |  |
| 8.1 | A body may only keep, pass, compare with `==`, and what its condition gives; checked once | covered | reference/generics · What the body may do; Checked once |  |
| 8.1 | Inference never goes through an associated type or a type `match` | covered | reference/associated-types · Give the type argument yourself; reference/type-matches |  |
| 8.1 | Packs: declaring, taking, spreading; opaque; no condition; functions only | covered | reference/packs |  |
| 8.1 | Parameters of your own before a pack: `fn(Int, ...A)`, `label: String, …, ...args: A` | thin | reference/packs · Taking them and handing them on | should |
| 8.1 | `S in U` is exactly one member; a union must be narrowed first; as a struct parameter | covered | reference/member-parameters |  |
| 8.1 | What `S: Status` gives for `"draft"` (also `"draft"`), and what really differs from `S in Status` | thin | reference/member-parameters · `S in Status` | should |
| 8.1 | A literal member parameter is a value; a `within` one is not (5890) | thin | reference/member-parameters · Its value is its name | should |
| 8.1 | Conditions and a default beside `in`; which unions `U` may name | covered | reference/type-conditions · More than one |  |
| 8.1 | Key sets: `K: keyof(S)` several, `K in keyof(S)` one | covered | reference/field-keys · Several fields at once |  |
| 8.1 | Covariant, contravariant, invariant, derived for structs and enums | covered | reference/variance |  |
| 8.1 | `gives`/`takes` on a struct or enum; refused on a trait, function or alias (5261) | wrong | reference/variance · Saying it: `Source` is the trait of the section above and here a struct | should |
| 8.1 | Handles are invariant; so is `Future` | thin | reference/variance · Handles always match exactly (no `Future`) | should |
| 8.1 | Compiled for each instantiation; shared bodies; endless instantiation | covered | reference/generics · Checked once, compiled for each type |  |
| 8.2 | A trait is a list of functions, static functions, getters, associated types | covered | reference/traits · A list of functions |  |
| 8.2 | Members on one line or in braces | missing |  | skip |
| 8.2 | `Self`; trait parameters | covered | reference/traits · Traits with parameters, and `Self` |  |
| 8.2 | A trait parameter may default to `Self`, so `T: Addable` is enough | missing |  | skip |
| 8.2 | `X & Y` | covered | reference/type-conditions · More than one |  |
| 8.2 | `trait O extends A & B` | covered | reference/traits · One trait built on others |  |
| 8.2 | Conformance is structural; wider parameters and narrower results fit | covered | reference/traits · Meeting one is having the functions |  |
| 8.2 | A meeting function may have more parameters if they have defaults; the trait's have none (5124), and calls use the trait's names (5118) | missing | reference/traits · Meeting one is having the functions | should |
| 8.2 | A generic list can meet a trait: `fn price<T: Priced>(self: Array<T>)` | missing | reference/traits | should |
| 8.2 | `implements` checks and adds nothing | covered | reference/structs · Promising what it can do; reference/traits |  |
| 8.2 | `implements` on an enum; with a shape | thin | reference/enums (nothing there) | should |
| 8.2 | The functions stand in the type's file or the trait's; warning 5145 | covered | reference/traits · Where the functions must stand |  |
| 8.2 | A witness declared for a union serves its members; overlaps between two | missing |  | skip |
| 8.2 | An anonymous struct meets a trait through the trait's module | missing |  | skip |
| 8.2 | A union meets a trait when each member does | thin | reference/traits · Unions meet a trait (exceptions incomplete) | should |
| 8.2 | A call on a union needs the trait itself in view: import it (5214, 5002) | missing | reference/traits · Unions meet a trait | should |
| 8.2 | `Never` meets most traits | missing |  | skip |
| 8.2 | A getter requirement, met by a field or a getter; never written | covered | reference/traits · Reading a value |  |
| 8.2 | `name: String` in a trait is accepted, and `ista fmt` writes the getter | missing | reference/traits · Reading a value | should |
| 8.2 | Associated types with a condition | covered | reference/associated-types |  |
| 8.2 | `type Mode in U`; `DataKind<Live>` on one | covered | reference/mark-parameters · In a trait; What generic code may hold |  |
| 8.2 | An associated type whose bound names another | missing |  | skip |
| 8.2 | Static functions, `T.zero()`, `S[K].make()` | covered | reference/traits · Functions without a value; reference/field-loops |  |
| 8.2 | A required function with type parameters of its own | missing |  | skip |
| 8.3 | `any(X)`, `any(A & B)`, `any(X)?` | covered | reference/any-types · `any(Notifier)` |  |
| 8.3 | `any(Point)`, `any({ name: String })`: anything with such a field or getter, read only | missing | reference/any-types; reference/shapes | should |
| 8.3 | The bare form `any X` | missing | (fmt rewrites it) | skip |
| 8.3 | A value converts by itself, in a list too; an `any` into one with fewer traits | thin | reference/any-types · `any(Notifier)` | should |
| 8.3 | A union's value goes in as its member; which function then runs | missing |  | skip |
| 8.3 | Normalizing, meets of `any` types | not for users | how types are kept |  |
| 8.3 | Variance of a trait's parameters | covered | reference/variance · Functions and traits follow the same rule |  |
| 8.3 | Several instantiations that qualify: the closest | missing |  | skip |
| 8.3 | Calls and getters through it | covered | reference/any-types · Calling and reading through it |  |
| 8.3 | Object safety: `Self` first and nowhere else, so a function giving `Self` or `Self.Data` rules `any` out (5150) | thin | reference/any-types · Which traits can't be used so (names only a second `Self` and static functions) | must |
| 8.3 | `==` compares type, then value; usable as a map key | missing | reference/any-types · Calling and reading through it | should |
| 8.3 | Sendable and JSON | covered | reference/any-types · Sending one, and JSON; reference/sendable-values |  |
| 8.3 | Matching; `case _` last; no generic type (5154) | covered | reference/any-types · Finding out what is inside |  |
| 8.3 | How types are known at run time, in snapshots | not for users | how the runtime works |  |
| 8.4 | The table: `Iterable`, `Convertible`, `Default`, `Stringable`, `Parsable`, `Container` | covered | reference/built-in-traits · The traits and what they switch on |  |
| 8.4 | `Default` with `op_setIndex` makes a map literal build the type | missing | reference/built-in-traits · An empty one | should |
| 8.4 | `Indexable`, `IndexAssignable`, operator traits | covered | reference/operator-functions |  |
| 8.4 | `Sendable`, `Inert`, `Encodable`, `Decodable` derived | covered | reference/built-in-traits · Derived for you; reference/sendable-values |  |
| 8.4 | `DataKind` | covered | reference/mark-parameters · What generic code may hold |  |
| 8.4 | `Disposable` | covered | reference/disposable-types |  |
| 8.4 | Cursors: `Next`, `Done`, handing on another's | covered | reference/built-in-traits · In a `for` loop |  |
| 8.4 | A loop goes through what the list was at its start | covered | reference/loops · Changing what you loop over |  |
| 8.4 | `T(x)` only for what can't fail; `parse` for the rest | covered | reference/built-in-traits · From another type; reference/built-in-types |  |
| 8.4 | `Int(x)` of an infinity or NaN panics | thin | reference/built-in-types (names the infinity only) | skip |
| 8.5 | Three kinds: struct type, shape, trait; which to use | covered | reference/shapes · A shape, a trait or a struct type? |  |
| 8.5 | The same braces: a condition after a type parameter's `:`, an exact struct type elsewhere; `struct { … }` for an exact one inside a condition | thin | reference/type-conditions · After the colon; reference/anonymous-structs | should |
| 8.5 | A shape or struct where a trait is asked converts to getters | missing | (see `any(Point)`) | skip |
| 8.5 | `&`, `\|`, `and`, `or` | covered | reference/type-conditions · More than one |  |
| 8.5 | A condition nothing meets is an error | missing |  | skip |
| 8.5 | More than 256 alternatives | not for users | a limit; named under Leave out |  |
| 8.5 | `_` in a condition | missing | (named under Leave out) | skip |
| 8.5 | Where each condition may stand; what it does there | covered | reference/type-conditions · Four questions; reference/type-matches |  |
| 8.5 | `exactly` on a type parameter is an error (5832) | covered | reference/type-conditions · Four questions about a type |  |
| 8.5 | A condition naming its own parameter | missing |  | skip |
| 8.5 | A default must meet its condition | missing |  | skip |
| 8.5 | `extends`, `within`, `exactly`, `shape` are words only in their place | missing | (files-and-names leaves it out) | skip |
| 8.5 | `extends`, `within`, `in`, `exactly`: what each asks | covered | reference/type-conditions · Four questions about a type |  |
| 8.5 | The bare form reads by what follows; wrong word refused (5830) | covered | reference/type-conditions · What the colon stands for |  |
| 8.5 | Nested conditions read by variance | missing | (named under Leave out) | skip |
| 8.5 | What `ista fmt` rewrites | covered | reference/type-conditions · What the colon stands for |  |
| 8.5 | Why the words; no lower bounds | not for users | rejected designs |  |
| 8.5 | A union condition: a field all share is read, and tested, without `match` | thin | reference/type-conditions · More than one ("the body tests first"); reference/unions · In generic code | should |
| 8.5 | Only a struct meets a shape | covered | reference/shapes · A shape, a trait or a struct type? |  |
| 8.5 | `T: Point` warns (5841) and suggests `extends` | covered | reference/type-conditions · When you must write the word |  |
| 8.5 | `T: U` between parameters | covered | reference/type-conditions · A condition between two parameters |  |
| 8.5 | `T: C` against `any(C)` | covered | reference/any-types · Generic or `any`? |  |
| 8.5 | Implication between conditions | not for users | how the checker proves them; it works as expected |  |
| 8.5 | `is` for values against words for types | covered | reference/patterns; reference/type-matches |  |
| 8.6 | Inline and named shapes; a condition, never a type (5835) | covered | reference/shapes · The fields a struct must have; Naming one |  |
| 8.6 | `extends`, `Self` | covered | reference/shapes · Naming one |  |
| 8.6 | A shape with type parameters | missing |  | skip |
| 8.6 | Entries: a trait, nested braces, `exactly`, `[_]` | covered | reference/shapes |  |
| 8.6 | `nick: String?` still asks for the field; it takes a `String` or a `String?` one | missing | reference/shapes · The fields a struct must have | should |
| 8.6 | A getter doesn't meet a shape's field | thin | reference/shapes · A shape, a trait or a struct type? ("stored fields") | should |
| 8.6 | Writing needs `exactly` | covered | reference/shapes · Writing a field needs `exactly` |  |
| 8.6 | A changed copy of any `S`: `struct{...item, price: …}`, not `S{…}` (5012) | missing | reference/shapes · Writing a field needs `exactly` | should |
| 8.6 | Why both `within` and `exactly` | covered | reference/shapes · Writing a field needs `exactly` |  |
| 8.6 | `keyof`, `S[K]`, loops are over stored fields | covered | reference/field-keys, mapped-types, field-loops |  |
| 8.6 | Implication; a meet's fields | not for users | checker rules |  |
| 8.6 | Shapes met by exactly the named fields | not for users | future work |  |

## Gaps

Every fact and form below was checked with `ista check`. Pages in reading order within each weight.

### Must

**reference/generics · Structs, enums and aliases take them too**: add
> A function on a generic type names the parameter again: `fn count<T>(self: Page<T>) -> Int`, called `page.count()`; one for `Page<Int>` alone has no `<T>`: `fn sum(self: Page<Int>) -> Int`. A function of the type itself takes it after its name: `fn Page.empty<T>() -> Page<T>`, called `Page.empty<String>()`.

```ista
fn count<T>(self: Page<T>) -> Int: self.items.length()
fn sum(self: Page<Int>) -> Int: self.items.reduce(0) fn(a, b): a + b
fn Page.empty<T>() -> Page<T>: Page{items: [], next: none}
```

**reference/any-types · Which traits can't be used so**: replace the section's line with
> **Which traits can't be used so**: those whose functions name `Self` anywhere but as their first parameter: a second one (`Comparable`), a result (`fn copy(self: Self) -> Self`), a type inside it (`fn read(self: Self) -> Self.Data?`), or no value at all (`Default`), since the type is known only while it runs. The message (5150), and the way out: a second trait whose functions name plain types, such as `fn text(self: Self) -> String?`.

And to **reference/associated-types · A trait that asks for one**, since a list of form fields is the first thing a reader tries with its example:
> A trait whose functions use `Self.Data` can't stand in `any(…)`: link to any-types.

### Should

**reference/enums · One of several, each with its own fields**: add
> `enum Payment implements Stringable { … }` has a trait checked, as on a struct.

**reference/type-inference · From where it goes**: add
> Text or a number inside a generic value counts as its general type: `const b = Box{value: "draft"}` is a `Box<String>` and won't fit a `Box<Status>` later; write the type where it is made: `const b: Box<Status> = Box{value: "draft"}`.

**reference/generics · The type is found at the call**: add
> Only `none` joins by itself: `pair(1, none)` gives an `Array<Int?>`, while `pair(1, "a")` is refused. Write all type arguments or none; only those with a default may be left out at the end.

**reference/type-conditions · After the colon**: add
> The braces here ask for at least these fields, while the type of a parameter, `p: { x: Int }`, means exactly these. Where a condition should mean exactly these, write `struct`: `T: Box<struct { x: Int }>`.

**reference/type-conditions · More than one**: correct "With `|` or `or` the body tests first" to
> With `|` or `or` the body can read what all of them have; for the rest it tests first, by a shared field (`s.kind == "circle"`) or `is None`.

**reference/traits · Meeting one is having the functions**: add
> The function may have more parameters than the trait asks when they have defaults: `fn price(self: Room, perNight: Int = 80) -> Int` meets `Priced`. A trait's own parameters have none, and a call by name in generic code uses the trait's names.

**reference/traits · Meeting one is having the functions**: add
> A list can meet it too, when its items do: `fn price<T: Priced>(self: Array<T>) -> Int`, in the trait's file.

**reference/traits · Reading a value**: add
> `name: String` in a trait is accepted and means the same; `ista fmt` writes the getter.

**reference/traits · Unions meet a trait when every member does**: replace with
> `x.toString()` on an `Int | String`; the call needs the trait in view, so import `Priced` beside the union, although a call on a single `Ticket` needs no import. Without it the message says the union has no such function (5214). Not for a trait that `any` can't take: link to any-types.

**reference/any-types · `any(Notifier)`**: add
> A list of `Email`s fits an `Array<any(Notifier)>`, and an `any(Notifier & Priced)` fits an `any(Notifier)`. Fields can be asked for too: `any({ name: String })` holds whatever has a `name`, as a field or a getter, to be read only.

**reference/any-types · Calling and reading through it**: add
> `==` works: two are equal when they hold the same type and equal values, so one can be a map's key.

**reference/built-in-traits · An empty one**: add
> With `op_setIndex` beside it, a map literal builds the type: `["a": 1]` where a `Playlist` is expected starts from `Playlist.default()` and sets each key.

```ista
struct Playlist { songs: Map<String, Int> }
fn Playlist.default() -> Playlist: Playlist{songs: [:]}
fn op_setIndex(self: &Playlist, key: String, value: Int): self.songs[key] = value
fn starter() -> Playlist: ["a": 1]
```

**reference/variance · Saying it** (the wrong one): the section above uses `Source` as a trait, and a trait takes neither word (5261), so the two can't stand in one file. Correct to
> `struct Feed<gives T> { next: fn() -> T }`, or `takes T`, has it checked, for a type others rely on. Only a struct or an enum takes the words; a trait's are always worked out.

**reference/variance · Handles always match exactly**: add `Future` to the list: a `Future<Int, Ista>` is refused where a `Future<Int?, Ista>` is asked; `await` it and use the value.

**reference/member-parameters · `S in Status`**: say what differs, since `"draft"` gives `"draft"` to both forms:
> Both take `"draft"` and keep it. `S: Status` also takes a plain `Status`, and then `S` is the whole union; `S in Status` refuses it, so the body can count on one.

**reference/member-parameters · Its value is its name**: add
> Not with `S: Status`: it may be several, so the compiler asks for `in` (5890).

**reference/shapes · The fields a struct must have**: add
> `nick: String?` still asks for the field; it may be a `String` or a `String?`, but a struct without it is refused. A getter doesn't count, since it isn't stored: ask for that with a trait.

**reference/shapes · Writing a field needs `exactly`**: add
> So does a changed copy, written with `struct` because the name isn't known: `struct{...item, price: item.price + 1}` gives back an `S`, with all its other fields; `S{…}` is refused.

```ista
fn raised<S: { price: exactly Int }>(item: S) -> S: struct{...item, price: item.price + 1}
```

**reference/packs · Taking them and handing them on**: add
> Parameters of your own come before: `fn timed<...A, R>(label: String, f: fn(...A) -> R, ...args: A) -> R: f(...args)`, called `timed("add", add, 1, 2)`. A function type may start with some too: `fn(Int, ...A) -> R`.

## The specification against itself

Not a gap of the outline. §8.1's table gives `tag("draft")`, for `fn tag<T: Status>(s: T) -> Box<T>`, a `Box<Status>` with a hint; rule 3 above it in the same section gives `T` the `"draft"`, and so does the compiler (`Box<"draft">`). A writer must not copy the table's row.

## Behind the gaps

- The pages of generic code are each written for one form alone. What is missing is mostly where two meet: a method on a generic type, `any` with an associated type, a union with a trait from another file.
- `any-types` lists the traits it can't take by two examples and not by the rule, so each case outside the examples was lost.
