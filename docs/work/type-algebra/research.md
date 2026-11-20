---
description: what the checker has today for answering type questions (forms, relations, properties, consumers), the bugs and spec contradictions found, the prior art, and the decisions a type-algebra proposal needs — read before writing or reviewing that proposal
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, research]
---

# Type algebra: research

The question: can one engine answer every type question soundly, so that narrowing (proposal 19),
literal types (proposal 6), variadic tuples (proposal 12), named tuples (proposal 20) and marks
decided by use all ask the same engine instead of each answering on its own?

The full reports are in `research-raw/`, one pair per area. The `-deep.md` file of each pair is the
verified one: each of its claims is checked against the code or a primary source, most bugs are
confirmed by running a program, and it lists where the preliminary report was wrong. The plain
`.md` files are preliminary scouting, kept for reference only. This summary rests on the
`-deep.md` files.

| Area | Report |
|---|---|
| Every kind of type, its parameters, identity, construction | `forms-deep.md` |
| Every relation and combination (fit, identity, joins, widening, variance, inference) | `relations-deep.md` |
| Every per-type property (sendability, disposability, marks, encodability, conformance) | `properties-deep.md` |
| Every place that asks a type question (patterns, narrowing, overloads, optionals, lowering) | `consumers-deep.md` |
| What the spec promises and what the proposals need | `spec-and-proposals-deep.md` |
| How other languages built such engines | `prior-art-deep.md` |

## In short

- **The engine doesn't exist.** The basic operations exist only as private, partial pieces, each
  answering its own way:
  - **meet** ("what is both A and B"): no such operation;
  - **difference** ("what is left of A after B"): only by dropping whole union members;
  - **disjointness** ("can A and B share a value"): only for one literal;
  - **emptiness** ("has A any value"): only `Never` itself.
- **What does exist is answered many times over:** 13 subtype-like relations, 5 joins, 7 walks over
  "what a value holds", and four answers to "may this be `none`". Where they disagree, users see it.
- **The research found 15 bugs that user code reaches.** Five are unsound or wrong at run time,
  two of those crash the compiler. Most come from one question answered in two places.
- **The spec defines about a dozen relations,** contradicts itself in five places and the code in
  four, and leaves open questions an engine must answer (§3).
- **The prior art agrees on one shape:**
  - a type is a set of values;
  - one primitive, "is this type empty", answers subtype, meet, difference, narrowing and
    exhaustiveness;
  - conversions ("fit") and joins are separate layers above that primitive;
  - a question about something not yet inferred answers "not yet" and never guesses (§4).

## 1. What exists today

### Kinds of type

- **16 kinds:** primitive, literal, nominal, anonymous (shape), tuple, function, parameter, `any`,
  union, associated (`T.Data`), field (`S[K]`), keys (`keyof(S)`), mapped, match, recursive, and
  error.
  - **Nominal types:** `Array`, `Map`, `Future`, `Holder`, `Result` and the like are nominal. There
    is no `Set` type.
  - **Optionals:** `T?` is the union `T | None`.
  - **Not types at all:** variants, item names, and `&T`.
- **Where variance comes from:**
  - It is declared or derived only for nominal types, aliases and traits.
  - Every other kind's variance is hard-coded, and encoded again in five places.
  - About 16 switches over the kinds, in 13 files, must each change when a kind is added.
- **Constructors normalize only partly.**
  - Only tuples, shapes, functions, unions and recursive types go through a normalizing
    constructor.
  - Nominal types, `any`, type parameters and the computed kinds are built as raw objects at
    several sites.
- **Punning** (one value standing for several meanings):
  - **The error type** means at least 11 things under one identity key, "not known yet" among them.
  - **Written aliases:** the alias a type was written through is said to affect only how it prints,
    but six places decide behaviour by it.
  - **Inference variables** are shallow copies of declarations, which code reading a declaration
    can't tell apart from the original.
  - **Marks** are string literal types.

### Relations and combinations

- **13 subtype-like relations, plus 2 qualifier orders and 5 equalities.** Among them:
  - plain assignability, and an "invariant" variant of it that isn't identity (bug B123);
  - fit with conversions, and inference's own copies of fit and equality;
  - three answers to "may a `T` be inside `any(C)`": one for conversion, one for union
    normalization, one for type tests;
  - `==`-comparability; whether one key falls within a key set; trait-constraint implication.
- **Fit is not transitive and not antisymmetric, as the spec intends.**
  - Not transitive: `Int` fits `(Int,)`, and `(Int,)` fits `((Int,),)`, but `Int` doesn't fit
    `((Int,),)`. A conversion applies once.
  - Not antisymmetric: `Int` and `(Int,)` each fit the other.

  So "converts into" is no subtype order, and an engine has to keep the two apart.
- **Five joins:**
  - `commonType`, the branches of `if` and `match`;
  - a member-parameter rule;
  - the mark order;
  - the sendability order;
  - `unionOf`.

  The spec's join is a *maximum*, not a least upper bound. It picks the given type that holds the
  others, after three widenings (a literal to its base, `None` into an optional, and under
  proposal 6 compile-time numbers). It never builds a new upper bound: `xs: Array<Int>` joined with
  `[none]` is an error, though `Array<Int?>` holds both.
- **Union normal form.**
  - It merges a literal into its base, `true | false` into `Bool`, and a type into an `any` member.
    Nothing else is merged.
  - So `Box<"s"> | Box<String>`, `Int | (Int,)` and `sendable fn | fn` each stay two members.
  - A value of such a union can sit in either member, and which one it goes into depends on the
    order the members were written in.
- **Inference.**
  - Lower and upper bounds per variable, settled when the call is checked.
  - It answers "decide later" with `true` in five places.
  - A failed probe rolls back its bounds but not its notes (B124).

### Properties of a type

- **Seven walks over "what a value holds".** They differ in what they do with extern types and
  unreduced computed types.
- **One property, asked several ways:**
  - **Sendability:** `isSendable`, `isInert`, `isCapturableBy`, `capturedSend` and two relevance
    walks.
  - **Disposability:** four answers. The checker and the compiled program (`definition/`) disagree
    on whether an `inert fn` can reach a disposable; both err on the safe side.
  - **The data kind:** five functions, which disagree on `S["k"]` (B134).
  - **Encodability:** derived codecs, declared witnesses, and host crossing.
- **Computed types get a different rule per property.**
  - `keyof(S)` is sendable but never encodable.
  - A type `match` whose cases are all sendable is not sendable, yet its kinds are its cases'
    kinds.
- **Open type parameters.** Only "relevance" has a real "undecided" answer. Every other property
  guesses conservatively.

### Who asks what

Each row is a question in algebra terms, how the checker answers it today, and what proposals 19
and 12 add to it.

| Question | Answered today by | Proposals 19 / 12 add |
|---|---|---|
| Does A convert into B (fit) | `fitOf` and `holds`, about 36 callers | 12: fitting under `where` facts |
| Is A exactly B | `sameType`, `isAssignable` | 12: key sets equal by segments |
| What does test P select of T (meet) | the cascades in pattern selection; union subjects only | 19: the same for any subject, not only unions; `x == none` acts as `x is None` |
| What does test P leave of T (difference) | `remainingType`, which needs a union subject and a `match` | 19: after any single test, on `Bool`, literal unions, `T?` and an early exit; 12: "no key `meta`", "not empty" |
| Can P and T share a value (disjointness) | five local tests, which disagree (B130, B136) | 19: narrowed names make more tests decided |
| Is T fully covered (emptiness) | the exhaustiveness matrix | 19: "always true" for `is` (decided only for `==` today); 12: an opaque tuple's cases are its lengths |
| May T be `none` | four answers, which disagree (B131) | 19: `??`, `?.` and `x?` warnings depend on it |
| One type for several branches (join) | three policies; `??` doesn't join (B132) | 19: narrowed types where branches meet |
| Reduce `keyof`, `S[K]`, mapped, type `match` | each by its own rule, against its own matcher | 12: tuple keys are `Int`s; reduce under a branch's facts now |
| Combine facts with `and`, `or`, `not` | booleans only | 19: meet along `and`, join along `or` |
| Narrow to a variant | nothing | 19: a variant kept as a refinement beside the type, since a variant is no type |

## 2. Bugs found (filed in `docs/work/tracker.md`, B123–B136)

Each was confirmed by running a program, unless marked otherwise.

| # | Example | Effect |
|---|---|---|
| B123 | `fn widen(s: Slot<Never>) -> Slot<Int>: s` checks clean. Put an `Int` in through one view, take it out through the other: `main() -> String` printed `5`. With `Cell<Never>` as a `Cell<Int>`, the step after checking crashes. | **Unsound**, and a compiler crash. The spec (§8.1) is right: an invariant argument must be the same type. |
| B124 | `fn f<T>(x: Pair<T, Int> \| Pair<String, String>) -> Array<T>` given a `Pair<Never, String>` gives `Array<Never>`, not "can't infer `T`" (5100). A similar call reports a spurious 5130 ("narrow it first"). | A failed inference attempt leaves notes behind. |
| B125 | With `x: Int` and `y: (Int,)`, `if c: x else: y` is `Int` but `if c: y else: x` is `(Int,)`. | Joins depend on order; §4.2 says "in any order". |
| B126 | `take<A, B>(s: Shared<Box<A> \| Array<B>>)` accepts `Shared<Box<String> \| Array<Int>>` and rejects the same type written `Shared<Array<Int> \| Box<String>>`. | Inference pairs union members by position. |
| B127 | `{b: Int, a: Int, [K in keyof(S)]: S[K]}` and `{a: Int, b: Int, [K in keyof(S)]: S[K]}` are two different types. | A mapped type's identity depends on field order. |
| B128 | After `let g = f`, where `f` takes only a sendable function, `g(k)` with a plain `k` is accepted, while `f(k)` is rejected. | **Unsound.** Widening reaches into a function's parameters. |
| B129 | `String \| keyof(S)` is refused where a `String` is expected. | Union normal form doesn't merge `keyof(S)` into `String`. |
| B130 | `case 1..=3` on `x: 1 \| 2 \| 3` runs only for `1`. `case 0..9` on `x: 1 \| 2` is reported unreachable. | **Wrong at run time.** A range selects members by its start value alone. |
| B131 | For `x: (None,)`: `x == none` can be true at run time, yet `x ?? 1` is error 5406. | Two answers to "may this be `none`". |
| B132 | With `x: "a"?`, `x ?? "b"` is error 5001, while the same thing written as `match` gives `String`. | `??` doesn't join. |
| B133 | `struct A { b: B, u: Int \| String }` and `struct B { a: A? }`: whether `B` counts as encodable depends on which type was checked first. In one order, a type that can't be encoded passes with no error and lowering crashes. | A cached answer is wrong, and the compiler crashes. |
| B134 | For `S is struct { k is DataKind<"live"> }`: `s.k` counts as live for trait bounds but simple for the data rule. `T.D` under the same bound is refused. | Two kinds for one type. |
| B135 | `any(A & B) \| any(A)` stays two members. §4.2 merges them. | Union normal form differs from the spec. |
| B136 | `x is String` is "always false" for `x: "a"`, but selects `"a"` for `x: "a" \| Int`. A type `match` puts `"a"` under `case String`. | Three answers to one question. §11.3 contradicts itself, so the spec must decide. |

## 3. The spec: contradictions and open questions

Every question below changes what the engine answers. Each "likely" is the research's reading of
the intent.

**Where the spec and the code differ.**
- `Never` in an exact position: the spec is right (B123).
- `any(A & B) | any(A)` not merged: the spec is right (B135).
- A `Future<Never>` fits any `Future<T>`: the code is sound, and the spec should say so.
- **How deep `let` widens.** Literal types widen only at the top, while sendable and inert function
  types widen at any depth, parameters included (B128). Likely: one widening rule, by place and by
  whether the value is a fresh literal.

**Where the spec contradicts itself.**
- **`Fn`'s variance.** §6.4 makes parameters contravariant and the result covariant. The prelude
  declares `Fn` with no variance words, which §8.1 reads as invariant. §6.4 and the code are right.
- **`DataKind<"live" | "simple">`.** It breaks §8.1's rule that a member parameter takes one
  member. Likely: a trait bound may take a union of members, meaning any of them.
- **`==` between unrelated types.** §10.2 refuses them, yet §11.1 decides `u == true` on
  `Int | String`. §11.1 and the code are right.
- **Proposal 19, Rule 2 against its implementation note 3.** A failed `x is 1` on `Int | String`
  leaves `Int | String`, not `String`. The note is right.
- **Type `match`'s "first member".** It conflicts with unions having no order. The code is right.

**Open questions an engine must answer.**
1. **Which union members merge.** Is §4.2's "a member that another holds whole merges into it" the
   general rule, or only its two listed cases? Today `Box<"s"> | Box<String>` stays two members.
   Likely: the list is closed, and members related by variance stay apart, since §6.3 lets
   `f(xs: Array<Int>)` and `f(xs: Array<Int?>)` coexist as overloads.
2. **Do `T` and `(T,)` agree?** Each fits the other, so a join can't pick one without depending on
   order (B125). Likely: they don't agree, and the join is an error.
3. **Is proposal 6's number conversion a fit, or a step in checking a literal?** Proposal 6's
   Rule 3 and its note 2 disagree.
   - **As a fit**, it reaches through variance: `Box<5>` fits `Box<Float>`, and `[[1], [2.5]]`
     joins for free.
   - **As a literal step**, it reaches only the literal itself, and joins need a second mechanism.

   The research leaned toward a fit keyed on the literal's value. **Decided** (`decisions.md`): a
   step in checking literals, with literal types joining before values are built. A fit would have
   to rebuild values at run time, since an `Int` is a `bigint` and a `Float` a `number`.
4. **Is a type with a `Never` part empty?** `Box<Never>`, `(Never, Int)`, a struct with a `Never`
   field. Today only `Never` itself is empty. Note that `Array<Never>` does have a value, the
   empty array.
5. **Is `Bool` the union `true | false` for narrowing?** §4.1 says it is, but after
   `case true:`, a following `case b:` gives `b: Bool`, not `false`.
6. **Are `1.0` and `1` one literal type?** Likely not: the base (`Float` or `Int`) is part of
   identity.
7. **Which traits does `Never` meet?** Today it meets `Sendable` but not `Stringable`. Likely: every
   trait none of whose requirements must run without a value. That means marker traits and
   receiver-only traits, and not `Monoid`, whose `T.zero()` runs without one.
8. **Can code outside a module add trait conformances?** If not, `any(Trait)` is a closed family and
   its complement is concrete. If so, it stays open and complements of it stay symbolic. Proposal
   18 (packages) decides this.
9. **What does a test against an `any` value narrow to?** `x is Int` for `x: any(Stringable)`.
   Likely: `Int` where the test holds, and `any(Stringable)` unchanged where it fails.
10. **Marks decided by use.**
    - When is "`holder()` in simple code, used for ista" reported?
    - Does passing the local where a `Holder<"ista">` is expected fix it?
    - Does a closure capturing it count as a use?

    Likely: every bound is checked at the scope's end, an exact use fixes the mark, and a capture
    counts where the closure is made.

## 4. Prior art: the shape that fits

Verified from primary sources in `prior-art-deep.md`: CDuce, Elixir, Luau, TypeScript, Ceylon,
Scala 3, MLstruct, Typed Racket, Pyright, Kotlin, Rust and Dart.

- **A type means a set of values.** One primitive, `isEmpty(t)` with a witness value when `t` is
  not empty, gives every other operation:
  - subtype: `a ≤ b` when `a − b` is empty;
  - disjointness: `a ∧ b` empty;
  - narrowing: `t ∧ P` where the test holds, `t − P` where it fails;
  - exhaustiveness: `t ≤` the union of the cases.

  CDuce and Elixir are built this way; Luau rebuilt its checker into it.
- **Representation.** One component per kind of type:
  - literal sets, with `Int` literals as intervals;
  - tuples and covariant arguments as products;
  - enums as sets of variants.

  Variants stay "no type" for users but are atoms inside the engine, which is how proposal 19's
  variant facts become plain meets.
- **Functions are opaque.** They are ordered structurally (parameters, result, mark,
  sendability), never negated, and kept out of the costly function rule. Overloads stay
  declarations. (Proposal 21 later gave two function types a meet, their greatest lower bound,
  since a function value has one type: `decisions.md`, "Settled with the engine design".)
- **Open types.**
  - A type parameter inside its generic body is an atom that is never empty. An answer about it
    must hold for every type it could become.
  - A question about a not-yet-inferred variable answers yes, no, or "not yet", and never binds
    the variable.
  - A computed type blocked on a variable stays unreduced until the variable resolves.
- **Tests as a pair (surely, possibly).** Exact patterns give equal halves. One rule then covers
  `is`, `is not`, `== none`, `and`, `or` and `not`.
- **Layers above the core.** Fit (conversions) and join/widen (policies) stay above the set algebra.
  This matches the spec's own partial join.
- **Performance comes from the representation.** Luau's first eager normalization made checking
  take overnight, and Elixir changed representations three times.
  - What worked: a cheap check first, interned forms in a fixed order, and lazy unions.
  - A fuel budget per query that ends in a diagnostic, never a wrong "yes".
- **Testing:**
  - set laws as properties over a small finite universe of types, with the runtime's own pattern
    matcher as the oracle;
  - a naive twin engine run against the real one;
  - probe purity: a failed probe leaves the state unchanged.

## 5. What follows

- **Three bugs warrant fixing now, apart from the engine:**
  - B123 (unsound, crashes the compiler);
  - B130 (wrong at run time);
  - B133 (silently passes, then crashes).

  Each is local, and the spec says which side is right. The rest are what the engine removes:
  each is one question answered in two places.
- **The engine as a proposal of its own (21).** It would hold:
  - the set-algebra core, built at construction in one normal form;
  - the three-valued handling of open types;
  - fit and join as layers above the core;
  - each property as one fold over one walker;
  - the law tests.

  Proposals 19, 12 and 20, and marks decided by use, then consume it.
- **Proposal 6's literal-types batch depends on open question 6 and on the widening rule** (question
  3 is decided).
  The research says to design it with or after the engine, so the number conversion doesn't become
  a sixth join. Proposal 6's other batches don't touch the engine.
- **Before the proposal is written,** the open questions in §3 need answers. They are in
  `decisions.md`, each with examples, options and a recommendation. Its union-merging
  recommendation differs from the "likely" reading above, and it gives the reason.
