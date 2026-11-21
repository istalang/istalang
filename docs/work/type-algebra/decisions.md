---
description: the questions a type-algebra proposal needs answered — the engine's shape, the language rules it must settle, and spec fixes — each with an example, options, a recommendation and its cost; read before answering them or writing the proposal
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-21
tags: [type-algebra, decisions]
---

# Type algebra: decisions

The engine has to give one answer per question, so every place where the language is ambiguous
today must be settled first. The evidence for each question is in `research.md` and its
`research-raw/*-deep.md` reports.

There are 22 questions: 3 on the engine's shape, 12 on language rules, and 7 spec fixes that only
need a yes. The first option of each is the recommendation unless the question says otherwise.
Struck options are ruled out. Each question gives its cost: the effort to build it (small, medium
or large), and checking speed where that changes.

All answers are confirmed (2026-11-20): the options not struck.

## The engine's shape

### What a type means

The engine needs one meaning of "A is below B" that every question derives from.

- **A. A type is a set of values.** "A is below B" means every value of A is a value of B. One
  primitive, "is this type empty", answers below, meet, difference, disjointness, narrowing and
  exhaustiveness. Conversions (`Int` into `Int?`, a struct into its shape, `T` into `(T,)`) are a
  layer above, as fit is today. So is the join, which stays the spec's rule: the given type that
  holds the others, after widening. CDuce and Elixir work this way, and Luau rebuilt its checker
  into it.

  Marks and sendabilities need nothing extra. Fitting already takes a function of a lower mark as
  it is, not as a conversion, so a `simple fn` is inside both a `live fn` and an `ista fn` by
  plain inclusion, as a `sendable fn` is inside a `fn`. `Mark` has no top, so `live fn | ista fn`
  has no single join and stays a union of two members.
- ~~B. Rules per pair of forms. Each query gets its own rules over the forms, and narrowing filters
  union members, as TypeScript does. This is closer to the code today, but it is the shape that
  produced 13 relations that disagree, and it has no answer for a test on a type that isn't a union.~~

Why A: one primitive tested against laws, rather than many rules each tested by example.

Cost: large. It replaces the 13 relations and about 16 switches over a type's kind. The emptiness
check is exponential in the worst case (unions combined with negations); cheap first checks
(identical types: yes; different heads: no), interned types, cached answers and a budget per query
keep checking near today's speed, as in Elixir and Luau.

### What "not known yet" answers

Some questions are about a type not inferred yet, or about a type computed from one:

```ista
let xs = []            # Array<?>: nothing has said what it holds
if xs[0] is Int: …     # can this test be decided?
```

- **A. Three answers: yes, no, or "not yet".** A question never fixes the unknown type. Its
  callers handle "not yet" in two ways:
  - a check that only *warns*, such as "always true", stays silent;
  - a choice that must be made now, such as an overload or a field read, first settles the
    pending uses and then reports "write the type" if it still can't decide. Rust and Kotlin do
    this.

  A query that runs out of its budget gives "not yet", never a wrong "yes", and is reported as any
  "not yet" is: silent where only a warning would follow, an error where a choice must be made.
- ~~B. Guess and move on, as the code does in five places today, where "decide later" is spelled
  `true`.~~

Cost: medium: the five places that guess today, and every caller that must handle "not yet". No
change in checking speed. It is the necessary partner of the next question.

### Should every type argument be decided by use, or only marks?

Today a call settles every type argument where it is checked. Proposal 6's second review asked
for a holder's mark to be decided where the holder is used. The same mechanism decides any type
argument:

```ista
const hold = holder()      # mark open
hold start(job)            # an ista use: the mark is at least ista

let xs = []                # item type open
xs.push(1)                 # a lower bound: Int
xs.push(none)              # another: None; xs is Array<Int?>
```

- **A. For any local whose type has arguments its declaration didn't fix.** Each use adds a bound.
  Where the scope ends, the argument is the join of those bounds. A use that needs the type
  settles it there, and uses no type allows are an error at the later use, naming the earlier
  one. Rust, OCaml and F# do this.

  §3.3's "an empty `[]` needs an expected type" then becomes "an empty `[]` or `[:]` takes its type
  arguments from an expected type, else from the uses of the local it initializes; with neither,
  they settle to `Never` where the type stays inside the scope, and are error 5300 where it flows
  out with no bound".

  Settled with the proposal and its review: a lambda's uses count where the lambda is written; an
  argument no use bounds settles to the least: `simple` for a mark, and `Never` for a type only
  where the type stays inside the scope. Where it flows out with no bound (an inferred result,
  parameter or lambda result, as in `fn fresh(): []`), error 5300 stays at the literal, so no
  caller trips over an `Array<Never>` (review round 4). Uses
  bound by position: a value flowing in adds a lower bound, a place read into an upper bound, an
  exact position with a concrete type settles, and an exact position typed by the callee's own type
  parameter (a method's receiver, or `xs` in `push(&xs, 1)`) takes the open argument as it is,
  adding bounds instead of settling. So queries bound too (`xs.includes("a")` then `xs.push(1)` is
  an error). Settling follows §8.1's five steps, a mark settles to the least its uses allow (§9.2),
  and §8.1's receiver sentence holds for settled locals. An argument several locals hold
  (`const ys = xs`) settles where the scope of the last of them ends.
- ~~B. Marks only, as one rule in the marks chapter.~~
- ~~C. Neither: ista code writes `holder<"ista">()`.~~

Cost: large, the biggest change after the engine. A local's type stays a set of pending bounds
until its scope ends, so code generation waits for a final pass that settles them, an editor hover
in the middle of the scope needs the scope solved, and an error can name a use far away. No
noticeable change in checking speed. In practice open arguments come only from empty literals and
from calls no argument decides (`[]`, `{}`, `holder()`), so it can ship in that scope first.

With other answers:

- **Union merging:** `Box<?> | Box<String>` can't merge until `?` settles, so a union holding an
  open argument is rebuilt through its constructor when it settles.
- **Widening:** a settled argument of a `let` widens as `let` does, so `let xs = []` followed by
  `xs.push(1)` gives `Array<Int>`, not `Array<1>`.

Settled while building it (phase 7, by the tech-lead, 2026-11-21):

- **A choice made now on an argument nothing bounds yet asks for the type.** The choice settles
  what the uses so far say; with no use yet, it is error 5300 at the literal, as before Rule 3:

  ```ista
  const xs = []
  if xs[0] == 1: …     # 5300 at the []: nothing says what xs holds yet
  ```
- **A call's type arguments no argument decides stay open,** as an empty literal's do, and the
  local's uses decide them (option A, not marks only):

  ```ista
  fn make<T>() -> Array<T>: []
  let xs = make()      # T open
  xs.push(1)           # xs is Array<Int>
  ```
- **An argument that met only the error type settles to the error type,** so one mistake is
  reported once, not again as "can't infer".
- **The facts recorded while an argument was open are rewritten once it settles,** so a hover, the
  rules run after checking and lowering read settled types, never a variable.
- **One system per function body, settled once the whole body is checked,** not one per block
  settled where its last local leaves scope. No use can follow the end of a local's scope, so the
  answer is the same, with one settling point instead of one per block. A receiver takes an open
  argument as an equality (the same variable, not a bound), and finished systems close as before.
  `engine-design-v2.md` 6.2 describes the per-block design.
- **A choice made now keeps what it settled, even where the choice then fails.** A later use that
  disagrees is reported naming the choice:

  ```ista
  let xs = []
  xs.push(1)
  const s = xs.nope()  # 5214: Array<Int> has no 'nope'; settles the item as Int
  xs.push(none)        # 5310: a choice made now (xs.nope()) settled it as Int
  ```

  The other way, settling on trial and keeping it only where the choice succeeds, would need a
  commit step at every choice site, for messages about code that is wrong already.
- **A local's uses leave it one type exactly when settling would settle it** (§8.1). With nothing
  flowing in, settling takes one written upper bound, never a type below them all, so two places
  it is read into that no written type serves are an error, naming the pair:

  ```ista
  const xs = []
  const a: Int? = xs[0]
  const b: String? = xs[0]   # 5310: None fits both, but no use wrote None
  ```

  A type with no values (`Never`) is no type the uses allow. An element type no use wrote, only
  their meet, would surprise more than being asked to write the type.

## Language rules the engine needs settled

### Which union members merge

§4.2 says "a member that another member holds whole merges into it, so no value sits in two
members". It then lists only three merges: a literal into its base, `true | false` into `Bool`,
and a type into an `any` member. So today these stay two members, and a value can sit in either:

```ista
type A = Box<"s"> | Box<String>
type B = (sendable fn() -> Int) | (fn() -> Int)
type C = Array<Int> | Array<Int?>
```

- **A. Merge whenever one member is below another**, by the engine's set meaning: A is
  `Box<String>`, B is `fn() -> Int`, C is `Array<Int?>`. Members that only *convert* stay apart,
  since their values differ: `Int | (Int,)` and `Pixel | { x: Int, y: Int }` (an `is` test tells
  a struct's value from a shape's).

  Two unions with the same members are then one type whatever their order, and no value depends
  on which member was written first. Unions that only factoring would join stay two forms of one
  set (settled with the engine design, below). Overloads such as `f(xs: Array<Int>)` and `f(xs: Array<Int?>)` still coexist,
  since overloads never merge.
- ~~B. Only the three listed merges, and §4.2's sentence is narrowed to them. One set of values then
  has several normal forms, and which member a value goes into depends on written order.~~

The research read the spec's intent as B. I recommend A because the engine's normal form must
match its meaning.

Cost: small on top of the engine. Building a union compares its members pairwise; only members
with the same head can hold one another, so grouping them by head keeps it near linear.

### Do `T` and `(T,)` agree?

Each fits the other (§4.5), so a join picks whichever came first:

```ista
const a = if c: x else: y      # x: Int, y: (Int,) — today Int
const b = if c: y else: x      # today (Int,)
```

- ~~**A. They don't agree: an error asking for the type.** Types that fit each other both ways but
  aren't one type have no join.~~
- B. The element wins (`Int`).
- ~~C. The tuple wins (`(Int,)`).~~

Cost (B): small, one rule in the join, which already sits above the set meaning with the other
conversions. So that the order of the branches never matters, the join is taken over all the types
at once: the least wrapped type every other converts into. The conversion applies once, so `Int`,
`(Int,)` and `((Int,),)` join to `(Int,)`, the only one the other two convert into.

### Is proposal 6's number conversion a fit?

Proposal 6 makes a compile-time integer a `Float` or `Decimal` where one is expected. Its Rule 3
says the conversion "reaches inside other types as the conversion into a union does", while its
implementation note 2 says only the check of a literal converts:

```ista
const b: Box<Float> = Box { v: 5 }     # the literal 5 is checked as a Float
const n = 5
const c: Box<Float> = Box { v: n }     # n is a literal-typed const, checked as a Float
const xs = [[1], [2.5]]                # Array<Array<Float>> needs a join of 1 and 2.5
```

At run time an `Int` is a `bigint` and a `Float` a JS `number` (`docs/arch/definition.md`), so
this conversion changes the value. A fit that reaches inside a value must leave it as it is; that
is why the one-element tuple conversion, which builds a tuple, is refused inside parts (§4.5).

- ~~A. A fit, keyed on the literal's value, composing through variance like every other fit.~~
  Ruled out: `Box<5>` into `Box<Float>` would rebuild the box at run time, and `Array<1 | 2>` into
  `Array<Float>` would copy the array: hidden O(n) work, or else an unsound value.
- **B. A step in checking literals, with one join rule.** A literal-typed integer checked where a
  `Float` or `Decimal` is expected is built as one, at no cost. Literal types join before anything
  is built: `1` and `2.5` join to `Float`, so `xs` above is `Array<Array<Float>>`. Fitting doesn't
  change. Overload ranking counts it as a conversion, behind "taken as it is", and the value
  decides it: `9007199254740993` into a `Float` stays refused, because it isn't exact. Proposal
  6's Rule 3 sentence is narrowed to this.

Cost (B): small. This decides how proposal 6's literal-types batch is built.

### Is a type with a `Never` part empty?

Today only `Never` itself has no values:

```ista
enum Outcome<T, E> { Ok(T), Err(E) }
fn get(r: Outcome<Int, Never>) -> Int:
    match r:
        case Ok(v): v          # today: error, Err isn't handled
```

- **A. A type is empty when a value of it would need a value of `Never`.** That covers a tuple
  item, a required struct field, and a variant's payload, where it makes that variant
  unreachable. So `Err` needs no case above, and `(Never, Int) | Int` is `Int`. `Array<Never>` is
  not empty: it holds `[]`. Rust does this.
- ~~B. Only `Never` is empty, as in TypeScript.~~

Cost: small to medium. Under the set meaning a part that is empty makes its tuple, struct or
variant empty by definition; exhaustiveness and the JSON codec then skip unreachable variants. A
recursive type with no way to end, `type Stream = (Int, Stream)`, has no finite value and so
would be empty: it stays an error where it is declared, as it is today (5211).

### Is `Bool` the union `true | false`?

§4.1 says it is, but the code treats `Bool` as a primitive:

```ista
match flag:
    case true: …
    case b: …       # today b: Bool; under A, b: false
```

- **A. Yes, everywhere:** narrowing, difference and the "always true" warning treat `Bool` as
  `true | false`.
- ~~B. Only where a union is written.~~

Cost: small.

### Are `1.0` and `1` one literal type?

The second review settled that a fractional literal type's identity is its exact decimal, so
`12.50` and `12.5` are one type. That leaves open whether `1.0` and `1` are one type too.

- **A. Two types.** The base is part of identity: `const p = 1.0` widens to `Float`, and
  `const n = 1` to `Int`.
- ~~B. One type, the number 1, with two bases. One type with two bases needs a rule for which base
  wins.~~

Cost: small. A matches run time, where `1` is a `bigint` and `1.0` a `number`.

### Is `"a"` a `String` in a test?

Three places answer differently today:

```ista
fn g(x: "a") -> Bool: x is String        # "always false"
fn h(x: "a" | Int) -> Bool: x is String  # true for "a"
type Tag<T> = match T:
    case String: "str"
    case _: "other"
# Tag<"a"> is "str"
```

- **A. Yes, everywhere.** `"a"` is one of `String`'s values, so `g` is "always true".
- ~~B. Never. `h` and `Tag` change.~~

§11.3 says both. A follows from the set meaning, and nothing breaks.

Cost: small: the three places become one query.

### May a `(None,)` be `none`?

A one-element tuple converts to and from its item (§4.5), and at run time it is a real tuple
(`docs/arch/definition.md`). Today the answers conflict:

```ista
fn a(x: (None,)) -> Bool: x is none   # true at run time
fn d(x: (None,)) -> Int: x ?? 1       # error: not an optional
```

The conversion is the one in "Do `T` and `(T,)` agree?", but that question only picks a type for a
join, inside fitting. This one decides whether tests (`is`, `==`, `match`) see through it, and
`None` can't be special, so the answer holds for every `T`. Proposal 12 (variadic tuples) decides
it: a pack is a tuple keyed by position, and a pack of one reads as its value only through this
conversion.

- **A. No: tests don't see through the conversion.** `x is none` on a `(None,)` is "always false",
  and `x ?? 1` stays an error; code writes `x.0 is none` and `x.0 ?? 1`. Proposal 12 holds as
  written: wherever a pack is used as a tuple (keys, loops, mappings, spreads, `case tuple`), a
  pack of one is a tuple, and where a value is expected it gives its element. A test means the
  same in a generic body and in each of its instantiations, and a `match` on values agrees with
  one on types, which §4.6 makes exact.
- ~~B. Tests see through the conversion, for every `T`.~~ Ruled out:
  - A test on a pack would depend on its length, which a generic body doesn't know. With `a: A`
    and `A is tuple`, `a is Int` may hold for `A = (Int,)` and never for a longer pack, so the
    body, checked once, can neither warn nor narrow.
  - A `match` on values would disagree with one on types (§4.6, and proposal 12's
    `case tuple { 0: infer H }`), unless §4.6 changes, which ends the `match (D,):` idiom for
    matching a union whole.
  - Either a test stops meaning "the value is in this set", or `Int` and `(Int,)` become one type,
    which is C.
  - The conversion applies once, so `x is Int` would hold for an `(Int,)` but not an `((Int,),)`.
- ~~C. A one-element tuple is its element: `(T,)` is `T`.~~ Ruled out: it breaks proposal 12 at
  its base. A pack of one would not meet `A is tuple`, has no key `0`, and can't be spread or
  looped over, so `run(printInt, 1)` stops checking; and `match (D,):` stops matching a union
  whole. Making every value also a one-element tuple of itself would give a pair the keys `0 | 1`
  and `0` at once.

Cost (A): small. Today's run-time `true` for `a` above (B131) changes.

### How deep does `let` widen?

`let` widens a literal type to its base, and a sendable function type to the plain one (§7.1).
The code widens literals only at the top, but functions at any depth, their parameters included,
which is unsound:

```ista
fn f(cb: sendable fn() -> Int) -> Int: cb()
let g = f            # today: fn(fn() -> Int) -> Int
g(plainCallback)     # accepted, though f(plainCallback) is refused
```

- **A. By variance, one rule for literals and functions.** A part widens where it is covariant
  (`gives`: items, fields, results), never where it is contravariant (`takes`: parameters), and
  where it is invariant only if the value was just built from literals, so no alias still sees
  the old type (§4.3 and proposal 6 already say this for literals). Every type parameter already
  has a variance, written or derived, so the five places that hard-code one today become one
  table.
- ~~B. The top only, for both.~~

Cost: small.

### Which traits does `Never` meet?

Today `Never` meets `Sendable` but not `Stringable`. A union with `Never` is the union without it,
so `Never` must not take a trait away from `T | Never`.

- **A. Every trait none of whose requirements runs without a value.** Marker traits and
  requirements that take a receiver (`toString(self)`) are met, since nothing can call them.
  `Monoid` is not, since `T.zero()` would run.
- ~~B. Every trait.~~
- ~~C. Only marker traits.~~

Cost: small, read from the trait's declaration.

### Can code elsewhere add a type's conformances?

This decides whether `any(Shape)` is a closed set of known types:

```ista
match x:                 # x: any(Shape)
    case Circle: …
    case Square: …       # exhaustive if Circle and Square are all the types that meet Shape?
```

- **A. Open.** Another module may add a conformance. `any(Shape)` is never covered by its known
  types, and an error in a module depends only on what it imports, as in Dart. A closed set is
  written today as a union, `type AnyShape = Circle | Square`, whose `match` is exhaustive; a later
  "sealed trait" could close one trait deliberately.
- ~~B. Closed per program.~~ Ruled out:
  - Conformance is structural (§8.2): any new type, in any module, with the required functions
    meets the trait, possibly by accident, and breaks every exhaustive `match` on it, a package's
    code included, since proposal 18 compiles packages with the program.
  - The conforming types are often endless (`Box<T>` meets a trait for every `T` that does; a
    union meets it member by member), so exhaustiveness would work for some traits and not others,
    decided by code elsewhere.
  - Every module's check would depend on the whole program: the editor re-checks every such
    `match` when any file changes, and no result can be cached per module.
  - With union merging, `any(Shape)` would equal `Circle | Square`, so a type's normal form would
    depend on the program.

Cost (A): small. Proposal 18 (packages) has to agree.

### What does a test on an `any(T)` value narrow to?

```ista
fn f(x: any(Stringable)):
    if x is Int: …       # x: Int here
    else: …              # x: ?
```

- ~~**A. `any(Stringable)`, unchanged, where the test fails.** "Any Stringable but not an `Int`"
  isn't a type users can write, and keeping the whole type is the safe over-approximation.~~
- ~~B. A type users can't write, shown in messages as `any(Stringable) (not Int)`.~~
- **C. A type users can write:** `any(Stringable) - Int`. The engine needs negation
  anyway, and C removes B's flaw of messages showing a type nobody can write. The real use is
  "anything but `none`" in generic code, `T - None`; Kotlin added `T & Any` for exactly this.
  Three limits:
  - Only what `is` can test at run time may be subtracted: literals, `None`, a nominal type's head,
    `any(T)`, and tuples of these. Not a function type, and not `Array<Int>`, since element types
    can't be checked at run time.
  - A negation never infers a type argument. Given an `Int?`, `f<T>(x: T - None)` could take `T`
    as `Int?` or as `Int`.
  - `T - None` with `T` unknown stays undecided until `T` is known: fine for callers, weak inside
    generic bodies.

Cost: C medium, mostly syntax, the printer, the formatter, the editor grammar and the spec.

**The syntax** (the human's amendments, 2026-11-20):

- A type operator named by a word is written call-like and lowercase: `any(X)`, `any(X & Y)`,
  `any(X)?` and `keyof(S)` are canonical, and every new one takes that form. This replaces an
  earlier `Any<X>` spelling, and settles whether `keyof` changes too.
- The bare forms stay accepted, for people coming from Rust or Swift, and `ista fmt` rewrites them
  to the call-like ones:
  - bare `keyof S` takes one type, binding tighter than every type operator and looser than `?`,
    type arguments and `S[K]`, as TypeScript's does;
  - bare `any X` takes the trait it names and every `&`-joined name after it that is a trait;
    a name that is a type ends it, so `any X & T` is `any(X) & T`; `any X?` is `any(X)?`, as today;
  - grouping a bare `any` needs its names resolved, so the parser keeps a bare `any` and its
    `&`-joined names as one node, and one grouping function, shared by the checker and the
    formatter, splits it at the first name that isn't a trait; `ista fmt` rewrites one only where
    its names resolved, as it renames aliases (proposal 6). The review's round 3 suggested grouping
    it by syntax alone; not taken, since `ista fmt` would then turn the error `any X & T` into the
    error `any(X & T)`.
- A call-like form takes exactly one operand: `keyof(A, B)` is an error suggesting `keyof((A, B))`.
- `keyof` becomes a reserved word, so no function is named `keyof`, and a field loop's header takes
  `keyof(S)`. Inside `<…>`, an `any(…)` or `keyof(…)` with capitalized contents counts as a type, as
  a capitalized name does; with lowercase contents it is a call.
- The type operators are `|` (union), `&` (meet), `-` (difference) and `is` (in constraints).
  There is no negation on its own (the review of the proposal): a lone "not `P`" would be a top
  type the language doesn't have, and every useful one is a difference.
- Inside `any(…)`, traits are joined by `&`; `any(X) & any(Y)` normalizes to `any(X & Y)` after
  inclusion, the printed form; a union inside is an error.
- Grouping: `?`, type arguments and `S[K]` bind tightest, then a bare `keyof` and a bare `any` with
  its `&`-joined names as one unit (`any X - Int` is `any(X) - Int`), then `-`, `&`, `|`, `->`, and
  `is` loosest, as C and Python order `-`, `&` and `|` and Python its comparisons.

## Spec fixes that only need your yes

Each is a contradiction where the research found which side is right, and each is small.

1. **`Fn`'s variance.** §8.1 reads an extern struct declared with no variance words as invariant,
   and the prelude declares `Fn` that way. §6.4 and the code make parameters contravariant and the
   result covariant. The fix: §8.1 and §19.1 state `Fn`'s variance as §6.4's.
2. **`DataKind<"live" | "simple">`.** It breaks §8.1's rule that a member parameter takes one
   member. The fix: a member parameter in a trait bound may take a union of members, meaning any
   of them, and the code checks user traits by the same rule.
3. **`==` between unrelated types.** §10.2 refuses them, yet §11.1 decides `u == true` on
   `Int | String`, and the code does too. The fix: §10.2 adds "or one side is a literal or
   `none`", whose test is then decided.
4. **Proposal 19's Rule 2.** Its text says a failed `x is P` leaves "the members P doesn't
   select", but a failed `x is 1` on `Int | String` must leave `Int | String`, not `String`. Its
   implementation note 3 is right. The fix: the rule says "what P covers".
5. **Type `match`'s "first member".** §4.6 takes "the first of the type's members it matches",
   but unions have no order. The fix: members without variables match first, and the result must
   be the same whichever order is used, as the code already does.
6. **A `Future<Never>` fits any `Future<T>` of its kind.** It is sound, since such a future never
   gives a value, but the spec doesn't say it. The fix: §6.4 says so.
7. **`any(A & B) | any(A)` is `any(A)`.** §4.2 and §8.3 say it merges, but the code keeps two
   members (B135). The fix: the code follows the spec.

## Settled in the proposal's review

The review of proposal 21 (`proposal-review.md`) raised these; the human took the recommended
answer to each design question, and the rest follow from it.

- **Type `match` stays exact** (§4.6): `Box<"a">` doesn't meet `case Box<String>:`. Only a literal
  type matched whole meets a case naming its base, and a difference matched whole a case its left
  side meets (settled with the engine design, below).
- **Names belong to the written type, not its set:** `(q: Int, r: Int)` and `(Int, Int)` answer
  every question alike, and where union members or join branches disagree on names, the names
  drop.
- **A union of members in a trait bound** applies only to traits whose requirements don't mention
  that member parameter: `DataKind<"live" | "simple">` is fine, `Tagged<"draft" | "sent">` for a
  trait whose `tag()` returns its `S` is an error.
- **`Future`'s `T` stays invariant.** Spec fix 6 is kept as decided: only a `Future<Never>` fits any
  `Future<T>` of its kind. Widening other futures would rebuild a handle, a conversion nobody
  decided.

## Settled with the engine design

The engine design (`engine-design-v2.md`, open points 1, 11 and 12) found three places where
proposal 21 was silent or couldn't be followed as written. The human approved each, 2026-11-20.

- **Identity is one key comparison, exact up to the normal form.** Unions with the same values that
  only factoring would join stay two forms, related by "equivalent" (set equality):
  `(Int, String) | (Int, Bool)` and `(Int, String | Bool)`. Factoring products would change
  lowering's layouts and the keys its tables persist, and no affordable normal form joins every
  such pair.
- **Two function types meet in their greatest lower bound:** parameters unioned, results met, the
  lower mark and sendability. `(fn(Int) -> Int?) & (fn(String) -> Int)` is
  `fn(Int | String) -> Int`. Positions that don't order make the meet empty: `&T` against `T`, a
  pack against fixed parameters, two arities, async against not. A function value has one type,
  its own, so this is exact, and the full semantic rule for function types isn't needed.
- **A difference matched whole in a type `match` meets a case its left side meets,** as a literal
  type matched whole meets its base's: `Int - 0` meets `case Int:`, since it refines `Int` as `5`
  does. Inside another type it stays exact: `Box<Int - 0>` doesn't meet `case Box<Int>:`.
