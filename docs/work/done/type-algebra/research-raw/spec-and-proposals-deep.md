---
description: verified research — every law the spec states or assumes about types, what proposals 6, 12, 19, 20 and use-decided marks need from a type engine, contradictions (with which side is right) and gaps (with likely intended answers), and where the preliminary scout was wrong; read when designing or reviewing the type-algebra proposal
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, research]
---

# Spec and proposals, verified: what a type engine must answer

An inventory, not a design. It replaces the scout's `spec-and-proposals.md` as the reference; §6
lists where the scout was wrong.

**Conventions.**
- `§4.2` means `docs/spec/04-types/02-unions.md`, and so on by chapter and file number.
- `P6`, `P12`, `P19` and `P20` are `docs/proposals/6-familiar-forms.md`, `12-variadic-tuples.md`, `19-narrowing.md` and `20-trailing-lambdas.md`. `SR` is `docs/work/done/familiar-forms/second-review.md`.
- Code paths are under `src/compiler/checker/` unless they start with `src/`.
- **[V]** verified against the document's text, and against code or a probe where one is named.
- **[I]** inferred; the reasoning follows.
- **[NF]** not found: I searched and no document says it.
- **Probe** means a file run through `node dist/cli/main.js check`. The build was from 2026-11-19 18:38, and the last commit after it changed docs only. Each probe's code is in §7.

## 0. Findings that shape the engine

1. **The spec asks for about a dozen relations, not four** (§1). Fit is one of them. Two of the others classify fits, and they disagree with each other: §8.1's "rebuilt or stays as it is" against §6.3's "taken as it is or converted". The others include exactness, the qualifier orders, "stands for" between trait instantiations, struct-constraint implication, overload specificity, `==`-comparability and decided disjointness.
2. **Join is a maximum, not a least upper bound** [V]. It picks the given type that holds the others, and only three things widen it: a literal type to its base (inside literal-built values too), `None` lifted into an optional, and under P6 compile-time numbers into `Float`. It never builds an upper bound that wasn't given. A probe confirms this: `xs: Array<Int>` with `[none]` is an error, though `Array<Int?>` holds both.
3. **A soundness hole in the code, with the spec on the right side** [V by probe]. `Never` passes where a type argument must be exact (`isAssignableInvariantly`). So `Slot<Never>` is a `Slot<Int>`, and a program that puts an `Int` in through the one and takes a `Never` out through the other checks clean. The spec says an invariant argument "must be the same type" (§8.1).
4. **Four places where the spec and the code differ, besides item 3** [V]:
   - The code keeps `any(A & B) | any(A)` as two members; §4.2 merges them.
   - The code lets a `Future<Never>` fit any `Future<T>` of its kind; no spec text says so.
   - Joining `T` and `(T,)` depends on which comes first; §4.2 says the join is the same in any order.
   - A literal type widens only at the top of a type, while a sendable or inert function type widens at any depth; §7.1 states one rule for both.
5. **Five contradictions inside the documents** [V]:
   - §10.2's `==` rule against §11.1's decided `u == true`.
   - `DataKind<"live" | "simple">` against the rule that a member parameter stands for one member.
   - Type `match`'s "first of the type's members" against unions having no order.
   - P19's text ("the members P doesn't select") against its own implementation note, which reuses the remaining type and is right.
   - §6.3's informal clash sentence against its own examples.
6. **Literal types become a second axis of the engine.** The engine has to carry several new things:
   - literal values beyond `Int`, `String` and `Bool` (fractional ones whose identity is an exact decimal, SR item 7);
   - freshness, since only an unannotated `const`'s literal type widens (P6 decision 52), which is a property of an expression and no form of type;
   - fits that depend on a value: `9007199254740993` into a `Float` is refused.
   
   The documents never decide whether the number conversion is a relation between types (so it composes by variance) or a step in checking a literal: P6 Rule 3 and its implementation note 2 disagree (K14).
7. **Metadata outside identity** [V]. Alias spelling (§4.6) and tuple item names (P20 Rule 3) never decide identity. Even so, a join has to merge item names, and an `@AliasFor` check has to compare callback names (a P20 review finding). So the engine needs identity plus a separate "spelled" equality.
8. **The trait oracle depends on two modules, not the whole program** [V, §8.2 Coherence]. Whether a type meets a trait is found beside the type or beside the trait, and is the same in every module. The engine still can't be pure over type terms, but it needs no whole program. The exception is `Decimal`'s normal form, which needs the std seam (SR item 1).

## 1. The relations the spec defines

| # | Relation | Spec | Code home | Notes |
|---|---|---|---|---|
| R1 | **Identity**: "one type" | §4.6 "The alias and the original are the same type"; §5.2 shapes "written anywhere and in any order, are one type"; §4.6 equi-recursive "unfoldings are equal"; §4.2 set laws; §6.4 `ista async fn(A) -> R` is `ista fn(A) -> Future<R, "ista">`; §4.1 `Unit` is `()`, `Bool` is `true \| false`, `T?` is `T \| None` | `identity/identity.ts` `sameType` (type keys) | [V] |
| R2 | **Fit**: implicit conversion | §4.1's six exceptions, plus `Never` (§4.1), variance (§8.1), the mark and sendability orders (§6.4) | `fitting/fit/index.ts` `fitOf` | [V]. Returns how a value converts, not only whether |
| R3 | **Exact**: "must be that type" | §8.1 "an invariant type argument …, a `&` or a spread's items"; the receiver "gives its type parameters exactly"; §7.3 "its type must be the parameter's exactly" | `isAssignableInvariantly` | [V]. The code admits `Never` here (K3) |
| R4 | **Rebuilt or stays as it is** | §8.1 "rebuilt where a value's layout changes: an `Array<Int>` into an `Array<Int?>` wraps each item, a `Box<"s">` into a `Box<String>` stays as it is"; §4.2 "holds whole"; §6.4 "the future it gives stays as it is" | none: lowering derives it | [V]. Union merging reads it (K12) |
| R5 | **Taken as it is or converted** (overload rank) | §6.3 "a function taking every argument as it is beats one that makes … async, converts between a one-element tuple and its element, … into its shape, … part by part (§8.1) or builds a literal argument as a type other than its own" | `reshapes()` in `fitting/fit/index.ts` | [V]. Differs from R4: `Box<"s">` into `Box<String>` stays as it is under R4, yet is a part-by-part conversion under R5 |
| R6 | **More specific** | §6.3 "parameter types … each fit the other's, and not all the reverse"; clashes need comparability at each position (K16) | `fitting/holds.ts` via `resolution/choosing/choice.ts` | [V] |
| R7 | **Type `match` matching**: exact, with `infer` | §4.6 "Matching is exact, with no conversion into a union and no one-element tuple, except that a literal type matched whole … matches a case naming its base type" | `written/type-match.ts`, `inference/matching.ts` | [V] |
| R8 | **Qualifier orders** | §6.4 "`Mark` is ordered `"simple"` below `"live"` and `"ista"`, which are apart … `Sendability` `"sendable"` below `"inert"` below `"plain"`. … not subtyping between their members" | `type/mark-orders.ts` | [V] |
| R9 | **Stands for**, between trait instantiations | §8.3 "Of several instantiations its type meets that stand for it, the closest is taken, the one each other stands for; several with none closer are an error" | `fitting/met-instantiation.ts`, `constraintFits` | [V]. A minimum in a partial order |
| R10 | **Constraint implication** | §8.1 "A type parameter meets one when its own struct constraints imply it …"; §8.4 "`Sendable` implies `DataKind<"simple">`, and `DataKind<K1>` implies `DataKind<K2>` when `K1`'s marks are `K2`'s" | `traits/constraint-implication.ts` | [V]. P12 extends it to tuples and to derived traits in both directions |
| R11 | **`==`-comparability** | §10.2 "They take two values when either fits the other's type"; §11.1 widens it (K7) | `unions/equality.ts` | [V] |
| R12 | **Decided disjointness** | §11.1 "a value whose type can't hold it"; §11.3 ruled-out cases | `equality.ts`, `constructs/patterns/walk/refusals.ts` | [V] |
| R13 | **Witness signature match** | §8.2 "must take the type as it is"; "generic in the same way, up to the names of its type parameters"; §9.3 requirement marks; P6 `@AliasFor` "the parameter types, the marks and the type parameters are equal" | `resolution/conformance/` | [V]. Equality up to renaming of type parameters |

Mutual fit is not identity [V]. §4.5 says "A `(T,)` fits where a `T` is expected … and a `T` fits where a `(T,)` is". §6.3 adds that the two "each hold the other only converted". In the code, `Never` in an invariant position adds another one-way fit (K3).

## 2. Laws the spec states

The scout's §1 inventory (its tables U1–U17, L1–L8 and the lists under 1.4–1.11) matches the text wherever I checked; its quotes are accurate. Below are only the laws it lacks, its corrections, and the probe results.

### 2.1 Fit additions

- **[V] Writing through a key needs a fit into every field the key may name**, a meet-like requirement, while reading gives their union (§10.2): "Through a key that may name several fields, `s[k] = v` needs `v` to fit every field it may name, each through its own conversion, and a compound assignment reads first, so `s[k] += 1` needs `S[K]` to allow `+`: it does when every field is an `Int`, not for `Int | String`." The scout missed this.
- **[V] Some fits depend on the value, not its type.**
  - §6.4: "A function with defaults also fits a function type that leaves trailing ones out", although "Names and defaults aren't part of a function's type" (§6.1).
  - P12 Rule 3: a named rest's fields count as named parameters "required or defaulted as the struct declares them" when fitting a function type.
  - P20 Rule 4: "Names decide a call only where a declaration is in hand".
  
  So the engine's fit, a relation over types, can't answer these; checking an expression has to. The scout missed this.
- **[V] A future in a function's result is widened at the top of the result only.** §6.4: "A function giving a future fits where one giving a future of a wider value is expected … calling it yields a future of its own following the one it gives … and the future it gives stays as it is". So `fn() -> Future<Int>` fits `fn() -> Future<Int?>`, while `Future<Int>` is no `Future<Int?>`. Probes `g.ista` t1 and t2 confirm both.
- **[V] An `any` member absorbs another member only where that member meets its traits as written.** §8.3: "A union's `any` member takes another member whole (§4.2) only where the member meets its traits as they are written: a member meeting one only through another instantiation stays beside it." The scout missed this.

### 2.2 Join (common type)

- **[V] What the spec says.**
  - §4.2: "Values one of whose types holds the others, its values taking theirs (§8.1), agree on that type in any order", then the `None` exception.
  - §4.3: literal types of one base agree on that base; a literal type inside another type widens only when each value "is a literal of items, a tuple, a struct literal or a collection literal".
  - §8.1 step 3: the same join settles a type parameter.
  - §15.4: `select`'s case bodies agree "as the branches of `if` and `match` do".
- **[V] Probes `d.ista` and `e.ista`** agree with the spec on most cases:

  | Branches | Result |
  |---|---|
  | `Box<"a">`, `Box<"b">` | error |
  | `Array<Int>`, `Array<Int?>` | `Array<Int?>` |
  | `Pixel`, its shape | the shape |
  | `Email`, `any(Named)` | `any(Named)` |
  | `"a"`, `"b"` | `String` |
  | `1`, `none` | `Int?` |
  | `[k1]`, `[k2]` | `Array<String>` |
  | `(k1, 1)`, `(k2, 2)` | `(String, Int)` |
  | `Email`, `Sms` | error |
  | `Box<"a">`, `Box<String>` | `Box<String>` |
  | `Int`, `"a"` | error |
  | `Int?`, `String?` | error |
  | `xs: Array<Int>`, `[none]` | error, though `Array<Int?>` holds both |
  
  The last row is why join is no least upper bound. The exception is `T` with `(T,)` (K6).
- **[V] The code** (`unions/common-type.ts`): `firstHolder` takes the first type that holds the others, else the first one widened that does, else lifts the join into an optional. Picking "the first" is why a written alias's spelling survives, and why the join depends on order when two types fit each other (K6).

### 2.3 Union normal form, as the code has it

Probe `f.ista`:

| Union | Result |
|---|---|
| `any(Sendable)?` | `any(Sendable)` |
| `Int \| any(Stringable)` | `any(Stringable)` |
| `Box<"s"> \| Box<String>` | stays two members |
| `Array<Int> \| Array<Int?>` | stays two members |
| `"a" \| 1` | a valid type |
| `F1 \| F2`, where `fn(Int?) -> Int` fits `fn(Int) -> Int` | stays two members |
| `Pixel \| { x: Int, y: Int }` | stays two members |
| `Int \| (Int,)` | stays two members |
| `Box<Never> \| Box<Int>` | stays two members (N9) |
| `any(Stringable & Sendable) \| any(Stringable)` | stays two members (K5) |
| `Int??` | `Int?` |

The code merges a literal into its base, `true | false` into `Bool`, and a type into an `any` member, nothing else (`unions/union-members.ts`).

### 2.4 Variance as the code has it

Probes `g.ista` and `l.ista`:

- `Future<Never>` fits `Future<Int>`, and `Array<Future<Never>>` fits `Array<Future<Int>>`.
- `Shared<Never>` fits `Shared<Int>`, and `Slot<Never>` fits `Slot<Int>`. Both are unsound (K3).
- `Slot<sendable fn()>` is no `Slot<fn()>`, though `Array<sendable fn()>` is an `Array<fn()>`.
- `Map<"a", Int>` is no `Map<String, Int>`, its keys being invariant.
- `fn(Int?) -> Int` fits `ista async fn(Int) -> Int?`.
- Function types live apart from the prelude's `Fn` declaration: `type/function-types.ts` relates them through `functionFits`, parameters contravariant, result covariant, and the mark and sendability by their orders.

### 2.5 Other spec laws the scout missed

- **[V] A static function on an alias binds the rest of a union.** §4.6: one declared on `Optional<T> = T?` "is every optional's", so finding it matches `T | None` against any union holding `None` and binds `T` to the rest. That is type `match`'s `infer T | None` at work outside type `match`.
- **[V] A member parameter's argument may be its literal's base.** §8.1: "a literal type whose base is a member fills it with that base", so `S in Int | String` given `"a"` binds `String`.
- **[V] An expected union picks a member by preference.**
  - §3.3: "where a union holds both an array type and a map type, `[]` is the array and `[:]` the map".
  - P6 Rule 3: the `Int` member comes first; "A union holding `Float` and `Decimal` but no `Int` takes neither".
  - SR item 10: so does a fractional literal against `Float | Decimal`.
- **[V] Pattern alternatives must bind "the same names, of the same types"** (§11.3). That needs identity (R1), not fit.
- **[V] A collapse can leave a case unreachable, and that isn't reported** (§11.4: "since another instantiation may reach it"). So the exhaustiveness check reads the normal form after substitution.

## 3. What each proposal needs

The scout's §2 is accurate except where noted. Below: verdicts and additions.

### 3.1 P6: literal types, compile-time numbers, joins, lifetimes

- **Verified** [V]:
  - Rule 3: compile-time integers into `Float` and `Decimal`, with exactness; "Choosing stays exact first"; joins; `case 2:` matching `2.0`; `x == 1` on a `Float`.
  - Rule 20: a `const` keeps its literal type, and "It widens … a `let`'s type, a collection's item, a struct literal's field without a declared type, and a type argument inferred from it".
  - The decided branch stays unchecked.
- **Correction.** The scout quoted "a `Float` never becomes a `Decimal`" as row 19 of the behaviour table. That text is the row's *Today* column (error 5001). The law under P6 is in "Not gained": "a `Float` into a `Decimal`" still converts only explicitly, for run-time values; a fractional literal type does become a `Decimal`.
- **Additions the scout missed:**
  - **Freshness** [V]. Decision 52 says "A `const`'s literal type widens only without an annotation", and `familiar-forms/decisions.md` says "as in TypeScript". The research (`research-raw/literal-types.md`, risk 7) found the code already marks "fresh" literals through `writtenLiteral`, `freshLiteralOf` and `joinedLower`. So `widen` takes three inputs: the type, whether the value is fresh, and the place it goes. Freshness belongs to the expression, never to the type form, or two types with one key would mean different things.
  - **A fractional literal type's identity** [V]. SR item 7, to be applied: "a fractional literal type's identity is its exact decimal in `Decimal`'s one form (the written digits are only how it's spelled), and fractional literal types never decide a test". So disjointness (R12) must skip fractional literals even when their keys differ. The scout's G8 is answered here.
  - **Joins reach inside** [V], from SR item 10: "`[[1], [2.5]]` is an `Array<Array<Float>>`". Then "compile-time integer" must survive inside an inferred `Array<…>` until the join, which only the type can carry (K14).
  - **Rule 11 (`?` on optionals)** [V] needs three queries: whether a type holds `None` (`presentType`); whether it holds a `Result` member, since "A type holding both a `Result` and `None` is a compile error under `?`"; and the type without `None`.
  - **Rule 18 (`holder`)** [V]:
    - `shared struct Holder<M in Mark>` and `M fn holder<M in Mark>()` (`src/stdlib/lifetimes/lifetimes.ista:22,26`). The holder is a handle, so it is invariant in `M`.
    - Decision 39: "A function value stays simple data … simple code may pass along and release a closure or `Holder` keeping ista values". So a `Holder<M>` is simple data whatever `M` is. That answers the scout's G15.
  - **Rule 24 (`op_call`)** [V]: "It stays a struct, not a function type: it fits no `fn(…)` parameter". This is an explicit no-fit, and the engine must not derive one.
  - **Rule 2 (`@AliasFor`)** [V] needs signature equality up to renaming of type parameters (R13). The P20 review adds that callback parameter names must match too (`docs/work/done/trailing-lambdas/review-findings.md` item 1).

### 3.2 P12: variadic tuples

The scout's summary is verified, with these corrections and additions:

- **Correction.** The scout wrote that inference through a mapping is "an inverse of reduction, which §8.1 forbids today". §8.1 forbids inference through "an associated type or a type `match`" only. Mapped types aren't named there; P12 says only that "Today a mapped type teaches inference nothing", which describes the code. So P12 §5 extends inference without reversing any rule.
- **Addition** [V]. P12 §7's refinement needs the engine to reduce under facts now, not in a later stage: "In the branch, result types and type `match`es over the parameter reduce by them". Fitting under assumptions (§4's type-equality candidate) is the deferred part; reducing under assumptions is not. The scout's G13 is stronger than it said.
- **Addition** [V]. "Sound because a tuple or struct constraint stands for one product, never a union or `Never`" extends §4.6's "A member parameter (§8.1) or one with a struct constraint stands for neither" to tuple constraints. The engine needs one predicate, "may stand for a union or `Never`", that both type `match` reduction and pattern refinement read.
- **Addition** [V]. Tuple keys are `Int` literal types (`keyof((Int, String))` is `0 | 1`), so literal types and `keyof` work over two bases. The research (`implementation note 1`) notes that `identity/type-keys.ts` must spell `bigint` keys itself.
- **Addition** [I]. `case fn(...infer A) -> infer R` and P20's "a function's parameters are always one tuple" can bind a tuple with `&` items to a variable (N5).

### 3.3 P19: narrowing

The scout's summary is verified, with these additions:

- **Contradiction inside P19** (K9). Rule 2 says a failing `x is P` leaves "the members `P` doesn't select". Note 3 reads `remaining.ts`, which subtracts what was *covered*. The two differ for a pattern that can fail inside a member: `x is 1` on `Int | String` fails for `2`, which is an `Int`.
- **Addition** [V by probe `j.ista`]. Narrowing has to decide whether `Bool` is the union `true | false`. The code's `remainingType` returns the subject unchanged when it isn't a union, and `Bool` is a primitive there, so `case true:` then `case x:` gives `x: Bool`. §4.1 says "`Bool` is `true | false`" (N7).
- **Addition** [V]. Rule 4's "A `case None` that narrowing has made unreachable" needs `remaining` to answer `Never` when everything is covered. `remaining.ts:32` instead returns the subject when no member is left.
- **Addition** [I]. A test against an `any` value, `x is Int` for `x: any(Stringable)`, selects the values of that type inside (§11.3). Narrowing `x` to `Int` would follow from Rule 2's "the members of `x`'s type that `P` selects" only if an `any` type counts as a union of the types it holds, and no document says so (G6).
- **Addition** [V]. P19's spec changes delete §21's narrowing item, which is about narrowing from function *results* (type predicates). P19 doesn't deliver that, and P12 §4 keeps it as a candidate for `where` (K11).

### 3.4 P20: named tuples and parameters as one tuple

The scout's summary is verified, with these additions:

- **Addition** [I]. P20 note 2 makes item names part of how a tuple is spelled, as an alias is, never of its key. A union's duplicate members merge by key (`distinctMembers` keeps the first), so `(q: Int, r: Int) | (a: Int, b: Int)` keeps the first one's names, while Rule 3's "Where two types meet … loses it otherwise" would drop both (N8).
- **Addition** [V]. The join can no longer simply return one of its operands as it is spelled, which is what `firstHolder` does: Rule 3 needs it to merge names.
- **Addition** [V]. Note 4 says the name-mismatch warning is "reported where fitting pairs two named positions, outside probes". So fit must report what it paired, without side effects: the project principle "Probes do not mutate".

### 3.5 Marks decided by use (SR, "Your choice 2")

- **[V]** The direction is set: "the mark is decided where the holder is used". Questions 2a and 2b are unanswered (no record in `decisions.md`); the recommendation is A and A.
- **What the engine needs** [I], from the prelude's signatures and §8.1:
  - **An open variable of the `Mark` lattice that lives across a scope.** `M fn it<T, M in Mark>(self: Holder<M>, make: Fn<(), T, M>)` gives `M` exactly through its receiver (§8.1). `Fn`'s mark is ordered (§6.4), so each use adds a lower bound `mark(make) ≤ M`.
  - The chosen mark is the join of those lower bounds. `live` joined with `ista` is an error, since the two are "apart" (R8), and naming the earlier use takes the provenance of each bound.
  - The creating call `M fn holder<M>()` is still bounded by the caller's mark (§9.1 "a callee's mark is at most its caller's"), so the deferred mark also defers that check (N10).

## 4. Contradictions

The verdict says which side is right, where that can be told.

| # | Contradiction | Evidence | Verdict |
|---|---|---|---|
| K1 | **`Fn`'s variance is unwritten.** §8.1: an extern struct's variance "is written … one written with neither word is invariant", and "A member parameter (`S in U`) is invariant". The prelude declares `extern struct Fn<Args, Result, Kind in Mark = "simple", Send in Sendability = "plain">` (`src/stdlib/prelude/prelude.ista:562`). §6.4 makes parameters contravariant, the result covariant, and `Kind` and `Send` ordered | [V] doc and code (function types are their own kind, `type/function-types.ts`) | **§6.4 and the code are right.** §8.1 or §19.1 should state that `Fn`'s variance is §6.4's: `takes Args, gives Result`, with `Kind` and `Send` by their orders. The scout's C1 and C12 were right about `Fn` |
| K2 | **`Future`'s variance.** The scout said §6.4 widening a function's future result contradicts the handle's invariance | [V] §6.4: "a future of its own following the one it gives … the future it gives stays as it is" | **No contradiction.** The conversion builds a new future and never varies the handle. The scout was wrong. The real divergence is K4 |
| K3 | **`Never` where an argument must be exact.** §8.1: invariant means "the two must be the same type"; §5.4: "a `Shared<Int>` is no `Shared<Int?>`". The code's `isAssignableInvariantly` (`identity/identity.ts:56`, `:73`) admits `Never` as the source | [V] probe `c.ista`: `Slot.create<Never>()` used as a `Slot<Int>`, `put(1)`, then `take()` through the first gives a `Never`, with no error. `Shared<Never>` fits `Shared<Int>` (probe `g.ista` t8) | **The spec is right; the code is unsound.** The scout missed it |
| K4 | **A future of `Never`.** The code's `neverFutureFits` (`identity.ts:90`) lets a `Future<Never, K>` fit any `Future<T, K>`, "proposal 8, Rule 4". No spec text says so (searched "future of `Never`", "Future<Never") | [V] probes `g.ista` t3 and t4 | **The code is sound, the spec silent.** A future only gives, and one of `Never` never gives a value. §6.4 or §15.2 should state it. It is the one place a handle varies |
| K5 | **`any` absorbing `any`.** §4.2: "a type into an `any` member whose traits it meets", and §8.3: "An `any` type meets its own traits"; "an `any` type converts into another whose traits are among its own". The code's `absorbingMember` (`unions/union-members.ts:132`): "undefined for an `any` type itself, which stays a member of its own" | [V] probe `f.ista`: `any(Stringable & Sendable) \| any(Stringable)` stays two members | **The spec is likely right** [I]. Otherwise one set of values has two normal forms. Only the as-written restriction of §8.3 (§2.1) limits it |
| K6 | **Join order with mutual fit.** §4.2: "agree on that type in any order" | [V] probe `e.ista`: `if c: i else: (i,)` is `Int`, `[i, (i,)]` an `Array<Int>`, `[(i,), i]` an `Array<(Int,)>` | **The spec is right.** Likely intended [I]: `T` and `(T,)` don't agree, since §4.2's "holds" cites §8.1, and §4.5 calls the tuple conversion one of a "whole value, once", outside variance |
| K7 | **`==`-comparability.** §10.2: "They take two values when either fits the other's type … or two literals of one base". §11.1 decides `u == true` against `Int \| String`, so it must compile | [V] probe `j.ista`: `u == true`, `i == "a"` and `1 == "a"` warn 5421 and compile; `Int \| String == String \| Bool` is error 5016 | **§11.1 and the code are right.** §10.2 should add: "or one side is a literal or `none`, which types then decide". Overlapping unions stay refused, as "either fits" says. The scout's G17 asked this and it is answered |
| K8 | **`DataKind`'s member parameter takes a union.** §8.1: a member parameter "stands for exactly one member … A type argument written for it, to a call or to a type, is one member too". §8.2, §8.4 and §9.2 write `DataKind<"live" \| "simple">`, and the prelude declares `trait DataKind<K in Mark>` (`prelude.ista:1169`) | [V] probe `k.ista`: `X<"live" \| "simple">` for `struct X<K in Mark>` is error 5131, while `T is Tagged<"live" \| "simple">` for a user trait is accepted | **Both sides are inconsistent.** `DataKind` needs a set of marks ("among `K`'s marks"). Likely intended [I]: a trait's member parameter in a bound may take a union of members, meaning any of them, and §8.1 says so. Or `DataKind` takes a sub-union of `Mark`. The code should then check user traits the same way. The scout missed it |
| K9 | **P19 Rule 2 against P19 note 3.** "`x is P` fails…: the members `P` doesn't select" against note 3, "what it leaves from `constructs/patterns/exhaustiveness/remaining.ts`", which subtracts what was covered (`remaining.ts` banner: "earlier cases … took whole") | [V] | **Note 3 is right**; the rule's text is unsound for a pattern that can fail inside a member. §11.3's remaining type already says "covered" |
| K10 | **Type `match`'s "first member".** §4.6: "a member holding variables inside it … takes the first of the type's members it matches", against §4.2: "Order doesn't matter" | [V] probe `q.ista`: `case Box<List<infer T> \| List<String>>` gives `T = Int` for both `Box<List<Int> \| List<String>>` and `Box<List<String> \| List<Int>>` | **The code is right** (it doesn't depend on order). The spec should say the members without variables match first, or that the result must be unique. The scout missed it |
| K11 | **P19 deletes §21's narrowing item.** It goes, but the item is about narrowing from function results, which P19 doesn't give; P12 §4 lists "narrowing a call guarantees" for later | [V] | Keep §21's item, reworded to function results only |
| K12 | **Union merging and rebuilding** (the scout's C9). §4.2 states an open rule, "A member that another member holds whole merges into it, so no value sits in two members", then lists only two merges. It keeps struct and shape apart "since the conversion … rebuilds the value as another type" | [V] probe `f.ista`: the code merges only the two listed | **Partly wrong in the scout.** The spec's reason for struct and shape is semantic: §11.3 lets an `any` test tell a struct's value from a shape's, so it isn't a layout fact. And `AGENTS.md`'s "Contracts carry semantics, never premature layout" governs contracts between compiler phases, not the language. Still real: is `Box<"s"> \| Box<String>` one type? Read literally the rule merges it; the list doesn't. Likely intended [I]: the list is closed, with variance-related members staying apart, as §6.3's overloads `fn f(xs: Array<Int>)` and `fn f(xs: Array<Int?>)` coexisting implies. §4.2 should say "only these" |
| K13 | **Widening depth.** §7.1: a `let` widens "a literal type to its base (§4.3), and a sendable function type to the plain one". The code (`unions/widening.ts`) widens literals at the top only, but a sendable *or inert* function at any depth | [V] probe `l.ista`: `let c = [k]` is `Array<"a">` (then `c.push("b")` fails), `let e = [f]` is `Array<fn() -> Int>`, `let h = g` (inert) is `fn() -> Int` | **Unsettled.** §7.1 names sendable only and says nothing of depth. P6 Rule 20 brings in places, "a collection's item", for fresh literals. Likely intended [I]: one widening function, keyed by place and freshness, for both refinements |
| K14 | **P6 Rule 3 against its note 2.** Rule 3: "A value of an integer literal type … is the `Float` or `Decimal` of that number wherever one is expected … It reaches inside other types as the conversion into a union does". Note 2: "the check of a literal and of a literal-typed `const` reads the expected type; nothing in `types/fitting/` converts" | [V] | **Undecided.** If the conversion is a fit (R2), `Box<5>` fits `Box<Float>` by variance, and joins reaching inside (SR item 10) come for free. If it is a step in checking a literal, they don't, and `[[1], [2.5]]` needs a second mechanism. I lean towards the fit, keyed on the literal's value, since one relation serves joins, variance and overloads (R5 then ranks it as converted) |
| K15 | **"Six exceptions"** (the scout's C7). §4.1 lists six conversions; `Never`, the qualifier orders and variance fit too | [V] | An imprecision, not a contradiction. P6 adds a seventh, so §4.1's count must change anyway |
| K16 | **§6.3's clash rule.** It opens with "clash … when some call by position could fit both and no rule above prefers one", then says "unions that only overlap don't" | [V] probe `r.ista`: `f(Int \| String)` and `f(String \| Bool)` don't clash, and `f(s)` is error 5003; crossed `Array`s clash; `T` with `T?` clash | **The examples and the code are right.** The precise rule: a clash needs every position comparable (one type holds the other), with neither side more specific overall |

These contradictions of the scout's are intended changes, verified [V]:

- C2: §4.3 `const s = "draft"` is a `String`, against P6 Rule 20.
- C3: §4.5 "No named tuples", against P20.
- C4: §8.1 "a mapped type … make it invariant", against P12 §5.
- C5: §11.1 "Nothing narrows", against P19.
- C11: §4.3's three literal bases, against P6.

These are not contradictions:

- C6, `&T` (see N5): §7.3's "`&T` only as a parameter's type" and §6.4's "which only an `Fn`'s tuple may hold" say the same thing, since an `Fn` tuple item is a parameter's type.
- C8: meeting a trait is coherent everywhere (§8.2); only which trait a call on a union goes through depends on the traits visible at the call.
- C10 (§6).

## 5. Gaps

### 5.1 The scout's G1–G19, re-judged

| Gap | Verdict | Likely intended answer |
|---|---|---|
| G1 `&` as an intersection type | [V] **NF**. `&` joins traits only (§8.2 "In this position `&` joins traits"), and "A struct constraint is never a type" (§8.1) | None is intended; §21 doesn't list one. Meets stay inside constraints |
| G2 a union of function types | **Calling one: NF in the spec; the code refuses** (probe `j.ista`: error 5506, "can't be called: it isn't a function"). Normalizing: the code keeps `fn(Int?)->Int \| fn(Int)->Int` as two members | Refuse calling, as §4.2's "No field, method or operator of a member applies to a union" implies [I]. Function members never merge, since the conversion between them wraps (§6.4 "converting what it takes and gives") |
| G3 the variance of each built-in | **Mostly answered.** §7.2 lists the handles, `Instance` among them, so they are invariant; tuples are covariant by §4.3's "converts into it as its items do (§8.1)" and §6.3's `g((3,))`; shape fields are covariant by §5.2. Not stated: tuple covariance as a rule, and `Fn` (K1) | State tuple and shape covariance in §4.5 and §5.2 |
| G4 `Never` as a type argument and `[]` | **The scout was wrong.** §3.3: "an empty `[]` or `[:]` needs an expected type". `Slot<Never>` against `Slot<Int>` is answered by §8.1's invariance; the code breaks it (K3) | As the spec says |
| G5 whether a trait-constrained parameter may be a union or `Never` | **Answered for unions**: §8.2 says a union meets a trait when each member does, and probe `i.ista` accepts `f<Int \| String>` for `T is Stringable`. **`Never`: NF** (G19) | It may be a union, so type `match` reduction treats it as an unconstrained parameter |
| G6 the difference of an `any` type | **Partly answered.** §10.4 calls `any(Sendable)` "its own `T`", so removing `None` from it leaves it whole [V] | Removing a type from an `any` member leaves it as it is (open world, §8.3). Narrowing `x: any(S)` by `x is Int` gives `Int` where the test holds and `any(S)` where it fails |
| G7 the meet of upper bounds | **Answered:** §8.1 step 4 takes "an upper bound every other bound agrees with", one of those given, and never builds a meet | Still open: what "agrees with" means. Likely: the bound fits every other upper bound, and every lower bound fits it |
| G8 fractional literal identity | **Answered by SR item 7**, to be applied. Not answered: `1.0` against `1` (N3) | Below |
| G9 mixed-base literal unions | **Answered.** §4.2: "A union goes into a union holding each of its members, a literal member's base", so `"a" \| 1` fits `String \| Int`; probe `f.ista` accepts it as a type. §4.2's "a union of literals has its base type's" members holds for one base only | As the spec says |
| G10 a join through generics | **The scout was wrong.** §4.3 answers it: values holding different literal types agree only when each is literal-built | As the spec says |
| G11 the normal form under variance | **Real** (K12) | Merges are a closed list |
| G12 coinduction | **Partly answered.** §4.6 says a recursive type's "conversions … are its body's", and "assuming itself" appears four times | State once: every relation and property over recursive types is the greatest fixed point (assume the pair while relating), as `UnfoldingPairs` already does |
| G13 fit under assumptions | **Real, and needed sooner** (§3.2) | Facts scoped to a branch, read by reduction now and by fit later |
| G14 variant facts | **Real** [V] | A refinement kept beside the type, not a form of type, since "A variant stays no type" (P19 Rule 3) |
| G15 the kind of an open mark | **The scout was wrong.** §9.1 "A function value is simple data whatever its mark" and P6 decision 39 make a `Holder<M>` simple data | As the documents say |
| G16 the algebra of expected types | **Real**; the one home in code is `fitting/expected.ts` | — |
| G17 `==` | **Answered** by K7 | — |
| G18 partial reduction of a union subject | [I] **Answered by distribution**: "A union subject is matched member by member" (§4.6), so known members reduce and a type-parameter member stays unreduced | State it |
| G19 the properties of `Never` | **Real.** The code: `Never` meets `Sendable` but not `Stringable` (probe `i.ista`, error 5101) | `Never` meets a trait only when no requirement could run without a value: a static requirement such as `T.zero()` would be called at run time (§8.2), so `Never` can't meet `Monoid`, while marker traits and receiver-only traits it meets vacuously, matching §4.1's "calling it or through it … reports nothing". For the folds, `Never` is each one's neutral element, as `X | Never` being `X` forces: it is sendable, inert and simple data, and not must-use |

### 5.2 New gaps

- **N1. The join of types that fit each other but aren't one type** (K6). Likely intended: no agreement.
- **N2. Uninhabited compound types.** `Box<Never>`, `(Never, Int)` and a struct with a `Never` field are no `Never` [V]: probe `f.ista` keeps `Box<Never> | Box<Int>`. No document says whether emptiness reaches through constructors, for dropping out of unions, for exhaustiveness, or for decided conditions [NF]. Likely [I]: no, as in TypeScript. Only `Never` itself is empty; §4.2 and §11.4 name it alone.
- **N3. `1.0` against `1`.** SR item 7 makes a fractional literal's identity its exact decimal, so `1.0`, `1.00` and the integer `1` could share a key while having different bases (`Float` and `Int`) [NF]. Likely [I]: the base is part of identity, so they are two types, since `const p = 1.0` widens to `Float` and `const n = 1` to `Int` (P6 Rule 3: "a `Float` where nothing is expected").
- **N4. A `const` of literal type inside a tuple literal or a variant's arguments.** Rule 20's widening places leave out tuple items, though decision 26 makes such a `const` act as the literal does (Go's constants) [NF]. Likely [I]: the `const` behaves exactly as its literal would in every place, so `(n, 1)` is `(Int, Int)`, as `(5, 1)` is under §4.3.
- **N5. `&` items in tuples bound to variables.** A pack inferred from `fn inc(x: &Int)` is refused by the code (probe `h.ista`: "Expected fn(...A) -> R, found sendable fn(&Int) -> Unit"). The spec's "inferred … from a function argument's parameters" (§8.1) says nothing of `&`, nor do P12's `case fn(...infer A)` and P20 Rule 4 [NF]. Likely [I]: a variable never binds a tuple holding a `&` item, since the variable may stand where `&T` can't (`Array<A>`, §7.3). So such functions don't match.
- **N6. A pattern union at the top of a type `match` that distributes.** With "Unions distribute", `match D: case infer T | None:` sees one member at a time and never matches: probe `m.ista` reports error 5170 for `Rest<Int | String | None>`. It works under `match (D,)` [V]. The spec shows `infer T | None` without saying it needs a subject that doesn't distribute. Likely [I]: say so in §4.6, as its own `match (D,):` sentence nearly does.
- **N7. `Bool` as `true | false` for difference and narrowing** (§3.3). Likely [I]: yes, by §4.1, so `case true:` then `case b:` gives `false`, and P19's always-true warning works on `Bool` as it does on `Status`.
- **N8. Names when union members merge** (§3.4). Likely [I]: the join's rule, where a disagreeing name is lost, so names have one merge rule.
- **N9. How a written alias survives a join or a merge.** The code keeps the first operand's spelling (`common-type.ts` banner: "a written type is kept as it is spelled") [NF in the spec]. Harmless, but with P20 the spelling carries names (N8).
- **N10. Use-decided marks against the caller's bound** (§3.5) [NF]:
  - When is "`holder()` in simple code, used for ista" reported: at the creating call, or at the use?
  - Does passing the local to `Holder<"ista">`, a fixed and invariant argument, count as a use that fixes it?
  - Does a closure capturing the local before its scope ends see an open mark?
  
  Likely [I]: every bound on the variable, the creating call's included, is checked at the end of the scope, against the union of uses. An exact use fixes it, and a capture counts as a use where the closure is made.
- **N11. A literal type inside a type's argument, against `Float`** (K14), if the conversion stays a step in checking literals: `const b: Box<1> = …` then `const c: Box<Float> = b` [NF].
- **N12. Freshness across `const` chains.** Rule 20: "or with another such `const`". `const a = 5; const b = a` keeps `5` and stays fresh; whether `const t: 5 = 5; const u = t` is fresh is [NF]. Likely [I]: not fresh, since the annotation is what decision 52 keys on.

## 6. Where the scout was wrong or short

1. **"Four relations"** (its finding 1). There are about a dozen (§1). It also merged R4 (rebuilt or stays) with R5 (taken as it is or converted), which disagree on `Box<"s">` into `Box<String>`.
2. **"Join is deliberately not a least upper bound (§4.3)."** This is right but too narrow. The join is a maximum among the given types plus three widenings. The probe `xs` with `[none]` shows it never builds an upper bound, which is more than §4.3's `Box` example says.
3. **The `Fn` and `Future` contradiction (C1).** Right about `Fn`, wrong about `Future` (K2). It missed the code's `Future<Never>` rule (K4).
4. **The `&T` placement contradiction (C6).** Wrong: the two texts agree. The real gap is variables binding `&` items (N5).
5. **"Union merging depends on a layout fact" (C9).** Overstated, and its appeal to `AGENTS.md` misapplies a principle about phase contracts (K12).
6. **C10: "`T??` is `T?` only when `T` does not hold `None`."** Wrong: `T??` is `T?` always, since a union is idempotent, and probe `f.ista` gives `Int??` as `Int?`. What holds is that `T?` may *be* `T` when `T` may already be `none` (`any(Sendable)?` is `any(Sendable)`).
7. **"A whole-program oracle" (its finding 6).** Wrong. Coherence (§8.2) makes meeting a trait depend on the type's and the trait's modules only.
8. **Its gaps.**
   - Answered by the documents: G4, G9, G10, G15 and G17.
   - Mostly answered: G3, G5, G6, G7 and G8.
   - Inference through mapped types isn't forbidden by §8.1 (§3.2).
   - "A `Float` never becomes a `Decimal`" was quoted from the *Today* column (§3.1).
9. **What it missed:**
   - K3, the `Never` unsoundness; K5, K6, K7, K8, K10, K11, K13, K14 and K16.
   - Writing through a key as a meet (§2.1).
   - Fits that depend on a value (§2.1).
   - The as-written restriction on `any` absorption (§2.1).
   - The union binding behind `Optional`'s static functions (§2.5).
   - Freshness (§3.1).
   - N2 through N12.

## 7. Probes

Files: `/private/tmp/claude-501/-Users-arash-Projects-istalang/c0fbb5e8-d9b5-44e9-b0ae-7bba5e17f81e/scratchpad/probe/*.ista`. These are temporary; each one's essence is below.

- **`c.ista`** (K3) checks clean:
  ```ista
  ista async fn unsound() -> Unit:
      const s = Slot.create<Never>()
      const t: Slot<Int> = s
      await t.put(1)
      const n = await s.take()      # n: Never
  ```
- **`d.ista` and `e.ista`:** the joins of §2.2, and K6.
- **`f.ista`:** the normal forms of §2.3.
- **`g.ista`:** variance (§2.4). It refuses `Future<Int>` into `Future<Int?>`, `Slot<sendable fn()>` into `Slot<fn()>`, and `Map<"a", Int>` into `Map<String, Int>`. It accepts `fn() -> Future<Int>` into `fn() -> Future<Int?>`, `Future<Never>` into `Future<Int>`, `Array<Future<Never>>` into `Array<Future<Int>>`, `Shared<Never>` into `Shared<Int>`, `fn(Int?) -> Int` into `ista async fn(Int) -> Int?`, and `Array<sendable fn()>` into `Array<fn()>`.
- **`h.ista`:** a pack from a `&` parameter is refused (N5).
- **`i.ista`:** `T is Stringable` takes `Int | String` (given or inferred); `f<Never>` is error 5101, and `g<Never>` for `T is Sendable` is fine (G5, G19).
- **`j.ista`:** `==` (K7), calling a union of function types (G2), and `Bool`'s remaining type (N7).
- **`k.ista`:** member parameters given a union (K8).
- **`l.ista`:** widening depth (K13).
- **`m.ista` through `q.ista`:** type `match` over nested unions (K10, N6). `Pick<Box<List<Int>?>>` reduces to `Int`, and `Box<List<Int> | Int | None>` against `case Box<List<infer T>?>` doesn't match.
- **`r.ista`:** clashes (K16).
