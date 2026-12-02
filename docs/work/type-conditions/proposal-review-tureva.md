---
description: cold review of proposal 22 (type conditions) as a language design — soundness, consistency, contradictions with the spec and proposal 12; read before revising proposal 22 or writing its plan
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-02
last_updated: 2026-12-02
tags: [review, proposal, type-conditions, generics, type-match]
---

# Review: proposal 22, type conditions

```
REVIEW: plan (language proposal)
VERDICT: changes required
```

Read this as a second opinion, not as instructions. Check each finding against the spec yourself and
decide. The proposal's direction is sound: one binder grammar, one word for "at least", and `:=` for
the writable entry are improvements. The findings below are about contradictions and gaps in how
it gets there. None reopens a human decision unless that decision is itself the cause, and those are
marked.

Counts: 0 blocker, 8 major, 9 minor, 4 nit.

## Findings

### Major

**M1. Rule 3's inference table contradicts §8.1's settling order.**
§8.1 says a written literal gives a parameter its *base*, and "where an upper bound refuses the
base, rule 4 settles on it", with the example `h(1, fn(n: Int - 0) -> Int)` giving `T = Int - 0`,
the bound and not the literal. Under that rule `tag("draft")` for `fn tag<T extends Status>` gives
`T = Status` and `Box<Status>`, not `Box<"draft">`. It is the same mechanism as the `pick` row,
which the proposal does settle on the bound. "The literal stays (rule 3)" is a new settling rule,
and Implementation notes says "no new settling rule".
*Resolve:* pick one. (a) Keep §8.1 and fix both tables (`tag("draft")` is `Box<Status>`). (b) Add a
settling step: where the bound refuses the base, try the literal's own type. That changes the `h`
example to `T = 1`, so state that change and say why. (b) is what a TypeScript reader expects.

**M2. Type `match` ends up with three relations where two would do: form-exact, `extends` and
`==`.** *(Root cause RC2.)*
`case P:` already isn't exact at the top. A literal meets its base's case and a difference meets its
left side's (§4.6), so it is a partial `extends`. Exit-outcomes' own example, `case String: T`, is
already TypeScript's `Extract`, which Rule 6 presents as the new `case _ extends String: T`. Two
spellings with almost the same meaning invite the reader to look for a difference that only shows
in corner cases (`Box<"a">`). Under distribution, a no-`infer` pattern that is a union (`case
Status:`, `case Int?:`) can never match, because each distributed member differs from the union.
*Resolve:* make `case P:` match by fitting, with each `infer` variable binding the subject's part
standing at its position (see M3), and keep `case _ == T:` for exact. This deletes the "refines at
the top" exception, the dead union patterns and the need for a top-level `_ extends` (it equals
`case C:`). `_` and `infer V extends C` stay. Behaviour change: `case Box<String>:` now takes
`Box<"a">`, which is what TypeScript does.

**M3. `infer` under a fitting relation has no defined answer, which is the proposal's own
objection.**
Rule 6 keeps destructuring exact because "under subtyping `infer` would have several answers". Yet
its headline example, `case { id: infer K }:`, puts `infer` inside a `:` entry, which Rule 4 makes
*fitting*. `K` could then be `Int`, `Int?`, `any(Stringable)` and so on. The same holds for `case _
extends Box<infer V>:` and for proposal 12's `tuple { 0: infer H, [_]: C }` once restated.
*Resolve:* one rule: an `infer` variable binds the subject's part standing at its position, as it
is. Then the surrounding relation (fits, or `==`) is checked with that binding. This is
TypeScript's behaviour and makes M2's simplification safe.

**M4. What braces mean depends on alias bodies and on enclosing syntax, so local reasoning is
lost.** *(Root cause RC1; partly caused by Decision 6, "through aliases".)*
- **It contradicts Rule 8.** `ista fmt` writes `type P = struct { x: Int }`, and the keyword is
  meant to show the exact, closed form. But `T extends P` is the *open* constraint.
- **Editing an alias body silently changes every bound that uses it.** Changing `type P = { x: Int
  }` to `type P = Point` turns `T extends P` from an open constraint, met by any struct with `x`,
  into a type bound met only by `Point`.
- **Recursive shape aliases break.** `type List = { head: Int, tail: List? }` (§4.6) makes `T extends
  List` a constraint whose entry `tail: List?` is a union holding a shape in a condition position.
  Rule 2 makes that an error, or leaves it undefined.
- **Same text, two meanings in one case.** In `case Array<{ x: Int }>:` the braces are a condition.
  In `case _ extends Array<{ x: Int }>:`, and in `T extends Array<{ x: Int }>`, they are the shape
  type.
- **Entries are undefined.** `x: { a: Int }?`: is it a union of a constraint (an error) or a
  shape?

*Resolve:* define "condition position" syntactically, from what is written:
- braces or `struct {…}` written directly after `extends`;
- an entry's operand;
- a pattern position that no `extends` encloses.

An alias always names its type. For a *named* open constraint, use the construct that already
exists for named field contracts, a trait with fields (M5), rather than alias transparency. If
Decision 6 stays, at least specify recursion, unions in entries and the Rule 8 conflict.

**M5. Two read-only field contracts give `x: Int` two meanings.** *(Root cause RC4.)*
§8.2 Fields: a trait's `value: Int` is read-only, requires the *exact* type, is met by getters and
fits any type. After Rule 4, a struct constraint's `x: Int` is read-only too but *fitting*, and fits
struct types only. §8.2's distinction, "a struct constraint states a struct's own fields instead,
which generic code may also write", becomes false for `:`. The read-only argument for fitting
applies to trait fields just as much.
*Resolve:* give trait field requirements the same fitting meaning, with one definition of "a
readable field fitting `C`" shared by both. Keep what only the struct constraint adds: stored,
enumerable fields (`keyof`, mapped types, loops), `:=` writes and `[_]`. Update §8.2's sentence.

**M6. One grammar everywhere, but no table of what each part means at each site.** *(Root cause
RC3.)*
`Name [in U] [extends C] [= D]` "each part optional" at every binder leaves these open:
- What a default means on `infer`, on `_`, or on a mapped or loop key.
- What `case _ in Status:` means on a distributed subject.
- Whether a condition on a mapped or loop key (`[F in keyof(S) extends "a" | "b"]`, `for K in
  keyof(S) extends …`) is a *requirement*, an error when some key fails, or a *filter* that skips
  that key, as TypeScript's `as` clause does. That is a large semantic fork the proposal doesn't
  take.

*Resolve:* add one table (site × part → requirement / test / filter / error). Make meaningless
parts errors (for example `= D` only on declared parameters and associated types).

**M7. `==` is under-defined where the proposal relies on it.**
- **Distribution.** Union subjects distribute, so `case _ == Status:` never matches: each member
  is a literal, not `Status`.
- **Two definitions.** `where X == Y` is "X extends Y and Y extends X", which is set equality.
  `x := Int` is "exactly, after aliases". They disagree on §4.2's "two forms of one set",
  `(Int, String) | (Int, Bool)` against `(Int, String | Bool)`: set-equal, but converting between
  them rebuilds the value. That matters for `:=` writes.
- **`infer`.** Whether `infer` may stand inside `_ ==`'s operand is not said.

*Resolve:* one definition, identity after normalization, used by `==`, `:=` and `where`. `case _ ==
T:` matches the subject whole, without distributing, as `match (D,)` does. Say whether `infer` is
allowed there.

**M8. "A fitting field is read-only" needs its full scope stated, or `:` is unsound.**
A write is more than `s.x = …`. It also includes:
- `&s.x`;
- compound assignment;
- nested writes, `s.x.y = …`;
- `&self` methods on the field. With entry `items: Array<Int?>` and an actual `Array<Int>` field,
  `s.items.push(none)` breaks the value.

*Resolve:* cite §4.2's existing "read only" rule for meet and difference parts, and confirm it
covers borrows and `&self` calls. If it doesn't, extend that one rule rather than restating it
here.

### Minor

**m1. The rationale for keeping `extends any(C)` beside `extends C` is inaccurate.**
§8.3 Calls says "an `any` type meets its own traits", so `extends C` admits `any(C)` too. What
differs is that `any(C)` is a *type* bound, so it steers inference (Rule 3). `f(1, "a")` for
`fn f<T extends any(Stringable)>(a: T, b: T)` silently boxes into `any(Stringable)`, where
`extends Stringable` reports the mismatch. *Resolve:* fix the text. Document that inference
difference, or have fmt or lint hint `extends C`. Decision 9 stands.

**m2. The exact relation is spelled three ways, and entries repeat a binder form.**
Exactness is `==` in `where` and `case`, and `:=` in entries. The `x in Status` entry is redundant:
`<K in Status, S extends { x := K }>` says the same with forms that exist anyway. *Resolve:* drop
the `x in U` entry. Consider spelling the exact entry `x == T` to match Rule 6's grid, or justify
`:=` against its "assign" reading for Go and Python readers.

**m3. The contextual-keyword rule misses `where` subjects.**
`extends` is a keyword "only after a binder's name, `_` or `infer T`", which doesn't cover `where
C.Key extends …` or `where keyof(A) extends …`. *Resolve:* add "after a `where` subject", in Rule 1
and in §2.2.

**m4. "fmt moves own-parameter conditions inline" can't always apply.**
These have no inline form:
- `where T == U`: the binder grammar has no `==`;
- a condition naming a later parameter, since `in U` may name only earlier ones.

Accepting both spellings also weakens proposal 12's "one home for each kind of requirement".
*Resolve:* fmt moves only what Rule 1 can express inline. `where T == U` on the declaration's own
parameters is an error suggesting substitution.

**m5. "A default meets its own conditions, checked where it is declared" can't hold when either
side names another parameter.**
Examples: `<A, B extends A = Int>`, or a self-referential default (`struct Tag<T = Array<Tag>>`).
*Resolve:* check at the declaration when both sides are closed. Otherwise check where an
instantiation fills the default.

**m6. The spec-change list and migration rule miss what relied on exact entries.**
Missing sections:
- §4.2: a meet's field may be written "unless a struct constraint names the field". It should now
  say a `:=` entry.
- §5.2 Key types: `S[K]` is `Int` "under `S is struct { a: Int, [_]: Int }`". With fitting entries
  it stays opaque.
- §8.2 Fields: the sentence M5 cites.
- §9.2: the struct-constraint kind wording.

Migration: "`:=` only where code writes the field" also misses code using `S[K]` or `S["x"]` where
the type must be exact: map keys, `&`, handles, equality with a concrete type. *Resolve:* add these
sections. Widen the migration rule to "where a write or an invariant position uses the field".

**m7. `&` mixes the type meet and the conjunction of conditions under a precedence that puts a
condition inside a union.**
`T extends Int | None & Stringable` parses as `Int | (None & Stringable)`. The §4.2 change, "`any(X
& Y)` joins traits as after `extends`", now imports types into `any`. *Resolve:* a trait or
struct-constraint operand of `&` must stand at the condition's top level (an error otherwise, with
a hint). Keep `any(…)`'s wording as "traits".

**m8. The `DataKind` implication is stated as if general.**
"`DataKind<K1>` implies `DataKind<K2>` when `K1` fits `K2`" sits under "a union in a trait's
argument is one type". For other traits the implication follows the trait's derived variance
(§8.3), not fitting. *Resolve:* say this is `DataKind`'s own derived rule (§8.4), and that other
traits relate by §8.3.

**m9. `T extends {}` is unspecified.**
Rule 8 excludes `{}` as a spelling of "any struct" because of its TypeScript meaning, but doesn't
say what `{}` after `extends` is. *Resolve:* make it an error suggesting `struct`.

### Nit

**n1.** `Number` (`price: Number`, `case _ extends Number`, `Box<_ extends Number>`) is defined
nowhere in the spec or the std. Whether it is a trait or a type is exactly what decides what
`extends` means. Use a real type (`Int | Float`) or a real trait.

**n2.** In Rule 8's example, `case _ == struct { id: Int }: "exact shape"` is unreachable, since
the case before it, `{ id: infer K }`, already matches that shape. Put the exact case first.

**n3.** `K in keyof(S) extends Stringable` is vacuous: keys are string literals, always
`Stringable`. Use a condition that can fail.

**n4.** `extends` and `in` are called "the loosest operators in a type". They are binder and
condition syntax, not type operators, so state their precedence in the condition grammar (§8.1),
not in §4.2's operator list.

## Root causes

- **RC1: meaning decided by name resolution, not by syntax** (M4, M5, m1, n1).
  - What `extends C` asks (inclusion, trait, constraint), whether it steers inference, and what
    the body may do with a `T` all depend on what `C` resolves to.
  - Braces depend on position and on alias bodies. `case X:` depends on whether `X` is a trait or
    a type.

  Each choice is defensible alone. Together, a reader can't interpret a bound without chasing
  declarations, and an edit to a distant alias or trait changes a bound's meaning silently.
  Contain it by making every resolution-dependent switch visible in the syntax: braces only where
  written, named constraints as traits.
- **RC2: type `match` keeps "exact form" as its default relation and adds fitting and equality
  beside it** (M2, M3, M7, n2). The proposal argues for exactness from `infer`'s ambiguity, which
  binding the subject's own part solves (M3). With fitting as the default, the case relations
  shrink to one plus `==`, and the "refines at the top" exception disappears.
- **RC3: unified at the grammar, not at the semantics** (M6, m3, m4, m5). "One binder grammar" is
  a parser claim. What each part means at each site (requirement, test, filter, iteration) is the
  language claim, and it isn't tabulated.
- **RC4: fitting entries were introduced without auditing what relied on exactness** (M5, M8, m6,
  M3). Exactness was load-bearing in §4.2 meet writes, §5.2 `S[K]`, §8.2's trait/constraint split
  and `infer` binding. Each needs restating, not just the write rule.
- **RC5: claims and examples written from intent rather than checked against the spec**
  (M1, m1, n1, n2). The inference table, the `any(C)` rationale, `Number` and the dead example
  case each conflict with existing rules. Before approval, run each example through the spec
  rules it cites.

## Proposal 12 interaction

The proposal is compatible with proposal 12 once M3 is fixed: `tuple { 0: infer H, [_]: C }` binds
`H` under a fitting entry. Two more points for the restatement:
- Proposal 12's "one home for each kind of requirement" becomes a formatter rewrite under Rule 7
  (m4).
- `A extends tuple { [_]: Stringable }` makes element reads fitting and read-only. Any proposal-12
  example that writes `args[i]` needs `[_] := T`.
