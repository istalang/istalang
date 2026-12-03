---
description: cold language-design review of proposal 22 (type conditions), fourth round on the revision at 5f0689fb8 (one condition grammar, bare form, `exactly`, `_`) — status of each third-round finding, new findings ranked by severity, root causes; read before revising proposal 22 again or planning its implementation
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [review, proposal, type-conditions, generics, language]
---

# Review: proposal 22, type conditions (round 4)

REVIEW: plan (language proposal, no code)
VERDICT: changes required (one major causes a regression, one is a soundness hole; both are
text-level fixes)

Checked against `docs/spec/` (§4.3 and §7.1 for widening; §8.1–§8.3) and proposal 12. This is a
second witness, not a ruling. Check each finding against the spec yourself; the decision on each
one is yours.

Counts: 0 blockers, 3 major, 5 minor, 4 nits.

The revision delivers what the earlier rounds asked for:
- one condition after every subject, with entries, trait fields and pattern positions included;
- `exactly` as one identity word;
- `_` as an anonymous `infer`;
- the widening fallback;
- discriminant narrowing.

Every round-3 finding is resolved. The new problems come from three places:
- **The widening rule.** It was stated as broadly as my round-3 R1 phrased it, and that phrasing
  was too broad (new 1).
- **Union conditions.** They reopen what decision 20 closed (new 2).
- **Syntactic special cases.** A handful of them contradict the proposal's own invariant, "a name
  is a trait or a type by its declaration" (new 3, 4, 5, 6; R3).

## Round-3 findings: status

| # | Finding | Status |
| --- | --- | --- |
| 1 | A `let` from an open entry can't be reassigned | **Resolved**, but too broadly (new 1) |
| 2 | A `within`-bounded value can't reach a trait-bounded callee | **Resolved** (Rule 3's fallback) |
| 3 | Entries have two spellings for exactness and inclusion | **Resolved** for entries (`x: <condition>`, `exactly`). `where` keeps `==` (new 6), and `ista fmt` keeps both forms (new 7) |
| 4 | `infer` through a trait's arguments cites a rule needing a target | **Resolved** (declared instantiations, the most precise one) |
| 5 | "A literal pattern" doesn't say whose literal | **Resolved** (a field every member names). It exposes new 2 |
| 6 | Trait fields: forms, `Self["x"]` without a struct, "named form" | **Resolved** (`within`/`in`; `T["x"]` is the readable member; a named writable set is left for later) |
| 7 | `Int? & Status` example is `Never` | **Resolved** |
| 8 | Rule 1's form lacks `gives`/`takes` and `...` | **Resolved** |
| 9 | "`|` inside one relation" wording | **Resolved** |
| 10 | Hint for `extends` before a shape alias | **Resolved** as a hint. The refusal itself is new 5 |

## Major

### 1. Widening now applies to type parameters, which breaks ordinary generic code

Rule 3 and the §7.1 change say: "a type known only to be within a bound widens to it wherever a
literal widens to its base". A type parameter `T: Int` is such a type. Literals widen in a `let`
(§7.1) and in agreeing values with no expected type (§4.3), so:

```ista
fn largest<T: Int>(xs: Array<T>) -> T:
    let best = xs[0]          # widens to Int
    for x in xs:
        if x > best: best = x
    best                      # refused: an Int is not a T
fn both<T: Status>(a: T, b: T) -> Array<T>:
    let pair = [a, b]         # Array<Status>, not Array<T>
    pair                      # refused
```

No peer widens a type parameter this way (Kotlin, Scala and TypeScript keep `T`). Entries have the
same defect in a milder form. Rule 4 allows `s.title = t.title` under any entry. But a swap through
a temporary, `let tmp = s.a; s.a = t.a; t.a = tmp`, now fails: `tmp` is the bound, not `S["a"]`.

My round-3 finding 1 asked only for entry types. My round-3 root cause R1 then generalized it to
"a type within a bound", and that generalization caused this. The literal analogy fails because a
literal type is never a declared type that code must round-trip. A type parameter and `S["x"]` are
exactly that.

**Fix.** Use what §7.1 already has: "type arguments decided by use".
- A `let` initialized with an opaque entry type takes the narrowest type its uses allow:
  - `S["a"]` while only `S["a"]` values are assigned, so the swap works;
  - the bound once an `Int` is assigned, so `p = p + 1` works;
  - an error only when it is both assigned an `Int` and written back into an `S["a"]` place.
- Type parameters never widen in a `let` or a join.
- Inference's fallback for calls (`max(xs)`, `X = Int`) stays. It is a separate rule and is
  correct.

### 2. Union conditions let a union reach a struct constraint, which decision 20 forbids

Decision 20 says a union never meets a struct constraint. But Rule 2 meets a union condition
"member by member: each member of the subject meets one of its members", and nothing stops two
subject members from meeting the same struct-constraint member:

```ista
fn f<S extends { x: Int } | None>(s: S) -> ...:
    if s != none:
        struct{...s, x: 0}    # the body holds "the member { x: Int }"
f(p)                          # p: Point3 | Pixel | None — each member meets one condition member
```

After `!= none`, Rule 2 leaves the remainder "keeping its condition" `extends { x: Int }`. In this
call the remainder is `Point3 | Pixel`, a union, which decision 20 says can't meet that condition.
The body may then spread it, loop over its fields or take `keyof` of it. Those are the uses Rule 2
itself says "need a member first". The narrowed remainder doesn't meet the condition the body
relies on, so this is a soundness hole. It also undercuts the discriminant example: a subject
`Circle1 | Circle2 | Rect` narrows by `kind == "circle"` to a union.

**Fix.** Apply decision 20 per member: each struct-constraint member of a union condition is met
by exactly one member of the subject. `Item | None` still meets `{ id: Int } | None`, and
`Point3 | Pixel | None` doesn't. The other choice is to drop decision 20 and type every narrowed
member as a possible union, which keeps spreads and `keyof` out of reach after narrowing. The
first fix is one sentence; the second reverses a decision.

### 3. A bare form naming a parameter is an error, though Rule 2's own invariant makes it unambiguous

The bare table makes `T: P`, `next: S?`, `value: V` and `type Key: Self.Other` errors "naming
`within`: its kind is not known where it is written". Rule 2 says, a few lines later, "a name is a
trait or a type by its declaration, and no substitution turns one into the other". A type
parameter, an associated type, `S["x"]` and an `infer` variable are declared as types. So the bare
form reads them as `within`, the same as every other type, and the error then suggests exactly
that reading:

```ista
fn upcast<U, T: U>(t: T) -> U: t            # error: "write T within U"
S extends { next: S? }                       # error: "write next: within S?"
```

`<T: U>` is Kotlin's and Swift's spelling of exactly this bound. `next: S | null` is TypeScript's
natural spelling of a recursive record. Both are the spellings users bring, and the migration list
has to rewrite every such entry. The usual reason for an error like this is that `P` might later
become a struct type the user expected to be open. But Rule 2 already reads bare braces as a type
and handles that habit with a hint at the misuse (Rule 8), so this one case doesn't need its own
rule. This challenges decision 21.

**Fix.** Delete the fourth row of the bare table. A bare form whose `X` is a type, a parameter
included, reads `within X`. Keep Rule 8's hint for the "expected it open" habit.

## Minor

### 4. A struct type's fields are the one type position that refuses a condition

Rule 1 claims "one condition grammar at every site". In practice:
- Rule 6 gives every type position in a pattern a condition (`Box<within Int?>`,
  `case (within Int, exactly String):`).
- Rule 2 does the same inside operands (`T within Box<extends { x: Int }>`).
- `_` stands in any type position, struct-type fields included (`struct { x: Int, y: _ }`).
- `infer` stands there too (the behaviour table's `case { id: infer K }:`).

Yet Rule 4 says a struct type's field is "a type or `_`, never a keyword", and the bare table makes
`T: { x: within Int }` an error. So `y: _` is allowed but `y: within Int` isn't, although `_` is
"an anonymous `infer`" and `infer Y within Int` is allowed there:

```ista
case struct { x: Int, y: _ }:          # valid
case struct { x: Int, y: infer Y }:    # valid?
case struct { x: Int, y: within Int }: # error, "naming extends"
```

**Fix.** Make a struct type's field a type position like a type argument. It then takes `_`,
`infer` and conditions in operands and patterns. A struct type and `extends { … }` then differ in
one thing only, width. Rule 4's "never a keyword" sentence and the last row of the bare table both
go. The rule gets shorter, not longer.

### 5. `extends Point` is accepted, `extends` an alias of `Point` is refused

`extends` takes "a declared struct", reading its fields through `within`, "as TypeScript reads
`extends Point`". An alias of a struct type, and by the table's "another type" row an alias of
`Point` itself, gets the "a type" error. That breaks §8.1's "an alias is the type it names". It is
also not what TypeScript does: there, `extends` reads an interface and a type alias alike.

```ista
type Pt = Point
fn f<T extends Point>(t: T)       # valid: Point's fields, open
fn g<T extends Pt>(t: T)          # error
```

Rule 2's "Why two relations" argument is about type parameters, whose top isn't known where the
condition is written. Aliases are resolved there, so the argument doesn't cover them.

**Fix.** `extends` takes any struct type known where it is written: a declared one, braces, or an
alias of either. It reads the fields through `within`. Only types that aren't known there
(parameters, associated types) get the error.

### 6. `where` is a second condition grammar: `==` for `exactly`, and no bare form

Rule 7 makes `where` "an expression language over types, not Rule 1's condition". Its forms are
`extends`, `within` and `in`, which are Rule 1's words. Identity is `==` there but `exactly`
everywhere else (the grid has to footnote it), and the bare form is refused. Yet `where T: Display`
is the Rust and Swift spelling, the very peers Rule 7 cites.

```ista
fn f<A: Keyed, B: Keyed>() where A.Key == B.Key       # identity, spelled ==
S extends { k: exactly Int }                           # identity, spelled exactly
fn g<K: Keyed>() where K.Key: Comparable               # refused, the Rust/Swift spelling
```

**Fix.** Make a `where` condition a subject followed by Rule 1's condition, the bare form
included. Spell identity one way. Either `exactly` everywhere (`where A.Key exactly B.Key`), or
`==` everywhere, with `case == struct { … }:` and `x: == Int`. The one parser in the
implementation notes then serves `where` too.

### 7. `ista fmt` keeps both forms, so every site has two spellings and no canonical one

"`ista fmt` keeps the form written." So `T: Comparable` and `T extends Comparable`, and `x: Int`
and `x: within Int`, coexist in one codebase with no normal form. That is a double standard the
formatter could remove for free (round 2's proposal already canonicalized `case _ within T:` to
`case T:`).

**Fix.** `ista fmt` writes the bare form wherever it reads the same, and the keyword only where
the bare form would read otherwise: `extends` before a struct type, and `exactly` and `in` always.

### 8. The TypeScript habit `case { id: infer K }:` fails silently

Bare braces in a case are a struct type, so `case { id: infer K }:` matches only a struct type
with exactly one field, `id`. In TypeScript the same text is the open test. Rule 8's hint fires
when a value is passed to a struct type; a case that doesn't match is silent and falls through to
the next case or `Never`. The behaviour table lists this very case as "no match".

**Fix.** Warn on a case whose pattern holds a bare struct type with an `infer` or `_` inside,
suggesting `case extends { … }:`. A struct type of unknown field types matched by exact width is
rarely what was meant. The warning can be dropped with `case within struct { … }:`, which states
the intent.

## Nits

### 9. Rule 1's site table offers trait fields `extends` and `exactly`

The "an entry, a trait field" row lists `x: extends C` and `x: exactly T`. Rule 4 makes both errors
in a trait field. Split the row, or add "(entries only)".

### 10. "A trait condition stays a check" vs Rule 3's fallback

Rule 3 now falls back to a bound "where the type itself fails a condition", trait conditions
included. So a trait condition does steer which candidate inference settles on. Say "never adds a
bound", not "stays a check".

### 11. The migration of `case { … }:` vs the behaviour table

The migration says `case { … }:` → `case extends { … }:`. The behaviour table says the one corpus
test using it means exactness (`case exactly struct { … }:`). Name both outcomes in the migration.

### 12. `T: Point` with a non-generic `Point` admits only `Point`

`within` a type with no proper subset but `Never` makes the parameter a second name for the type.
That is the reason Rule 1 gives for refusing `exactly` on a binder. Kotlin and Swift users write
`<T: Point>` expecting subtypes. Give the same hint (use `Point`, or `extends Point` for the open
fields).

## Root causes

**R1. Widening was specified by analogy, not by the property needed (new 1).** What the entry case
needed was "a local can hold both the field's values and its bound's values". The literal analogy
gives that for a literal type, which nothing round-trips. It gives the opposite for a type
parameter or `S["x"]`, whose identity code relies on. §7.1's "decided by use" states the property
directly and already exists. My round-3 R1 proposed the analogy; that proposal was wrong in its
generality.

**R2. "Who meets a struct constraint" is decided at the top of a condition, not at each struct
constraint (new 2).** Decision 20 is enforced where the condition is a single struct constraint and
skipped where the struct constraint is a member of a union condition. A membership rule applied at
every struct-constraint occurrence, wherever it stands, closes it.

**R3. Syntactic exceptions outlived the invariant that made them unnecessary (new 3, 4, 5, 6).**
Rule 2 now says a name is a trait or a type by its declaration, and that is the whole
disambiguation the grammar needs. The bare form's parameter error, the "never a keyword" struct-type
fields, the alias refusal after `extends` and `where`'s separate grammar each predate that
invariant, or patch around a problem it already solves. Each exception is a place where "one
condition grammar at every site" (decision 4) isn't true. Removing them shortens the proposal and
the parser.
