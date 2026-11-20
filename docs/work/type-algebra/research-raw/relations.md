---
description: raw research — every operation relating or combining types (fit, identity, joins, widening, variance, inference, trait satisfaction), with the laws each keeps or breaks; read when designing or reviewing the type-algebra proposal
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, research]
---

# Relating and combining types: inventory

Scope: `src/compiler/checker/types/{fitting,identity,unions,variance,inference,traits,parts}` plus the
seams they call (`type/type-rules.ts`, `type/mark-orders.ts`, `type/function-types.ts`,
`resolution/conformance/trait-objects.ts`). Everything below is from reading code; no test run.
Paths are relative to `src/compiler/checker/types/` unless stated. "Law" claims marked *(read)* are
derived by reading, with the counter-example spelled out.

## 0. Answers up front

- **Meet / intersection of types: not found.** No `meetOf`, `intersect`, `&` type form. Four
  partial stand-ins exist (section 7): an upper-bound pick in settling, mark-set intersection,
  member-union intersection, and a one-sided "common rules" intersection.
- **Difference / complement: one private `withoutMembers` (`unions/unions.ts`)**, exposed only through
  `optionalInner`/`presentType`; plus `keysOf(of, without)` / `withoutKeys` (`traits/struct-keys.ts`)
  for key unions only. Patterns' `remainingType` is a consumer, out of scope. No general complement.
- **Disjointness test: not found** in scope (grep `disjoint|intersect|overlap|complement|inhabit`
  in `checker/`: only unrelated place-overlap in `resolution/calls/places.ts`). The nearest is
  `decidedEquality` (`unions/equality.ts`), which decides "never equal" for literal sets only.
- **Emptiness test: not found.** `Never` is detected by `isPrimitive(t,'Never')` at each site (about
  every function in this report). There is no "is this type uninhabited" query; a union that
  normalizes to nothing becomes `neverType` (`unionOfNormalized`).
- **Subtype relation: several, not one.** Section 2 lists 15. The banner of `fitting/holds.ts` says
  "the one order of types", but `holds` is `fitOf(...) !== undefined`, a coercion relation (not
  transitive, not antisymmetric), and its only callers are `unions/common-type.ts` and
  `resolution/choosing/choice.ts:255`. Inference, `==`, key checks, member-parameter arguments and
  trait implication each have their own.
- **Inference's own join and subtype:** inference reuses fitting's algorithm (`matchConversion`)
  with its own `exact`/`same`/`ordered`/`attempt`/`trial` leaf rules (`inference/system.ts:140-150`),
  so its "subtype" is fit parameterized. But it has its own union decomposition (relate.ts, equal.ts),
  its own equality (`equal.ts`), a second upper-bound-picker (`tentativeOf`), and three join paths
  (section 4.3).
- **"Not decidable yet" answer:** none in fit/identity/union code (they answer false/undefined for
  opaque input, see 1.x). Inference encodes "later" as `true` plus a deferred check (section 5.4).

## 1. Fitting and assignability (`fitting/`)

### 1.1 `fitOf(found, expected, fitting): Fit | undefined` (`fitting/fit/index.ts`)
Meaning: can a value of `found` be used where `expected` is wanted, possibly through one implicit
conversion, returning the conversion (`Fit = {conversion, into?}`). It is
`matchConversion(found, expected, {exact: isAssignable, same: isAssignableInvariantly})`.
Conversion kinds (`Conversion`): `none | any | shape | async | tupled | untupled | base | parts`.
Order of tries (`ownConversion`):
1. `error` found, `Never` found, or `exact(expected, found)` gives `exactFit`.
2. expected not a union: `convertedInto` (async, tupled/untupled, `any` via `meetsAny`, shape,
   literal-to-base, `parts`), else union-found `membersConverted`.
3. found union into expected union: every member `intoMember` (own / base / absorbing `any`), else
   `intoAnyMember`, else `membersConverted`.
4. found non-union into union: `intoOneMember` (own member, generic members after non-generic, else
   the single converting member; several = no fit).
5. `memberParameterFit`: a member parameter `T in U` fits as `U` does.
Returns for unknown inputs:
- **type parameter / opaque / computed**: only `sameType` (key equality) and `memberParameterFit`
  (bounded union), `meetsAny` for `any`. `T.Data` fits only `T.Data`. No deferral: the answer is
  `undefined`. A plain `T` is not below its trait bound as a type, only convertible into `any(Trait)`.
- **error**: top and bottom at once (`assignableWith`: `source.kind==='error' || target.kind==='error'`).
  **Punning:** `error` is both the top and the bottom element, also a union absorber
  (`normalizedMembers`: "the first error member alone").
- **Never**: bottom (fits all). As expected it fits only `Never`/error.
Probe state: `fitOf` itself is pure (the default `attempt`/`trial` are `probe()`); memoized
`meetsAny`/`metInstantiation` are program-level caches. With inference's rules the probes mutate a
store (section 5.3).
Laws *(read)*:
- Reflexive: yes (`sameType`).
- **Not transitive:** `Int` fits `(Int,)` (tupled), `(Int,)` fits `((Int,),)` (tupled), `Int` does not fit
  `((Int,),)` (`singleConversion` converts once; `convertedInto` -> `fitsByParts(Int, tuple)` false).
  `fn()->Int` fits `fn()->Future<Int>` (async) and this then fits again only through parts rules.
- **Not antisymmetric:** `Int` fits `(Int,)` and `(Int,)` fits `Int` (untupled) with `sameType` false. So the
  mutual-fit equivalence is strictly bigger than identity.
- `A <= A | B`: holds as a fit (`ownMember`), but not as an injection when normalization collapses
  `A | B`: `Foo | any(X)` normalizes to `any(X)` (`absorbingMember`), so `Foo <= Foo | any(X)` is an `any`
  conversion (a value-changing coercion), not the identity embedding.
- Union fit is not complete for the value-set meaning: `membersConverting` requires exactly one
  converting member; two = `intoSeveral` = misfit (reported as `severalConversions`). A value set
  that fits two members is rejected, so `fit` is not "subset of value sets".

### 1.2 `holds(holder, type, fitting)` (`fitting/holds.ts`)
`fitOf(type, holder) !== undefined`. Banner claims it is read by joining, settling's lower bounds,
choosing and clashes. Actual callers: `unions/common-type.ts:126` and `resolution/choosing/choice.ts:255`
(there both ways, to define "strictly narrower"; so `Int` vs `(Int,)` is "equal", never narrower).
`constructs/declarations/functions/clashes.ts` references it in its banner only (not re-verified).
Settling reaches it through `commonType`, not directly.

### 1.3 `isAssignable` / `isAssignableInvariantly` (`identity/identity.ts`)
"Fits as it is": `error` either side, `Never` source, `sameType`, `neverFutureFits` (future of `Never` into
any future of same mode), or function header via `functionFits` with `parts: sameType` (params
invariant here), `results: resultAssignable`, marks by `kindAdmits`, sends by `sendFits`. The invariant
variant makes marks/sends `sameType`. Located in `identity/` but is a subtype relation, not identity.
Laws: reflexive; not symmetric (as intended); transitive except through error (error is related to
everything, so `Int <= error <= String`: **error breaks transitivity** *(read)*).

### 1.4 `fitsByParts` (`fitting/fit/parts.ts`)
Same-declaration nominal types by `varianceOf` (`argumentsFitAs`), tuples elementwise, shapes
fieldwise, functions via `functionFitsByParts`. Covariant args use the *coercive* `fits`
(`Array<Int>` into `Array<Int?>`; `Array<"a">` into `Array<String>` through `base`), contravariant swap,
invariant `same`. **No nominal subtyping** (`declaration === expected.entity.declaration`). Recursion
guarded by `UnfoldingPairs` (coinductive: a pair met again = holds). `PartsRelation` has 6 slots
(`same`, `ordered`, `fits`, `attempt`, `relating`, + 3 picks), so one body serves fit and inference.
Variance of args reuse the whole `fit` (conversions inside), so "subtyping" here = coercion at depth.

### 1.5 `partPairs` (`fitting/part-pairs.ts`)
Second statement of the same part structure, for lowering and lifetimes: union members each into the
whole, shapes, functions flipped, tuples, `array`/`map` args, struct/variant fields. **Duplicates the
case analysis of `fitsByParts` and `convertedInto`** (union, tuple, shape, function, nominal)
and drifts structurally: it pairs by `unfolded` only, ignores variance, and for functions calls
`rules.fitOf` and `unreachable()`s if the fit was not a value/future one. Two ways to answer "which
parts convert into which".

### 1.6 `constraintFits(found, expected)` (fit/index.ts) and `sameConstraint`
Constraints (trait + args) related by the trait's variance through `argumentsFitAs`, or identical.
Third place building the three-entry `{exact, same}` rules literal (also in `fitOf`, `intoSeveral`):
**the literal `{...fitting, exact: ..., same: ...}` is written three times** in `fit/index.ts`.

### 1.7 `isOneMember(union, type)` (`fitting/member-arguments.ts`)
Member-parameter argument rule: `hasMember` (key equality) or the argument's own member union all
members. Separate subset relation on unions (key-set containment), not `fit`. Used by inference
`fillingOf` and `standsForMember`.

### 1.8 `memberUnionOf(type)` (member parameter, `T in U`)
**Punning:** it is both a bound ("T <= U" in `memberParameterFit`), a case-split ("each instantiation
is one member"; `comparableAsMembers`, `literalOrBase`), and a value-set (`keyMembers`, `isKeyWithin`).
Returns `Type | undefined`; undefined = "not a member parameter", no "unknown".

### 1.9 `expected.ts` (`builtFrom`, `expectedTuple`, `collectionTarget`, `sameNominal`, ...)
Taking an expected type apart (optional unwrapping + unfold). Not a relation; but `builtFrom` hard-codes
`optionalInner` (None-special-casing, see 3.x). `takingUnfolded` re-implements "member of union at any
depth" a third time (cf. `memberBuilt`, `kindMembers` in patterns, out of scope).
`Admits` is defined here and again in `inference/complete.ts` with a different signature (**name clash**).

### 1.10 `met-instantiation.ts`
Type only (`MetInstantiation = met | none | several`): the one explicit three-valued answer, but it
answers "which trait instantiation", not "is it decidable".

## 2. Subtype-like relations, inventory

| # | relation | home | answers | where it disagrees |
|---|---|---|---|---|
| 1 | `sameType` key equality | `identity/identity.ts` | identity (alias-free, union sorted, shape order-free, equi-recursive) | `error` differs from all |
| 2 | `isAssignable` | `identity/identity.ts` | exact fit | error top+bottom; function params invariant here but contravariant-fit in #3 |
| 3 | `fitOf`/`holds` | `fitting/` | coercive fit | non transitive, not antisymmetric |
| 4 | `constraintFits` | `fitting/fit/index.ts` | trait-arg variance | via #3 inside |
| 5 | `relatedAsIs` / `equalTypes` | `inference/relate.ts`, `equal.ts` | fit/equality with variables | `Never` result "equal" to any result, error equals any |
| 6 | `QualifierOrder.below` | `type/mark-orders.ts` | marks and send, a 2nd subtype lattice | variables are "apart", no top for marks |
| 7 | `functionFits` | `type/function-types.ts` | header relation parameterized | 4 different callers pass 4 different relations |
| 8 | `comparable`/`fitEqualSides` | `unions/equality.ts` | `==` operands | `sameType` or same-base literals or fit either way; `isKnown` here conflicts in name with `parts/type-parts.ts isKnown` |
| 9 | `isKeyWithin` | `traits/struct-keys.ts` | key subset | ad hoc subset over key unions (incl. `keys` with `without`) |
| 10 | `isOneMember` | `fitting/member-arguments.ts` | member argument | key-set subset again |
| 11 | `constraintsImply` / `rulesImply` | `traits/constraint-implication.ts`, `known-constraints.ts` | trait-set implication | hard-coded Sendable/Inert/DataKind |
| 12 | `meetsAny` vs `absorbs` | `resolution/conformance/trait-objects.ts` | "T meets `any(C)`" | fit sees variance (`metInstantiation`), union normalization does not ("meeting exactly") |
| 13 | `takesShape` | `inference/system-reading.ts:183` | struct literal shape into struct | uses #3 with defaults carve-out |
| 14 | `sameMark` | `type/mark-orders.ts` | mark equality | third equality besides #1 and `QualifierOrder.below(...,same)`; 4 callers |
| 15 | `sameTypeSpelled` / `spelledKey` | `parts/type-parts.ts`, `identity/type-keys.ts` | alike in every written part | by design a finer equality than #1 |
| 16 | `UnfoldingPairs.relate` | `identity/unfolding-pairs.ts` | coinductive guard | used by fit, inference equality, type-match patterns |

"Equivalence" (mutual `holds`) vs "identity" (`sameType`): different sets (`Int` vs `(Int,)`; error vs
anything). No function states which of them a caller wants.

## 3. Identity (`identity/`)

- `sameType`: `first === second || typeKey equal`. Key = canonical text; union members sorted,
  shape fields in name order, `any` constraints sorted, alias ignored, computed types keyed by parts
  ("opaque, equal only to itself", `type-keys.ts` banner), recursive types by minimized term graph
  (`recursive-terms.ts`, partition refinement; equi-recursive). Memoized per type object (WeakMap).
  Is an equivalence relation (key function). **Opaque answer:** a computed type equals only itself;
  no attempt to reduce further (reduction happens at construction by `TypeRules`).
- `folded` (`identity/folding.ts`): union equal to a recursive node reads as that alias. Called by
  `unionOf` and `withoutMembers`: **a normalization step outside the constructor of
  `unionOfNormalized`** (`unionOfNormalized` itself does not fold; its callers must), contrary to the
  "normalize at construction" rule. Callers of `unionOfNormalized` in inference
  (`relate.ts`, `equal.ts`) build unions of leftover members *without* `folded`/absorption.
- Normal form is **not canonical for unions with `any` members**: `any` never absorbs another `any`
  (`absorbingMember` returns undefined for `member.kind==='any'`), so `any(A) | any(A & B)` has two
  members although `any(A & B)` converts into `any(A)`. And absorption uses exact `meets`
  (`absorbs`), so a member that meets only through variance stays. Two spellings of the same value
  set therefore have different keys.
- `typeKeys.typeKey(any)` does not mention member absorption, and `unionOf` takes `TypeRules`
  (`absorbs`): a key depends on program rules at construction, not on the type alone.
- `identity/recursive-*.ts` (1.2K lines with tests): graph minimization is a bisimulation
  equality engine, entirely separate from `UnfoldingPairs` (which is a coinductive guard for fit).
  Two recursion-aware equalities: minimized-graph key (identity) and unfolding pairs (fit, inference
  `equal`, type-match patterns).

## 4. Unions, joins, widening (`unions/`)

### 4.1 `unionOf(members, rules)` (`unions/unions.ts` + `union-members.ts`)
The only union constructor (`normalizedMembers`): flatten (including recursive union bodies), error
absorbs everything, dedupe by key, drop `Never`, merge literal into base (`1 | Int` = `Int`, `true | false`
= `Bool`), `any` members absorb members they take whole, then `folded`.
Laws *(read)*: commutative and idempotent as a set (keys sorted; but member *order of the result*
follows input order, and spelled keys differ: `spelledKey` keeps written order). Associative modulo
absorption: `absorbs` is a pairwise program query, and absorption among 3 members is evaluated on the
merged set once, so `(A|B)|C` and `A|(B|C)` agree only when absorption is transitive (traits meet is
checked per member; I found no counter-example, not proven). `Never` is the identity
(`unionOf([])` = `neverType`). **Absorption law `A | (A & B) = A`: no `&` exists.** Join and a
(missing) meet cannot absorb. Error is the annihilator (`A | error = error`), which is a third
role of error.
Unknown input: a type parameter is just a member; `T | any(Stringable)` is not absorbed until
substituted (`substitute` rebuilds through `unionOf`). So normal form is not stable under
substitution: `T | any(S)` (two members) becomes `any(S)` for `T=String`, but `T` alone in a position
may become any type; **normalization is refinement-monotone only if `absorbs` is**.

### 4.2 Optional helpers (`optionalOf`, `optionalInner`, `presentType`, `hasMember`, `withoutMembers`)
`T?` = `T | None` is a convention, with `None` special-casing at about 8 sites (`optionalInner`,
`presentType`, `presentPart`, `optionalOver`, `withinOptional`, `builtFrom`, `inside-optional.ts`,
`Constraint` lookups). **Punning:** `None` is both an ordinary nominal-like primitive and the marker
that makes a union "optional"; `presentType` has three outcomes (`Never` for `None`, inner, `type` itself when an
`any` member took `None`, undefined) where undefined means "never holds none" and `type` itself means "holds
none via any".
`withoutMembers(type, removed)` is the only difference operation: key-set difference on members.
Not exported; wrong for non-normal inputs: `Int?` minus `Int` gives `None` correct, but `any(X)?` minus
`None` gives the same type (`left.length === membersOf(type).length`) and `presentType` special-cases
that. Absorbed members cannot be subtracted (difference is not closed under absorption).

### 4.3 Joins: four independent implementations
1. `commonType(types, joining)` (`unions/common-type.ts`): the join used by agreement
   (`rules/agreement.ts`), collection literals (`joining-literals.ts:250`), and inference
   (`inference/fillings.ts:80`). Algorithm: drop `Never`; `presentJoin` = first member that `holds`
   all, else first widened one that holds all widened; else `optionalJoin` = join of the
   non-None parts made optional. Returns `undefined` when none ("only two joins exist, as in
   Kotlin, Swift and C#: a literal into its base, a type with None into its optional").
2. `joinedLower` member branch (`inference/fillings.ts:77`): for a member parameter, all lower bounds
   `sameType` the first. Different rule for the same job.
3. `QualifierOrder.join` (`type/mark-orders.ts`): least upper bound by an explicit order; `markOrder.join`
   returns `undefined` for two distinct non-bottom marks (no top, a partial join); `sendabilityOrder.join`
   returns `plain` (top). Marks and sendability are a different lattice from types and do not
   interoperate with #1 (a mark variable joined with a literal: only through `qualifierOf`).
4. `settledBelow` / `lowerJoin` / `tentativeOf` in settle.ts/system-reading.ts call `view.join`
   (-> `VariableBinding.join` -> #1, #2 or #3 by variable kind).
   `rules/agreement.ts` has its own `agreedType`/`orWidened` wrapper over #1 (consumer, out of scope).
Laws for #1 *(read)*:
- **Not commutative:** `commonType([Int, (Int,)])` = `Int` but `commonType([(Int,), Int])` = `(Int,)`
  (`firstHolder` takes the first candidate that holds all; both hold each other by tupled/untupled).
  Same shape for any pair of mutually-fitting, non-identical types.
- **Partial, not a lattice join:** `1` and `"a"` give `undefined` although `Int | String` exists; `Never`-only
  input gives `undefined` (not `Never`), while `unionOf([])` is `Never`. **Punning:** `undefined` means both
  "no common type" and "empty/bottom-only input".
- **Idempotent** (`firstHolder` returns the one). **Upper bound:** when defined, holds all inputs (by `holds`, a
  coercion, so `A <= join(A,B)` as a fit).
- **Associativity:** the n-ary function has no binary form; folding it pairwise is undefined, and the
  spelling-preserving "first holder" makes results depend on grouping only through order (see
  non-commutativity).
- **Absorption with meet:** n/a (no meet).
- **Incomplete vs fit:** `joinWidened` widens only a top-level literal/literal-union/member-parameter and
  function sendability (`widening.ts` banner: "a literal type inside another one ... no conversion
  reaches"), but `fitsByParts` *does* convert `Array<"a">` into `Array<String>` (covariant `fits` ->
  `base`). So `commonType([Array<"a">, Array<"b">])` is `undefined` while `Array<String>` is a common
  upper bound *(read; assumes such a type can arise, e.g. from annotated values)*. The banner of
  `widening.ts` and the covariant-part rule of `fit/parts.ts` disagree.
- `Joining` type includes `fitOf` (`common-type.ts:26`) but no code in `unions/` reads it (only `fitting`,
  `typeRules`): dead field.

### 4.4 Widening: five operations
`widened` (literal -> base, plus `plainFunctionsWidened`), `plainFunctionsWidened` (any depth
sendable -> plain), `joinWidened` (+ `withinOptional`, `literalsBase`, `memberBase`), `baseOf` (literal
or `keys` -> primitive), `Inference.literalType`/`literalOrBase` (expected-sensitive), and the
`insideWidened` in `rules/agreement.ts` (consumer). No single function states "the widening of T".
Law: widening is not idempotent-by-construction: `widened` at the top handles a literal; for `"a" | "b"`
`widened` returns it unchanged (`widened` banner: unions of literals not widened here) while `joinWidened`
gives `String`. Two widenings of one type differ by caller.

## 5. Inference (`inference/`)

### 5.1 Structure
`Inference` (infer.ts, speaks in parameters) -> `CallSystem` (system.ts, variables) -> `BoundStore`
(bounds.ts, lower/upper/equal + related graph + undo log) -> settling (settle.ts rules 1-6) ->
`complete.ts` (first unsettled = "can't infer"). Variables are per-call-site twins (`variables.ts`).
Bounds carry roles: `advice` (expected type), `by` (construct), plus flags `fresh`, `isShape`,
`isApart` on `LowerBound` (variable-bounds.ts). **Punning/boolean sprawl:** a bound is 4 shapes
(requirement/advice x lower/upper/equal) + 3 booleans; `isShape` is read via `'isShape' in bound`.

### 5.2 Match entry
`CallSystem.match(declared, given, matching)` -> `#constrain` = `#atomic(matchConversion(found, expected,
rules))` with `rules.exact = relatedAsIs`, `same = #equal(equalTypes)`, `ordered = orderedAsIs`,
`meetsAny = convertsIntoAny`, `attempt = #atomic`, `trial = #trial`. So **fit is the one engine**, and
inference differs only at leaves. `matchExactly` uses `equalTypes`.

### 5.3 Probes and state
- `BoundStore.mark()/rollback(mark)`: undo log. `#atomic` rolls back on failure; `#trial` rolls back
  always. `addLower`/`addUpper`/`addEqual` mutate (`#set`) then recurse into related variables
  (`this.#above...every(addLower)`), so they return false *after* mutating; callers must wrap
  (`#atomic`). `relate` likewise.
- **State left behind by a failed probe:** `MatchNotes` (`conflict`, `metNever`, `metError`,
  `severalMembersGiven`) and `#lastConflict` are not on the undo log (`notes.ts` has no rollback).
  `relatedAsIs` calls `relating.meetError` and `bindUpper->#added->disagreed` inside probes, so a probe
  that fails (or a `trial`) can still note `metError` for a variable, changing its later
  `fallbackOf` (error type), and `severalMembers`. Also `adopt` copies notes with no merge
  discipline. So probes are *not* clean for notes.
- `fitOf` with default rules: clean.

### 5.4 Deferred ("not decidable yet") answers: encoded as `true`
- `BoundStore.#deeper` returns `true` unchecked when a bound mentions its own variable or past
  `maximumDepth = 16`; "checked once settling has substituted it". Settling's `agreesWith` checks the
  chosen candidate against bounds with `fits`, so recheck is by settle rules 2-4 only (I did not
  verify a recheck for every deferred bound; a conflicting self-mentioning bound could survive if
  rules 1 or `equal` pick it: rule 1 returns `of.equal.type` with no agreement check).
- `relate.intoOneMember`: `return taking.length > 1` (several members accept: true, "judged once the
  variables settle").
- `relatedThroughProposed`: `others.length > 0` true.
- `relatedByParts`: computed type with a variable: `mentionsVariable(...) || ... || sameType` true.
- `givesNothing(declared)` (`equal.ts`): alias kind `'associated'` -> equal to anything; **punning on `alias`
  (a spelling record) as semantic opacity.**
These are the only places a "later" answer exists, and it is spelled `true`.

### 5.5 Inference's own relations
- `relatedAsIs` (relate.ts): `isAssignable` when no variable; else variable binding,
  `fromUnionHolding`, `intoUnionHolding`, `intoOneMember`, `relatedByParts`.
- `equalTypes` (equal.ts): equality binding variables. **Breaks equivalence:** `results: equalTypes ||
  isPrimitive(other,'Never')`, so `fn()->Never` "equals" `fn()->Int` and `fn()->String` while those differ
  (not transitive, asymmetric); `given.kind==='error'` equal to everything; `declared error` equal in
  default branch. `sameType` has none of these.
- `orderedAsIs`: mark/send order, special handling of the order's bottom and `mayBeBottom`.
- **Duplicate union decomposition (same algorithm four times):** "members without variables take their
  match among the other side's members; the one member with variables takes the leftover as a union;
  several take leftovers in written order": `relate.intoUnionHolding`, `relate.fromUnionHolding`
  (mirror), `equal.equalUnion` (same body, equality instead of constrain), and `fit.ownMember`
  (generic after non-generic). The first and third are near copies (`fixed/open/left`, `[only] =
  open`, `open.length === left.length && every(index)`).
- `fixingToward` (fixing-toward.ts): settles a stuck variable from bounds free of placeholders
  (Kotlin-style); its own selection of "free" bounds.

### 5.6 Settling (settle.ts): how a call's type arguments and marks are settled, and when
Per variable, in order (`settleOne`, banner rules 1-6): (1) equality (non-advice); (2) expected type
choice inside the result only (not at top, `isAtTop`), an upper bound every lower fits and others take;
(3) `lowerJoin` = `view.join(lower, upper)` (commonType / member same / qualifier join) accepted if
every upper takes it; (4) `upperChoice` = first upper every bound agrees with; (5) default; (6)
`fallbackOf` (error or `Never` noted), else uninferrable. Marks (`settlesLeast`): `leastAllowed`
(bottom if `mayBeBottom`, else equality, else an upper bound the rest take). The expected type is
advice: `decide(bounds) ?? decide(requirementsOf(bounds))` retries without advice. Order of
variables: `nextToSettle` (waits on mentioned and below-bounded ones; ties by declaration order;
cycles by order). Timing: after all arguments are matched, at `complete.ts`; and tentatively
(`tentativeOf`, `settledIn`, `fixingToward`) for postponed lambdas and expected-type guidance.
Findings:
- **Meet-like pick, order dependent:** rule 4 / `upperChoice` and `tentativeOf` (`upper.find(bound =>
  upper.every(fits(bound, other)))`) choose an upper bound below all others; no result when uppers are
  incomparable (no intersection). The pick is the *first* qualifying bound, so two mutually-fitting
  uppers (`Int`, `(Int,)`) resolve by arrival order. `tentativeOf` and `upperChoice` are two copies of
  the same selection (the former with no lower bounds and no `admits`).
- **Rule 1 does not check agreement:** `decide` returns `equal.type` with no `agreesWith`; bound
  agreement was checked at `addEqual` time only (when open bounds mention variables the check is
  deferred, see 5.4).
- **`Never` as bottom fallback:** a variable only `Never` met settles to `Never` (`fallbackOf`), while a
  `Never` lower bound is never added (`equal`/`match` notes it and skips). **Punning:** `Never` is both
  a bound-less note and a type.
- Marks and `Send` run on a second order (`QualifierOrder`) switched by `qualifierOf(variable)` in
  four places (`binding.join`, `viewFor`, `tentativeOf`, `BoundStore.#agree` via `orderOf`):
  "if the variable is a mark, use order else fit" is repeated.
- `Matching` is exported by both `fit/index.ts` (private interface, the match rules) and
  `inference/matching.ts` (match kind); `Admits` by `fitting/expected.ts` and `inference/complete.ts`.

## 6. Variance (`variance/`)

- `lattice.ts`: `Usage = unused | covariant | contravariant | invariant`, `joined` (commutative,
  associative, idempotent, identity `unused`, top `invariant`: a proper join on the diamond, *read*),
  `composed(outer, inner)` and `flipped` (involution; `unused` fixed). These laws hold.
- `variance.ts` `varianceOf(declaration, reading)`: derived for struct/enum/alias/trait by a fixpoint
  over strongly connected groups; written for externs; handles are invariant; **`unused` is settled to
  `covariant`** (`solvedVariances`, `settleGroup`) so phantom parameters are covariant: **punning:**
  `Variance` type lacks `bivariant`/`unused`; `usage === 'unused' ? 'covariant'`. A phantom
  `Phantom<T>` makes `Phantom<A>` fit `Phantom<B>` only when `A` fits `B` (not for any), which is stricter than
  the value semantics but chosen so lowering's per-part rebuild agrees ("result is one").
- `usage-walk.ts`: computed types make everything invariant (`default:` branch: `typeChildren(type)` at
  `'invariant'`), including a computed type that is not opaque. Function result of a future varies as its
  value; mark and send invariant.
- How applied: only `argumentsFitAs`/`fitsAs` (`fit/parts.ts`), once, for nominal args and constraint args
  (`constraintFits`, `relatedThroughProposed`). Single application point: good.
- Not found: variance for tuples/shapes/function type slots as data (hard-coded in `fitsByParts`/`UsageWalk`);
  two tables of "how each type form varies in its parts": `UsageWalk.walk` (derivation) and
  `fitsByParts` + `functionFitsByParts` (application), plus `equalParts` (equality) and
  `partPairs` (lowering) — four case analyses over the same forms.

## 7. Meet / difference-like operations found (all partial)

| op | home | what it does | limit |
|---|---|---|---|
| upper pick | `settle.upperChoice`, `system-reading.tentativeOf` | an upper bound below all others | no intersection type, first match |
| mark-set meet | `traits/constraint-implication.ts marksAllowedBy` | intersection of mark unions (`first.filter(inEvery)`) | for `DataKind` marks only |
| member-union meet | `traits/member-bounds.ts associatedMemberUnion` | `shared = members of first in all others`, `unionOf` | key-equality intersection of unions only |
| common rules | `known-constraints.ts commonRules` | traits asked of all fields that all meet | one-sided, per field-key set |
| difference | `unions.ts withoutMembers`, `struct-keys.ts withoutKeys/keysOf` | members/keys minus names | unions/keys only, key-equality |
| sendability join | `sendabilityOrder.join` | lub with `plain` top | not a type join |
Intersection of unions is written twice (`marksAllowedBy`, `associatedMemberUnion`) with the same
`filter(every(has))` shape; `isKeyWithin` and `isOneMember` are two further subset checks on
unions by key.

## 8. Traits as a relation (`traits/` and `resolution/conformance`)

- `constraintsImply(given, needed)`: reflexive (same constraint) + hard-coded Sendable/Inert/DataKind
  implications (`impliedSendability` via `sendabilityOrder.below`). "Traits declare no supertraits, so
  this is all one implies of another" (banner). No supertrait lattice.
- `meetsAny(found, target)` (`trait-objects.ts`): union found converts if each member does; each
  target constraint must be met through `metInstantiation` (variance-aware, `met | none | several`;
  `several` = no fit). `absorbs` is the same walk with `meets` (exact). **Two answers to "does T
  satisfy `any(C)`"**, by design (banner: normal form needs exactness, because variance is derived from
  resolved types); effect: union normal form is not the saturated one (4.x).
- Unknown/opaque: `knownConstraints(checker, type)` (known-constraints.ts) reads a parameter's declared
  constraints; no constraints = does not meet. No "unknown".
- Sendability, object safety, data-kind, disposable are properties (other agents).
- `Meets` for struct constraints: `structShortfall`, `associatedShortfall` (resolution/conformance, out of
  scope here).

## 9. `parts/`

- `substitute(type, substitution, rules)`: replaces parameters, rebuilding through
  `mapChildren(..., rules)` so unions renormalize and computed types reduce via `reducedComputed` ->
  `rules.associatedType | fieldType | keysOf | mappedType | matchType`. `any` binds its `Self`
  (skips trait keys). A parameter missing gets `errorType` in `substitutionFor`. Unknown input: a
  type stays as is if unchanged (same object). **Reduction is a callback table (`TypeRules`), five
  entries + `absorbs` + `isKeyOf`**; each is implemented elsewhere (`program-checker.ts`), memoized
  per key with stand-ins for cycles. So there is no engine: reduction logic lives in `traits/struct-keys.ts`,
  `traits/known-constraints.ts`, `resolution/type-matches` and `parts` only calls it.
- Substitution laws: composition `substitute(substitute(t,s1),s2) = substitute(t,s1;s2)` not stated; because
  of the `any`-binding and mapped-parameter scoping (`outer.delete(type.parameter)`) it holds only if
  substitutions are not capturing (inference passes `closing` maps of settled variables; capture of
  rigid vs variable parameters is avoided by variable twins in `variables.ts`).
- `type-parts.ts`: `parametersIn`, `anyTypesIn`, `computedTypesIn`, `isKnown` (no parameter or computed at
  any depth), `mentionsError`, `errorIn`, `sameTypeSpelled`, `unaliased`, `mapChildren`/`mapParts`.
  **`isKnown` is defined twice with different meaning** (`parts/type-parts.ts` vs `unions/equality.ts`;
  `equality.ts` version is shallow: `!isOpaque && !error && !Never`).
- `type-children.ts`: `typeChildren`/`withTypeChildren` = the one structural traversal (good); `holdsRecursion`.
  `variance/usage-walk.ts`, `equal.ts` (`typeChildren(declared)`), `folding.ts` all use it.
- "Is this type reduced / known / opaque": `isOpaque` (parameter or computed, `type/computed-types.ts`),
  `isKnown` (deep), `isComputed`, `holdsRecursion`, `givesNothing`, `mentionsVariable` (inference):
  six predicates for "may still change".

## 10. Duplicated logic and double standards (summary list)

1. Four joins (4.3) and five widenings (4.4); `commonType` is order-dependent and partial.
2. Union decomposition by "fixed first, open takes leftover" in four places (5.5).
3. Part-structure case analysis in four tables: `fitsByParts`, `equalParts`, `UsageWalk.walk`,
   `partPairs` (+ `functionFits` parameterized by 4 relations).
4. Two equalities in inference/identity: `sameType` vs `equalTypes` (the latter not an equivalence);
   third for marks (`sameMark`) and fourth spelled (`spelledKey`, intentional).
5. Two answers to "meets any(C)": `meetsAny` vs `absorbs`.
6. Subset-on-unions written 3+ times: `isOneMember`, `isKeyWithin`, `hasMember` loops in
   `associatedMemberUnion`, `marksAllowedBy`.
7. Upper-bound pick duplicated (`upperChoice`, `tentativeOf`, `leastAllowed`, `expectedChoice` all use `agreesWith`/`fits`).
8. `{exact: isAssignable, same: isAssignableInvariantly}` literal repeated 3x in `fit/index.ts`.
9. Names: `isKnown` (2), `Admits` (2), `Matching` (2), `holds` as function name in `fitting/holds.ts`, `types/properties/finiteness.ts`, and
   method `scopes.holds`.
10. Punning: `error` = top = bottom = union annihilator; `Never` = bottom type, "bounds nothing" note, empty
   join input; `undefined` from `commonType` = no join and empty input; `None` = type and optional marker;
   `unused` variance settled to `covariant`; `alias.kind==='associated'` as inference opacity; memberUnionOf as
   bound/case-split/value-set; `true` as "decided later" in inference.
11. Lattice-law breaks: `commonType` non-commutative; fit non-transitive and non-antisymmetric; error breaks
   transitivity of `isAssignable`; `equalTypes` with `Never` results not symmetric/transitive; union normal form
   not canonical with `any` members; `holds` as "the one order" not an order.
12. Probes leaving state: `MatchNotes` and `#lastConflict` survive failed `#atomic`/`#trial`; `BoundStore.addLower`
   etc. mutate before failing (rely on caller mark).
13. Unused field: `Joining.fitOf`.
14. Dead banner claims: `holds.ts` banner says settling and clashes read it; only `commonType` and `choice.ts` call it.
