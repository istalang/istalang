---
description: proposal 21 of docs/proposals, type algebra — one engine answering every type question, a type being a set of values with emptiness as its one primitive; conversions and the join as layers above it; "not yet" for types not inferred; type arguments decided by their uses; unions merged by inclusion; `any(X)` and `keyof(S)` as the call-like forms, the bare ones accepted; the type operators `|`, `&`, `-`; and the rules it settles (Never parts, Bool, literal identity, tests as membership, widening by variance, Never's traits, open conformance) — read before specifying or implementing anything that asks a type question
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [proposal, language, types, type-algebra]
---

# Proposal: type algebra

The checker answers each type question in its own place: 13 relations that work like subtyping, 5
joins, 7 walks over what a value holds, and 4 answers to "may this be `none`". Where they disagree,
users see it: 14 bugs (B123–B136 in `docs/work/tracker.md`), two of them unsound and one wrong at
run time. This proposal puts one engine behind every type question, and settles the rules the spec
left ambiguous or contradicted. It lands before every other proposal; proposals 6 (literal types),
12, 19 and 20 build on it.

The questions and the human's answers are in `docs/work/done/type-algebra/decisions.md`, the research in
`docs/work/done/type-algebra/research.md`, and the review this text answers in
`docs/work/done/type-algebra/proposal-review.md`. Section numbers refer to the spec (`docs/spec/`).

```ista
type Reply = Box<"ok"> | Box<String>     # one member: Box<String> holds Box<"ok">

fn get(r: Result<Int, Never>) -> Int:
    match r:
        case Ok(v): v                     # no Err case: an Err would need a Never

fn show(x: any(Stringable)) -> String:
    match x:
        case Int: "int"
        case rest: rest.toString()        # rest: any(Stringable) - Int

fn collect() -> Array<Int?>:
    let xs = []                           # its item type is decided by its uses
    xs.push(1)
    xs.push(none)
    xs                                    # Array<Int?>
```

## Rules

### 1. A type is a set of values

- **Meaning.** A type stands for the set of values that have it. "A is below B" means every value of
  A is a value of B.
- **One primitive: is a type empty.** Every type question derives from it:
  - **below:** A without B is empty;
  - **meet:** the values of both, written `A & B` (Rule 6);
  - **difference:** the values of A that aren't of B, written `A - B` (Rule 6);
  - **disjoint:** the meet is empty;
  - **narrowing:** the meet with what a test covers where it holds, the difference where it fails
    (proposal 19);
  - **exhaustive:** the subject is below the union of what the cases cover (§11.4).
- **What each form means.**

  | Form | Its values |
  | --- | --- |
  | a literal type | its one value |
  | `Int`, `String` | every value of that base; a literal type is below its base |
  | `Float` | every `Float`; a fractional literal type (proposal 6) is below it, as Rule 10 says |
  | `Bool` | `true \| false` (Rule 7) |
  | a tuple | values built from values of its items; empty only as Rule 8 says. A tuple splits across a union: `(Bool,)` is below `(true,) \| (false,)` |
  | a struct or enum instance | values built from values of its parts; empty only as Rule 8 says. Instances are ordered by their arguments (next row) and never split across a union: `Box<Bool>` isn't below `Box<true> \| Box<false>` |
  | a nominal type's arguments | by variance (§8.1, Rule 11): a covariant argument orders instances by inclusion, a contravariant one reversed, an invariant one exactly, an ordered one by its union's order (Rule 14.1) |
  | `Array<T>` | arrays whose items are `T`s; `Array<Never>` holds `[]` |
  | a function type | the functions whose own type is below it, by structure: parameters reversed, the result, then the mark and the sendability by their orders (Rule 14.1). A function value has one type, so two function types meet in their greatest lower bound: parameters unioned, results met, the lower mark and sendability. `(fn(Int) -> Int?) & (fn(String) -> Int)` is `fn(Int \| String) -> Int`. Positions that don't order make the meet empty: `&T` against `T`, a pack against fixed parameters, two arities. Asyncness is no position: an async function's type is the one giving a future (§6.4), so `(fn() -> Int) & (fn() -> Future<Int>)` is `fn() -> Never` |
  | `any(T)` | the values whose types meet `T`, through `T`'s variance too: a type meeting `Source<Int>` is inside `any(Source<Int?>)` (§8.3); a set left open (Rule 13) |
  | a type parameter in its generic body | whatever it becomes, `Never` included unless its constraint rules it out (§4.6). It is below only what every instantiation is below: itself, its constraints' `any(…)`s, and unions holding it. Its meet with a type it isn't known to be below stays `T & X`, neither empty nor `T`, while `T & any(C)` for `T is C` is `T`; and it is known not empty only where its constraint guarantees a product or a member |
  | `keyof(S)`, `S[K]`, a mapped type, a type `match` | what it reduces to, or unreduced while it depends on a type not known yet (Rule 2) |

- **A recursive type means its finite values,** so one with no way to end,
  `type Stream = (Int, Stream)`, would hold none. It stays an error where it is declared, as today
  (5211).
- **What a test can tell apart decides inclusion.** A test sees inside an `any(T)` (§8.3: `case Int`
  matches an `Int` inside an `any(Stringable)`), inside a union, and through a literal type to its
  base, so these three of §4.1's six conversions are inclusion: an `Int` is a value of
  `any(Stringable)` and of `Int | String`. Lowering derives an `any(…)`'s run-time tag from the concrete
  types. The other three stay conversions, since a test tells their sides apart: a struct into its
  shape, a function made async, and `T` and `(T,)`. Fitting stays "below, or one conversion";
  members that only convert into each other stay apart in a union; and a test never sees through a
  conversion (Rule 9).
- **Names are not part of a set.** Tuple item and parameter names (proposal 20) belong to the
  written type, beside its set: `(q: Int, r: Int)` and `(Int, Int)` hold the same values and answer
  every question alike. Where union members or join branches disagree on names, the names drop.

### 2. "Not yet"

```ista
let xs = []            # Array<?>: nothing has said what it holds
if xs[0] is Int: …     # can this test be decided?
```

- **A question has three answers: yes, no, or not yet.** It answers "not yet" while it depends on a
  type not inferred yet, and never fixes that type itself.
- **Callers handle "not yet" in two ways:**
  - a check that only warns, such as "always true", stays silent;
  - a choice that must be made now, such as choosing an overload, first settles the pending uses
    (Rule 3), then reports "write the type" if it still can't decide.
- **A computed type** that depends on a type not known yet stays unreduced, and decides early only
  where every type it could become gives the same answer.
- **A budget per question,** measured on the size and depth of the types it reads, so a cached answer
  never changes it and every checking order gives the same verdict. A step cap far past that measure
  stops only search-hard questions, at the same verdict in every run and order. One
  that runs out answers "not yet", never a wrong "yes", and is reported as any "not yet" is: silent
  where only a warning would follow, an error where a choice must be made. Its message says the
  question is too large, not "write the type", since the types are already written.

### 3. Type arguments decided by use

```ista
let xs = []                # item type open
xs.push(1)                 # Int flows in: a lower bound
xs.push(none)              # None flows in: xs is Array<Int?>

const hold = holder()      # mark open
hold.it work()             # work is ista: the holder is at least ista
```

- **Which locals.** A local whose type has type arguments its declaration didn't fix: an empty
  literal (`[]`, `[:]`), or a call no argument decides (`holder()`).
- **Each use bounds an open argument by its position:**
  - a value flowing in adds a lower bound: `xs.push(1)`, and `xs.includes("a")` too;
  - a place the local, or a part of it, is read into adds an upper bound: `const n: Int? = xs[0]`,
    or `takes(xs)` for `fn takes(a: Array<Int | String>)`;
  - an exact position (a `&` parameter, an invariant argument) whose type is concrete settles it
    there: `fn f(a: &Array<Int>)` given `&xs`;
  - **an exact position whose type is the callee's own type parameter being inferred takes the open
    argument as it is,** receiver or not, and the call's other arguments bound it by their own
    positions. `self: &Array<T>` in `xs.push(1)` and `xs: &Array<T>` in `push(&xs, 1)` are one
    position (§6.2: they are the same call), so both add the lower bound `Int`. Queries bound too:
    after `xs.includes("a")`, a later `xs.push(1)` is an error.
- **Settling follows §8.1's five steps,** where the scope of the last local holding the argument
  ends, or where a choice needs the type (Rule 2). `const ys = xs` gives `ys` the same open
  argument as `xs`, so an inner `ys` going out of scope doesn't settle it before `xs`'s later uses.
  The steps: the exact type, the result's context, the common type of the lower bounds (Rule 5),
  an upper bound (a written union among them), then the parameter's default. A mark settles as §9.2
  says, to the least the uses allow (Rule 5), `simple` with no use at all.
- **A type argument with no bounds at all** settles to `Never` only where nothing outside the
  scope sees the type: `let xs = []` never pushed to, read only in its scope, is an
  `Array<Never>`. Where its type flows out with no bound, into an inferred result, parameter or
  lambda result, error 5300 ("write the type") stays at the literal, as today, rather than an
  `Array<Never>` that every caller trips over:

  ```ista
  fn fresh(): []                 # error 5300 at the literal
  fn append(x: Int, xs = []): …  # error 5300 at the literal
  fn make():
      const xs = []
      xs                         # error 5300 at the literal: Array<?> flows into the result
  ```

  ```ista
  fn takes(a: Array<Int | String>)
  let xs = []
  xs.push(1)
  xs.push("a")
  takes(xs)          # the upper bound settles xs as Array<Int | String>
  ```

- **Uses no single type allows** are an error at the later use, naming the earlier one.
- **A lambda's uses count where the lambda is written,** in the order of the code around it.
- **A settled argument widens** by Rule 11, as the local's declaration does: `xs.push(1)` alone
  gives a `let` an `Array<Int>`, not an `Array<1>`.
- **§8.1's receiver sentence** ("a method's receiver gives its type parameters exactly … never a
  reason to widen `xs`") holds for a local whose type is settled.
- **§3.3's** "an empty `[]` or `[:]` needs an expected type" becomes "an empty `[]` or `[:]` takes
  its type arguments from an expected type, else from the uses of the local it initializes (Rule 3);
  with neither, they settle to `Never` where the type stays inside the scope, and are error 5300
  where it flows out with no bound".
- A lambda's mark is already decided by its body (§6.4); this decides a value's type by what is done
  with it, as Rust, OCaml and F# do.

### 4. Unions merge by inclusion

- **A member below another merges into it**, by Rule 1: §4.2's "so no value sits in two members"
  becomes the whole rule, beyond its three listed cases.

  ```ista
  type A = Box<"s"> | Box<String>             # Box<String>
  type B = (sendable fn() -> Int) | (fn() -> Int)  # fn() -> Int
  type C = Array<Int> | Array<Int?>           # Array<Int?>
  type D = any(Stringable & Encodable) | any(Stringable)  # any(Stringable) (B135)
  type E = Int | any(Stringable)              # any(Stringable), as §4.2 says today
  ```

- **Members that only convert stay apart,** since a test tells their values apart: `Int | (Int,)`,
  and a struct and its shape, `Pixel | { x: Int, y: Int }`.
- **Unions with the same members are one type** whatever their order, and no value's member
  depends on the order the members were written in. Unions with the same values that only
  factoring would join stay two forms of one set, related by "equivalent" (each below the other):
  `(Int, String) | (Int, Bool)` and `(Int, String | Bool)`. Factoring would change lowering's
  layouts and keys (note 3).
- **Members holding a type not known yet** merge once it is known (Rule 3), as substitution already
  merges them again (§4.2, **Collapse**).
- **Overloads don't merge:** `f(xs: Array<Int>)` and `f(xs: Array<Int?>)` still coexist (§6.3).

### 5. One join

- **The rule stays §4.2's:** values agree on the given type that holds the others, after widening
  (Rule 11). A join builds no new union, except §4.2's `None`: values that may be `none` agree on
  the optional of what the others agree on, which Rule 3's `Array<Int?>` relies on.
  `if c: 1 else: "a"` stays an error.
- **Taken over all the types at once,** so order never matters (B125): the type every other one is
  below or converts into.
- **Between types that convert into each other,** the least wrapped wins. A conversion applies once,
  so `Int` and `(Int,)` join to `Int`, and `Int`, `(Int,)` and `((Int,),)` join to `(Int,)`, the only
  one the other two convert into.
- **Proposal 6's number literals:** "converts into" includes proposal 6's step that builds an
  expression of an integer literal type as a `Float` or `Decimal`. So `1` and `2.5` join to `Float`,
  `[[1], [2.5]]` is an `Array<Array<Float>>`, and `[n, 2.5]` for `const n = 5` is an
  `Array<Float>`. The join happens before any value is built. The step is never a fit: a `Float` is
  a `number` and an `Int` a `bigint` at run time, so a fit reaching inside `Box<5>` would rebuild
  the box.
- **An ordered position joins by its order** (Rule 14.1): bounds on a mark or a sendability join to
  the least element of the order above every bound, as §9.2 settles a mark. `"simple"` and
  `"ista"` join to `"ista"`, so a holder given a simple call and then an ista one is an ista holder;
  `"live"` and `"ista"` have no join.
- **Every place that joins uses it:** `if` and `match` branches, collection items, `??` (B132), the
  lower bounds of Rule 3, member parameters, ordered positions, and §4.3's agreeing values.

### 6. Type operators, `any(X)` and `keyof(S)`

- **A type operator named by a word is written call-like and lowercase:** `any(X)`, a value whose
  type, decided at run time, meets the trait `X`, and `keyof(S)`, the union of `S`'s keys. Every
  new one takes the same form. `S[K]` keeps its brackets.
  - **A call-like form takes exactly one operand.** `keyof(A, B)` is an error suggesting
    `keyof((A, B))`, the keys of the tuple type `(A, B)`; `any(X, Y)` is an error suggesting
    `any(X & Y)`.
  - **Inside `any(…)`, traits are joined by `&`,** as after `is`: `any(X & Y)`. A union inside is
    an error: `any(X | Y)` is written `any(X) | any(Y)`. Its optional is `any(X)?`.
  - **`any(X) & any(Y)` normalizes to `any(X & Y)`,** the form messages print, after inclusion:
    where one side is inside the other, the meet is that side. For a `trait Source<T>` that only
    gives its `T`, `any(Source<Int>) & any(Source<Int?>)` is `any(Source<Int>)`. Two
    instantiations of one trait never stand in one `any(…)`, since naming a trait twice is an
    error (§8.3), so where neither is inside the other the meet stays
    `any(Source<Int>) & any(Source<String>)`.
- **The bare forms are accepted too,** for people coming from Rust or Swift, and `ista fmt` rewrites
  them to the call-like ones:
  - **bare `keyof S`** takes one type, binding tighter than every type operator and looser than `?`,
    type arguments and `S[K]`, as TypeScript's does: `keyof S[K]` is `keyof(S[K])`, and
    `keyof S | T` is `keyof(S) | T`;
  - **bare `any X`** takes the trait it names, and every `&`-joined name after it that is a trait:
    `any X & Y` with `Y` a trait is `any(X & Y)`. The first name that isn't a trait, a type
    parameter or any other type, ends it: `any X & T` is `any(X) & T`. `any X?` is `any(X)?`, as
    today.
  - **Contained in one place.** Only resolution tells a trait from a type, so the parser keeps a
    bare `any` and its `&`-joined names as one node, and one grouping function, shared by the
    checker and the formatter, splits that node at the first name that isn't a trait. `ista fmt`
    rewrites a bare `any` only where its names resolved, as it renames aliases (proposal 6), and
    leaves it as written otherwise. The grouping function and the printer keep the unit's
    grouping where the `?` spans a split: `any X & T?`, with `T` a type, is `(any(X) & T)?`, and
    `ista fmt` writes it so, never `any(X) & T?`, which is `any(X) & (T?)`. A bare `keyof` needs no
    names, so the parser groups it alone.
  - **A bare `any X` is a type form only,** never a pattern: in a pattern, `case any` binds a
    variable named `any`. §11.3 adds only `case any(X)`.
- **Operators on types:**

  | Written | Means |
  | --- | --- |
  | `A \| B` | union: the values of either |
  | `A & B` | meet: the values of both |
  | `A - P` | difference: the values of `A` that aren't of `P` |
  | `T is C` | a constraint (§8.1), as today |

  There is no negation on its own: a lone "not `P`" would be a top type, holding functions, handles
  and live and ista data at once, with no kind, sendability or `==` to give it. Every useful
  negation is a difference.
- **Grouping,** in one place (§4.2's Precedence bullet): `?`, type arguments and `S[K]` bind
  tightest, then a bare `keyof`, and a bare `any` with its `&`-joined names as one unit (whose `?`
  applies to the whole unit), then `-`, then `&`, then `|`, then `->`, and `is` loosest. `-` groups
  to the left. This is the order C and Python give `-`, `&` and `|`, with `is` loosest as Python's
  comparisons are. So:
  - `A | B & C - D` is `A | (B & (C - D))`, and `A - B - C` is `(A - B) - C`;
  - `any X - Int` is `any(X) - Int`, and `any X & Y - Int`, with `Y` a trait, is
    `any(X & Y) - Int`;
  - `Int - 0?` is `Int - (0?)`;
  - `fn() -> A - B` returns `A - B`;
  - `T is X & Y` constrains `T` by both traits.
- **Parsing type arguments** (§8.1): `&` and `-` count as `|` does, so `a < B & C > (d)` and
  `a < B - C > (d)` are calls. A `keyof(…)` is always a type, since `keyof` is reserved. An `any(…)`
  whose contents start with a capital counts as a type, as a capitalized name does, so
  `a < any(B) > (c)` is a call; with lowercase contents, `a < any(b) > (c)`, it is a call of the
  function `any` between comparisons. A comparison that
  looks like type arguments needs parentheses, as today.
- **`keyof` is a reserved word,** so no function or variable is named `keyof`, and `keyof(S)` is
  never a call. A field loop's header takes `keyof(S)` (§11.2). `any` stays a contextual word,
  since `futures.any` is a function.
- **What `-` takes.** Its right side must be what an `is` test on a value of its left side can check
  when the program runs (§11.3): a literal, `None`, a type name as a type pattern writes it (a
  generic one by its bare name), an `any(X)`, and tuples of these. `Int? - Array<Int>` is an error,
  since an array's item type can't be tested, and so is `any(Stringable) - Box`, since against an
  `any(…)` value a bare generic name names no type (§11.3).
- **A meet or a difference infers its type parameter as the parameter would alone, wherever it
  stands** (Scala, TypeScript): `f(1)` for `f<T>(x: T & Int)` infers `T = Int`, as do `Cell<T & Int>`
  given a `Cell<Int>` and `fn(T & Int) -> Int` given a `fn(Int) -> Int`; an `Int?` given for
  `f<T>(x: T - None)` makes `T` an `Int?`, whose `T - None` refuses it.
- **In a generic body,** `T - None` and `T & X` stay as they are until `T` is known. Callers see
  them reduce; the body reads `T - None` as `T`'s values without `none`.
- **What they hold.** A value of `A & B` has both types, so it has the guarantees of either side
  (sendability, disposability, its kind, `==`). A value of `A - P` has `A`'s. Decoding an `A - P`
  decodes an `A` and then refuses a value of `P`: a field `code: Int - 0` read from JSON refuses `0`.
- **Messages print the call-like forms,** and what can be written: what is left of an
  `any(Stringable)` after `case Int` shows as `any(Stringable) - Int`.

  ```ista
  fn retryable(code: Int - 0) -> Bool: code >= 500
  fn describe(x: any(Stringable) - String) -> String: x.toString()
  type Shown = any(Stringable & Encodable)?
  fn names<S is struct>(s: S) -> Array<keyof(S)>: …
  ```

### 7. `Bool` is `true | false`

- Everywhere: narrowing, difference, exhaustiveness and the "always true" warning.

  ```ista
  match flag:
      case true: …
      case b: …       # b: false
  ```

### 8. A required part with no values empties the whole

- **A tuple item, a required struct field, or a variant's payload** whose type is empty after
  substitution makes that tuple, struct or variant empty. An empty variant is unreachable:
  `Result<Int, Never>` needs no `Err` case, and `(Never, Int) | Int` is `Int`.
- **A type argument alone never empties a type.** Covariant arguments order instances, but
  emptiness is decided by required fields:
  - `struct Opt<T> { v: T? }`: `Opt<Never>` holds `Opt{v: none}`;
  - `struct Tag<T> { n: Int }`: `Tag<Never>` holds a `Tag`;
  - an extern type's arguments never empty it: `Array<Never>` holds `[]`, a `Map<K, Never>` holds
    `[:]`;
  - a handle `Slot<Never>` is a slot that is always empty, not an empty type.

### 9. Tests are membership

- **`x is P` holds when `x`'s value is a value of `P`.** One answer in `is`, `match` and narrowing:

  ```ista
  fn g(x: "a") -> Bool: x is String        # always true: "a" is a String
  fn h(x: "a" | Int) -> Bool: x is String  # true for "a"
  ```

- **Type `match` stays exact** (§4.6): `Box<"a">` doesn't meet `case Box<String>:`. What it shares
  with tests is a type matched whole that refines another: a literal type meets a case naming its
  base, and a difference meets a case its left side meets. For
  `type Tag<T> = match T: case String: "str" case _: "other"`, `Tag<"a">` is `"str"`, as today, and
  so is `Tag<String - "">`, since `String - ""` refines `String` as `"a"` does. Inside another type
  both stay exact: `Box<Int - 0>` doesn't meet `case Box<Int>:`.
- **A test never sees through a conversion.** A one-element tuple is a real tuple at run time, so a
  `(None,)` is never `none`: `x is none` and `x == none` are always false, and `x ?? 1` treats `x`
  as no optional (error 5406 today, a warning under proposal 19). Code writes `x.0 is none` and
  `x.0 ?? 1`.
- **Why not see through it.** Proposal 12 reads a pack of one as its value only through this
  conversion. A test that saw through it would depend on a pack's length, which a generic body
  doesn't know: with `a: A` and `A is tuple`, `a is Int` would hold for `A = (Int,)` and never for a
  longer pack, so the body, checked once, could neither warn nor narrow. And a `match` on values
  would disagree with one on types, which stays exact: `match (D,):` matches a union whole.

### 10. A literal type's identity includes its base

- **`1` and `1.0` are two types:** `let n = 1` widens to `Int`, and `let p = 1.0` to `Float`.
- **Fractional literal types come with proposal 6;** §4.3 has `String`, `Int` and `Bool` literal
  types today. Each is identified by its exact decimal, so `12.50` and `12.5` are one type. Two
  different decimals may round to one `Float`, so the engine keeps them apart from `Float`'s values:
  - a fractional literal type is below `Float` only, and never decided disjoint from another one;
  - a test against one is never decided: for `const p = 0.1` and
    `const q = 0.1000000000000000055511151231257827`, `p == q` is computed when the program runs;
  - it goes into a `Decimal` only through proposal 6's literal step (Rule 5).

### 11. Widening, one operation, by variance

- **Widening** makes a literal type its base and a sendable function type the plain one (§7.1), in
  each part as the part's variance allows:
  - a covariant part widens (items, fields, results);
  - a contravariant part never does (parameters);
  - an invariant part widens only where the value was just built from literals, so no alias can
    still see the old type.

  ```ista
  fn f(cb: sendable fn() -> Int) -> Int: cb()
  let g = f            # fn(sendable fn() -> Int) -> Int: its parameter stays (B128)
  g(plainCallback)     # error, as f(plainCallback) is
  ```

- **It is the one widening.** `let` (§7.1), the join (Rule 5), settled type arguments (Rule 3) and
  §4.3's agreeing values all apply it. §4.3's "every literal type inside widened" is this rule for a
  value built from literals.
- **One variance per type parameter,** written or derived (§8.1), in one table with four entries:
  covariant, contravariant, invariant, and ordered by its union's order (Rule 14.1). Nothing else
  encodes variance.
- **`Future`'s `T` stays invariant,** as a handle's must: widening a future would need a follower
  future, another handle, so it would be a conversion, not inclusion. The table records one addition
  for it: a `Future<Never>` is inside every `Future<T>` of its kind (Rule 14.6).

### 12. Which traits `Never` meets

- **Every trait none of whose requirements runs without a value.** A generic function instantiated
  with `Never`, as `show<T is Stringable>` given an `Array<Never>`, runs with no `T` value, so a
  requirement taking one can never be called.
  - **Met:** marker traits; a required function one of whose parameters is empty with `Self` as
    `Never` (Rule 8), as a receiver, `toString(self)`, or `Addable<Self>`'s `add(left: T, right: T)`;
    and a required field, read off a value. A requirement taking no `Self` is met by a function
    declared for it, as for any type. An associated type
    of `Never` is `Never`: for `trait Keyed { type Key is Stringable, fn key(self: Self) -> Self.Key }`,
    `Never.Key` is `Never`, which meets `Stringable`.
  - **Not met:** a trait requiring a static function, as `Monoid`'s `T.zero()`, which would run; and
    a trait with a member-bounded associated type, `type Mode in Persistence`, since `Never` gives no
    member.

### 13. Conformance stays open

- **`any(T)` is never covered by the types known to meet `T`.** Conformance is structural (§8.2):
  any new type, in any module, meets `T` once its functions exist. So a `match` on an `any(Shape)`
  needs `case _`, and an error in a module depends only on what it imports.
- **A closed set is a union:** `type AnyShape = Circle | Square` is exhaustive with one case each.

### 14. Spec contradictions resolved

1. **`Fn`'s variance.** §8.1 reads an extern struct declared with no variance words as invariant,
   and the prelude declares `Fn<Args, Result, Kind in Mark = "simple", Send in Sendability =
   "plain">` that way. §8.1 and §19.1 state §6.4's: parameters contravariant, the result covariant,
   and `Kind` and `Send` **ordered by their union's order**, `simple` below `live` and `ista`, and
   `sendable` below `inert` below `plain`. That order is the variance table's fourth entry, and it
   serves `Fn`'s `Kind` and `Send` only. `DataKind`'s `K` relates by inclusion of its union of marks
   (§8.4: `DataKind<K1>` implies `DataKind<K2>` when `K1`'s marks are `K2`'s), which item 2 makes
   writable. Mark and sendability members stay literal types: one representation, ordered only where
   this entry orders them.
2. **A member parameter in a trait bound may take a union of members,** meaning any of them:
   `DataKind<"live" | "simple">`. It applies to traits whose requirements don't mention that member
   parameter, `DataKind` among them, and user traits are checked by the same rule. For
   `trait Tagged<S in Status> { fn tag(self: Self) -> S }`, `T is Tagged<"draft" | "sent">` is an
   error, since `x.tag()` would have no one type. A requirement's mark mentions its parameter too:
   `Producer<"live" | "ista">` is an error for
   `trait Producer<K in Persistence> { K fn produce(self: Self) -> Int }`.
3. **`==` between unrelated types** is refused (§10.2) unless one side is a literal or `none`, whose
   test is then decided: `u == true` on `Int | String` is always false.
4. **Proposal 19's Rule 2 is the meet and the difference.** Where `x is P` holds, `x` reads as its
   type `&` what `P` covers, so `x is 1` on `Int | String` reads `x` as `1`. Where it fails, `x`
   reads as its type `-` what `P` covers: a failed `x is 1` leaves `Int - 1 | String`, not `String`.
   On an `any(Stringable)`, with no members to select, `x is Int` reads `x` as `Int` and its failure
   as `any(Stringable) - Int`.
5. **Type `match`:** members without type variables match first, and the result is the same in
   whatever order the members are tried (§4.6's "the first of the type's members" goes, since a
   union has no order). A type variable binds one type: where members would bind it to different
   types, as `List<infer T>?` against `List<Int> | List<String> | None` would, the case doesn't
   match.
6. **A `Future<Never>` fits any `Future<T>` of its kind** (§6.4), as inclusion: such a future never
   gives a value, so nothing is rebuilt. It is the variance table's one addition to `Future`'s
   invariance (Rule 11); widening other futures is not part of this proposal.
7. **`any(A & B) | any(A)` is `any(A)`** (§4.2, §8.3): the code follows the spec (B135).

## What changes in behaviour

| Code | Today | Proposed |
| --- | --- | --- |
| `type A = Box<"s"> \| Box<String>` | two members | `Box<String>` |
| `(sendable fn() -> Int) \| (fn() -> Int)` | two members | `fn() -> Int` |
| `any(A & B) \| any(A)` | two members (B135) | `any(A)` |
| `String \| keyof(S)` (`S is struct`) where a `String` is expected | refused (B129) | accepted: `keyof(S)` merges into `String` |
| `if c: x else: y`, then with the branches swapped (`x: Int`, `y: (Int,)`) | `Int`, then `(Int,)` (B125) | `Int` both times |
| `x ?? "b"` with `x: "a"?` | error 5001 (B132) | a `String` |
| `match r: case Ok(v): v` on a `Result<Int, Never>` | error: `Err` isn't handled | compiles |
| `match flag: case true: … case b: …` | `b: Bool` | `b: false` |
| `x is String` with `x: "a"` | warning: always false (B136) | warning: always true |
| `x is none`, `x == none` with `x: (None,)` | true at run time (B131) | warning: always false |
| `fn widen(s: Slot<Never>) -> Slot<Int>: s` | accepted, unsound; with `Cell` the step after checking crashes (B123) | error: an invariant argument must be the same type |
| `let g = f` (`f` takes a sendable function), then `g(plain)` | accepted, unsound (B128) | error, as `f(plain)` is |
| `case 1..=3` on `x: 1 \| 2 \| 3` | runs only for `1` (B130) | runs for each |
| `case 0..9` on `x: 1 \| 2` | warning: unreachable (B130) | selects both |
| `take<A, B>(s: Shared<Box<A> \| Array<B>>)` given a `Shared<Array<Int> \| Box<String>>` | rejected; accepted written the other way round (B126) | accepted either way |
| `{b: Int, a: Int, [K in keyof(S)]: S[K]}` and `{a: Int, b: Int, [K in keyof(S)]: S[K]}` | two types (B127) | one type |
| `struct A { b: B, u: Int \| String }`, `struct B { a: A? }` | encodable or not by which is checked first; one order crashes lowering (B133) | one answer in every order |
| `s.k` for `S is struct { k is DataKind<"live"> }` | live for trait bounds, simple for the data rule (B134) | live for both |
| `case rest` after `case Int`, on `x: any(Stringable)` | `rest: any(Stringable)` | `rest: any(Stringable) - Int` |
| `show<T is Stringable>(xs: Array<T>)` given an `Array<Never>` | error 5101: `Never` doesn't meet `Stringable` | accepted |
| `let xs = []`, then `xs.push(1)` | error 5300: `[]` needs an expected type | `Array<Int>` |
| `const xs = []`, then only `xs.length` | error 5300 | `Array<Never>`: the type stays in the scope |
| `fn fresh(): []` | error 5300 | error 5300 at the literal, unchanged: the type flows into the result |
| `fn append(x: Int, xs = [])` | error 5300 | error 5300 at the literal, unchanged: the type flows into a parameter |
| `fn make():` `const xs = []` then `xs` | error 5300 | error 5300 at the literal, unchanged |
| `any X & T?` (`T` a type), through `ista fmt` | error 5102 | `(any(X) & T)?` |
| `let xs = []`, `xs.push(1)`, `xs.push("a")`, then `takes(xs)` for `takes(a: Array<Int \| String>)` | error 5300 | `Array<Int \| String>` |
| `let xs = []`, `xs.includes("a")`, then `xs.push(1)` | error 5300 | error at `push`, naming the `includes` |
| `const hold = holder()`, then `hold.it work()` with an ista `work`, in ista code | error 5616 | the holder is ista |
| `b: Int - 0`, `fn f(x: any(Stringable) - Int)` | syntax error | nonzero `Int`s; a `Stringable` that isn't an `Int` |
| `(fn(Int) -> Int?) & (fn(String) -> Int)` | syntax error | `fn(Int \| String) -> Int` |
| `Tag<String - "">` for `type Tag<T> = match T: case String: "str" case _: "other"` | syntax error | `"str"` |
| `(Int, String \| Bool)` where `(Int, String) \| (Int, Bool)` is expected | error 5001 | accepted: two forms of one set, equivalent |
| `x: any Stringable`, `keyof S` | the written forms | the same; `ista fmt` writes `any(Stringable)`, `keyof(S)` |
| `x: any Stringable & T` (`T` a type parameter) | error 5102: only a trait can follow `any` | `any(Stringable) & T` |

## What changes in power

**Gained.**
- One answer per type question, so narrowing (proposal 19), packs (proposal 12) and literal types
  (proposal 6) ask one engine instead of adding rules of their own.
- Writable meet and difference, so every type a message shows can be written.
- A local's type arguments decided by its uses: empty literals and `holder()` need no annotation.
- Unions merged by inclusion whatever their order, matches that skip impossible variants, and sound
  widening.

**Not gained.**
- A join building a new union, beyond §4.2's `None`: `if c: 1 else: "a"` still needs a written
  `Int | String`.
- A closed `any(T)`: a sealed trait is left for later; a union names a closed set today.
- A negation on its own; a difference by a function type or an untestable type; a union inside
  `any(…)`.
- A test seeing through the one-element tuple conversion; type `match` by membership.
- A `Future<Int>` where a `Future<Int?>` is expected: widening a handle would be a conversion.

**Lost** (greenfield: no compatibility is kept). Programs relying on B123's or B128's unsound
acceptance stop compiling. `x is none` on a `(None,)`, true at run time today, is always false.
A method call on a local that is still open bounds it, so `xs.includes("a")` before any `push`
fixes its item type. No spelling is lost: bare `any X` and `keyof S` stay accepted, and `ista fmt`
writes them call-like.

## Spec changes

- **§2.2.** `keyof` becomes a reserved word; `any` stays a contextual word. In a type, each starts
  its call-like form or its bare one (Rule 6).
- **§3.3.** An empty `[]` or `[:]` takes its type arguments from an expected type, else from the
  uses of the local it initializes; with neither, they settle to `Never` where the type stays inside
  the scope, and are error 5300 where it flows out with no bound (Rule 3).
- **§4.1.** A type is a set of values. Of the six conversions, into an `any(T)`, a literal into its
  base and into a union are inclusion; the three others stay conversions (Rule 1). `Bool` is
  `true | false` everywhere. Names belong to the written type, not its set.
- **§4.2.** The merge rule is inclusion (Rule 4). The join is taken over all the types at once, the
  least wrapped winning between types that convert into each other, and `??` joins (Rule 5). The
  type operators `&` and `-` with their meaning, and one Precedence bullet for every type operator,
  bare `keyof` among them (Rule 6).
- **§4.3.** A literal type's base is part of its identity (Rule 10); Agreeing values widen by
  Rule 11.
- **§4.5.** A test never sees through the one-element tuple conversion (Rule 9).
- **§4.6.** Type `match` stays exact. It tries members without type variables first, its result
  doesn't depend on order, and a type variable binds one type (Rule 14.5). A difference matched
  whole meets a case its left side meets, as a literal type meets its base's (Rule 9).
- **§6.4.** A `Future<Never>` fits any `Future<T>` of its kind; `Fn`'s `Kind` and `Send` are
  ordered (Rules 11, 14.1).
- **§7.1.** Widening is Rule 11's; a local's open type arguments are decided by its uses (Rule 3).
- **§8.1.**
  - The variance table's four entries (Rule 11), `Fn`'s (Rule 14.1), and `Future<Never>` inside
    every `Future<T>` of its kind (Rule 14.6).
  - A member parameter in a trait bound takes a union of members, for traits whose requirements
    don't mention it (Rule 14.2).
  - The receiver sentence holds for a settled local, and "annotate the variable" applies where uses
    conflict (Rule 3).
  - The Parsing rule counts `&` and `-` as it counts `|`, a `keyof(…)` as a type, and an `any(…)`
    with capitalized contents as a type (Rule 6).
  - What a type parameter means in its generic body (Rule 1).
- **§8.2.** Which traits `Never` meets (Rule 12).
- **§8.3.** `any(X)` is the canonical form, `any(X & Y)` holding several traits and normalizing
  `any(X) & any(Y)` after inclusion; a union inside is an error; its optional is `any(X)?`. The bare
  `any X` stays accepted with Rule 6's grouping. Every `any X` the spec writes is respelled
  `any(X)`.
- **§5.2, §10.2, §10.5, §11.2.** `keyof(S)` is the canonical form, taking exactly one type; the bare
  `keyof S` stays accepted with Rule 6's grouping, and every `keyof S` the spec writes is respelled.
  §11.2's field-loop header takes `keyof(S)`, which no expression starts, since `keyof` is
  reserved.
- **§9.** A holder's mark is decided by its uses (Rule 3).
- **§10.2.** `==` is allowed where one side is a literal or `none`.
- **§11.3.** Tests are membership (Rule 9). The pattern `any(X)`: `x is any(X)` and `case any(X)`
  match a value whose type meets `X`, binding it as its own type `&` `any(X)`. A bare `any X` is no
  pattern; `case any` still binds a variable named `any`.
- **§11.4.** `any(T)` is never covered by its known types (Rule 13); an empty variant needs no case.
- **§19.1.** `Fn`'s variance (Rule 14.1).
- **Proposal 6.** Its number step is a join rule here (Rule 5), and its fractional literal types
  follow Rule 10.
- **Proposal 12.** An element test's binder is the meet or difference of `A[0]` with what the test
  covers, unreduced until instantiation, not a lazy remaining type. A trait test is written
  `h is any(Awaitable)`, not with a bare trait name.
- **Proposal 19.** Rule 2's two bullets are the meet and the difference (Rule 14.4); its `??`
  warning applies to a `(None,)`.
- **Proposal 20.** Names belong to the written type, and drop where members or branches disagree
  (Rule 1).
- **Cheat sheet:** `any(X)`, `keyof(S)`, `A & B`, `A - B`.

## Implementation notes

1. **Three units, dependencies pointing one way.**
   1. **Algebra:** the representation, its constructors (the normal form), and is empty (with a
      witness), below, meet, difference and disjoint. Narrowing and exhaustiveness are thin
      compositions over these. It reads no declaration: what it needs from one comes in through a
      seam: a parameter's variance, whether a field is required, and an unreduced computed type's
      bound (a `keyof(S)` for `S is struct` is below `String`, B129; an `S[K]` is below its
      constraint's entry; an unreduced type `match` is below the union of its cases' types).
   2. **Construction:** resolving, substituting and reducing (`keyof`, `S[K]`, mapped types, type
      `match`), building every type through the algebra's constructors.
   3. **Conversion:** fitting and the join, over the algebra.

   Every caller of the 13 relations moves to them: `isAssignable`, `isAssignableInvariantly`,
   `fitOf`/`holds`, inference's `matchConversion` and `equalTypes`, `constraintFits`,
   `meetsAny`/`absorbs`/`mayHold`, `comparable`, `isOneMember`, `isKeyWithin` and
   `constraintsImply`. The 5 joins become Rule 5's one. dependency-cruiser enforces the direction,
   and `docs/arch/architecture.md` records the three units when the first lands.
2. **Representation, one component per kind, as CDuce and Elixir build it.**
   - `Int` as unions of intervals, which makes ranges exact (B130); `String` as finite or cofinite
     sets of values; fractional literal types (proposal 6) as one opaque atom per exact decimal,
     below `Float` and never decided disjoint from one another (Rule 10); `Bool`, `None` and `Unit`
     as bits.
   - An enum as its set of variants, each with its payload's fields; a nominal struct as an atom
     whose arguments order instances by the variance table and whose invariant arguments are exact
     keys. Emptiness is decided by required fields after substitution, never by arguments, and an
     extern type's arguments never empty it (Rule 8).
   - A tuple as a product with an optional opaque rest (proposal 12's packs); a function as an
     atom ordered by structure, two of which meet in their greatest lower bound (Rule 1); `any(T)`
     as an open tag; the error type absorbing.
   - A type parameter as Rule 1 defines it: below only itself, its constraints' `any(…)`s and unions
     holding it, with meets kept as `T & X`. Plain atoms, disjoint from everything else, would be
     unsound here (Castagna and Xu, 2011, treat polymorphic set-theoretic types).
   - Variants stay "no type" for users but are atoms inside, so proposal 19's variant facts are
     meets. Mark and sendability members stay literal types; their order is the variance table's.
   - The representation stays behind constructors and queries, so it can change (Elixir moved from
     DNF to lazy BDDs in three releases) without touching callers.
3. **Normal form at construction.** One constructor per kind enforces the whole normal form, and
   every path that makes a type (resolution, substitution, deserialization) builds through it.
   Today nominal types, `any(T)`, type parameters and the computed kinds are built raw at several
   sites. Identity is one key comparison, exact up to the normal form. A type's key is a function of
   its built normal form, names apart, so `(q: Int, r: Int)` and `(Int, Int)` share one key and keep
   their written names (Rule 1). Unions that only factoring would join, `(Int, String) | (Int, Bool)`
   and `(Int, String | Bool)`, keep two keys: factoring products would change lowering's layouts
   and the keys its tables persist. Set equality between them is "equivalent", with the key
   comparison as its fast path. The order of atoms is the same in every run: by qualified name;
   shapes by their structure; local type parameters and inference variables by their declaring
   site's qualified name and position. Never a creation counter.
4. **Performance from the first commit.** A cheap check first (identical: yes; different heads:
   no), interned forms, lazy unions inside products, members grouped by head when a union is built,
   and recursive types through a `seen` set passed as an argument (no answer cached under an
   assumption that later failed). Each question's budget counts the size and depth of the types it
   reads, never the steps it takes, so caching can't change a verdict. Luau's first eager
   normalization made checking take overnight; these are what fixed it.
5. **"Not yet" is its own answer.** The error type means at least 11 things today, "not known yet"
   among them; it goes back to meaning an error. The 5 places that spell "decide later" as `true`
   answer "not yet". Inference variables become their own kind, not shallow copies of declarations.
   A question never binds a variable, and a failed probe leaves no state, notes included (B124).
6. **One variance table.** Every type parameter's variance in one place, with Rule 11's four
   entries. The 5 places that hard-code variance for other kinds read it.
7. **Properties as folds over one walker.** The 7 walks over what a value holds become one walker,
   and sendability, disposability, the data kind and encodability are folds over it, each answered
   once (B133's order-dependent cache, B134's two kinds). A meet and a difference fold as Rule 6
   says, and a difference's decoder checks membership.
8. **Use-site inference.** A local's open arguments are inference variables living to the end of
   its scope, each holding its lower and upper bounds, settled by §8.1's steps before lowering reads
   any type. Hovers read the settled scope.
9. **Tests**, fast-check beside the code:
   - set laws (Boolean algebra, the order agreeing with the operations, branches covering the
     subject) over a small finite universe of types, with the run time's own pattern matcher as the
     oracle of which value is in which type;
   - a naive twin engine, plain DNF with no fast paths, that every answer must agree with;
   - substitution preserving below, checked by instantiating type parameters with generated types,
     `Never` among them;
   - probe purity: a failed probe leaves the inference state as it was;
   - budget cases (a union of 25 tuple types minus a few, 2ⁿ boolean tuples) answering "not yet"
     with a diagnostic, the same cold and warm;
   - every row of the behaviour table.
10. **Syntax and tools.**
    - The parser reads `-` and `&` in types with Rule 6's grouping, the call-like `any(…)` (traits
      joined by `&`) and `keyof(…)`, their bare forms, and type arguments by §8.1's widened Parsing
      rule. A bare `keyof` groups in the parser. A bare `any` and its `&`-joined names stay one node,
      which one grouping function, shared by the checker and the formatter, splits at the first
      name that isn't a trait. `keyof` moves from the contextual words to the reserved ones
      (`compiler/syntax/tokens/`).
    - The printer prints the call-like forms, `any(X & Y)` and `keyof(S)`, and a difference as
      `A - B`, keeping a bare unit's grouping where its `?` spans a split: `(any(X) & T)?`.
    - `ista fmt` rewrites a bare form to its call-like one where its names resolved, as it renames
      aliases (proposal 6), and leaves it as written otherwise.
    - The VS Code grammar learns the operators (`test/vscode-grammar.test.ts` holds its words to the
      scanner's). The std's `.ista` sources and the tests are respelled by `ista fmt`. Hover shows
      settled types.

## Left for later

- A sealed trait, closing one trait's conforming types for exhaustiveness.
- A difference by a function type or by a generic argument.
- A join building a union.

## Open questions

None.

## Decisions (the human's)

From `docs/work/done/type-algebra/decisions.md` and the review of this proposal
(`docs/work/done/type-algebra/proposal-review.md`), 2026-11-20.

1. **A type is a set of values,** with emptiness as the one primitive and conversions and the join
   as layers above (Rule 1), not rules per pair of forms.
2. **Three answers: yes, no, not yet** (Rule 2), never a guess.
3. **Any open type argument is decided by its uses,** not marks alone (Rule 3).
4. **Unions merge by inclusion** (Rule 4), not only §4.2's three listed cases.
5. **Between `T` and `(T,)` the element wins** in a join (Rule 5).
6. **Proposal 6's number conversion is a step in checking literals,** with literal types joining
   before values are built (Rule 5), not a fit.
7. **A part with no values empties the whole** (Rule 8).
8. **`Bool` is `true | false` everywhere** (Rule 7).
9. **`1` and `1.0` are two types** (Rule 10).
10. **`"a"` is a `String` in every test** (Rule 9).
11. **A `(None,)` is never `none`:** tests don't see through conversions (Rule 9), for proposal 12's
    sake.
12. **Widening follows variance** (Rule 11).
13. **`Never` meets every trait none of whose requirements runs without a value** (Rule 12).
14. **Conformance stays open** (Rule 13); closed per program was ruled out.
15. **A failed test on an `any(T)` value leaves a type users can write,** a difference (Rule 6).
16. **The seven spec contradictions** are resolved as Rule 14 says.
17. **This proposal lands before every other proposal.**
18. **A lambda's uses count where it is written, and an argument no use bounds settles to the
    least** (Rule 3): `simple` for a mark, and `Never` for a type only where the type stays inside
    the scope; where it flows out with no bound, error 5300 stays at the literal (review round 4,
    S1).
19. **A budget that runs out is reported as "not yet"** (Rule 2).
20. **The type operators are `|`, `&`, `-` and `is`** (Rule 6).
21. **Uses bound by position** (Rule 3): a value flowing in adds a lower bound, a place read into an
    upper bound, and a method called on the open local adds bounds instead of settling it. Round 2
    of the review states the last by position: an exact position typed by the callee's own type
    parameter takes the open argument as it is, so `xs.push(1)` and `push(&xs, 1)` agree. Settling
    follows §8.1's five steps, queries bound too, and §8.1's receiver sentence holds for settled
    locals.
22. **Type `match` stays exact** (Rule 9).
23. **No negation on its own:** only the difference `-` (Rule 6).
24. **Inside `any(…)` traits are joined by `&`;** `any(X) & any(Y)` normalizes to `any(X & Y)`,
    the printed form, and a union inside is an error (Rule 6).
25. **Names belong to the written type, not its set,** and drop where members or branches disagree
    (Rule 1).
26. **Word type operators are call-like and lowercase** (Rule 6): `any(X)`, `any(X & Y)`,
    `any(X)?` and `keyof(S)` are canonical, and every new one takes that form. The bare `any X` and
    `keyof S` stay accepted with their own grouping, and `ista fmt` rewrites them where their names
    resolved. This replaces the `Any<X>` spelling and settles the review's nit 27. A bare `any`
    keeps resolution-dependent grouping, contained in one node and one grouping function (review
    round 3, R1 not taken); a call-like form takes exactly one operand; `keyof` is a reserved word.
27. **`Future`'s `T` stays invariant;** only a `Future<Never>` fits any `Future<T>` of its kind
    (Rule 14.6), as decided. Widening other futures was never decided.
28. **An open argument held by several locals settles where the last of their scopes ends**
    (Rule 3).
29. **Identity is one key comparison, exact up to the normal form** (note 3, Rule 4). Unions with
    the same values that only factoring would join stay two forms, related by "equivalent", since
    factoring would change layouts and keys (engine design, 2026-11-20).
30. **Two function types meet in their greatest lower bound** (Rule 1): parameters unioned, results
    met, the lower mark and sendability; empty where a position doesn't order. A function value has
    one type, so the full semantic rule for function types isn't needed (engine design).
31. **A difference matched whole in a type `match` meets a case its left side meets** (Rule 9,
    §4.6), as a literal type meets its base's: `Int - 0` meets `case Int:` (engine design).
