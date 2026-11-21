# Brief

Research question (web + source reading, no code changes): how do production compilers with intersection / union / negation or difference types, existential or trait-object types, and generic code checked once keep the code that CONSUMES types (member lookup, field access, layout, iteration, printing, codegen) from having to handle every type kind?

Context: a statically typed language checker has a Type union with kinds including union, meet (intersection, A & B), difference (A - P, "A without the values pattern P selects"), `any(Trait & Trait)` (trait objects), type parameters (generic bodies checked once, laid out per instantiation), and a three-valued answer to type questions (yes / no / not-yet, plus "past budget"). Every new consumer has to think about all of these. We want to know if and how others encapsulate this.

Cover, with concrete evidence (function names, file paths in their repos, links, short quotes):
1. TypeScript checker: getApparentType, getReducedType, getBaseConstraintOfType, mapType/forEachType, getPropertiesOfType on intersections/unions, how property lookup on an intersection works, and whether consumers call a normalizer first.
2. Scala 3 (dotty): widen / dealias / underlying / TypeOps, `AndType`/`OrType` member lookup (findMember), how they avoid each phase handling every type form.
3. Kotlin (K2/FIR) intersection types and smart casts: how the "type of a value" is presented to resolution (e.g. ConeIntersectionType, approximation, `lowerBoundIfFlexible`).
4. Ceylon (principal typing with unions/intersections), Crystal, or Flow — any one or two that document a "canonical form" or "apparent type" pattern.
5. Difference/negation types: any language or research system (e.g. Typed Racket, CDuce, Elixir's set-theoretic types, Luau type negation, "Set-theoretic types for polymorphic variants"); how they present them to consumers, especially whether a difference is always looked through to its left side for operations.
6. Three-valued / budgeted subtyping answers ("maybe", "deferred", fuel): how they are kept from leaking to consumers.

Then summarize the recurring patterns you found (e.g. "apparent type view", "query object", "visitor with default delegation", "normalize at construction", "capabilities per question") with which systems use each and their known downsides. Return under 220 lines with links. Mark anything you're unsure of as unsure.

---

Tool loaded.

# Report

I read the actual source (fetched at HEAD) for TypeScript (typescript-go, a direct port of `checker.ts` with the same function names), dotty, Kotlin FIR, Ceylon, Luau, Elixir, Typed Racket, rustc, Swift and Pyright. Anything from memory or unconfirmed is marked **(unsure)**.

**Short answer:** nobody hides every type kind behind one layer. Each system uses three or four of these mechanisms:
- an **apparent-type view** that consumers must remember to call;
- **query functions** that return typed outcomes;
- **fall-through dispatch** that sends wrapper kinds to what they wrap;
- **lowering phases** that delete kinds before codegen.

The clearest regret on record is Go dropping its single "core type" view in favour of a rule per operation. The clearest success for set-theoretic types is Elixir: one normalized representation, and consumers only ever call query functions.

## 1. TypeScript (typescript-go `internal/checker/checker.go`, `relater.go`)
- **Member queries normalize inside.** `getPropertiesOfType`, `getPropertyOfTypeEx`, `getSignaturesOfType` and `getIndexInfosOfType` each start with `t = c.getReducedApparentType(t)`. They then switch on only three shapes: Object, Intersection, Union.
- **What the view does.** `getReducedApparentType` = `getReducedType(getApparentType(getReducedType(t)))`. The comment says this is because "getApparentType may return a non-reduced union or intersection type… 'T & X' becomes 'A & X | B & X'".
- **`getApparentType`:**
  - type parameters and other instantiables go to `getBaseConstraintOfType`, or `unknown` if there is none;
  - primitives go to their global wrappers (`globalStringType`, …);
  - intersections go to `getApparentTypeOfIntersectionType`;
  - mapped types go to `getApparentTypeOfMappedType`, which is memoized in `resolvedApparentType`.
- **Lookup on an intersection.** `createUnionOrIntersectionProperty` loops over the constituents, calls `getApparentType(current)`, skips `never` and error types, and merges what it finds into one synthetic property. Flags: for intersections, readonly and optional only if all constituents agree; for unions, `ReadPartial`. The result is memoized per name in `propertyCache` on the union/intersection object. For unions, `getPropertyOfUnionOrIntersectionType` filters out partial properties.
- **Mapping over constituents.** `mapType` handles never → never, non-union → `f(t)`, and otherwise maps and re-unions (it iterates `origin` types when they exist).
- **Normalization is lazy, on purpose.** [PR #36696](https://github.com/microsoft/TypeScript/pull/36696) replaced the eager construction-time reduction of [#31838](https://github.com/microsoft/TypeScript/pull/31838): "instead of reducing intersections upon construction, we reduce them immediately before accessing members, relating them to other types, or converting them to their string representations". Reason: reduction needs property types, and computing those during construction causes circularity.
  - Reported fallout: a type that reduces to never no longer carries `TypeFlags.Never`, so callers must reduce first. One commit on the PR is titled "Don't call getReducedType in getIndexType".
- **The view leaks: consumers call it by hand.** Call-site counts in tsgo: `getApparentType` 23, `getReducedType` 19, `getBaseConstraintOfType` 22, `mapType` 32.
- **Printing reads a second form.** Union types keep `origin` (the written form, set once at construction) for printing and `mapType`. Diagnostics print with `TypeFormatFlagsNoTypeReduction` to show the unreduced type.
- **Three-valued answers stay internal** (`types.go`): `Ternary` is False/Unknown/Maybe/True.
  - "Maybe is used as the result of a relation that depends on itself, Unknown … a variance check that depends on itself", and Unknown is never cached.
  - Maybe results sit on `maybeKeys` and become success once the stack is back at depth 0.
  - At 100 levels of nesting the relater returns Maybe.
  - On overflow, `checkTypeRelatedToEx` caches `Failed|ComplexityOverflow`, reports "Excessive complexity comparing types", and returns **bool** (`result != TernaryFalse`). Consumers never see the ternary.

## 2. Scala 3 / dotty (`compiler/src/dotty/tools/dotc/core/Types.scala`)
- **`TypeProxy` is the default fall-through.** "A marker trait for type proxies. Each implementation is expected to redefine the `underlying` method… The type to which this proxy forwards operations." `superType` = `underlying`, or its upper bound when that is bounds.
- **The same three-case match recurs throughout:** `case tp: TypeProxy => tp.underlying.X`, then `case AndType => l X && r X` (or `||`), then `case OrType => …`. It appears 24× (`TypeProxy`) and 29× (`AndType`) in Types.scala alone, e.g. `classSymbol`, `isNotNull`, `isMatchableBound`, `admitsNull`. So consumers must still know about And/Or; only the proxies are hidden.
- **`findMember`** handles the kinds that need special treatment: TermRef, TypeRef, AppliedType (`tryNormalize`), RefinedType, RecType, TypeParamRef (reads the current constraint's upper bound), MatchType. Then:
  - `case tp: TypeProxy => go(tp.underlying)`;
  - `goAnd` = `go(l).meet(go(r), pre, …)`, which intersects the two *denotations*;
  - `goOr` = `go(tp.join)`, which widens a union to its join before lookup. The comment notes that an earlier "narrow prefix per alternative" attempt "led to merge errors in lots of places".
- **`widen` / `dealias` / `widenSingleton` / `widenUnion`** are explicit views that callers choose. Unions carry a *soft/hard* flag: inferred unions widen, written ones do not (**unsure** of the exact current field name).
- **Erasure deletes the kinds before the backend.** `TypeErasure.erasedGlb` handles `&` and `erasedLub` handles `|`, so code generation never sees And/Or.
- **Probes avoid side effects.** `isSubTypeWhenFrozen` checks without adding constraints. `necessaryEither` (TypeComparer.scala) saves the constraint and GADT state, runs each alternative, and keeps the weaker constraint. This rollback is what "probes do not mutate" needs for `A & B <: C`.

## 3. Kotlin K2 / FIR
- **Scope building is the one function that knows every kind.** `ConeKotlinType.scope()` ([ScopeUtils.kt](https://github.com/JetBrains/kotlin/blob/master/compiler/fir/semantics.api/src/org/jetbrains/kotlin/fir/resolve/ScopeUtils.kt)) maps each kind to a `FirTypeScope`:
  - flexible and raw → `lowerBound.scope`; definitely-not-null → `original.scope`;
  - type parameter → scope of `intersectTypes(bounds)`, memoized in `ScopeSession`;
  - captured → intersection of its supertypes;
  - intersection → `FirTypeIntersectionScope.prepareIntersectionScope`, which merges the members' scopes with an override checker;
  - the new rich-error `ConeUnionType` → `primaryType.scope`.
  
  Resolution then only talks to scopes (process functions, properties, classifiers), never to type kinds.
- **Construction is gated by the compiler.** `ConeIntersectionType` is annotated `@DelicateIntersectionConstructor` (an opt-in marker): "construct new intersection types only via ConeTypeIntersector"; its contract is "flat". `ConeUnionType` uses the same mechanism (`@DelicateUnionConstructor`, "Consider using ConeTypeUnifier"). This is normalize-at-construction enforced by the type system.
- **Intersections never reach IR.** "ConeIntersectionType is non-denotable. Moreover, it does not have an IR counterpart. This means that approximation is often required". It carries `upperBoundForApproximation` so approximation does not break constraints. That is a second datum inside the node, but immutable and set once.
- **Smart casts are a node, not a mutated type.** `FirSmartCastExpression` has `originalExpression`, `upperTypesFromSmartCast`, `lowerTypesFromSmartCast: Collection<DfaType>`, `smartcastType` and `smartcastStability`.
- **Negative facts stay out of the type.** [data-flow-based-exhaustiveness.md](https://github.com/JetBrains/kotlin/blob/master/docs/fir/data-flow-based-exhaustiveness.md) describes data-flow statements of the form `v: P1 & … & ¬(N1 | … | typeOf(v1) …)`. The "lower bounds / negative types" serve **only** exhaustiveness. Member resolution sees the positive `smartcastType`. In effect, difference is always looked through to its left side for operations, and the negative part is a separate data-flow fact (`DfaType`, "a fully fledged ConeKotlinType is overkill").

## 4. Ceylon, Pyright, Go
- **Ceylon** ([ModelUtil.java](https://github.com/eclipse-archived/ceylon/blob/master/model/src/org/eclipse/ceylon/model/typechecker/model/ModelUtil.java), [Type.java](https://github.com/eclipse-archived/ceylon/blob/master/model/src/org/eclipse/ceylon/model/typechecker/model/Type.java)):
  - Canonicalizes at construction: `addToUnion` / `addToIntersection` remove sub/supertype duplicates and collapse disjoint parts to `Nothing`; `canonicalIntersection` calls `it.canonicalize()`. Plain `intersection()` is documented "without eliminating duplicates nor canonicalizing", so two constructors exist, which is a hazard.
  - **Member lookup is one query keyed by the member's declaring type.** `getTypedMember(member, …)` does `getSupertype((TypeDeclaration) member.getContainer())`, which asks "which instantiation of D is this type?". It works the same for unions and intersections thanks to *principal instantiation* (`C<in A∪A', out B∩B'>`, [OOPSLA'18 paper](https://www.cs.cornell.edu/~ross/publications/empower/empower-oopsla18.pdf)).
  - This is the closest match to `any(Trait & Trait)`: ask the type for its view as trait D.
  - The spec site is gone (redirects), so the canonical-form section text is unverified.
- **Pyright:** `mapSubtypes` (typeUtils.ts) plus `makeTopLevelTypeVarsConcrete`, which is called from 23 files (operations, properties, patternMatching, typeGuards, constraintSolver…). That is the TypeScript pattern, with the same "every consumer must remember" leak (**unsure** about specific bug reports).
- **Go, a documented regret.** [go.dev/blog/coretypes](https://go.dev/blog/coretypes): a "core type" was the single normalizer for a type-parameter operand. It was "introduced for expediency", proved "overly restrictive for specific operations", and made rules "appear as exceptions". Go 1.25 removed it in favour of "specific rules for specific operations… Importantly, no behavior was changed."

## 5. Difference / negation types
- **Elixir** ([descr.ex](https://github.com/elixir-lang/elixir/blob/main/lib/elixir/lib/module/types/descr.ex)):
  - "Types are represented as maps of non-overlapping unions": a bitmap for indivisible kinds, plus BDD/DNF for maps, tuples, functions and lists. Difference and negation are stored *inside* that one representation; no node type exists for them.
  - Consumers call query functions that return outcomes, e.g. `map_fetch_key(descr, key)` → `{optional?, type} | :badmap | :badkey`, `fun_apply` → `:badfun | …`, `list_hd` → `:badnonemptylist`. Also `empty?`, `subtype?`, `compatible?`.
  - Printing: `to_quoted` rebuilds a readable type from the normal form, so the written form is not kept.
- **Typed Racket** ([types/subtract.rkt](https://github.com/racket/typed-racket/blob/master/typed-racket-lib/typed-racket/types/subtract.rkt)): `subtract` "conservatively calculates set subtraction" *eagerly* into ordinary types. It distributes over Union and Intersection, unfolds Mu, and its fallback `[_ t]` returns the left side. No difference node ever exists; imprecision is accepted.
- **Luau:**
  - `NormalizedType` (Normalize.h) is a disjoint product of fields (tops, booleans, numbers, strings with `isCofinite` for `string & ~"a"`, tables, functions, tyvars).
  - Negation is limited to *testable* types; you "cannot negate generic types" ([negation RFC](https://github.com/luau-lang/rfcs/blob/master/docs/negation-types.md)). Negations come from refinements, and surface syntax is only proposed.
  - The normal form is a cached second representation. Its `isCacheable=false` exists because free types make cached normal forms "stale". `NormalizationResult::HitLimits` "invalidates _all normalized types_".
- **CDuce / "Set-theoretic types for polymorphic variants" (Castagna et al.), MLstruct:** operations go through DNF normalization and projection, so consumers never match on `¬` (**unsure** of specific function names; not checked).
- **Overall:** no system I found keeps a difference node *and* asks consumers to handle it. Either it lives inside one normal form behind queries (Elixir, CDuce, Luau), or it is computed eagerly with a fallback to the left side (Typed Racket), or it is a side fact only exhaustiveness reads (Kotlin).

## 6. Three-valued and budgeted answers
- **TypeScript:** see §1. The ternary is internal; overflow becomes a diagnostic plus a cached failure; the API returns bool.
- **rustc:** the new solver's `Certainty::{Yes, Maybe(MaybeCause::{Ambiguity, Overflow{suggest_increasing_limit,…}})}` ([rustc_type_ir/src/solve/mod.rs](https://github.com/rust-lang/rust/blob/master/compiler/rustc_type_ir/src/solve/mod.rs)) is hidden behind questions that are each one-sided by name ([evaluate_obligation.rs](https://github.com/rust-lang/rust/blob/master/compiler/rustc_trait_selection/src/traits/query/evaluate_obligation.rs)):
  - `predicate_may_hold` treats maybe as true;
  - `predicate_must_hold_*` treats maybe as false and "should only be used for optimizations or diagnostics".
  
  Layout of generic code: `layout_of` returns `LayoutError::TooGeneric(ty)` (rustc_middle/src/ty/layout.rs). Layout is only *queried*, and code generation runs post-monomorphization.
- **Luau:** `SubtypingResult { isSubtype, normalizationTooComplex, isCacheable, errors, reasoning… }` with `andAlso` / `orElse`. Callers turn `normalizationTooComplex` into a "too complex" error (**unsure** of the exact error type name).
- **Pattern:** collapse the ternary at the API edge into a question whose name says which way "maybe" goes. Budget exhaustion becomes a reported error plus a cached failure, never a value consumers branch on.

## Recurring patterns, with your questions answered

**A. Apparent-type view** (TS `getReducedApparentType`, Pyright `makeTopLevelTypeVarsConcrete`, dotty `widen` / `dealias`, Go core type)
- Questions: open; each consumer calls the view and then still switches on the 2–3 kinds left.
- Leaks: consumers must remember to call it (20–30 call sites per helper in TS). Writes differ from reads (for intersections TS merges readonly/optional differently). Printing needs the unreduced form (`origin`, `NoTypeReduction`).
- Cost: memo fields on type objects; precision loss when the view is too coarse (Go's regret).
- Fit with your rules: **conflicts with "normalize at construction"** when the view does semantic reduction lazily. TS does this on purpose to avoid circularity.

**B. Questions with typed outcomes over one normal form** (Elixir `map_fetch_key` / `fun_apply`, Luau Normalizer, rustc `predicate_may_hold`, Go 1.25 rules per operation)
- Questions: a small set, one per language operation (fetch field, apply, iterate, index, may/must hold). Each returns ok-or-reason.
- Leaks: printing must reconstruct (Elixir `to_quoted`); generic type variables need their own slot (Luau `tyvars`).
- Cost: writing the normalizer; complexity limits (Luau `HitLimits`).
- Fit with your rules: matches yours **only if the normal form is the sole representation** (Elixir). Luau's cached `NormalizedType` beside `Type` is a mirrored copy that goes stale, which **conflicts** with "one representation per meaning" and "never store a copy and sync it".

**C. View as trait / declaring type** (Ceylon `getSupertype(D)`, Kotlin scope building)
- Questions: "your instantiation of D?" or "your member scope". All kind knowledge sits in one function; resolution only sees scopes or instantiations.
- Leaks: unions need a join or principal instantiation, so precision is lost for members found through a join (dotty `goOr` → `join`).
- Fit with your rules: good. A scope is derived and memoizable (`ScopeSession`), not stored.

**D. Fall-through dispatch** (dotty `TypeProxy.underlying`, TypeMap/TypeAccumulator `mapOver`)
- Hides wrappers and aliases only. And/Or still appear in every match (50+ cases in Types.scala).
- Cost: cheap; the leak is partial by design.

**E. Normalize at construction, gated** (Kotlin `@DelicateIntersectionConstructor` → `ConeTypeIntersector`; Ceylon `addToIntersection`)
- Structural invariants such as flatness, deduplication and disjoint-to-bottom are enforced at the type level.
- Ceylon's second, non-canonical `intersection()` constructor is the failure mode to avoid.
- TS shows the limit: semantic reductions that need member resolution cannot run at construction without circularity. Make those derived, memoized queries, not node mutation.

**F. Lower kinds away before layout and codegen** (dotty erasure `erasedGlb` / `erasedLub`; Kotlin "no IR counterpart" + approximation; Swift `TypeConverter` → `TypeLowering` with `isTrivial`, `isLoadable`, `isAddressOnly`, `isFixedABI`, … in [TypeLowering.h](https://github.com/swiftlang/swift/blob/main/include/swift/SIL/TypeLowering.h); rustc layout after monomorphization)
- Layout consumers ask a fixed set of property questions about a *concrete* type and never see meet, union or type parameter.
- Fit with your rules: matches "contracts carry semantics, not layout".
- Cost: a lowering step that must define every kind's meaning (or approximation) once.

**G. Ternary collapsed at the edge** (TS, rustc, Luau): one-sided questions plus budget-as-diagnostic. Leak: "past budget" must be cached as failure (TS `ComplexityOverflow`) or retries explode.

**H. Rollback for speculative checks** (dotty `necessaryEither`, `isSubTypeWhenFrozen`): addresses "probes do not mutate" for meet and union subtyping.

**What this means for your layer:**
- The cross-system answer is E + B/C + F + G. Canonical constructors gated in one module. A small fixed set of questions, one per operation (member/field, iterate, index, call, `viewAs(trait)`), each returning outcome-or-reason. All meet/difference/`any(…)`/type-parameter knowledge lives inside those questions.
- Difference reads its left side, with the negative part used only by the exhaustiveness and narrowing query.
- Layout and codegen consume only concrete instantiations through property questions.
- The ternary collapses into may/must questions plus a budget diagnostic.
- Two leaks no system eliminated: **printing** (written versus normalized form) and **writes versus reads** (intersection members can be read more permissively than written).

All files I fetched are in `/private/tmp/claude-501/-Users-arash-Projects-istalang/c0fbb5e8-d9b5-44e9-b0ae-7bba5e17f81e/scratchpad/src/`. No code changes were made.