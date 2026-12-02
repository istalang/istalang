---
description: cold language-design review of proposal 22 (type conditions) — soundness, one meaning per form, contradictions with the spec, exit-outcomes and proposal 12, example checks; read before revising proposal 22 or planning its implementation
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-02
last_updated: 2026-12-02
tags: [review, proposal, type-conditions, generics, language]
---

# Review: proposal 22, type conditions

REVIEW: plan (language proposal, no code)
VERDICT: changes required

Read against `docs/spec/` (main), `git diff main exit-outcomes -- docs/spec`, proposal 21 (done),
proposal 12 and `docs/work/type-conditions/research-raw/`. This is a second witness, not a ruling:
check each finding against the spec yourself, and the decision on each one is yours.

Counts: 1 blocker, 8 major, 10 minor, 4 nits.

The direction is right. One "at least" word, `in` kept for one member, a type bound joining
inference, one binder node and one satisfaction check all remove real duplication. The findings
are about places where the proposal moves a distinction from **spelling** to **position or name
resolution**. That move is where most of the problems below come from (Root causes, R1).

## Blocker

### 1. "Braces are the struct constraint through aliases" breaks substitution and contradicts the proposal's own rule for nested braces

Rule 2 says `T extends P`, with `type P = { x: Int }`, is the struct constraint, "since an alias is
the type it names". The same reasoning applies to anything that names a type, and the outcomes
conflict:

- **Type parameters.** In `fn f<P, T extends P>(t: T) -> P: t`, the body is checked with `T` below
  `P`, a type bound. With `f<{ x: Int }, Point3>`, "an alias is the type it names" makes the
  condition a struct constraint. `Point3` meets that constraint, and the body then returns a
  `Point3` as a shape, which no conversion allows: `z` is an extra field. If substitution does not
  flip the meaning, then `T extends P` means two different things for the same type, depending on
  whether `P` was written as an alias or as a parameter.
- **Generic aliases.** `type Optional<T> = T | None`. After aliases are expanded,
  `T extends Optional<{ x: Int }>` is `T extends { x: Int } | None`, which Rule 2 calls an error. Read
  syntactically, the braces are "nested deeper" and so a type. The proposal states both rules.
- **Type `match` aliases.** For `T extends Shape<U>`, whether the bound is a type or a constraint
  depends on what `Shape<U>` reduces to. That is unknown while `U` is a type parameter.

**Resolution.** Decide the meaning by what is written, not by what it resolves to. Braces written
literally where a condition stands are the struct constraint. Every name stays a type: an alias, a
type parameter or a type `match` use. So `T extends P` is a type bound to the shape. Someone who
wants a reusable open constraint names a trait, or writes the braces at the bound. This removes the
"through aliases" sentence and the union special case. See R1.

## Major

### 2. `case X:` means "form" or "fits" depending on what `X` resolves to, and the two are mixed inside one pattern

Rule 6 reads a trait or a struct constraint as `_ extends X`, and any type as its exact form. The
same case shape therefore changes relation with name lookup:

- `case Comparable:` tests fitting. `case Box<String>:` tests the exact form, so `Box<"a">` misses.
- `case { name: String }:` accepts a struct whose `name` field is `"a"`, because entries fit, while
  `case Box<String>:` refuses `Box<"a">`. Fields fit and type arguments don't, in one construct.
- `Number` in `case Number:` reads one way if it is a trait and another if it is an alias of
  `Int | Float`. The reader can't tell which without a lookup, so local reasoning fails.
- Three relations now exist for a case: `case T:` (form, plus §4.6's "a refined type matched whole"
  exception), `case _ extends T:` (fits) and `case _ == T:` (exact). For a type with no arguments,
  such as `String`, the first two give the same result, and exit-outcomes' own example
  `Strings<T> = match T: case String: T` already filters a union the way Rule 6's
  `case _ extends String:` does.
- TypeScript (`T extends X ?`) and Scala 3 match types (`S <: P`) both test fitting. Value
  patterns here test fitting too (`x is Box`, membership). Only the type `match` tests form.

Rule 6 keeps form matching because "under subtyping `infer` would have several answers". Both
peers answer this the same way: `infer` binds the subject's part as it stands, which is always a
valid answer and the most precise one.

**Resolution.** Make `case P:` the fitting test, with `infer` binding the part as it is. Keep
`case _ == T:` as the only exact form. That deletes the refinement exception, the "a condition
written as a pattern means `_ extends`" rule and the formatter's short-form rule, and the grid
gains one meaning per form. If the human keeps form matching, drop the shorthand instead: only
`case _ extends C:` would test fitting, and `case X:` would never change meaning with lookup.

### 3. `:` inside braces has three meanings, and "fits" and "exact" each have two spellings

| Written | Meaning of `x: Int` |
| --- | --- |
| shape type `struct { x: Int }` | exactly `Int` |
| trait field requirement `trait T { x: Int }` (§8.2) | exactly `Int`, read-only |
| struct-constraint entry `{ x: Int }` | fits `Int`, read-only |

The meaning also changes with nesting. In `T extends { a: { b: Int } }` the inner `b: Int` fits.
In `T extends { a: Array<{ b: Int }> }` the inner braces are a shape, so `b: Int` is exact.
Meanwhile "fits" is spelled `extends` (binders), `:` (entries) and `is` (values), and "exact" is
spelled `==` (`where`, `case`) and `:=` (entries). The Rule 6 grid claims one word per relation,
and entries break that claim.

**Resolution.** See finding 4: define an entry as a condition on `S["x"]`. Then an entry is the
binder grammar with a field as its subject. You can keep `:` and `:=` as documented sugar for
`extends` and `==` there, but the proposal should state that equivalence, and the trait field
requirement should adopt the same reading (finding 5).

### 4. "A fitting field is read-only" is too strict, not fully specified, and makes "nothing becomes inexpressible" false

Today `name is struct { n: Int }` lets generic code write `s.name.n = 0`, and an opaque field can
be copied between two values of one type, `s.title = t.title` with `t: S`. Under Rule 4:

- `inner: { n := Int }` makes `inner` read-only. Is `s.inner.n = 0` a write to `inner`? Under value
  semantics it is, so a nested write becomes inexpressible. Yet it is sound, because `n` is exactly
  `Int`.
- `s.title = t.title` is sound, since both have type `S["title"]`, but it is refused.
- Rule 4 doesn't say how the read-only rule treats `&s.x`, keyed writes `s[k] = v` for
  `K in keyof(S)` (§10.2 already judges these by `S[K]`), update copies `struct{...s, x: v}`, or
  `S{...}` comprehensions.

**Resolution.** Drop "read-only" as a separate concept. A field's type is `S["x"]`, which is opaque
and known to fit `C` (`:`), to equal `T` (`:=`) or to be one member of `U` (`in`). Reads and writes
follow from that type: writing a `C` value needs `S["x"] == C`, while writing an `S["x"]` value and
nested places always work. §5.2 already models `S[K]` this way, so this is less rule, not more.

### 5. Two homes for read-only field requirements, with different fitting rules

§8.2 says trait field requirements exist because a struct constraint "states a struct's own fields
instead, which generic code may also write". After Rule 4, a `:` entry is also read-only, so
`T extends { price: Int }` and `T extends Priced` (with `trait Priced { price: Int }`) now overlap.
They still differ in three ways:

- **Fitting:** the trait requires exactly `Int`, while the entry accepts `1`.
- **Who meets it:** a trait field is met by getters, shared structs and primitives, while an entry is
  met only by a struct type.
- **Variance:** a trait's field gives its parameter covariance (§8.3).

That is two ways to say "has a readable `price`".

**Resolution.** Make trait field requirements fit, which is sound for a read-only member, so the two
agree on `:`. Then state in Rule 4 the one reason a struct constraint is still needed: `:=`, `[_]`
and keys. Or say explicitly that `:` entries remain only because of those features.

### 6. The keyword convention is the reverse of proposal 12's

Rule 8 says the keyword marks the exact form: `struct { … }` is a shape type and bare braces are
the open constraint. Proposal 12, which this proposal says it will restate "in this grammar", uses
`tuple { [_]: Stringable }` for the open constraint and `( … )` for the type. After both proposals
land, `struct { … }` will mean exact and `tuple { … }` will mean open.

**Resolution.** Pick one convention for both products now, before proposal 12 is restated. Option
A is "the keyword marks the constraint" (`struct { … }` / `tuple { … }` after `extends`, shapes as
bare braces). It matches proposal 12 and today's spec, and it removes Rule 8's cost of putting the
keyword on every shape type, at the price of TypeScript's `extends { … }` reading. Option B is "the
keyword marks the type", which needs a new open spelling for tuples. A mixed convention is the one
outcome to avoid.

### 7. "One binder grammar" covers syntax only; its meaning per position is undefined

`Name [in U] [extends C] [= D]` is granted to every binder, but:

- **Requirement, test or filter.** On a type parameter a condition is a requirement (an error if
  unmet). On `infer` and `_` it is a test (the case doesn't match). On a mapped key
  `[F in keyof(S) extends C]` or a loop key `for K in keyof(S) extends C` it is unstated: does it
  skip keys, the TypeScript `as` reading, or is it an error?
- **`= D`.** A default on `infer V = Int`, on `_`, or on a mapped or loop key has no meaning. On a
  trait's associated type, `type Key extends Stringable = String` would be a new feature: a default
  associated type. It also collides visually with a struct's own `type Data = T` definition (§5.2).
  "What changes in power" lists neither.
- **The grammar** leaves out `gives`/`takes` and `...`, which the same nodes carry.

**Resolution.** Add a table of position × meaning of a condition (requirement, test or filter) ×
default allowed. Allow `= D` only where an argument can be omitted (declaration type parameters),
or list associated-type defaults as new power.

### 8. A type bound makes defaults unreachable and settles argument-less calls on the bound

Rule 3 makes the type bound "an upper bound as any is". §8.1's settling order puts rule 4 ("an
upper bound every other bound agrees with") before rule 5 ("its default"):

- `<T extends Status = "draft">` with nothing inferred settles on `Status`, so the default never
  applies.
- `fn make<T extends Int?>() -> Array<T>`, called as `make()`, now quietly gives `Array<Int?>`.
  Without the bound it would be an error asking for type arguments. That is TypeScript's behaviour
  but not Kotlin's, and it isn't listed in "What changes in behaviour".
- Proposal 23 wants `M extends Persistence` on parameters that have defaults today
  (`Kind in Mark = "simple"`), so this will bite there.

**Resolution.** Let a parameter's own bound settle only after its default, or only when other
bounds exist: "an upper bound other than the parameter's own, …". Add a row to the behaviour table.

### 9. Trait arguments in a condition stay exact, against "`extends` is at least" and against `DataKind`'s rule

§8.3 says `T is Source<Int?>` "takes exactly that instantiation". After the rename,
`T extends Source<Int?>` refuses a type meeting only `Source<Int>`, even though `Source` is
covariant. Meanwhile:

- `T extends any(Source<Int?>)` accepts that type, by §8.3 variance.
- Rule 5 gives `DataKind` an implication by fitting (`DataKind<K1>` implies `DataKind<K2>` when `K1`
  fits `K2`), a special case of the same idea.

So `extends C` and `extends any(C)` now differ in variance too, which is a third difference beyond
the statics and `any(C)` itself.

**Resolution.** Relate trait instantiations in conditions by the trait's derived variance, as `any`
already does. `DataKind`'s implication then follows with no rule of its own, if `K` is covariant.
Otherwise state the exactness in Rule 2's table, so "at least" isn't promised for trait arguments.

## Minor

### 10. Rule 1 doesn't say what a type bound may name

The rules don't cover `<A extends B, B extends A>`, a forward reference `<T extends U, U>`, or a
self-referencing type bound `T extends Box<T>` (only `Never` can satisfy that one). For `in`, §8.1
forbids these. For trait bounds, F-bounds are fine.

"A default meets its own conditions, checked where it is declared" also can't be checked where it
is declared when the default or the bound names other parameters (`<U, T extends U = Int>`).

**Resolution.** Allow a type bound to name only earlier parameters, never its own, and check a
default where it is declared only when it names no parameter, otherwise at each use.

### 11. Optional and union nests of an open constraint can't be written; TypeScript readers expect them

- An entry `meta: { id: Int }?` is "a union holding a shape where a condition stands", which is an
  error. The common "optional nested record with at least `id`" has no spelling, and
  `meta: struct { id: Int }?` means the exact shape.
- `T extends { x: Int }` is a struct constraint, so it admits neither `Never` nor a union of shapes
  (§4.6). TypeScript admits both.
- Rule 2's claim that reading it as a type would lose "nothing useful" is inaccurate. A type bound
  lets a `T` value be passed where the shape is expected, and it admits unions.

**Resolution.** State these limits in Rule 2 and drop "nothing useful is lost". Consider letting
`C?` be the condition "`None`, or meets `C`" (R1 makes this local).

### 12. Exact matching has gaps

- `_ == T` is allowed only at the top, so a nested exact shape (`Box<` exactly `{ id: Int }>`),
  which `case Box<{ id: Int }>:` expresses today, can no longer be written. This is another
  counter-example to "nothing becomes inexpressible".
- `case _ == Int?` can never match: a union subject distributes, and no single member equals
  `Int?`.

**Resolution.** Allow `_ == T` wherever `_ extends C` stands, and say that `_ == U` with `U` a
union needs `match (T,)`.

### 13. `X == Y` is defined as mutual `extends`, which contradicts the braces rule

Rule 7 defines `X == Y` as `X extends Y and Y extends X`. With `X == { x: Int }`, Rule 6 says the
braces after `==` are a type, but the expansion `X extends { x: Int }` reads them as a constraint.

**Resolution.** Define `==` directly as type equality: the same set, after aliases.

### 14. `where` has loose ends

- The §2.2 rule makes `extends` a keyword only "after a binder's name, `_` or `infer T`". It misses
  `where` subjects (`C.Key extends …`, `keyof(A) == …`).
- "`ista fmt` moves a condition on one of the declaration's own type parameters inline" can't apply
  to `==`, which has no inline form. Nor can it apply to a bound naming a later parameter without
  reordering explicit type arguments.
- Proposal 12's "one home for each kind of requirement" bullet (single-parameter conditions never in
  `where`) is contradicted by `where C.Key extends …`. Say that proposal 22 replaces it.
- Proposal 22 lands first, so it must say whether it ships `keyof(X) == keyof(Y)` and its body facts
  (proposal 12 §4: "`Y[I]` defined for `I in keyof(X)`"), or only the clause and `T.Key` subjects.
  Otherwise neither proposal owns that rule.

### 15. What a case's type knows after `case _ extends C:` is unstated

§4.6 states that for `case struct …:` "the subject written as a type parameter meets the
constraint" in the case's type. Rule 6 says `case struct` becomes an instance of the general rule
but never states the general fact. Does `T` in `case _ extends Stringable: Show<T>` meet
`Stringable`? Is `T` in `case _ extends Int?:` below `Int?`? The filter idiom needs both.

**Resolution.** State it for every top-level `_` condition.

### 16. Entry forms are under-specified

- `x in U` is a new entry form. It is missing from Rule 1, from "What changes" and from the
  implication rules: does `x := "draft"` imply `x in Status`, and does `x in Status` imply
  `x: Status`? "Write it with values of that member" names no way to get such a value, since the
  member is anonymous.
- `case { id: infer K }` binds `K` through a fitting entry, and Rule 6 says destructuring is exact.
  State that `K` is the field's type as it is. Then `id := infer K` is a second spelling of the
  same thing.
- The braces after `:=` take a type. Rule 8's table doesn't list that position.

### 17. The meet rule for mixed `:` and `:=` parts is undefined

Rule 4 says a meet's field meets `x := T` "when they meet to exactly `T`". If one part has
`x: Int`, its field type is only bounded, not known, so "meet to exactly" can't be computed for
`T & U` with `T` `{ x: Int }` and `U` `{ x := Int }`.

**Resolution.** A meet's field is exact if any part's entry is exact, and otherwise bounded by the
meet of the bounds.

### 18. Rule 8's table contradicts itself on `{}`

Row 1 rewrites a struct constraint written `struct { … }` to `{ … }`. Row 2 refuses `{}` as "any
struct". So `T extends struct {}` gets rewritten to the refused form. Also, `p: struct {}` (the
empty shape type) and `T extends struct {}` (any struct) look alike.

**Resolution.** Make `T extends struct {}` and `T extends {}` errors that suggest `struct`, or
rewrite both to `struct`.

### 19. A semantic change sits in the implementation notes

"The kind bound, added today for associated types and entries only, is added in that one place."
If the one place is the shared satisfaction check, type parameters and `infer` variables gain an
implicit `DataKind<"simple">`. That would bar live types from every generic, which is a major
behaviour change.

**Resolution.** Contracts carry semantics: say in the Rules which binders get the implicit kind
bound.

## Nits

### 20. Examples break the spec or the proposal's own rules

- `Number` (`S extends { price: Number }`, `case _ extends Number:`) is defined nowhere in the spec
  or std. The rules depend on whether it names a trait or a type.
- `fn index<C extends Container>(c: C) … where C.Key extends Stringable`: `Container<T, C = Self>`
  (§8.4) has no `Key`, and its `T` has no default. The same example appears in the behaviour table.
- In Rule 8's `IdOf`, `case _ == struct { id: Int }: "exact shape"` is unreachable, because the
  case before it, `{ id: infer K }`, matches that shape first.
- `K in keyof(S) extends Stringable` (Rule 1) is always true, since keys are String literals. Pick
  a condition that can fail.

### 21. `extends any(C)` beside `extends C` is a trap

Decision 9 keeps both, which is fine. A hint where a body uses no static member and no `any(C)`
value is cheap and would steer readers. That gets more important given finding 9.

### 22. `S in U extends T`, with `T` a type, is a second spelling of `S in U'`

Here `U'` means the members of `U` that fit `T`. Restrict `extends` beside `in` to traits and
struct constraints, or let the formatter fold it.

### 23. Parentheses around braces where a condition stands are unspecified

`T extends ({ x: Int })` isn't covered. §8.3's "parentheses group types" suggests it is a shape,
or an error.

## Root causes

**R1. Meaning moved from spelling to position and resolution (findings 1, 2, 3, 6, 11, 13, 18,
23).** The proposal makes `{ … }` and `struct { … }` mean the same thing and lets position decide.
It reads names "through aliases", and lets `case X:` choose its relation by what `X` resolves to.
Each choice is locally reasonable. Together they mean a reader, a substitution or a formatter must
know where it is and what a name resolves to before it knows the relation. That is the
"one representation per meaning; no punning" rule this codebase states. The simplest repair is
that **what is written decides**. A literal `{ … }` in a condition position is a constraint.
Every name, and anything spelled with a type keyword, is a type. `case P:` has one relation. That
deletes the alias rule, the union special case and the shorthand rule, and half of Rule 8.

**R2. Type `match` keeps a different relation from values and peers (findings 2, 12, 15).** Form
matching plus an exception for refined types already approximated fitting. Adding `_ extends` and
`_ ==` beside it leaves three relations where two are enough (fits and exact). Most of Rule 6's
extra machinery exists to bridge that gap.

**R3. The struct-constraint entry is its own mini-language (findings 3, 4, 5, 16, 17).** Entries
have their own relation spellings (`:`, `:=`, `in`), their own access notion ("read-only"), and
their own implication and meet rules, parallel to binders and trait fields. Treating an entry as a
binder condition whose subject is `S["x"]` reuses Rule 1's grammar, Rule 7's `==`, §5.2's `S[K]`
typing and the one satisfaction check. Read-only and writable then follow from the type instead of
being stated.

**R4. The grammar was unified, the semantics table was not (findings 7, 8, 10, 19).** "One binder
grammar" is true of syntax. What a condition does (requirement, test, filter, inference bound),
whether a default applies, and what a bound may name still vary by position, and the proposal
leaves them implicit. A single table of position × effect, plus the inference-order fix, would
make the one grammar also one meaning.

**R5. The seam with proposal 12 isn't owned (findings 6, 14).** The spelling of product
constraints and the `keyof(X) == keyof(Y)` rule sit between the two proposals. Settle both in
proposal 22, since it lands first and restates proposal 12.
