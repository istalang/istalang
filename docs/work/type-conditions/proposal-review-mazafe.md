---
description: cold language-design review of proposal 22 (type conditions), fifth round on the revision at 13f59e9fd — status of each fourth-round finding, new findings ranked by severity, root causes; read before revising proposal 22 again or planning its implementation
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [review, proposal, type-conditions, generics, language]
---

# Review: proposal 22, type conditions (round 5)

REVIEW: plan (language proposal, no code)
VERDICT: changes required (one major, a rule to make local; everything else is minor or nit)

Checked against `docs/spec/` (§4.6 and §8.1 for variance and type match; §7.1) and against
`docs/arch/architecture.md` for the formatter's contract. This is a second witness, not a ruling.
Check each finding against the spec yourself; the decision on each one is yours.

Counts: 0 blockers, 1 major, 2 minor, 4 nits.

The proposal is now close to done:
- Round 4's three majors are fixed the way the review suggested: widening is decided by use with
  parameters never widening, at most one subject member per struct constraint, and the bare form
  reads parameters as `within`.
- The grammar is uniform at every site, `where` aside, and that exception is now argued.

The one remaining structural question is how a nested bare type in a pattern is compared: its
reading depends on its siblings.

## Round-4 findings: status

| # | Finding | Status |
| --- | --- | --- |
| 1 | Widening covers type parameters | **Resolved** (an entry `let` decided by use; parameters never widen; the swap and `best` rows are in the table) |
| 2 | Union conditions let a union reach a struct constraint | **Resolved** (at most one subject member per struct constraint). One wording edge in §4.6 (new 6) |
| 3 | Bare form refuses parameters | **Resolved** (`<U, T: U>` is `T within U`) |
| 4 | A struct type's fields refuse a condition | **Resolved** (a field is a type position; width is the only difference) |
| 5 | `extends Point` accepted, `extends` an alias refused | **Resolved** (an alias known where written reads as its struct type). Union members after `extends` are open (new 3) |
| 6 | `where` is a second grammar | **Declined, with a reason** (Rule 7's "Why its own grammar"; decision 12). Its remaining cost is carried as new 7 |
| 7 | `ista fmt` keeps both forms | **Resolved** (bare is canonical, decided by resolved names). The seam should reuse the existing one (new 5) |
| 8 | `case { id: infer K }:` fails silently | **Resolved** (a warning) |
| 9 | Trait-field row in Rule 1's table | **Resolved** |
| 10 | "Stays a check" wording | **Resolved** |
| 11 | Migration of `case { … }:` | **Resolved** |
| 12 | `T: Point` hint | **Resolved** |

## Major

### 1. A nested bare type's reading depends on whether a sibling holds `infer`, `_` or a trait

Rule 2 reads "a bare form on the largest type written". `case Box<Int?>:` is
`case within Box<Int?>:`, so `Box`'s variance compares the argument. A bare type alone at a
position reads `within` at that position, which ignores variance (Rule 6: `case Box<within Int?>:`
"differs from `case Box<Int?>:` where `Box`'s argument is invariant"). Once a sibling holds a
condition, the whole pattern is no longer "a type". So the other arguments drop to their own
positions and stop being compared by variance:

```ista
struct Conv<A, B> { to: fn(A) -> B, back: fn(B) -> A }     # invariant in A and B

case Conv<Int?, String>:      # a type: within Conv<Int?, String>, so Conv<Int, String> doesn't match
case Conv<Int?, infer B>:     # not a type: `Int?` reads `within Int?` there, so Conv<Int, String> matches
case Conv<Int?, Comparable>:  # the same, through the trait
```

Whether `infer B` makes `Conv<Int?, infer B>` "a type" is not stated either. Rule 2's bare table
lists an `infer` variable as a type, while "a trait in a nested position" is the only stated
exception. Under one reading `Int?` loosens because of its sibling; under the other it doesn't.
Either way, editing one argument changes how another is matched, which breaks local reasoning in
the one construct where a non-match is silent.

`case Pair<infer T, T>:` ("one within it") has the same dependence. With `Pair` invariant, the
largest-type reading compares the second `T` exactly, and the position reading compares it by
`within`.

**Fix.** Make the reading local: a bare type at a nested position is compared as the enclosing
argument's variance compares it, wherever it stands, whatever its siblings hold.
- In a covariant argument that is `within`, the same answer as today's whole-type reading.
- In an invariant one it is identity.
- In a contravariant one it is the reverse.

A position condition applies only where a keyword is written (`Box<within Int?>`). "Read on the
largest type written" then goes, since the two readings agree by construction. `Box<Comparable>`
stays a nested bare condition, because a trait has no variance reading. `Pair<infer T, T>` then
means "`within T`" for a covariant `Pair` and identity for an invariant one, which is what the
whole type would say.

## Minor

### 2. A repeated `infer` variable binds by order

`case Pair<infer T, T>:` binds `T` from the first argument and tests the second against it. With
`Pair` covariant, `Pair<Int, 1>` matches (`1` is within `Int`) and `Pair<1, Int>` doesn't. Round 2
raised this under identity. It now applies to `within`, which the revision chose on purpose, since
a bound variable is a type and the bare form reads it so. TypeScript infers `T` from both
positions, so both pairs match there.

**Fix.** Either state the order dependence in Rule 6 as intended, with `exactly T` for the
symmetric test, or bind a repeated variable to the join of its positions in a covariant argument
(§8.1's rule 3 already computes joins). The first is one sentence; the second matches TypeScript.

### 3. In an `extends` union, is a declared struct its fields or a type member?

`extends` now reads a struct type known where it is written (braces, a declared struct, an alias)
"as its fields". An `extends` union may also hold "a type as a union member beside a condition,
read as inclusion". A declared struct is both a struct type and a type:

```ista
fn f<T extends Point | None>(t: T)     # Point's fields, open (Point3 qualifies)?
                                       # or the member Point, by inclusion (Point3 doesn't)?
type MaybePt = Point | None
fn g<T extends MaybePt>(t: T)          # an alias of a union holding a struct type: the same question
```

**Fix.** One sentence in Rule 2: in an `extends` operand, every struct type known where it is
written, at the top or as a union member, through an alias or not, reads as its fields; every other
type member reads as inclusion. That matches what the operand's top already does.

## Nits

### 4. Rule 1's "`T: _` is no condition" vs Rule 4's `x: _`

A binder `T: _` is dropped by `ista fmt`. An entry `x: _` is a requirement that the field exists.
Both are right, but the first sentence reads as if `_` after `:` never means anything. Add "on a
binder".

### 5. The formatter's seam already exists

The implementation note says `ista fmt` "prints a syntax tree today" and needs a seam from name
resolution. `architecture.md`'s format row already has one: `formatCheckedModule(tree,
checkedFacts)`, fed by `compile.ts`'s `formattingOf` with bare-`any` groupings and alias spellings
keyed by syntax node, falling back where facts are missing. Whether a name is a trait or a type
belongs in those facts. Name that seam, so the plan doesn't build a second one (DRY).

### 6. §4.6's "a parameter with a struct constraint" doesn't say whether union conditions count

Rule 2 keeps §4.6's "stands for neither `Never` nor a union" for "a parameter with a struct
constraint". `S extends { id: Int } | None` holds a struct constraint and stands for `Item | None`,
a union. Say "whose condition is a struct constraint, not a union holding one".

### 7. Carried from round 4's 6: `where T: C`

The reason now given for `where`'s own grammar is sound for `==` (two computed sides, the value
form). It doesn't cover refusing the bare form. `where K.Key: Comparable` is how Rust and Swift
users spell it, and it has one subject, as a binder does. Accepting the bare form in `where` costs
nothing, since the bare reading needs only the operand. Keeping `==` for identity is then the one
deliberate difference.

## Root causes

**R1. One rule decides by the whole pattern while the matching it governs is per position (new 1,
2).** "Read on the largest type written" was a convenient way to get variance-correct matching for
the common case. But it makes an argument's meaning depend on the shape of the whole pattern.
Variance is already a per-position property, so stating the bare reading per position through
variance gives the same answers in the common case and none of the dependence.

**R2. Union members of an `extends` operand are read by a second rule (new 3, 6).** The top of an
`extends` operand is read one way (a struct type as its fields), its union members another (types
by inclusion), and §4.6's exception by a third phrasing. One sentence stating that each member of
an `extends` operand is read as the top is read closes both.
