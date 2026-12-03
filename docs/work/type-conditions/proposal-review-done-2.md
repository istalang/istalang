---
description: second cold review of proposal 22 (type conditions) at 95af16c78 (braces always shapes, bare form by kind, any meets the converted trait, getter requirements by inclusion) — status of the first review's findings, new findings ranked by severity, root causes; read before revising proposal 22 again or writing its spec changes
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [review, proposal, type-conditions, generics, shapes, language, spec]
---

# Review: proposal 22, type conditions (cold, round 2, at 95af16c78)

```
REVIEW: plan (language proposal, no code)
VERDICT: changes required — 2 major (both small text changes), 6 minor, 4 nits
```

This is a second witness, not a ruling: check each finding against the proposal and the spec
yourself and decide.

The revision removes the biggest structural problem (braces whose kind depended on context), and the
bare form now reads every operand by what it is. What remains comes mostly from one habit: keeping old
or redundant spellings as accepted grammar.

## Status of the first review (`proposal-review-done.md`)

| # | Finding | Status |
| --- | --- | --- |
| M1 | "Struct type" undefined for declared generic/shared/extern structs; examples broke the bare table | **Fixed**: every type reads `within`, a declared struct included; shared/extern convert to neither |
| M2 | `any(C)` "meets its shapes"; `p: Priced` suggested a non-equivalent fix | **Fixed**: `any` meets the converted trait only; suggestion order and "read-only" label |
| M3 | Braces' kind by context; five spellings for two concepts | **Fixed**: braces always a shape, `struct { … }` always a type, `{}` the empty shape |
| m1 | `&` vs `and` depended on kinds; mixed bare `&` unspecified | **Fixed**: bare `&`/`\|` read part by part |
| m2 | Trait-field sections left contradicting | **Fixed**, except §4.2 (new minor 3) |
| m3 | "Shape" rename touched ~19 unlisted files | **Fixed**: listed, plus the code rename as its own structural step |
| m4 | Two contradictory sentences on `exactly` | **Fixed** |
| m5 | Shape variance and `infer` through a shape undefined | **Fixed** |
| m6 | Struct → shape conversion ignored visibility and annotations | **Partly**: visibility fixed; annotations still unclear (new minor 6) |
| m7 | `where` grammar undecided | **Open** by decision 21 (proposal 12) |
| n1 | Non-canonical examples | **Fixed** |
| n2 | `T: _` and `infer V: X` exist only to be rewritten | **Open**; widened by new major 1 and new minor 1 |
| n3 | §2.2 word count | **Fixed** |
| n4 | Struct-as-shape and braces' kind stated several times | **Fixed**: §8.5 is the one home |

## Major

### 1. `x: T` inside a trait is kept as a second spelling of a getter requirement

*Principle: one shape per concept; meaning set by spelling, not context (the rule this revision applied to braces).*

Rule 1: "`price: Int` in a trait is accepted as that getter requirement (a type only, no condition),
and `ista fmt` writes it as the getter." The same text now has three meanings, chosen by the
enclosing keyword:

```ista
struct P { price: Int }    # a stored field, exactly Int, writable
shape  S { price: Int }    # a condition: stored, within Int, writes need `exactly`
trait  T { price: Int }    # a getter requirement, met by any `.`-read Int (inclusion), never written
```

The validity of the text also changes with the keyword: `price: Comparable` is a valid shape member
and an error in a trait. This is the context-dependence the revision removed for braces, brought back
for members. The motivation, "traits have no fields", is undercut when a trait still *looks* like it
has them. The convenience saves a one-time migration of about 81 lines (10 corpus, about 71 test
strings, per the Implementation notes).

**Fix:** `x: T` in a trait is an error whose fix-it is `fn get x(self: Self) -> T`. The migration
rewrites the 81 lines once. If a grace period is wanted, limit it: a warning, with the release that
removes it named (an unbounded interim stays permanent).

### 2. Getter requirements match results by inclusion; every other requirement matches exactly

*Principle: no double standards; contain complexity — one witness rule, not one per kind of requirement.*

Rule 1: a getter requirement is met "by inclusion: a getter or field whose type is within the
required one, since nothing writes through it". §8.2 still says a type meets a trait "when functions
with the required signatures exist", which is exact matching, and the proposal leaves that rule alone.
So:

```ista
trait Priced { fn get price(self: Self) -> Int;  fn cost(self: Self) -> Int }
fn get price(self: P) -> 1: 1      # meets `price` (inclusion)
fn cost(self: P) -> 1: 1           # doesn't meet `cost` (exact signature)
```

The stated reason ("nothing writes through it") holds for every requirement's result: a result only
flows out, and §8.3 already converts "what they give into what the call gives". A getter is "a
function requirement like any other" (Rule 1), so its matching rule shouldn't be its own.

**Fix:** one witness rule in §8.2. Recommended: every requirement's result is met by inclusion
(covariant returns, as in Java, Kotlin, Swift and C#), and parameters stay as written. The getter
then needs no special case. The alternative is exact results everywhere, which refuses a field
`price: 1`. Either way, Rule 1 drops its own clause and links to §8.2.

## Minor

### 1. No stated policy for redundant spellings: some are errors, others are accepted and rewritten

*Principle: one way per problem; local reasoning.*

| Spelling | Treated as |
| --- | --- |
| `T: A and B` (both bare) | error, suggesting `&` |
| `T within A and within B` | error, suggesting `within A & B` |
| `<T: extends C>` | error |
| `T within U and Comparable` (≡ `T: U & Comparable`) | accepted, fmt rewrites |
| `T extends Comparable` (≡ `T: Comparable`) | accepted, fmt rewrites |
| `T: _`, trait `x: T`, `where T extends C` | accepted, fmt rewrites or drops |

`T: Comparable and Stringable` is just as unambiguous as `T within U and Comparable`, yet one is an
error and the other is accepted. A reader can't predict which is which, and each error is one more
diagnostic to maintain.
**Fix:** state one policy once in §8.5: *a spelling with one reading is accepted and `ista fmt`
rewrites it; an error only where the spelling's reading differs from what it says (an operand of the
wrong kind for its keyword).* Under it, the `and`-between-bare and `within … and within …` errors
become formatter rewrites, and `<T: extends C>` stays an error only if its reading is really unclear.
Major 1 is the one exception the policy should name: a spelling whose meaning depends on its
container is an error.

### 2. `extends`'s error for a `|` member suggests a form that means something else; "Point's fields, or `None`" has no spelling

Rule 3: `T extends Point | None` is "the 'a type' error, suggesting the bare form
`T: Point | None`". That bare form reads `within Point | None` (Point itself), not Point's fields. The
only way to say "a struct with Point's fields, or `None`" is to copy the field list,
`T: { x: Int, y: Int } | None`, which duplicates `Point`'s fields (DRY). The member's
`x: extends Point` has no union counterpart either.
**Fix:** either let an `extends` operand's non-condition members read by inclusion again (the
keyword already settles struct types as shapes, so nothing is ambiguous), or have the error's
suggestion spell out the field list when a struct type is among the members, and record the gap
under Left for later.

### 3. Spec sites still unlisted

- **§4.2 Type operators**: "`x.take` on `any(Takes<Int>) & any(Takes<String>)`, for
  `trait Takes<T> { take: fn(T) -> Int }`" (a trait field, now a getter) and "unless a struct
  constraint names the field" (now a shape member under `exactly`).
- **Brace struct types in examples** outside the listed §10.5–§20: §0
  (`type Data<S is struct> = { [F in keyof(S)]: S[F]? }`), §4.2 (`T = { a: Int }`, `{ a: Int? } & T`),
  §4.6 (`type Point = { x: Int, y: Int }`, DataOf's mapped case, `case _: { a: R<T> }`), §5.2,
  §6.1 (`type Point = { x: Float, y: Float }`), §6.3 (`fn f(p: { x: Int, y: Int })`, twice), §6.4,
  §8.1 (`fn f<T>(p: { x: T, y: T })`), §11.2.
- **`keyof({})`** (§5.2, §11.2: "is `Never`"): `{}` is now a shape, so it becomes `keyof(struct {})`.
- **Bare `struct`** (`S is struct` in §0, §5.2; `case struct:` in §4.6): the migration covers
  `is struct { … }` but not bare `struct`. Say whether `T: struct` is an error suggesting `{}`.

**Fix:** use `grep` as the checklist for these too, as the proposal already does for "shape": braces
after `<`, `:`, `=`, `(`; `is struct`; `keyof({`.

### 4. `ista fmt` keeps `within` after `infer V` to avoid chained colons, but writes the chain for traits and shapes

Rule 3: the keyword stays "`within` after `infer V` (where `infer K: Int` inside a member would chain
colons)". A bare trait or shape after `infer V` reads `extends`, so fmt writes
`{ id: infer K: Comparable }`, the same chain.
**Fix:** after `infer V`, fmt keeps the keyword for every relation. Simpler still: `infer V` takes
only keyword forms, and the `infer V: X` row leaves Rule 2's table.

### 5. `T: Point` and `x: Point` look open but admit only `Point`

A non-generic declared struct has no narrower instance, so `fn move<T: Point>(p: T)` admits `Point`
(and `Never`). The opening example's `move` gains nothing over `p: Point`. A Kotlin or Swift reader
expects subclasses, a TypeScript reader structural width; both are wrong here. Likewise,
`shape HasPos { pos: Point }` refuses `s.pos = Point{…}` until it is written `exactly Point`, although
no other type could be there.
**Fix:** no new rule. Add a hint: a `within` bound whose operand has no narrower type but `Never`
suggests the plain parameter type or `T extends Point` (the fields). Drop `move` from the opening
example, or show it with `extends`.

### 6. Annotated fields in the struct → shape conversion are still unclear

Rule 1: "A struct type's shape holds the fields §5.2's conversion to an anonymous struct type keeps".
§5.2's conversion keeps no subset of fields: it doesn't apply at all when any field is annotated. So
`extends Point`, for a `Point` with one `@JsonSkip` field, either is an error or keeps the unannotated
fields; the text supports both readings.
**Fix:** say which: "an error where §5.2's conversion doesn't apply", or "its visible fields,
annotations dropped".

## Nits

1. `T: _` is still accepted on a binder only for fmt to drop it (first review n2). Make it an error, or
   let it fall out of `_`'s meaning and drop the fmt sentence.
2. Only `within` operands that are `Never` "though not written so" are errors (`T: struct { x: Int } &
   struct { y: Int }`). Mixed parts that no type meets, such as `T: Point & { z: Int }`, aren't. Either
   generalize ("a condition only `Never` meets is an error") or drop the special case.
3. The shape → trait conversion of a member naming `Self` (`shape List { next: Self? }`) yields a
   getter returning `Self`, which object safety refuses. Name it beside `[_]` and `extends` members
   among the members that don't convert.
4. The opening example still shows `where K.Key extends Comparable` while `where`'s bare form is
   undecided. If proposal 12 picks the bare form, the headline example changes.

## Root causes

1. **Old or redundant spellings kept as grammar, with no policy.** Trait `x: T`, `T: _`,
   `infer V: X`, and the accepted-versus-error split for redundant joins (major 1, minor 1, minor 4,
   nit 1) each preserve a spelling case by case. One stated policy, "unambiguous redundancy is
   rewritten by fmt; context-dependent meaning is an error", decides all of them and removes
   diagnostics.
2. **A getter is called "a function requirement like any other", then given its own matching rule.**
   Fix the general rule (witness results) instead of special-casing the getter (major 2). This is the
   same step-back the revision took for braces.
3. **Spec change lists built from examples, not from a search.** The "shape" rename got a grep
   checklist and became complete. The brace types, `keyof({})`, bare `struct` and §4.2's trait field
   didn't get one, and are still missing (minor 3).
