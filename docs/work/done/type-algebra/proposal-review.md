---
description: cold review of proposal 21 (type algebra), four rounds, against the spec, proposals 6/12/19/20 and the code, covering contradictions, soundness gaps, DRY and double standards. Read before revising the proposal or starting its implementation.
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [review, proposal, types, type-algebra]
---

# Review: proposal 21, type algebra

```
REVIEW: proposal, round 1 (docs/proposals/done/21-type-algebra.md, uncommitted, 2026-11-20)
VERDICT: changes required
```

Read against `docs/spec/` (§2.2, §3.3, §4, §6.3, §6.4, §7.1, §8, §11.3), proposals 6, 12, 19 and 20,
`src/stdlib/prelude/prelude.ista`, `src/stdlib/lifetimes/lifetimes.ista`, `docs/arch/definition.md`
and tracker B123–B136.

The direction is sound: one meaning of a type, emptiness as the primitive, and the normal form
enforced at construction. Findings 1–7 break the engine's own meaning or contradict the spec in
places where an implementer would have to guess, so they come first. Nothing is filed as debt.
Every finding is a text change to a proposal that has no code yet, so each one is must-fix now,
while it costs an edit.

## Round 4 (re-review after the round-3 revision, 2026-11-20)

```
REVIEW: proposal, round 4
VERDICT: approve with changes. One new finding (S1) with a small text fix, and two nits.
```

### Status of round 3

| # | Finding | Status |
| --- | --- | --- |
| R1 | a bare `any`'s grouping depends on resolution | declined by the human (decision 26). The containment is sound: one parser node, one grouping function shared by the checker and the formatter, and the bare `any`'s place in the grouping list is now stated. Nit S2 |
| R2 | `keyof(A, B)` | resolved: a call-like form takes exactly one operand |
| R3 | call-like forms vs call expressions | resolved: `keyof` is reserved (no `.ista` source uses it as a name), and `any(…)` with capitalized contents counts as a type. Nit S3 |
| R4 | an open argument shared by two locals | resolved: decision 28 |

### New

#### S1. An empty literal that initializes no local now becomes `Never`, and the error moves to every caller

*B.2 (take the user's seat); fail at the cause, not the symptom. TypeScript's `never[]` is the
known footgun here.*

Round 2 rewrote §3.3 as: an empty `[]` or `[:]` "takes its type arguments from an expected type,
else from the uses of the local it initializes; with neither, they settle to `Never`". "With
neither" also covers an empty literal that initializes no local, and a local whose type leaves its
scope with no bound. §4.4 infers return types and parameter types from bodies and defaults, so:

```ista
fn fresh(): []                 # today error 5300 at the literal; now returns Array<Never>
fn append(xs = [], x: Int): …  # xs: Array<Never>; append([1], 2) fails at the call, "Int isn't Never"
fn make():
    let xs = []
    xs                         # settles at scope end with no bound: Array<Never>
```

In each case the declaration compiles, and the error surfaces at each use, where the message says
`Never` and not "write the type". This is TypeScript's `never[]` complaint. None of it is in the
behaviour table.

**Fix.** Settle to `Never` only where nothing outside the scope sees the type: a local never
bounded whose type doesn't flow into an inferred return, parameter or lambda result. An empty
literal or open local whose type flows out with no bound keeps error 5300 ("write the type") at the
literal. Then restrict §3.3's "with neither" to that, and add a behaviour row for `fn fresh(): []`.

#### S2. Nit: rewriting a bare `any` must parenthesize where the unit's `?` spans a split

A bare unit's `?` "applies to the whole unit", so `any X & T?` (with `T` a type) is
`(any(X) & T)?`. Written call-like without parentheses, `any(X) & T?` is `any(X) & (T?)`, a
different set unless `None` meets `X`. Say that the grouping function and the printer keep the
unit's grouping, so `ista fmt` writes `(any(X) & T)?`.

#### S3. Nit: the capital test is needed for `any(…)` only

`keyof` is reserved now, so `keyof(…)` can never be a call; it is always a type. The Parsing
sentence can test capitals for `any(…)` alone. Also say that a bare `any X` is a type form only, not
a pattern: in a pattern, `case any` already binds a variable named `any`, and §11.3 adds only
`case any(X)`.

## Round 3 (re-review after the round-2 revision and decision 26, 2026-11-20)

```
REVIEW: proposal, round 3 (proposal 21 respelled any(X) and keyof(S), bare forms accepted)
VERDICT: approve with changes. No soundness or contradiction finding is left. R1 is a
simplification worth taking before the parser is written; R2–R4 are small text changes.
```

### Status of round 2

| # | Finding | Status |
| --- | --- | --- |
| N1 | covariant `Future` handle | resolved: `T` stays invariant; only `Future<Never>` is inside every `Future<T>`, recorded as decision 27 |
| N2 | the join lost the mark order | resolved: Rule 5 joins ordered positions; Rule 3 settles a mark as §9.2 does |
| N3 | `xs.push(1)` vs `push(&xs, 1)` | resolved: an exact position typed by the callee's inferred parameter takes the open argument, receiver or not |
| N4 | normal form of `any(X) & any(Y)` | resolved: inclusion first; two instantiations of one trait stay a meet |
| N5 | `DataKind` and the mark order | resolved: the ordered entry serves `Fn` only |
| N6 | proposal 12's leftover note | resolved |
| N7 | the seam and computed-type bounds | resolved |
| N8 | "where none applies" | resolved: "with no bounds at all" |
| N9 | decisions not in decisions.md | resolved |
| N10 | interning with names | resolved: each node points to its name-free node |
| N11 | the "28 places" count | resolved: the number is dropped |

### New

#### R1. A bare `any`'s grouping depends on name resolution; grouping it syntactically, as today, removes that

*Step back (reformulate to delete the case); normalize at construction, in one place; the spec's
parse principle (§3.3: "the parser never needs to know what a name means"; §8.1 decides type
arguments by capital letters, not meaning).*

Rule 6 says a bare `any X & Y` takes `Y` only if `Y` is a trait: "a name that is a type, a type
parameter or any other, ends it: `any X & T` is `any(X) & T`". Note 10 follows from that: "a bare
`any`'s run of `&`-joined names is grouped when its names resolve". Consequences:

- The syntax tree can't give a bare `any` its final shape. The parser emits a run, and the checker
  regroups it into `any(…)` plus a meet, so the type's structure is built in two places.
- `ista fmt` can rewrite a bare `any` only on a module that checks, while a bare `keyof` it can
  always rewrite.
- The only gain is behaviour-table row 438: `any Stringable & T` changes from error 5102 to
  `any(Stringable) & T`.

```ista
fn f<T>(x: any Stringable & T)   # today 5102; by Rule 6, any(Stringable) & T,
                                 # known only after T resolves
```

**Recommendation.** Keep today's syntactic rule. A bare `any` takes every `&`-joined name after it,
and a non-trait among them stays error 5102, whose message suggests `any(Stringable) & T`. Then the
parser groups every bare form alone, `ista fmt` rewrites both bare forms without a checked
program, and row 438 and note 10's resolution step go. The grouping list also needs the bare
`any`'s place: today it lists only the bare `keyof`, so `any X - Int` (`any(X) - Int`) is
unstated.

#### R2. `keyof(A, B)` reads two ways

The bare `keyof` takes one type, and a parenthesized type is still a type. So `keyof (A, B)` is
the keys of the tuple type `(A, B)`, which is `0 | 1` (proposal 12 makes tuple keys real). Written
without the space, `keyof(A, B)` looks like the call-like form given two arguments. Say which it
is: for example, the call-like form takes exactly one type, so the keys of a tuple are written
`keyof((A, B))`, and `keyof(A, B)` is an error that suggests that.

#### R3. The call-like forms meet call expressions where types stand in expressions

- **§8.1's type-argument rule** recognizes `<…>` as type arguments when "the part inside the
  brackets parses as a list of types whose names all start with a capital". `any(…)` and
  `keyof(…)` start lowercase, and `any` is a real std function (`futures.any`), so
  `a < any(B) > (c)` reads as comparisons around a call. Round 2 widened the rule for `&` and `-`
  only. Say that a contextual word starting a call-like type counts, and that a comparison with a
  call to `any` needs parentheses, as the rule already asks of lookalikes.
- **§11.2's field-loop header** says "the header takes `keyof` alone, which no expression starts
  with, so it never reads as iterating an `Iterable`". In `for K in keyof(S):`, `keyof(S)` is
  spelled like a call to a function `keyof`. Either the header stays bare (`keyof S`), or `keyof`
  followed by `(` is reserved in expressions. The respelling of §11.2 in the spec changes needs one
  of the two.

#### R4. Nit: an open argument shared by two locals

`const ys = xs` (or `const ys = id(&xs)` for `fn id<T>(a: &Array<T>) -> Array<T>`) gives `ys` the
same open argument as `xs`. Rule 3 settles it "where the local's scope ends", but which local?
State it: where the scope of the last local holding the argument ends. An inner `ys` mustn't
settle `xs` before `xs`'s later uses.

## Round 2 (re-review of the revised proposal, 2026-11-20)

```
REVIEW: proposal, round 2 (revised proposal 21, with proposals 12 and 19 and decisions.md)
VERDICT: changes required. Three must-fix findings (N1–N3), each a small text change.
```

### Status of round 1

| # | Finding | Status |
| --- | --- | --- |
| 1 | `Any<T>` both conversion and inclusion | resolved: Rule 1 decides by what a test can tell apart |
| 2 | type parameter as a never-empty atom | resolved: Rule 1's table and note 2. Nit: "its meet with another type stays `T & X`" should read "with a type it isn't known to be below"; `T & Any<C>` for `T is C` is `T` |
| 3 | Rule 3 vs its example and §8.1 | resolved, but the fix introduced N3 and wording nit N8 |
| 4 | note 1 erases Rule 1's layers | resolved: three units. Gap N7 |
| 5 | products vs Rule 8 | resolved |
| 6 | type `match` membership vs exact | resolved: stays exact |
| 7 | fractional literal types as `Float` value sets | resolved: one opaque atom per decimal |
| 8 | lone `!P` | resolved: removed |
| 9 | `&` meanings, `Any<X & Y>` spellings | resolved; normal-form gap N4 |
| 10 | grouping | resolved |
| 11 | `Future<Never>` outside the variance table | superseded: the fix broadened it and introduced N1 |
| 12 | `Fn`'s `Kind`/`Send` | resolved for `Fn`; the `DataKind` claim is wrong (N5) |
| 13 | budget determinism | resolved |
| 14 | Rule 12 associated types and member bounds | resolved |
| 15 | 14.2 on user traits | resolved |
| 16 | 14.4 only half of proposal 19 | resolved, and proposal 19's Rule 2 is revised to match |
| 17 | seams with proposal 12 | resolved, except one leftover in proposal 12's notes (N6) |
| 18 | proposal 20's names | resolved: names belong to the written type |
| 19 | two widenings | resolved |
| 20 | number-literal join | resolved |
| 21 | properties of the new forms | resolved |
| 22 | 14.5 order independence | resolved: the case doesn't match |
| 23 | inference through a meet | resolved |
| 24–30 | nits | resolved |
| 31 | missing spec changes | resolved; proposals 6, 12, 19 and 20 hold no `any X` |

### New: must fix

#### N1. A covariant `Future` is a handle whose widening rebuilds, so it is a conversion, not inclusion

*Rule 1 (what a test tells apart decides inclusion); B.2 (an approved decision is a contract).*

Rule 11 now makes `Future`'s `T` covariant ("no user code writes into a future"), and the
behaviour table accepts a `Future<Int, "live">` where a `Future<Int?, "live">` is expected. That
covers writing, but not layout:

- Optionals have a run-time layout of their own: `docs/arch/definition.md` builds `none` as "the
  `None` variant of the optional expected", and converts an `Array<Int>` into an `Array<Int?>`
  through a `converting` entry. §8.1 says why: "rebuilt where a value's layout changes".
- A handle can't be rebuilt in place, since every copy shares the cell, and that is why §8.1 bans
  variance on handles. Widening a `Future<Int>` needs a follower future, the prelude's `_converted`,
  as §6.4 already does for a widened function's future. A follower is another handle, with its own
  identity and its own cancellation when released (§16).
- So by Rule 1 this is a conversion, yet Rule 1's table says a covariant argument "orders instances
  by inclusion". By Rule 4, `Future<Int> | Future<Int?>` merges into `Future<Int?>`, and a
  `Future<Int>` put into it is either read at the wrong layout, or silently replaced by a follower
  that the original's holders don't see.

```ista
live fn f(a: Future<Int, "live">) -> Future<Int?, "live">: a   # the same future, or a follower?
```

decisions.md (spec fix 6) records only "`Future<Never>` fits any `Future<T>`". The broadening to
every `T` has no recorded decision.

**Fix.** Keep the decided scope: `Future<Never>` fits any `Future<T>` of its kind as inclusion,
which needs no rebuild because no value exists. If widening other futures is wanted, take it to
the human as a conversion: a follower via `_converted`, stating its identity and whether releasing
it cancels the original, and with no union merge.

#### N2. The join no longer orders marks, so a holder used with two marks fails to settle

*DRY (one settling rule); the spec's own mark rule.*

The round-1 Rule 5 listed "the mark and sendability orders" among its joins; the revision dropped
them. Rule 3 now settles a mark through "the common type of the lower bounds (Rule 5)", and
Rule 14.1 keeps Mark members as literal types, ordered "only where this entry orders them". As
literal types `"simple"` and `"ista"` are disjoint, so Rule 5 finds no join:

```ista
const hold = holder()
hold.it simpleWork()   # lower bound "simple", through Fn's ordered Kind
hold.it istaWork()     # lower bound "ista"
# §9.2: the least the uses allow, "ista". Rules 3 and 5 as written: no common type, an error
```

§9.2 already says how a mark settles: "the least the call's arguments, its expected type and that
bound allow". **Fix:** say that a bound at an ordered position settles to the least element of the
order above every bound (§9.2's rule), and list that in Rule 5's "every place that joins".

#### N3. `xs.push(1)` and `push(&xs, 1)` are the same call (§6.2), but Rule 3 treats them differently

*No double standards; Rule 3's own principle, "bound by position, not by syntax".*

Rule 3 has two bullets that disagree here:

- "An exact position settles it there: a `&` parameter".
- "A method called on the local adds bounds instead of settling: its receiver takes the open
  argument as it is".

§6.2 says "`push(&s, 3)` is the same call as `s.push(3)`". So:

```ista
let xs = []
xs.push(1)       # Rule 3: a lower bound
push(&xs, 1)     # Rule 3: a & parameter settles xs, with no bound yet, to Array<Never>; then 1 fails
```

The exception follows the call's syntax, not the position. **Fix:** state it by position. Where an
exact position's type is the callee's own type parameter being inferred (`self: &Array<T>`, or
`fn append<T>(xs: &Array<T>, x: T)`), it takes the local's open argument as it is, receiver or
not. An exact position with a concrete type (`fn f(a: &Array<Int>)`) settles.

### New: consistency

#### N4. `Any<X & Y>` as a normal form must apply inclusion first

Rule 6 normalizes `Any<X> & Any<Y>` to `Any<X & Y>`. Take `trait Source<T>`, which only gives its
`T`: `Any<Source<Int>>` is inside `Any<Source<Int?>>` (Rule 1's table, §8.3). So
`Any<Source<Int>> & Any<Source<Int?>>` is `Any<Source<Int>>`, not `Any<Source<Int> & Source<Int?>>`,
and §8.3 makes that spelling an error anyway ("naming one twice is an error"). Say that the meet
reduces by inclusion before it combines traits, and whether two instantiations of one trait may
stand together in one `Any<…>`.

#### N5. `DataKind`'s implication is inclusion of mark unions, not the mark order

Rule 14.1: "That order is the variance table's fourth entry, which §8.4's `DataKind` implication
uses too." §8.4 says "`DataKind<K1>` implies `DataKind<K2>` when `K1`'s marks are `K2`'s": an
inclusion between unions of marks. Under the order, `DataKind<"live">` would admit simple types and
§8.2's `DataKind<"live" | "simple">` (Rule 14.2's own example) would say nothing more. **Fix:** the
ordered entry serves `Fn`'s `Kind` and `Send` only. `DataKind`'s `K` relates by inclusion of its
union, which Rule 14.2 makes writable.

#### N6. Proposal 12 keeps one line of the old representation

Its implementation notes still list "a computed type for a binder's matched part on an opaque type,
reduced by member selection", while its revised rule makes the binder the meet `A[0] & Any<…>`
(or the difference), unreduced until instantiation. Replace the note with the meet.

#### N7. The algebra's seam must carry the bounds of unreduced computed types

Note 1 says the algebra "reads no declaration", and lists what crosses the seam as "a parameter's
variance, whether a field is required". B129's row, `String | keyof S` merging into `String`, needs
the algebra to know that an unreduced `keyof S` (`S is struct`) is below `String`. The same holds
for `S[K]`, below its constraint's entry, and an unreduced type `match`, below the union of its
cases' types. Add "an unreduced computed type's bound" to the seam.

### New: nits

- **N8.** Rule 3's "Where none applies, the argument settles to the least" also reads as covering
  bounds that disagree, which §8.1 and Rule 3's next bullet make an error. Write "with no bounds at
  all".
- **N9.** decisions.md doesn't record proposal decisions 22 (type `match` stays exact) or 25
  (names), Rule 11's broadening of `Future`, or Rule 14.2's restriction. Its Rule 3 entry still has
  the old §3.3 wording ("needs a use or an expected type"). The proposal calls its decision list
  "the human's", so record them there, or mark them as proposed.
- **N10.** Note 3 interns `(q: Int, r: Int)` and `(Int, Int)` as two nodes for one set, so set
  equality is no longer pointer equality. If each node points to its name-free node, it stays O(1).
- **N11.** §8.3's change says the spec has 28 `any X` places; `rg '\bany [A-Z]' docs/spec` finds 27
  lines (some may hold two). Check the number, or drop it.

## Round 1 findings (as reported)

### QUALITY: must fix

#### 1. `Any<T>` is both a conversion and an inclusion

*No double standards: one representation per meaning. Rule 1 is the root every other rule builds on.*

Rule 1 (Conversions) says a value converted into an `Any<T>` "becomes another value, so a
conversion is never inclusion. Members that only convert into each other stay apart in a union, and
a test never sees through a conversion." Everything else in the proposal treats `Any<T>` as
inclusion:

- **Rule 4 D, Rule 14.7.** `Any<Stringable & Encodable> | Any<Stringable>` merges. §8.3 says an
  `any` type *converts* into one whose traits are among its own, so by Rule 1 the two stay apart.
- **§4.2, kept.** `Int | any Stringable` is `any Stringable`. By Rule 1, `Int` only converts into
  it, so the union keeps two members.
- **Rule 6, the motivating example.** If `Int` and `Any<Stringable>` are disjoint, as a
  conversion makes them, then `Any<Stringable> - Int` is just `Any<Stringable>` and the feature
  does nothing:

  ```ista
  fn show(x: Any<Stringable>) -> String:
      match x:
          case Int: "int"
          case rest: rest.toString()   # Rule 6: Any<Stringable> - Int. Rule 1: Any<Stringable>
  ```

- **§8.3, Matching.** `case Int` against an `any` value sees through the conversion, which
  contradicts Rule 9.
- **Rule 1's own table.** It defines `Any<T>` as "the values whose types meet `T`", which is
  inclusion.

**Root cause.** Rule 1 separates the two by whether the value "becomes another value", which is a
run-time layout test, and that test doesn't separate the cases. §8.1 already rebuilds values under
union wrapping (`Array<Int>` into `Array<Int?>` "wraps each item"), and `docs/arch/definition.md`
tags every `any` value (an enum per `any` type). The rest of the proposal uses Rule 9's test
instead: can an `is` test tell the two apart?

**Fix.** Draw the line at what a test can observe:

- **Inclusion:** `Any<T>` and unions. Tests see through them, and lowering derives the tag from the
  concrete types (AGENTS: contracts carry semantics, never premature layout).
- **Conversions:** shapes, `(T,)` and async.

Then say which of §4.1's six conversions remain (three). Also add §8.3's variance case to Rule 1's
`Any<T>` row: a type meeting `Source<Int>` is inside `Any<Source<Int?>>`.

**Cost if unfixed.** No representation of `Any` (impl note 2, "an open tag") can satisfy both Rule 1
and Rule 4. Whichever one the implementer picks, half the behaviour table comes out wrong.

#### 2. A type parameter as a "never-empty atom" is unsound for meets, and "never empty" contradicts §4.6

*Local reasoning and soundness of the root; also Rule 1's own invariant, "every answer about it
holds for each type it could become".*

Impl note 2 represents "a type parameter as a never-empty atom". In CDuce-style engines an atom is
disjoint from every other atom and every base type. So `T & Int` comes out empty, although `T` may
become `Int`.

- **Inside the proposal.** Rule 6 says `T - None` "stays as it is until `T` is known". Note 3's
  normal form at construction, applied with `T` disjoint from `None`, rewrites `T - None` to `T`
  the moment it is built.
- **Unsound with proposal 12.** An empty meet narrows a name to `Never`, and §4.1 lets code do
  anything with a `Never` and reports nothing. So the branch is never checked, and it runs in every
  instantiation where it is live:

  ```ista
  fn nested<A is tuple>(...each: A):
      match each:
          case (h, ...t) if h is Awaitable:   # proposal 12's element test
              h.notAMember()                  # h: A[0] & Any<Awaitable>, empty: no error
  ```

- **Against the spec.** §4.6 says "a type parameter that may stand for `Never` or a union, as an
  unconstrained one may". Rule 12's own example (`show<T is Stringable>` given an `Array<Never>`)
  sets `T = Never`. Proposal 12 already draws the line: only a tuple- or struct-constrained
  parameter stands for one product.

**Fix.** Specify a type parameter's semantics exactly as Rule 1's table states it: an answer about
it holds for every type it may become, `Never` included unless its constraint excludes it. Then make
impl note 2 implement that:

- `T` is below only what every instantiation is below: itself, its constraints' `Any`s, and unions
  holding it.
- Its meet with another type is neither empty nor `T`; it stays `T & X`.
- "Not empty" holds only where its constraint guarantees a product or a member.

Castagna & Xu (2011) cover polymorphic set-theoretic types. Naive atoms are known to be wrong here.

**Cost if unfixed.** Unchecked code in generic bodies, the same class of bug as B123.

#### 3. Rule 3 contradicts its own example and §8.1, and adds a second settling algorithm

*DRY (one settling rule); no double standards.*

**a) The first `push` settles the local.** Rule 3 says "a use that needs the type settles it there:
… a field or method read, or passing the local where an exact type is expected." The prelude
declares `extern fn push<T>(self: &Array<T>, item: T)`. That is a method, and its receiver is a `&`,
which §8.1 lists as exact. So:

```ista
let xs = []
xs.push(1)      # a method read, and & is exact: settles xs to Array<Int>
xs.push(none)   # an error by the rule, though Rule 3's own example gives Array<Int?>
```

**b) §8.1 forbids the widening Rule 3 relies on.** §8.1 says "a method's receiver gives its type
parameters exactly … so `xs.includes(none)` for an `Array<Int>` is an error, never a reason to widen
`xs`." The spec changes don't touch that sentence. If it does change, queries widen too: after
`if xs.includes("a"): …`, a later `xs.push(1)` is an error.

**c) It adds a second settling algorithm.** Rule 3 settles to "the join of its bounds", or `Never`
when there are none. §8.1 already settles in five steps: the exact type, the result's context, the
common type, an upper bound (a written union among them), then the default. Rule 3 drops the last
two:

```ista
fn takes(a: Array<Int | String>)
let xs = []
xs.push(1)
xs.push("a")
takes(xs)          # §8.1 step 4 settles Int | String; Rule 3's join of Int and String fails

fn empty<T = Int>() -> Array<T>
let ys = empty()   # §8.1: Array<Int>, by the default. Rule 3, with no use: Array<Never>
```

**d) §3.3's new wording contradicts the rule.** The proposal rewrites §3.3 to "needs a use or an
expected type", but Rule 3 accepts `let xs = []` with neither use nor expected type, as
`Array<Never>`.

**Fix.**

- Decide which uses add a bound and which settle by position, not by syntax:
  - a covariant position adds a lower bound;
  - a position the value is read into adds an upper bound;
  - an exact position (`&`, invariant) settles.
- Spell out the receiver exception that `push` needs: its `&self` unifies with the local's open
  argument instead of settling it. Change §8.1's receiver sentence to match.
- Settle with §8.1's five steps, not a new join.
- Update §8.1's "annotate the variable: `let xs: Array<Int> = []`" and the rewritten §3.3 sentence.

**Cost if unfixed.** The feature's flagship example fails on its second line, and the two settling
algorithms drift apart.

#### 4. Implementation note 1 erases the layering Rule 1 draws

*SRP; separation of concerns; deep modules.*

Rule 1 says conversions are "a layer above", and the decisions put the join there too. Yet note 1
gives the engine one entry for: is empty, below, meet, difference, disjoint, narrow, exhausts,
**join, reduce and substitute**.

- **The join depends on conversions.** Rule 5's join picks "the type every other one is below or
  converts into" and prefers the least wrapped. Note 1 keeps `fitOf` *above* the engine, as the
  conversion layer, while the engine itself contains the join, which needs fit.
- **Reduce and substitute depend on declarations:** alias bodies, struct fields for `keyof`, the
  cases of a type `match`. Putting them in the engine makes the set algebra import the binder.

**Fix.** Split it into three units, with dependencies pointing one way:

1. **Algebra.** The representation, its constructors (the normal form), and empty, below, meet,
   difference, disjoint. It has no access to declarations; what it needs from one (variance,
   whether a field is required) comes in through a seam.
2. **Construction.** Resolve, substitute and reduce, building every type through (1)'s constructors.
3. **Conversion.** Fit and join, over (1).

Narrow and exhausts are thin compositions over (1), so they belong in (1) or with their callers.

**Cost if unfixed.** The god module this proposal exists to remove gets rebuilt in one folder, and
dependency-cruiser can't enforce Rule 1's layers.

#### 5. Implementation note 2's products disagree with Rule 8

*One meaning (Rule 1); normalize at construction.*

Note 2 says "a nominal struct as an atom with covariant arguments as products". A product is empty
when any of its parts is, so an empty argument would empty the struct. But Rule 8 decides emptiness
by fields, not arguments:

```ista
extern struct Array<gives T>     # covariant; Array<Never> holds [] (Rules 1 and 8)
struct Opt<T> { v: T? }          # covariant; Opt<Never> holds Opt{v: none}
struct Tag<T> { n: Int }         # T occurs nowhere, so covariant (§8.1); Tag<Never> holds Tag{n: 1}
```

As products, all three types would be empty. Then `Array<Never> | Int` drops its array member, and a
real `[]` ends up in an `Int` slot.

**Fix.** Covariant arguments still order instances (below). But a struct or variant is empty only
when one of its required fields is empty after substitution, which is Rule 8's own wording, and an
extern type's arguments never make it empty. Say so in note 2 and in Rule 8, including handles:
`Slot<Never>` is a slot that is always empty, and as a type it is not empty.

#### 6. Rule 9 puts type `match` under membership, while §4.6 keeps it exact

*No double standards: two answers to one test.*

Rule 9 promises "one answer everywhere, in `is`, `match`, narrowing and type `match`", and its "Why
not" paragraph cites §4.6's exactness as a reason. §4.6 says "matching is exact, with no conversion
into a union … inside another type it is a part of a different type: `Box<"a">` doesn't meet
`case Box<String>:`". Under membership it does meet it, by covariance, and `Int` meets `case Int?:`.

```ista
type F<T> = match T:
    case Box<String>: "box"
    case _: "other"
# F<Box<"a">> is "box" by Rule 9, and "other" by §4.6
```

**Fix.** Pick one:

- **Type `match` stays exact.** Drop "type `match`" from Rule 9. The only shared case is a literal
  matched whole, which §4.6 already allows.
- **Type `match` uses membership.** Delete §4.6's exactness sentences, and add rows to the
  behaviour table: `Box<"a">` against `case Box<String>`, `Int` against `case Int?`.

The spec changes for §4.6 list only the order of members.

#### 7. Fractional literal types aren't sets of `Float` values

*Rule 1 (a type is a set of values), applied to Rule 10.*

- **Rule 10:** "`12.50` and `12.5` are one type": a fractional literal type is identified by its
  exact decimal.
- **Impl note 2:** "`String` and `Float` as finite or cofinite sets of values".
- **Proposal 6:** "with `const p = 0.1` and `const q = 0.1000000000000000055511151231257827`,
  `p == q` is computed, not decided", and `const b: Decimal = p` is the exact decimal.

These conflict in two ways:

- As sets of `Float` values, `0.1` and `0.1000…5551` are the same singleton. Rule 4 would then make
  them one type, and the engine would decide `p == q` as always true. Rule 10 and proposal 6 say
  they are two types and the test is not decided.
- If `0.5` is below `Float` by inclusion and also goes into a `Decimal` as itself, it is below two
  disjoint bases, so it is empty.

**Fix.** Give fractional literal types their own component: an opaque atom per exact decimal, below
`Float` only and never decided disjoint from another one. Their meet answers "may overlap" and `==`
stays computed. They go into a `Decimal` only through Rule 5's literal step. Alternatively, move
Rule 10's second sentence into proposal 6 together with that representation.

### QUALITY: design questions

Decisions 15 and 20 are the human's. These findings name costs they may not have weighed.

#### 8. `!P` on its own is a top type the language doesn't have, and `!` duplicates `-`

*Step back (make illegal states unrepresentable); no double standards.*

- **A top type.** `fn f(x: !None)` takes any value of any type except `none`: functions, handles,
  live data, futures. Istalang has no top type, and nothing says what such a value supports:
  - its kind (§9.1): it may hold live and ista data, which the data rule forbids together;
  - its sendability, disposability, `==`, or JSON form.

  Rule 6 limits what `P` may be, but not where `!P` may stand.
- **Two spellings.** Every useful `!P` is `A & !P`, which is `A - P`. Impl note 10 already prints
  `A & !B` as `A - B`, so one type has two spellings.

**Recommendation.** Keep only `-`. Allowing `!P` only to the right of `&` amounts to `-` anyway, and
messages already print `-`.

#### 9. `&` means two things, and `Any<X & Y>` has a second spelling

*One representation per meaning; no punning.*

- **Two meanings.** In `T is X & Y` and `Any<X & Y>`, the operands of `&` are traits, not types. In
  `A & B` they are types, and `&` is the meet. Inside `Any<…>` the argument is a trait expression,
  although `Name<…>` takes types everywhere else.
- **Two spellings.** `Any<X & Y>` and `Any<X> & Any<Y>` are the same set: the values whose type
  meets both traits. The proposal doesn't say which one the normal form keeps or which one a
  message prints. It also doesn't say whether `Any<X | Y>` (that is, `Any<X> | Any<Y>`) is allowed.

**Fix.** State that `&` inside `Any<…>` is the meet, and normalize `Any<X & Y>` to `Any<X> & Any<Y>`
or the reverse. Name the printed form, and say whether `|` is allowed inside `Any<…>`.

### CORRECTNESS AND CONSISTENCY

#### 10. Type grouping is incomplete and has two homes

Rule 6 orders `!`, `-`, `&`, `|` and `is`, but it doesn't place them relative to `?`, type
arguments or `->` (§4.2 places `|` against those), and it doesn't say how `-` associates. Each of
these has two readings:

- `Int - 0?` means `Int - (0?)` or `(Int - 0)?`.
- `!Int?` means `!(Int?)` or `(!Int)?`.
- `fn() -> A - B` returns `A - B`, or is the function type minus `B`.
- `A - B - C` means `(A - B) - C` or `A - (B - C)`.

The spec changes put the grouping in §4.4 (type annotations), while §4.2's Precedence bullet holds
`|`'s; all of it belongs in one place. §8.1's Parsing rule (`a < B | C > (d)` is a call) must also
say whether `&`, `-` and `!` inside `<…>` count. Today `f(a < S & T > (d))` holds two comparisons;
with these operators it can parse as a call. §8.1 makes a member parameter a value, so `S` and `T`
can be values there.

#### 11. Rule 14.6 (`Future<Never>`) encodes variance outside the variance table

`Future` is `extern shared struct Future<T, K in Persistence>`: a handle, so invariant (§8.1).
Rule 11 says "nothing else encodes variance". The proposal also leaves the rule's kind open:

- If 14.6 is inclusion, `Future<Never> | Future<Int>` merges, and note 2's "exact keys" need a
  special case.
- If it is a fit, it is a conversion that §4.1's list doesn't have.

Tracker B123 lists "a `Future<Never>`" among the unsound admissions in exact positions, while 14.6
calls it sound.

**Fix.** Either make it one entry in the variance table (for example, `Future`'s `T` is only given
out, with the reason a handle may say so here: no user code writes into a future), or drop it.
Correct B123's text either way.

#### 12. Rule 14.1 leaves `Fn`'s `Kind` and `Send` unresolved

The prelude declares `extern struct Fn<Args, Result, Kind in Mark = "simple", Send in Sendability =
"plain">`. These two parameters fit neither variance nor inclusion:

- §8.1 makes member parameters invariant.
- §6.4 orders them (`simple` below `live` and `ista`; `sendable` below `inert` below `plain`) and
  says those orders are "not subtyping between their members".

Today Rule 1's table encodes the order inline. Impl note 2 turns marks into "ordered atoms" inside
the engine, while `"simple"` stays a string literal type when it is a `Mark` value elsewhere. That
gives one Mark member two representations.

**Fix.** Add one variance entry, "ordered by its union's order", used by `Fn` and by §8.4's
`DataKind` implication. State it in 14.1, and keep one representation of Mark members.

#### 13. The budget must be deterministic

Rule 2 says a question that runs out of budget answers "not yet", which is an error where a choice
must be made. Note 4 adds interning and cached answers. If the budget counts work done, a cached
sub-answer costs nothing, so the same question passes after a warm-up and fails cold. That is an
error that depends on checking order (editor against CLI, or file order), the same class as B133.

**Fix.** Define the budget on a measure the cache doesn't affect, such as the size of the normal
forms involved or the depth, never on steps taken. The error message should say the question was too
large rather than "write the type", since the types are already written.

#### 14. Rule 12 skips associated types and member bounds

```ista
trait Keyed:
    type Key is Stringable
    fn key(self: Self) -> Self.Key
```

`Keyed` has no static function, so by Rule 12 `Never` meets it. Then what is `Never.Key`? And a
member bound, `type Mode in Persistence`, needs one member. Say so explicitly; for example,
`Never.Key` is `Never`, and no member meets a member bound, so `Never` doesn't meet such a trait.

Rule 12's justification is also vacuous: "a union with `Never` is the union without it" holds for
`T | Never` whatever `Never` meets. The real reason is instantiation with `Never`, as in
`Array<Never>`.

#### 15. Rule 14.2 extends "a union of members" to user traits without body semantics

For `DataKind`, which has no requirements, the extension is harmless. Take instead:

```ista
trait Tagged<S in Status>:
    fn tag(self: Self) -> S
```

For `T is Tagged<"draft" | "sent">`, the body's `x.tag()` returns which `S`? The spec gives no body
semantics for a disjunctive constraint whose requirements mention the member.

**Fix.** Limit the extension to traits whose requirements don't mention the member parameter, or
define the bound as an unnamed member parameter of that union.

#### 16. Rule 14.4 fixes only half of proposal 19's Rule 2

Proposal 19's holding branch, "the members of `x`'s type that `P` selects", also disagrees with
Rule 1's meet:

- `x is 1` on `Int | String` reads `x` as `Int` under member selection, and as `1` by the meet.
- On an `Any<Stringable>` there are no members to select.

Both bullets should become meet and difference.

Proposal 19's Rule 4 also makes `??` on a non-optional a warning, while Rule 9 here says `x ?? 1` on
a `(None,)` "stays an error".

#### 17. The seams with proposal 12 aren't listed

- **Two representations of a narrowed part.** Proposal 12 types an element test's binder as "a
  computed type that an instantiation reduces by today's member selection, the remaining type of
  §11.3 made lazy". That is Rule 1's `A[0] & P` or `A[0] - P`.
- **Two spellings of a trait test.** Proposal 12 writes `h is Awaitable`, a bare trait name, while
  Rule 6 lists `Any<X>` as what an `is` test checks. Pick one.
- **A pattern the spec lacks.** §11.3 has no `x is Any<X>` or `case Any<X>` pattern, and the §11.3
  spec changes don't add one, though Rule 6 depends on it.
- **An untestable `P`.** `!Box`, a generic type by its bare name, can't be tested against an `any`
  value: §11.3 says "giving no type arguments, it names no generic one". So
  `Any<Stringable> - Box` breaks Rule 6's own condition on `P`.

#### 18. Proposal 20's names collide with set identity

Proposal 20 names tuple items and function parameters (`(q: Int, r: Int)`), says "positions decide
fitting; names never do", and keeps names at compile time only. As sets, `(q: Int, r: Int)` and
`(Int, Int)` are the same type. Rule 4 merges them, note 3 interns them to one node, and whichever
was built first keeps or loses the names. So whether `divmod(7, 2).q` resolves depends on
construction order.

**Fix.** Say now where names live: either they are part of a type's identity beside its set, so
interning keeps the two apart, or they live outside the type.

#### 19. Widening has two definitions

- **Rule 11:** an invariant part widens "only where the value was just built from literals".
- **§4.3, Agreeing values:** values agree "only when each is a literal of items, a tuple, a struct
  literal or a collection literal", with every literal type inside widened.

Rule 5's join says "after widening" without saying which widening it means. Make it one operation
with one home, Rule 11, and have Rule 5, Rule 3 and §4.3 refer to it.

#### 20. Rule 5's number-literal join has no rule

Rule 5 says "`1` and `2.5` join to `Float`", but neither type is below the other or converts into
it. Rule 5 calls the conversion "a step in checking a literal", while decisions.md says "a
literal-typed integer", which includes `const n = 5` (proposal 6, Rule 20).

**Fix.** Let the join's "converts into" include that step, for any expression of an integer literal
type. Then `[n, 2.5]` follows from the one rule.

#### 21. The new forms have no properties

Note 7 folds sendability, disposability, kind and encodability over one walker, but doesn't say what
they are for `A & B`, `A - P` and `!P`. `A - P` can take `A`'s properties; `!P` has none (finding 8).

Decoding is the real gap. A host-facing field `code: Int - 0`, decoded from JSON, must reject `0`, so
`Decodable` for a difference needs a membership check.

#### 22. Rule 14.5 asserts order independence without covering the case that breaks it

`List<infer T>?` matched against `List<Int> | List<String> | None` binds `T` to `Int` or to `String`
depending on order. Say what happens: an error, `T` binding the union, or no match.

#### 23. Inference through a meet is unspecified

Rule 6 covers negation ("a negation never infers a type argument"). A meet has the same ambiguity:
for `f<T>(x: T & Int)` given an `Int`, `T` may be `Int`, `Int?` or an `Any<…>`. Extend the sentence
to meets.

### Nits (factual)

24. **`hold.invoke work()`** (Rule 3 and the behaviour table). The method is `it` today
    (`src/stdlib/lifetimes/lifetimes.ista`: `M fn it<T, M in Mark>(self: Holder<M>, make: Fn<(), T,
    M>)`), and proposal 6 renames it to `op_call`, giving `hold work()`. Since this proposal lands
    first, write `hold.it work()`.
25. **Rule 10's "`const n = 1` widens to `Int`".** A `const` doesn't widen (§7.1), and proposal 6
    Rule 20 makes `const n = 5` a `5`. Write `let n = 1` and `let p = 1.0`. Also, `1.0` has no
    literal type before proposal 6: §4.3 lists `String`, `Int` and `Bool` only.
26. **Rule 5's "a join never builds a new union"** leaves out §4.2's `None` exception, which Rule 3's
    own `Array<Int?>` example needs.
27. **Rule 6's "every other type operator is a bracketed constructor".** `keyof S` and `S[K]`
    already exist, so say "every new one". Keeping `keyof` as a word while `any` becomes `Any<…>`
    leaves two styles; the human may want `KeyOf<S>` for the same reason.
28. **Rule 6's "as C and Python order these symbols".** Python has no `!`, and its `not` binds looser
    than `is`. Cite C only.
29. **`Any`'s status.** The parser reads `Any<…>` specially, since its argument is a trait
    expression, so `Any` becomes a reserved type name. The §2.2 change only removes `any` from the
    contextual words. Add `Any` to the built-in type names, and say that a declaration named `Any`
    is an error.
30. **Note 3: "atoms are ordered by qualified name".** Inference variables, shapes and local type
    parameters have no qualified name. Say what orders them, deterministically.
31. **Missing spec changes:**
    - §8.1's receiver rule and its "annotate the variable" line (finding 3);
    - §8.1's Parsing rule (finding 10);
    - §4.1's list of six conversions (finding 1);
    - §4.6's exactness (finding 6);
    - §11.3's `Any<X>` patterns (finding 17);
    - respelling `any X` in proposals 6, 12, 19 and 20, which build on this one.

## INTEGRATION

Not a merge review. The cross-proposal seams are findings 16 (proposal 19), 17 (proposal 12),
18 (proposal 20), and 7, 20, 24 and 25 (proposal 6).

## ARCHITECTURE DOC

`docs/arch/architecture.md` will need the engine's three-unit layering (finding 4) once it is
settled. Before that, there is nothing to update.
