---
description: verified research — every operation relating or combining types (fit, identity, joins, widening, variance, inference, trait satisfaction), the laws each keeps or breaks with confirmed counter-examples, and where the preliminary scout was wrong; read when designing or reviewing the type-algebra proposal
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, research]
---

# Relating and combining types: verified inventory

Scope: `src/compiler/checker/types/{fitting,identity,unions,variance,inference,traits,parts}`, the
seams they call (`type/function-types.ts`, `type/mark-orders.ts`, `type/type-rules.ts`), the
conformance relations in `resolution/conformance/trait-objects.ts`, and the consumers that restate a
relation (`rules/agreement.ts`, `resolution/choosing/choice.ts`, `lowering/functions/fits/parts.ts`).
Paths below are relative to `src/compiler/checker/types/` unless stated.

Evidence levels: **confirmed** = reproduced by an `.ista` program through the built CLI
(`node dist/cli/main.js check|run`, dist current with `src`) or by a throwaway vitest file over the
real modules (appendix A, all 14 assertions pass); **read** = traced in code, no run;
**inferred** = reasoning, stated as such. The yardstick is `docs/spec/`.

## 0. Answers up front

- **Meet / intersection of types: not found.** No operation computes the greatest type below two
  types. Partial stand-ins (section 7): settling's "an upper bound below all others" picks
  (`upperChoice`, `tentativeOf`, `expectedChoice`, `leastAllowed`), set intersection of member
  unions by key (`associatedMemberUnion`), of mark sets (`marksAllowedBy`), and of field rules
  (`commonRules`). None is a lattice meet.
- **Difference: only by member key.** `withoutMembers` (private, `unions/unions.ts`, behind
  `optionalInner`/`presentType`), `keysOf(of, without)` for struct keys (`traits/struct-keys.ts`),
  and pattern consumers `leftOf` (`constructs/patterns/walk/members.ts`, `hasMember` filter) and
  `remainingType` (`constructs/patterns/exhaustiveness/remaining.ts`). No difference over value sets
  (a literal minus its base, an absorbed member, a member reached through variance).
- **Disjointness: literal sets only.** `decidedEquality` (`unions/equality.ts`) decides "never
  equal" when one side is a single literal the other's literal set excludes, or a literal against a
  known type `==` can't compare with. Two disjoint literal unions are not decided (confirmed: `x ==
  y` for `"a"|"b"` and `"c"|"d"` is error 5016, not warning 5421), which matches the spec's
  enumerated list (§11.1). Pattern tests (`cantMatch`, `ruledOutSelection`) are consumers of
  selection, not a type-level test. `grep -i 'disjoint|uninhabit|intersect|overlap'` in
  `checker/`: only place overlap in `resolution/calls/places.ts`.
- **Emptiness: not found.** `Never` is tested by `isPrimitive(t, 'Never')` at each site; an empty
  union normalizes to `neverType` (`unionOfNormalized`). No query asks whether a type (a struct with
  a `Never` field, `Pair<Never, Int>`) has no value.
- **Subtype-like relations: 13 distinct ones on types**, plus 2 qualifier orders and 5 equalities
  (section 3). They disagree in confirmed, user-reachable ways.
- **Confirmed bugs reachable from user code** (section 4):
  - **B1, unsound.** The relation fitting uses for invariant positions, `isAssignableInvariantly`, is
    not an equivalence: it admits `Never`, a future of `Never`, and functions whose result is `Never`.
    `Slot<Never>` fits `Slot<Int>`, and a program `main() -> String` returned the Int `5` at run
    time. `Cell<Never>` → `Cell<Int>` for a derived-invariant struct checks clean, then crashes
    lowering with `Unreachable: A conversion is between types that fit.`
  - **B2.** Inference's failed probes leave `MatchNotes` behind. A member that failed to match
    settles `T` to `Never` instead of reporting "can't infer". A `severalMembers` note from a failed
    member raises a spurious error 5130.
  - **B3.** `commonType` depends on order for mutually fitting types. `if c: x else: y` is `Int` and
    `if c: y else: x` is `(Int,)` (`x: Int`, `y: (Int,)`), against §4.2's "agree on that type in any
    order".
- **Spec ambiguity with algebraic cost** (section 4, A1): the union normal form merges only literals
  into bases and members into `any` members, though §4.2 states the rule generally ("a member that
  another member holds whole merges into it"). `sendable fn() -> Int | fn() -> Int`,
  `Box<"s"> | Box<String>`, `(fn() -> Never) | (fn() -> Int)` stay two members. So key identity is
  not value-set identity, and which member a value goes into depends on the members' written order.

## 1. Fitting and assignability (`fitting/`)

### 1.1 `fitOf(found, expected, fitting): Fit | undefined` / `matchConversion(found, expected, rules)` (`fitting/fit/index.ts`)

Meaning: how a value of `found` is used where `expected` is wanted, through at most one top-level
conversion (`Conversion`: `none | any | shape | async | tupled | untupled | base | parts`), then
maybe put into a union (`IntoUnion {union, member?}`). `fitOf` is `matchConversion` with
`exact = isAssignable`, `same = isAssignableInvariantly`; inference calls `matchConversion` with its
own leaves (5.2). So one algorithm serves fit and inference.

Algorithm (`matched` → `ownConversion` ?? `memberParameterFit`), both sides `unfolded` first:
1. `found` error, `found` Never, or `exact(expected, found)` → `exactFit`.
2. `expected` not a union: `convertedInto` tries, in order, `asyncFitOf`, `singleConversion`
   (tupled/untupled, compared by `exact`), `meetsAny` for an `any` target, `shapeOf` for a shape
   target, `isLiteralOf` (base), then `fitsByParts` under `attempt`. Else a union `found` with a
   part-bearing `expected` goes `membersConverted` (every member `fits`).
3. Both unions: every member `intoMember` (own, base, absorbing `any`), else `intoAnyMember`, else
   `membersConverted`.
4. `found` not a union, `expected` a union: `intoOneMember`: `ownMember` (first exact member
   without type parameters, then the first with), else the only member `membersConverting` finds;
   several → no fit (`intoSeveral` makes the misfit message `severalConversions`).
5. `memberParameterFit`: `T in U` fits as itself into a union holding all of `U`, else as `U`.

Inside parts, `fits` is `matched(...)` minus tupled/untupled (`retuples`): the one-element-tuple
conversion stays at the top (§4.5).

Unknown / opaque / parameter inputs (read): a type parameter or computed type fits only what
`exact` accepts (`sameType`, plus `isAssignable`'s widenings), `any` targets through
`meetsAny`→`metInstantiation` (known constraints), and member parameters through their union. No
"not decided yet" answer exists: an opaque input gives `undefined`. A plain `T` is not below its
trait bound as a type, only convertible into `any(Trait)`.

Error: `found` error fits everything (step 1). `expected` error accepts everything (`isAssignable`
target error). Never: bottom as `found`; as `expected` only `Never`/error fit.

Laws (all confirmed, appendix A):
- Reflexive: yes (`sameType` inside `isAssignable`).
- **Not transitive**: `Int` ≤ `(Int,)` ≤ `((Int,),)` but `Int` ≰ `((Int,),)`. Also `"a"` ≤ `String` ≤
  `(String,)` but `"a"` ≰ `(String,)` (CLI: error 5001 on `fn lit12(x: "a") -> (String,): x`).
  Intended: §4.2/§4.5 "the conversion takes a value once". A written literal still works
  (`literalOrBase` types `"a"` as `String` when `(String,)` is expected); only a value typed as a
  literal fails.
- **Not antisymmetric**: `Int` ≤ `(Int,)` and `(Int,)` ≤ `Int`, `sameType` false. Intended (§4.5).
- **Not a set inclusion**: a value converting into two union members is rejected (§4.2, intended).
- **Member choice is order-dependent** (confirmed): `ownMember` takes the *first* member `exact`
  accepts, and `exact` (`isAssignable`) accepts refinements. A `sendable fn() -> Int` into `(inert
  fn() -> Int) | (fn() -> Int)` goes into the `inert` member, into `(fn() -> Int) | (inert fn() ->
  Int)` into the plain one, though `sameType` says the two unions are one type (A1).

Probe state: with fitting's own rules, `attempt`/`trial` are `probe()`; `UnfoldingPairs` clears
its active set in `finally`; `meetsAny`/`metInstantiation` are program-kept entries keyed by their
inputs (caches, not probe state). **Clean.** With inference's rules see 5.3.

### 1.2 `holds(holder, type, fitting)` (`fitting/holds.ts`)

`fitOf(type, holder) !== undefined`. Banner: "the one order of types". Imported only by
`unions/common-type.ts` (`holdsAll`) and `resolution/choosing/choice.ts` (`isMoreSpecific`, both
directions). Settling reaches it through `inference/fillings.ts` `joinedLower` → `commonType`, and
clashes through `choose` (`constructs/declarations/functions/clashes.ts` imports `choose` from
`choice.ts`), so the banner's list of readers is right. It is a preorder only up to the
non-transitivity of 1.1, and not an order (confirmed: `Int`/`(Int,)` hold each other). §6.3 relies
on that ("A one-element tuple and its element each hold the other only converted, so the rule above
tells them apart").

### 1.3 `fitsByParts(found, expected, relation)` / `argumentsFitAs` (`fitting/fit/parts.ts`)

Same declaration's nominal types by `varianceOf` (covariant `fits`, contravariant flipped,
invariant `same`); tuples elementwise; a shape (or a nominal struct via `shapeOf`) into a shape
fieldwise, by name; functions via `functionFitsByParts` (parameters contravariant by `fits`, `&`
by `same`, results by `resultFitOf` under `attempt`, mark/send by `ordered`; a pack side compares
parts by `same`). No nominal subtyping (`declaration === expected.entity.declaration`). Recursive
pairs: `UnfoldingPairs.relate(..., true, ...)` (coinductive). `PartsRelation` = `same`, `ordered`,
`fits`, `attempt`, `relating` + `varianceOf`/`shapeOf`/`awaitedOf`.

Law: composes conversions at depth, so the "subtyping" of parts is coercion at depth
(`Array<Int>` → `Array<Int?>` rebuilds). Its invariant leaf is `same` = `isAssignableInvariantly`,
the source of B1.

### 1.4 `partPairs(rules, given, target)` / `resultFitBetween` (`fitting/part-pairs.ts`)

A second statement of "which part goes into which", read by lowering (`changesLayout`,
`lowering/functions/fits/parts.ts`) and lifetimes (`rules/lifetimes/dispatch.ts`). It pairs a
nominal type's **fields** (or every variant's fields), not its type arguments by variance, and
array items / map values by position. Lowering then asserts `checker.fitOf(from, to)` per pair
(`unreachable('A conversion is between types that fit.')`). The checker decides a nominal fit by
declared or derived variance (1.3); lowering re-derives it from fields. **They disagree whenever
`same` admits a non-identical pair**, which is B1's crash. Also `functionPairs` calls `fitOf` on the
results and `unreachable`s otherwise. That is two case analyses of one structure (1.3 and 1.4),
plus `equalParts` (5.5) and `UsageWalk.walk` (6).

### 1.5 `constraintFits(found, expected, fitting)` (`fit/index.ts`)

`sameConstraint` or same trait with arguments related by the trait's variance (`argumentsFitAs`).
The literal `{...fitting, exact: isAssignable…, same: isAssignableInvariantly…}` is written three
times in `fit/index.ts` (`fitOf`, `intoSeveral`, `constraintFits`): confirmed by reading.

### 1.6 `isOneMember(union, type, memberUnionOf)` / `standsForMember` (`fitting/member-arguments.ts`)

Subset by member key (`hasMember`), recursing through a member parameter's own union. For an
`error` argument or no union, `standsForMember` answers true. A literal type whose base is a member
is handled by the caller (`fillingOf` tries `[type, baseOf(type)]`). It is a separate subset
relation, never `fit`.

### 1.7 `Fitting.memberUnionOf(type)`

The union a member parameter (or a member-bounded associated type `T.Mode`) stands for one member
of; `undefined` for anything else. It is read as an upper bound (`memberParameterFit`), as a case
split (`comparableAsMembers`, `literalOrBase`, `literalsOf`), and as a key set (`isKeyWithin`).
That is one representation read three ways; the readings are consistent (each instantiation is one
member), so this is not a bug (read).

### 1.8 `expected.ts`, `met-instantiation.ts`

`expected.ts` takes an expected type apart (`builtFrom`, `expectedTuple`, `collectionTarget`,
`takingUnfolded`, …): not a relation. `Admits` is exported here as `(bound, isOpen) => boolean`
and again by `inference/complete.ts` as `(parameter, type) => boolean`: one name, two meanings
(confirmed by grep). `MetInstantiation = met | none | several` is the only three-valued answer in
scope. It answers "which instantiation", not "decided yet?".

## 2. Identity (`identity/`)

- **`sameType(a, b)`**: `a === b || typeKey(a) === typeKey(b)`. Keys (`type-keys.ts`): nominal and
  parameter by object identity; `any` by sorted constraints; union by sorted member keys; shape by
  name-ordered fields; aliases invisible; computed types by their parts ("opaque, equal only to
  itself", §8.1); recursive types by the canonical spelling of the minimized term graph
  (`recursive-terms.ts`, `term-signatures.ts`), so equi-recursive. An equivalence by construction
  (a key function). **Opaque answer:** `T.Data` equals only `T.Data` until substitution reduces it
  (`reducedComputed`); no "maybe equal".
- **`sameConstraint`**: trait identity plus `sameType` arguments.
- **`isAssignable(source, target, futures)`**: "fits as it is". `assignableWith`: source error, or
  target error, or source `Never`, or `sameType`, or `neverFutureFits` (`Future<Never, K>` into
  `Future<T, K>`, same mode), or both functions under `functionFits(target, source, {parts:
  sameType, results: resultAssignable, marks: kindAdmits, sends: sendFits})`. It lives in
  `identity/` but is a subtype relation. Laws: reflexive; transitive except through error
  (confirmed: `Int`→error, error→`String`, `Int`↛`String`); antisymmetric modulo `sameType`
  (read). Error is internal (it appears only after a reported diagnostic, or as `ErrorType.unreduced`,
  which is reported too), so this break is internal and an intended recovery device.
- **`isAssignableInvariantly(source, target, futures)`**: `assignableWith` with `marks: sameType,
  sends: sameType`. It is fitting's `same`, the relation for invariant arguments and `&`. It keeps
  `Never` source, `neverFutureFits` and `resultAssignable`'s `Never` result, so it is **not
  symmetric** (confirmed: `(Never, Int)` true, `(Int, Never)` false; `(fn()->Never, fn()->Int)`
  true, reverse false). The banner says "invariantly (§8.1)", and §8.1 says invariant means "the two
  must be the same type". → B1.
- **`UnfoldingPairs.relate(first, second, holds, relate)`**: a coinductive guard by key pair,
  `sameType` short-cut, unfolding both sides, active set cleared in `finally`. Used by `fitsByParts`,
  inference `equalTypes` and `relatedByParts`, type-match patterns, and lowering's `changesLayout`.
  No probe state.
- **`folded(type)`** (`folding.ts`): a type equal to a labelled recursive node reads as it. It is
  applied by `unionOf` and `withoutMembers`, not by `unionOfNormalized`. The callers of
  `unionOfNormalized` in inference (`relate.ts intoUnionHolding/fromUnionHolding`, `equal.ts
  equalUnion`) build leftover unions without folding. Since `folded` keeps the key unchanged (it
  picks a node *with the same key*), this costs spelling only, not identity (read).
- **Two recursion-aware equalities**: the minimized-graph key (identity) and `UnfoldingPairs`
  (relations). They agree by construction on `sameType` (the guard short-cuts on it). No
  counter-example found (inferred).

## 3. Every subtype-like relation, and where they disagree

Properties: R reflexive, S symmetric, T transitive, A antisymmetric modulo `sameType`.
"Never as source" means whether a `Never` source is accepted.

| # | relation | home | meaning | R | S | T | A | Never as source | opaque input |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `isAssignable` | identity/identity.ts | as-is fit | ✓ | – | ✓ but error ✗ | ✓ | ✓ | `sameType` only |
| 2 | `isAssignableInvariantly` | identity/identity.ts | fitting's `same` | ✓ | **✗** | ✓ | ✓ | **✓ (B1)** | `sameType` only |
| 3 | `fitOf` / `holds` | fitting/ | coercive fit | ✓ | – | **✗** | **✗** | ✓ | `sameType`, `meetsAny`, member union |
| 4 | `matchConversion` + inference leaves (`relatedAsIs`, `orderedAsIs`, `convertsIntoAny`) | inference/relate.ts, system.ts | fit binding variables | ✓ | – | ✗ (as 3) | ✗ | ✓ | variable → bound; computed holding a variable → **true** (deferred) |
| 5 | `equalTypes` | inference/equal.ts | inference's `same` | ✓ | **✗** (Never result) | ? | – | via `equal` (noted, binds nothing) | computed with variable → true |
| 6 | `constraintFits` | fit/index.ts | constraint by trait variance | ✓ | – | as 3 | – | – | – |
| 7 | `meetsAny` | resolution/conformance/trait-objects.ts | value into `any(C)` (variance, exactly one met) | – | – | – | – | – | known constraints |
| 8 | `absorbs` | same | union normalization (exact `meets`) | – | – | – | – | – | known constraints |
| 9 | `mayHold` | same | type test (variance, met or several, literal base) | – | – | – | – | – | – |
| 10 | `comparable` / `fitEqualSides` | unions/equality.ts | `==` operands | ✓ | ✓ | ✗ | – | ✓ (unchecked) | `sameType` |
| 11 | `isOneMember` | fitting/member-arguments.ts | member argument ⊆ union | ✓ | – | ✓ | – | – | through own member union |
| 12 | `isKeyWithin` | traits/struct-keys.ts | key ⊆ keys | ✓ | – | ✓ | – | ✓ (and error) | `keys` by `of` key and `without` |
| 13 | `constraintsImply` | traits/constraint-implication.ts | constraint set ⊢ constraint | ✓ | – | ✓ (read) | – | – | – |
| q1 | `markOrder.below` (+`kindAdmits`) | type/mark-orders.ts | `simple` < `live`, `ista` apart | ✓ | – | ✓ | ✓ | – | a variable is apart but above bottom |
| q2 | `sendabilityOrder.below` (+`sendFits`) | same | `sendable` < `inert` < `plain` | ✓ | – | ✓ | ✓ | – | a variable is between the ends |

Also relations in effect: `takesShape` (`inference/system-reading.ts`: a shape into a struct, its
defaulted fields optional, then `fitOf`), and lowering's per-pair `fitOf` over `partPairs` (1.4).
`functionFits` (`type/function-types.ts`) is a combinator, parameterized by four relations (identity
`sameType`, assignability, fitting parts, inference `equalTypes`). Equalities: `sameType`,
`sameConstraint`, `sameStructConstraint`, `sameMark` (by literal value, parameter declaration,
associated name), `sameTypeSpelled`/`spelledKey` (finer by design).

Confirmed disagreements:
- **2 vs field-wise 3 (lowering)**: `Cell<Never>` fits `Cell<Int>` by variance (`same`), while the
  field `set: fn(Never) -> Unit` does not fit `fn(Int) -> Unit`. Compiler crash (B1).
- **2 vs `sameType`**: invariance meant as identity (§8.1) but admits `Never` (B1).
- **3 vs `sameType`**: mutual holds without identity (`Int`/`(Int,)`). Spec-intended, but it makes
  `commonType` order-dependent (B3).
- **1 at the top vs normalization**: `isAssignable` takes `sendable fn` into `fn` and `fn() ->
  Never` into `fn() -> Int` as-is, but `normalizedMembers` merges neither, so values sit in two
  members and `ownMember` picks by written order (A1, confirmed).
- **7 vs 8 vs 9**: three answers to "may a `T` be inside `any(C)`": `metInstantiation` is `met` (7),
  exact `meets` (8), not `none` (9, plus literal base). The banner states this is by design (§8.3:
  "A union's `any` member takes another member whole only where the member meets its traits as they
  are written"; "A type test still sees variance"). Consequence: union normal form is not saturated
  under variance. The scout reported two answers; there are three.
- **3 vs widening banner**: `unions/widening.ts` says a literal inside another type "is a value a
  container holds, which no conversion reaches (../fitting/fit/index.ts)". But `fitsByParts` converts
  `Box<"s">` into `Box<String>` (confirmed: `fn deep(b: Box<"s">) -> Box<String>: b` checks), as
  §8.1 says. The banner is stale on the mechanism. The *agreement* behaviour it protects
  (`Box<"a">`/`Box<"b">` don't agree; confirmed 5005) is spec-intended (§4.3).

## 4. Law breaks: confirmed, with inputs, reachability and verdict

| id | break | input (confirmed by) | reachable | verdict vs spec |
|---|---|---|---|---|
| **B1** | `same` (invariant) is not identity: `Never`, `Future<Never,K>`, `fn(...) -> Never` pass where the very type is required; also `&` parameters (`fn(&Never)` fits `fn(&Int)`, vitest) | `ista fn widen(s: Slot<Never>) -> Slot<Int>: s`; `put(5)` through the `Int` view, `take()` through the `Never` view: `main() -> String` printed `5` (`ista run`, exit 0). `struct Cell<T> { get: fn() -> T, set: fn(T) -> Unit }`, `fn widen(c: Cell<Never>) -> Cell<Int>: c` checks, `ista run` crashes: `Unreachable: A conversion is between types that fit` at `changesLayout`. Same for `Cell<fn() -> Never>` → `Cell<fn() -> Int>`. Control: `Cell<Int>` → `Cell<Int?>` and `Slot<Int>` → `Slot<Never>` are rejected (5001). | user code | **Bug.** §8.1 "an invariant one … the two must be the same type"; §8.1 handles "a `Slot<Int>` is no `Slot<Int?>`". Root: `isAssignableInvariantly` reuses `assignableWith`'s widenings; `equalTypes` repeats the `Never`-result leniency (`results: … \|\| isPrimitive(other,'Never')`). |
| **B2a** | a failed probe's `metNever` survives: a variable met only on a rejected union member settles to `Never` | `fn f<T>(x: Pair<T, Int> \| Pair<String, String>) -> Array<T>`; `f(p)` with `p: Pair<Never, String>` gives `Array<Never>`; with `p: Pair<String, String>` it is error 5100 "Can't infer 'T'" | user code | **Bug** (lenient, not unsound). §8.1: "a variable only it [`Never`] met where a type is given settles to `Never`" applies to the path taken. Here the taken member binds nothing. |
| **B2b** | a failed probe's `severalMembersGiven` survives | `fn f<S in Status>(x: Pair<S, Int> \| Pair<String, String>, y: S)`; `f(p, "c")` with `p: Pair<"a" \| "b", String>` → error 5130 "narrow it first"; with `Pair<String, String>` it checks | user code | **Bug** (spurious error). The taken member (`Pair<String,String>`) never binds `S`. |
| **B3** | `commonType` not commutative on mutually fitting types (`firstHolder`) | `x: Int`, `y: (Int,)`: `if c: x else: y` is `Int`, `if c: y else: x` is `(Int,)` (5001 messages name each). Vitest: `commonType([Int,(Int,)])` = `Int`, reversed = `(Int,)`. | user code | **Spec deviation**: §4.2 "Values one of whose types holds the others … agree on that type in any order". Only the §4.5 pair (and its nestings) and the internal error type are mutually fitting non-identical types (read). |
| A1 | union normal form not canonical for value sets; member choice order-dependent | `(sendable fn() -> Int) \| (fn() -> Int)`, `(Int, "a") \| (Int, String)`, `Box<"s"> \| Box<String>`, `(fn() -> Never) \| (fn() -> Int)` all print as two members (5001 messages); vitest: `sendable fn` into `inert\|plain` vs `plain\|inert` picks different members of one `sameType` union | user code (spelling); member choice internal, observable only through lowering's member tag (not observed, inferred) | **Spec ambiguity**: §4.2 states "A member that another member holds whole merges into it, so no value sits in two members" then lists two cases. `Box<"s">` → `Box<String>` "stays as it is" (§8.1), so by the general rule it should merge. Decide whether the rule is the two listed cases (fix the sentence) or general (normalization needs a "holds whole" test, i.e. a non-rebuilding fit). |
| L1 | fit not transitive | `Int`→`(Int,)`→`((Int,),)`, `Int`↛`((Int,),)`; `"a"`→`String`→`(String,)`, `"a"`↛`(String,)` (CLI and vitest) | user code | Intended (§4.2/§4.5 "once"). The algebra must keep "conversion" apart from "subtype". |
| L2 | fit / `holds` not antisymmetric | `Int`⇄`(Int,)` | user code | Intended (§4.5); `isMoreSpecific` uses both directions and §6.3 relies on it. |
| L3 | error is top, bottom and union annihilator | `isAssignable(Int, error)`, `isAssignable(error, String)`; `normalizedMembers` keeps "the first error member alone" | internal | Intended recovery (one report per mistake). It is punning: one value with three roles. |
| L4 | `equalTypes` not symmetric | `equalTypes(fn()->Int, fn()->Never)` true, reverse false (vitest); it also swaps sides when only `given` mentions variables, so which side gets the leniency depends on where the variables are (read) | internal relation; user effect is B1 under inference | Bug (part of B1). |
| L5 | `commonType` partial; `undefined` means both "no join" and "only `Never`" | `commonType([Never])` undefined while `unionOf([])` is `Never` (vitest); `1`/`"a"` undefined | user code (agreement with only leaving branches is handled by callers filtering `Never`) | Partiality intended (§4.2 "Never inferred"); the double meaning of `undefined` is punning. |
| L6 | mark join partial | `markOrder.join([live, ista])` undefined; `sendabilityOrder.join` total with `plain` top (vitest) | user code | Intended (§6.4 "apart"). |
| L7 | member-union "meet" by key | `associatedMemberUnion` keeps members of the first union `hasMember` of every other, so `"a" \| "b"` ∩ `String` = `Never` though the value-set meet is `"a" \| "b"` | needs two traits bounding one associated type, one by a base | **Inferred**, not run. Bug if reachable. |
| L8 | deferred `true` answers in inference | `#deeper` (self-mentioning bound or depth ≥ 16), `intoOneMember` (`taking.length > 1`), `relatedThroughProposed` (several), `relatedByParts` (computed type with a variable), `givesNothing` (associated alias) | user code | Inferred: sound only if the call is fitted again after settling; settle rule 1 (`equal.type`) runs no `agreesWith` and no `admits`. Recheck path not traced. |

## 5. Unions, joins and widening (`unions/`)

### 5.1 Union construction and decomposition
- `unionOf(members, rules)` = `folded(unionOfNormalized(normalizedMembers(flat, typeReading,
  rules)))`; `memberTypesOf` flattens unions and recursive unions. `normalizedMembers`
  (`union-members.ts`): an error member wins whole; `distinctMembers` (drop `Never`, dedupe by key);
  `mergedLiterals` (literal into its base primitive when present; `true | false` → `Bool`); then
  members an `any` member `absorbs` (or absorbs `baseOf(member)`). An `any` member is never absorbed
  (`absorbingMember` returns undefined for `any`). `keys` members (struct keys not known yet) never
  merge into `String` (read).
- Laws (read): commutative and idempotent on keys (sorted in the key, input order kept in
  `members`); identity `Never`; annihilator error; associativity holds when `absorbs` is monotone
  (not proven). Normal form is a function of the program's `absorbs`, which a cycle answers `false`
  (`TypeRules`, reuse doc), so a union built inside a cycle may normalize differently (inferred).
  Substitution renormalizes (`substitute` → `mapChildren` → `unionOf`), so `T | any(S)` collapses
  when `T` meets `S`; normalization commutes with substitution by construction.
- `unionOfNormalized(members)`: no rules, no fold; used for leftovers.
- `withoutMembers(type, removed)`: difference by key, folded. `optionalInner` (a union holding
  `None` minus `None`), `presentType` (`None` → `Never`; optional → inner unfolded; an `any` member
  that took `None` → the type itself; else undefined). The scout's "`any(X)?` minus `None` gives
  the same type" is not a break: when an `any` member absorbs `None` the union is no longer a union
  holding `None`, and `presentType` handles that case explicitly.
- `hasMember` (by key), `literalsBase`, `literalOrBase` (§4.3), `writtenLiteral`, `hasOneValue`.

### 5.2 Joins: five
1. **`commonType(types, joining)`** (`common-type.ts`): drop `Never`; `presentJoin` = `firstHolder`
   of the types, else of their `joinWidened` forms; else `optionalJoin` (join what is present,
   `optionalOver`). Callers: `rules/agreement.ts` (`joinedAgreement`),
   `constructs/expressions/collections/joining-literals.ts`, `inference/fillings.ts`
   (`joinedLower`). Laws: upper bound by `holds` when defined; idempotent; **not commutative**
   (B3); partial (L5); n-ary only.
2. **`rebuiltAgreement`** (`rules/agreement.ts`): the first producer's type with literal types
   inside widened (`insideWidened`) that every producer agrees with or builds. Another first-wins
   join, consumer-side. `wholeWidened`/`deeplyWidened` are a third widening path there.
3. **`joinedLower` for a member parameter** (`inference/fillings.ts`): all lower bounds `sameType`
   the first, else none.
4. **`QualifierOrder.join`** (`type/mark-orders.ts`): marks partial, sendability total.
5. **`unionOf`** as the join of a key's several fields (`fieldTypeOf` "the union of their types for
   several keys", `traits/struct-keys.ts`) and of a type `match`'s distributed cases (§4.6): the
   only true set union, used where the spec says a union results.

`orWidened(candidate, types, joining, widen)` (agreement with an expected type) is a check, not a
join. `Joining.fitOf` is read by `rules/agreement.ts` (`agreesOrConverts`, lines using
`checker.fitOf`), so it is not dead (the scout was wrong).

### 5.3 Widening: no single "widening of T"
`widened` (literal → base at the top; sendable/inert functions → plain at any depth through
`plainFunctionsWidened`); `joinWidened` (`literalsBase` of a literal union or of `keys`,
`memberBase` of a member parameter, else `widened`, inside an optional by `withinOptional`);
`baseOf` (literal or `keys` → primitive); `literalOrBase` (expected-sensitive);
`Inference.literalType`; agreement's `insideWidened`/`deeplyWidened`. `widened("a" | "b")` is the
union unchanged, while `joinWidened` gives `String` (read): two widenings of one type, by caller.

### 5.4 `==` (`unions/equality.ts`)
`comparable` (`sameType`, two literal-like of one base, error/Never), `comparableAsMembers` (every
member against every member), then `fitEqualSides` fits either side into the other and records it.
`decidedEquality` is the literal-set decision (section 0). `isKnown` here is shallow (not opaque,
not error, not `Never`). `parts/type-parts.ts isKnown` is deep (no parameter or computed type at any
depth): the name clash is confirmed and already listed as known debt in the reuse doc.

## 6. Variance (`variance/`)

- `lattice.ts`: `Usage = unused | covariant | contravariant | invariant`. `joined` is the diamond
  join (identity `unused`, top `invariant`), `flipped` an involution fixing `unused` and
  `invariant`, and `composed(outer, inner)` composes through a declaration's own variance. Laws hold
  by reading (finite tables).
- `varianceOf(declaration)` (`variance.ts`): fixpoint per strongly connected group from `unused`
  (a member parameter starts `invariant`); a still-`unused` parameter is settled `covariant`, those
  occurring nowhere first, then the fixpoint resumes. Externs are written (`gives`/`takes`/none =
  invariant); handles are invariant. `usage-walk.ts`: a function parameter flips; a future result
  varies as its value; mark and send invariant; `any` composes with the trait's variance; any
  computed type makes its children invariant. All per §8.1 (phantom = covariant is spec text:
  "one occurring nowhere is covariant").
- Application: only `argumentsFitAs` (1.3) for nominal and constraint arguments, and
  `relatedThroughProposed` (inference). Tuples, shapes and function slots have hard-coded variance
  in `fitsByParts`/`functionFitsByParts`, in `UsageWalk.walk`, in `equalParts` and in `partPairs`:
  four case analyses over the same forms. The fit side relates nominals by declared variance, the
  lowering side by fields (1.4). They agree only while `same` is identity (B1 shows the gap).

## 7. Inference (`inference/`)

### 7.1 Structure and when settling happens
`Inference` (`infer.ts`, parameter names) → `CallSystem` (`system.ts`, per-site variable twins
from `variables.ts`) → `BoundStore` (`bounds.ts`: `equal`/`lower`/`upper` per variable, `#below`/
`#above` links, `#admitting`, undo log) → `VariableBinding` (`binding.ts`: `lower`, `upper`,
`equal`, `join`; `fillingOf` for packs and member parameters) → `settle.ts` → `complete.ts`. A
bound is `{type, advice, by}`, and a lower bound adds `fresh`, `isShape`, `isApart`. The match
kind (`argument | expected | receiver | …`, `matching.ts`) decides the role: `receiver` binds
exactly, `expected` is advice.

When: a call joins its constraint scope (`wiring/body/constraint-scope.ts`). The scope settles
once at its end: placeholders judged, then `CallSystem.solve` settles every variable together
(`settleAll`, order by `nextToSettle`), records written solved. Earlier, tentative answers come from
`tentativeOf`/`tentativeIn`, `fixingToward` (Kotlin-style fixing of stuck variables), `fix`/`fixAs`
(postponed lambdas, computed results), and `fixDefaults`. A candidate's system is a copy
(`joining`), and the chosen one is `adopt`ed.

Marks and sendability: a variable whose `qualifierOf` is set uses its `QualifierOrder` instead of
fit, in `binding.join`, `settle.viewFor`, `system-reading.tentativeOf`, `BoundStore.#agree`
(`orderOf`), `settleOne` (`settlesLeast` → `leastAllowed`) and `relate.orderedAsIs`
(`mayBeBottom`): six switch sites (the scout counted four).

### 7.2 Relations
- `relatedAsIs(expected, found, relating)` (inference's `exact`): error found → note and true;
  error expected → true; `givesNothing(expected)` (alias kind `associated`) → only bounds a found
  variable; a variable on either side → `bindLower`/`bindUpper`/`bindBetween`; no variables →
  `isAssignable`; union found holding variables → `fromUnionHolding` or each member; union expected
  → `intoUnionHolding` / `intoOneMember`; else `relatedByParts` (computed with variable → true;
  `any` expected → `sameType` only; `any` found → `equal`; else `fitsByParts` with
  `partsRelation`, whose `fits` notes `Never` given for a variable).
- `orderedAsIs`: the bottom given where a variable that can't be bottom stands → true (bounds
  nothing); such a variable where the bottom is expected → false; else bind, else `order.below`.
- `convertsIntoAny` / `relatedThroughProposed`: through `proposedInstantiations`, each tried in
  `trial`; one → relate it, several → true (deferred), none → false.
- `equalTypes` (inference's `same`): symmetric swap when only `given` has variables; recursive by
  `UnfoldingPairs`; variable → `bind` (Never → note, true); computed → true if it mentions a
  variable, else `sameType`; union → `equalUnion`; else `equalParts` (nominal by entity, shape by
  names, tuple, function with `results: equalTypes || other is Never`, `any` as constraint sets,
  default `sameType || declared error`). L4.
- **Union decomposition written three times** with one shape ("members without variables take
  theirs by `sameType`; the one member with variables takes the leftover as `unionOfNormalized`;
  several take leftovers in written order"): `relate.intoUnionHolding`, `relate.fromUnionHolding`
  (mirror), `equal.equalUnion`. The fit side's `ownMember` (generic members after non-generic)
  states the same policy a fourth way (read).

### 7.3 Probes and state (confirmed where marked)
- `BoundStore` mutations (`#set`, `#link`) are on the undo log. `addLower`/`addUpper`/`addEqual`/
  `relate` mutate, then recurse into related variables, and may return false after mutating, so
  they are clean only under a caller's `#atomic`/`#trial`. Every path in `system.ts` wraps them
  (read).
- **Not on the undo log**: `MatchNotes` (`metNever`, `metError`, `conflict`,
  `severalMembersGiven`), `#lastConflict`, `#admitting` (`admit`), `adopt`, `#atTop` (`yields`
  adds before its atomic match), `#given`. Of these, only the notes are written inside probes
  (`partsRelation.fits` → `noteNever`; `relatedAsIs`/`#equal` → `meetError`; `#filling` →
  `severalMembersGiven`; `#added` → `disagreed`). **Confirmed effects: B2a, B2b.** `metError` from a
  probe can only silence an inference failure after an error already reported (inferred, internal).
  A stale `#lastConflict` is noted only when the whole match fails, which fails anyway (inferred,
  low impact). This is the one place in scope breaking "probes do not mutate" (AGENTS.md).
- Fitting with its own rules, union normalization, `commonType`, identity and variance: no probe
  state (read).

### 7.4 Settling (`settle.ts`), as implemented
Per variable, `decide(bounds) ?? decide(requirementsOf(bounds)) ?? settledBelow ?? defaultOf ??
fallbackOf`, where `decide` = (1) a non-advice equality, unchecked; (2) `expectedChoice` unless at
the result's top or a mark: the first consumer upper bound `agreesWith` all bounds and `admits`;
(3) `lowerJoin` = `binding.join` (`commonType`, member `sameType`, or order join) taken by every
upper; (4) `upperChoice` = first upper `agreesWith` all, or for marks `leastAllowed` (bottom if
allowed, else equality, else an upper); (5) default; (6) error/`Never` noted. This matches §8.1's
list. Meet-like picks (`expectedChoice`, `upperChoice`, `tentativeOf`, `leastAllowed`) take the
*first* qualifying upper bound, so mutually fitting uppers resolve by arrival order (inferred, same
cause as B3). `joinedLower` decides literal-ness against `unionOf(upper bounds)`, a join of uppers
where the variable is below their meet. That over-approximates "a literal type of that base bounds
it above" (read; effect not observed).

## 8. Traits as a relation

- `meetsAny`/`absorbs`/`mayHold` (section 3, rows 7–9), over `meetsEach` (a union found: every
  member). `metInstantiation` is kept per (type, constraint), with `several` = no fit.
- `constraintsImply(given, needed)`: `sameConstraint`, or Sendable/Inert by `sendabilityOrder` over
  `impliedSendability`, or `DataKind` mark sets by `marksAllowedBy` (intersection of mark sets).
  No supertraits (banner). Opaque `T`: `knownConstraints` reads its declared constraints. "Doesn't
  meet" and "not known" are one answer.
- `associatedMemberUnion` (`traits/member-bounds.ts`): intersection by key (L7).
- `commonRules` (`traits/known-constraints.ts`): for a key naming several fields, the shared exact
  type if all are `sameType`, else traits every field meets: a meet in the rules lattice, by
  identity only.
- `isKeyWithin`, `keysOf(of, without)`: key subset and key difference.

## 9. `parts/`

- `substitute(type, substitution, rules)`: rebuilds through `mapChildren` (unions renormalized,
  computed types reduced via `reducedComputed` → `TypeRules.associatedType|fieldType|keysOf|
  mappedType|matchType`); an `any` binds its traits' `Self`; an unchanged type is the very object.
  `substitutionFor` fills a missing argument with `errorType`. Reduction logic lives behind
  `TypeRules` (implemented in `wiring/program/program-type-rules.ts`, `traits/struct-keys.ts`,
  `traits/known-constraints.ts`, `resolution/type-matches/`); `parts/` only dispatches.
- Laws: normalization commutes with substitution by construction. Stability of *fit* under
  substitution is not stated anywhere; the `IntoUnion` comment ("an instantiation may absorb the
  member … or collapse the union") shows lowering re-derives instead (inferred: no counter-example
  sought).
- Opaqueness predicates: `isOpaque`, `isComputed` (`type/computed-types.ts`), deep `isKnown`,
  `computedTypesIn`, `holdsRecursion`, `givesNothing`, `mentionsVariable` (inference), shallow
  `isKnown` (equality): seven predicates for "may still change".

## 10. Where the scout (`relations.md`) was wrong or incomplete

| scout claim | verdict |
|---|---|
| "commonType not commutative" | **Confirmed**, and reachable from user code (B3). The scout didn't say it violates §4.2 "in any order". |
| "fit not transitive (Int fits (Int,))" | **Confirmed**, plus a literal chain. Intended by spec ("once"), not a bug. |
| "not antisymmetric" | Confirmed; intended. |
| "error is top and bottom" | Confirmed (and union annihilator); internal only, an intended recovery device. |
| "16 subtype relations" (text says 15; table has 16 rows) | Miscounted and mixed: rows 1, 14, 15 are equalities, 16 (`UnfoldingPairs`) is a guard, 7 (`functionFits`) a combinator. It missed `isAssignableInvariantly` as its own relation (the one that is broken), `mayHold`, and lowering's `partPairs`+`fitOf`. Section 3 has the corrected list. |
| "`MatchNotes`/`#lastConflict` survive failed probes" | **Confirmed**, with two user-visible effects (B2a, B2b). |
| "`fitOf` with default rules: clean" | Confirmed. |
| "`isAssignableInvariantly` … marks/sends `sameType`" | Correct but missed the point: it keeps `Never`/`Future<Never>`/`Never`-result widenings, which makes invariance unsound (B1). |
| "`equalTypes` breaks equivalence via Never results" | Confirmed (L4). It is the inference half of B1. |
| "`Joining.fitOf` dead field" | **Wrong**: read by `rules/agreement.ts` (`agreesOrConverts` and others). |
| "`holds.ts` banner's dead claims (settling, clashes)" | **Wrong**: settling reads it via `joinedLower` → `commonType`; clashes via `choose` → `isMoreSpecific`. |
| "Two answers to meets any(C)" | Incomplete: three (`meetsAny`, `absorbs`, `mayHold`). |
| "four joins" | Five (adds `rebuiltAgreement`, and `unionOf` as the key/match join); `settledBelow`/`lowerJoin`/`tentativeOf` are callers of `binding.join`, not joins of their own. |
| "union decomposition four times" | Three near-copies in inference plus `ownMember`'s policy: fair. |
| "`any(X)?` minus `None` gives the same type" | Not a break (5.1). |
| "`commonType([Array<"a">, Array<"b">])` undefined though `Array<String>` bounds them" | True but **intended** (§4.3 "values holding different ones agree only when each is a literal …"); confirmed 5005. The real defect nearby is the stale `widening.ts` banner. |
| "normal form not canonical for `any(A) \| any(A & B)`" | True, but consistent with the "holds whole" rule (`any`→`any` rebuilds entry by entry). It missed the cases that do contradict the general wording (A1), and the order-dependent member choice. |
| "rule 1 does not check agreement" | Confirmed by reading (no `agreesWith`, no `admits`). Whether a post-settling recheck covers it: not traced (L8). |
| "`isKnown`, `Admits`, `Matching` defined twice" | Confirmed. |
| "`{exact, same}` literal 3×" | Confirmed. |
| "four places switch on `qualifierOf`" | Six (7.1). |

Missed entirely: B1 (unsound invariance and lowering crash), the fit/lowering split (`fitsByParts`
by variance vs `partPairs` by fields), B2b, A1's order-dependent member choice, L7, the stale
`widening.ts` banner, `rebuiltAgreement` as a join, `mayHold`, `==`'s missing overlap rule for literal
unions (`"a"|"b" == "b"|"c"` is error 5016; spec-consistent: §10.2 "either fits … or two
literals").

## Appendix A: reproductions (scratchpad, not kept in the repo)

CLI, run from a scratch directory with `node <repo>/dist/cli/main.js check|run file.ista`:

```ista
# B1, unsound at run time: prints 5 for a String main
import * as runtime from 'runtime'
ista fn widen(s: Slot<Never>) -> Slot<Int>: s
ista async fn work() -> String:
    const s = Slot.create<Never>()
    const i = widen(s)
    await i.put(5)
    const v = await s.take()
    const str: String = v
    str
live async fn main() -> String: await runtime.run(runtime.id()) work()
```

```ista
# B1, checks clean, `run` crashes lowering (Unreachable: A conversion is between types that fit.)
struct Cell<T> { get: fn() -> T, set: fn(T) -> Unit }
fn widen(c: Cell<Never>) -> Cell<Int>: c
live async fn main() -> String:
    let out = "unset"
    fn setter(x: Never):
        out = x
    const c = Cell<Never>{get: fn(): panic("no"), set: setter}
    const w = widen(c)
    w.set(5)
    out + "!"
```

```ista
# B2a: withNever gives Array<Never>; withString gives 5100
struct Pair<A, B> { a: A, b: B }
fn f<T>(x: Pair<T, Int> | Pair<String, String>) -> Array<T>: []
fn withNever(p: Pair<Never, String>) -> Unit:
    const r = f(p)
    const s: String = r
fn withString(p: Pair<String, String>) -> Unit:
    const r = f(p)
    const s: String = r

# B2b: `several` reports 5130, `one` checks
type Status = "a" | "b" | "c"
fn g<S in Status>(x: Pair<S, Int> | Pair<String, String>, y: S) -> Unit: ()
fn several(p: Pair<"a" | "b", String>) -> Unit: g(p, "c")
fn one(p: Pair<String, String>) -> Unit: g(p, "c")

# B3: a is Int, b is (Int,)
fn pick(c: Bool, x: Int, y: (Int,)) -> Unit:
    const a = if c: x else: y
    const b = if c: y else: x
```

Vitest (scratch config with the repo's `istaTextPlugin`, `fittingApart` and `noProgramRules`
kits), 14 passing assertions: fit non-transitivity (both chains), non-antisymmetry, `commonType`
order, `commonType([Never])` vs `unionOf([])`, error intransitivity of `isAssignable`,
`isAssignableInvariantly` asymmetry (`Never`, `fn()->Never`), `equalTypes` asymmetry, `equalTypes`
error branches, mark/sendability joins, mutual `holds`, unmerged `sendable fn | fn` and
`fn()->Never | fn()->Int`, order-dependent member choice for one `sameType` union, and `fn(&Never)`
fitting `fn(&Int)`.
