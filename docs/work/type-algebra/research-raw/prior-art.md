---
description: raw research — prior art for a sound type algebra (semantic subtyping, Elixir, Luau, TypeScript, Ceylon, Scala 3, MLsub, narrowing in Pyright/Kotlin/Typed Racket), what each offers and gives up; read when designing or reviewing the type-algebra proposal
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, research]
---

# Prior art for a sound type algebra

Provenance legend: **[F]** read in a fetched page this session; **[S]** from a search snippet only; **[M]** from background knowledge, not re-verified (check before citing in a proposal). Several PDFs (Frisch et al., Elixir design paper, Typed Racket, Ceylon/empower) could not be text-extracted, so their content is [S] or [M].

## 0. Cross-cutting findings

1. **Two families.** (a) *Semantic*: a type denotes a set of values; every query reduces to emptiness of a boolean combination (CDuce, Elixir, Luau). (b) *Syntactic with reductions*: unions/intersections are real types plus ad hoc rewrite rules and a subtype relation (TypeScript, Scala 3, Ceylon, Kotlin, Pyright). Family (a) is complete for the connectives by construction; family (b) is faster but has holes.
2. **Everything reduces to one primitive**: `isEmpty(T)`. `A <: B  iff  isEmpty(A & ~B)`; `disjoint(A,B) iff isEmpty(A & B)`; `A == B` is mutual subtype. Narrowing by filtering is `A & P` (then-branch) and `A & ~P` (else-branch). Exhaustiveness is `isEmpty(scrutinee & ~p1 & ~p2 ...)`. Only a system with real negation or difference answers all of these uniformly. Kotlin's spec shows the cost of lacking it: negative facts are over-approximated to `Any`/`Any?` [F].
3. **Normalization cost is the recurring production failure**: Luau (overnight typechecks after eager normalization) [F], Elixir (DNF blowups, then BDD blowups, now lazy BDDs) [F], TypeScript (subtype reduction is quadratic and is skipped in most paths) [M]. Every successful system keeps a *cheap syntactic fast path* before the full decision procedure and memoizes.
4. **Type variables are the hard boundary.** Semantic subtyping is clean for ground types; with variables you need either a model-based treatment with solving by "tallying" (Castagna et al.) or you restrict to variables with bounds/invariance. Systems that ship (Luau, Elixir, TypeScript, Scala) all treat unresolved variables as opaque atoms in the algebra and solve them in a separate inference layer.
5. **Narrowing is unsound exactly where aliasing and mutation enter**; every system answers with an invalidation rule (Kotlin stability, Typed Racket `set!` ban, Flow invalidation, Pyright capture rules, TypeScript: none).

## 1. Semantic subtyping (Frisch, Castagna, Benzaken; CDuce)

Sources: Frisch/Castagna/Benzaken, JACM 55(4) 2008 https://www.irif.fr/~gc/papers/semantic_subtyping.pdf [S]; CDuce papers https://www.cduce.org/papers [F]; Castagna, "Programming with union, intersection, and negation types" https://arxiv.org/abs/2111.03354 [F abstract]; Castagna et al., "Polymorphic functions with set-theoretic types" Part 1 https://usr.lmf.cnrs.fr/~kn/files/popl2014.pdf and Part 2 https://usr.lmf.cnrs.fr/~kn/files/popl2015.pdf [S]; Polymorphic type inference for dynamic languages https://arxiv.org/pdf/2311.10426 [S].

- **Operations**: `|`, `&`, `~`, difference, `<:`, `==`, emptiness, plus products, arrows, recursive types, singleton/base types. All derived from `isEmpty`.
- **Idea [M]**: interpret type `t` as a set of elements of a domain `D`; define `s <: t iff [[s]] ⊆ [[t]]`. Arrows cannot be interpreted as plain function sets (circular), so the paper uses *extensional* interpretation: `[[s -> t]] = { f | f(d) ∈ [[t]] for d ∈ [[s]] ∩ dom f }` approximated by finite relations ("the set-theoretic model"), and shows the resulting subtyping is characterized by a decision procedure.
- **Normal form [M]**: disjunctive normal form per constructor. A type is a union of atoms-with-negations; the constructors (products, arrows) are kept in *intersections of positive and negative literals* `P & ~N`. Emptiness of `∧ (s_i × t_i) ∧ ∧ ¬(s'_j × t'_j)` decomposes by the product rule into emptiness of smaller combinations; arrows are analogous but the arrow rule is the expensive one. Implementations store these as BDDs (CDuce, Elixir) to share and reorder.
- **Recursive types**: coinductive; emptiness is computed as the greatest fixpoint with a memo table of in-progress queries. Requires types to be regular and contractive.
- **Variance / functions**: arrows contravariant-in, covariant-out falls out of the model; intersection of arrows is overloading; union of arrows is *not* an arrow (information lost), an important consequence for Luau (§3).
- **Gives up**: complexity (EXPTIME for the full arrow-and-recursion theory [M]; Luau reports NP-hardness for their fragment [F]); *polymorphism is not free*. Variables must be interpreted by quantifying over all instances (convex models), which forces the "tallying" algorithm to return a *set* of incomparable solutions rather than a principal one [S, F via Castagna essay]. The essay's own verdict [F]: the general framework "cannot be effectively implemented", so practical systems adopt one of three restrictions: explicit-polymorphic with annotated functions, HM-style implicit, or monomorphic with union elimination plus occurrence typing.
- **Pitfalls**: semantic definition makes some types equal that users expect distinct (`(Int -> Int) & (Bool -> Bool)` vs. overload order); `~T` over open worlds needs a complement within a top; recursion through negation must be rejected (not contractive).
- **Test strategy**: proofs in the papers; no documented property-test suite found. Luau prototyped in Agda for unit tests and mechanized checks [F].

## 2. Elixir set-theoretic types (2023 onward)

Sources: design principles https://arxiv.org/abs/2306.06391 (Programming journal 2024, doi 10.22152/programming-journal.org/2024/8/4) [S]; formal companion "Guard analysis and safe erasure gradual typing" https://arxiv.org/pdf/2408.14345 [S]; blog "Strong arrows" https://elixir-lang.org/blog/2023/09/20/strong-arrows-gradual-set-theoretic-types/ (404 at fetch time) [M]; "Lazier BDDs for set-theoretic types" https://elixir-lang.org/blog/2025/12/02/lazier-bdds-for-set-theoretic-types/ [F]; Duboc PhD thesis https://gldubc.github.io/assets/duboc-phd-thesis-typing-elixir.pdf [S].

- **Operations**: union, intersection, negation, difference, subtyping, emptiness; gradual `dynamic()` type with "strong arrows" so that dynamic code is typed soundly without runtime casts; type inference of patterns and guards (guards analysed via the set-theoretic model).
- **Normal form [F]**: v1.17–1.18 DNF (a union of intersections; unions are list concatenation; intersections are cartesian products; emptiness checks each conjunct). Failure: intersections grow exponentially, duplicates accumulate. v1.19 added inference for anonymous functions, which needs negation (e.g. second clause matches maps with `first_name`/`last_name` and *without* `full_name`) and compile times reached minutes on some projects.
  - Next, BDDs: ordered tree whose nodes hold an atom and two branches (constrained and dual); ordering from Elixir's total term order makes duplicate detection cheap. Intersection and difference are cheap; consecutive unions expand exponentially, and every emptiness check requires the expansion.
  - Now **lazy BDDs**: each non-leaf gets a third `uncertain` child holding unions unexpanded. Function types adopted it first, then all types; some projects stayed slow so unions remained the bottleneck. A 2026-03-18 note says special cases for equal nodes were removed because they degraded v1.20 performance [F].
- **Type variables / open types**: Elixir 1.x treats the language as dynamic-first. `dynamic()` is the gradual escape; parametric polymorphism is deliberately deferred in the design paper; Castagna's polymorphic work (§1) is the planned base [S/M].
- **Functions**: arrow types stored as BDD of arrows; intersections of arrows express multi-clause functions; "strong arrow" analysis checks a function does not crash on its declared domain.
- **Gives up**: no annotations-first surface at first, no polymorphism yet, coarse maps (open/closed with `if_set`), and tuples and lists use homogeneous approximations.
- **Pitfall to copy as a lesson**: *representation choice is a performance cliff*; DNF to BDD to lazy BDD in three releases. An algebra proposal should hide the representation behind a small interface (construct, empty, intern) so it can change.
- **Tests**: not documented in sources read.

## 3. Luau (new solver; normalization of `|`, `&`, `~`)

Sources: Semantic subtyping in Luau https://luau.org/news/2022-10-31-luau-semantic-subtyping/ [F]; Local type inference RFC https://rfcs.luau.org/local-type-inference.html [F]; New type solver beta https://devforum.roblox.com/t/new-type-solver-beta/3155804 [S].

- **Operations**: `|`, `&`, `never`, `unknown`, `any` (gradual), internal negation `~T` (no surface syntax, used for refinements and shows in errors) [S].
- **Normal form [F]**: types are normalized before subtyping; mismatched intersections reduce to `never` (`number & string`); unions of functions merge into one function type; *functions normalize to overloaded intersections*, not DNF, because overloads are idiomatic. Luau also drops strict set-theoretic behaviour where it hurts ergonomics (`never` as an argument).
- **Algorithm [F]**: try the *syntactic* subtype check first (a "yes" is always sound); fall back to normalization only on failure. Reason: eager normalization made some code take overnight instead of under a minute, and normalization breaks the pointer-equality shortcut for reflexivity. Caches types; emits "Code too complex" when the cache grows large. Subtyping is NP-hard.
- **Open types / variables [F]**: new solver is Pierce-style local type inference. A free type is an interval: lower bound (grows by union as values flow in) and upper bound (shrinks by intersection). Variables are bound only at generalization, not during subtype checks. Covariant-only variable becomes its lower bound; contravariant-only becomes its upper bound; no bounds becomes a generic; variables in both polarities need bounded generics (out of scope in the RFC). The RFC explicitly says the solver must "consistently pare down degenerate unions like `number | number`".
- **Bug the old design had [F]**: `(number?) & (string?) <: nil` was wrongly rejected by the syntactic algorithm; the semantic one gets it right. Forum false positives were the driver.
- **Refinements** are implemented via negation types [S]: `x ~= nil` is `T & ~nil`.
- **Gives up**: precision of inference (LTI is permissive: `number | string | nil` appears) and exact set-theoretic function semantics.
- **Tests**: Agda prototype with unit tests and mechanization; performance issues only appeared in production [F].
- **Lesson**: Luau's *interval-per-variable with union/intersection accumulation* is the same shape as MLsub's bounds (§7), and is what "inference of type arguments from later uses" needs.

## 4. TypeScript

Sources: soundness page https://www.typescriptlang.org/play/typescript/language/soundness.ts [S]; design goals https://github.com/microsoft/TypeScript/wiki/TypeScript-Design-Goals [S]; Effective TypeScript, seven sources of unsoundness https://effectivetypescript.com/2021/05/06/unsoundness [F]; issues cited below [S].

- **Operations**: `|`, `&`, `never`, `unknown`, conditional types, `keyof`, mapped types, indexed access, `infer`. Subtype and assignability relations (separate, plus comparable and identity).
- **Normal form [M/S]**: union types are flattened, deduplicated, and sorted by type id; *literal reduction* (`"a" | string` becomes `string`) always; *subtype reduction* (drop members that are subtypes of others) only on demand since it is quadratic. Intersections: flattened, `never` absorbing for disjoint primitives; since TS 3.9 intersections of object types whose discriminant properties are disjoint unit types reduce to `never` (PR #36696 per a ts-toolbelt thread [S]); `never & T` reduction issue exists [S]. Intersections distribute over unions into a union of intersections (DNF-like) with a size cap.
- **Narrowing**: by filtering the union's constituents (`filterType`) with type predicates, `typeof`, `in`, discriminants, equality, truthiness; else-branch is a *filter that removes members assignable to the guard type*, not true negation; non-union declared types rarely narrow in the else branch (so `unknown` does not narrow to "everything but string").
- **Variables / open types**: type parameters are opaque; inference collects candidates and picks union or first candidate by variance heuristics; deferred conditional types stay unevaluated until instantiation. Deferred mapped-type indexed access (PR #18042 touches this [F]).
- **Variance**: computed by marker-type probing; arrays covariant (unsound), method parameters bivariant.
- **Gives up**: soundness by design ("Non-goal: apply a sound or provably correct type system") [S]. Documented unsoundness sources [F]: `any`; type assertions; object/array lookups without `noUncheckedIndexedAccess`; inaccurate type definitions; covariant arrays; **function calls do not invalidate refinements**; plus "five turtles" (the checker cannot check its own assumptions).
- **Pitfalls**: non-transitive assignability relations; union-reduction results depending on *type creation order* (id sort) in older versions; exponential blowups in conditional/recursive types, hence the "excessively deep" cap.
- **Tests**: a baseline-file corpus (e.g. `intersectionReduction` baseline [S]); no lattice-law property tests documented.

## 5. Ceylon

Sources: Muehlboeck and Tate, "Empowering union and intersection types with integrated subtyping" OOPSLA 2018 https://www.cs.cornell.edu/~ross/publications/empower [F abstract], PDF https://users.cecs.anu.edu.au/~fabian.muehlboeck/papers/empower-oopsla18.pdf [unreadable]; Ceylon 1.3 tour, types https://github.com/eclipse/ceylon-lang.org/blob/master/documentation/1.3/tour/types.md [S]; Gavin King, "union types and covariance (or why we need intersections)" https://in.relation.to/2011/08/07/union-types-and-covariance-or-why-we-need-intersections/ [S].

- **Operations [S]**: first-class `|` and `&` integrated into a nominal class hierarchy with generics (declaration-site variance). `is`/`switch` narrow to intersections; `switch` cases must be *disjoint* (the compiler proves it) and exhaustiveness is checked against *enumerated (`of`) types*.
- **Disjointness reasoning [S/M]**: two classes are disjoint when neither is a subtype of the other and the nominal hierarchy (single inheritance of classes, plus `of` enumerations and `final`) rules out a common subclass; interfaces never prove disjointness because a subclass could implement both. This is the nominal-language analogue of `isEmpty(A & B)` and is the part most relevant to Istalang (nominal structs and enums).
- **Normal form / principal types [M]**: the paper has a "Principal types" section; the key point is that with `|` and `&` the type of an expression has a *principal* (best) type, avoiding Java-style lub approximation. Their framework puts union/intersection reasoning inside the subtype algorithm with *declaration-site variance* so generics `G<A> & G<B>` can be simplified (for covariant G: `G<A & B>`).
- **Gives up [F abstract, M detail]**: prior algorithms were "unreliable or insufficiently expressive"; decidability preserved by restricting generics (e.g. no unrestricted use-site mixing) and reasoning with variance; King's post shows a real hole: covariance plus union let a mutable/unsound case through until intersections were added to the checker [S].
- **Pitfalls**: `G<A> & G<B>` for invariant G is *not* `G<A & B>` and cannot be reduced; a nominal checker must keep it as an intersection (possibly non-empty) or prove it empty only if A and B are provably disjoint *and* G is invariant with no inhabited instance (G<Never> is usually inhabited).
- **Tests**: not documented in sources read.

## 6. Scala 3

Sources: Union types, more details https://nightly.scala-lang.org/docs/reference/new-types/union-types-spec.html [F]; union types intro https://dotty.epfl.ch/3.0.0/docs/reference/new-types/union-types.html [S]; widening discussion https://contributors.scala-lang.org/t/union-type-widening/1069 [S]; DOT calculus (Amin et al.) [M].

- **Operations**: `A | B`, `A & B`, `Any`, `Nothing`; subtype lattice. Rules [F]: `A <: A | B`; `A <: C ∧ B <: C ⇒ A | B <: C`; `|` commutative, associative; `&` distributes over `|`; **LUB of a set of types is their union** (a finite LUB always exists, which was the motivation vs. Scala 2's infinite-LUB approximation).
- **Normal form**: no canonical form is imposed in the checker beyond flattening; subtyping is the decision procedure (DOT's rules with `&`/`|`, a lattice but not a Boolean algebra: no negation).
- **Join and widening [F]**: the *join* of a union is "the smallest intersection type of base class instances of T1..Tn"; the *visible join* drops transparent traits/classes (Product, Serializable) so `val x = if c then 1 else "a"` widens to `Matchable`-like join rather than a noisy union. *Soft unions* (from alternatives of an expression) are widened to their visible join when inferring the type of `val`/`var`/`def` or instantiating a type argument not upper-bounded by a union; *hard unions* (written in source) are kept.
- **Variables**: type inference uses constraint bounds per variable; type arguments widen soft unions unless bounded by a union. Variance is declaration-site; `List[A] | List[B] <: List[A | B]` holds for covariant `List`, not for invariant constructors.
- **Gives up**: no negation, so no complement, no exhaustiveness on "everything but"; exhaustiveness is separate (pattern-match space engine over sealed hierarchies and enums, with a known-incomplete decision procedure for generics).
- **Pitfalls [S]**: users surprised that mixed lists are typed `List[Any]`-like and not `List[Int | String]` (soft-union widening); dependency of inferred types on the join heuristic.
- **Tests**: compiler test suite (`tests/pos`, `tests/neg`); no lattice-law property tests documented.
- **Takeaway**: *distinguish "written union" from "inferred union"* is a clean design lever for widening literals and unions at binding sites.

## 7. MLsub and algebraic subtyping (Dolan), Simple-sub (Parreaux)

Sources: Dolan and Mycroft, POPL 2017 https://www.cl.cam.ac.uk/~sd601/papers/mlsub-preprint.pdf (via https://www.cs.cornell.edu/projects/tpls/papers/20170929.shtml) [S]; Dolan thesis, "Algebraic subtyping" (Cambridge, 2017) [M]; Parreaux, "The simple essence of algebraic subtyping" ICFP 2020 https://cse.hkust.edu.hk/~parreaux/publication/icfp20/ and https://infoscience.epfl.ch/record/278576 [S].

- **Operations [S/M]**: types form a *distributive lattice* with `⊔` (join) and `⊓` (meet) as type constructors (`|`, `&` ), top and bottom; **no negation**. Subtyping between constructors is structural (functions, records). Inference by *biunification*: constraints `t1 <: t2` between a *positive* (output) and *negative* (input) occurrence, solved by propagating lower bounds into upper bounds.
- **Principal types**: every typable term has a principal type (compact, with inferred join/meet in positive/negative positions only). Type simplification uses the connection to automata/regular languages.
- **Type variables**: polarity-aware. Join only appears in positive positions, meet only in negative ones; this is why inference stays decidable. Simple-sub drops the explicit polarity separation, tracks mutable lower/upper bounds on each variable, and is under 500 lines; on a million random terms it agreed with MLsub [S].
- **Recursive types**: equi-recursive; simplification merges variables.
- **Gives up**: no negation or difference (so no narrowing, no exhaustiveness); no nominal types, no overloading; subtyping on invariant constructors (mutable refs/maps) requires a bi-directional bound (`α <: τ <: α`) that MLsub handles awkwardly; Parreaux and others note limits with first-class polymorphism and records with optional fields.
- **Test strategy**: Simple-sub's random differential testing against MLsub (1M terms) [S]; QuickCheck-style agreement checks are the natural model for an Istalang oracle (two implementations, or implementation versus a brute-force finite-universe model).

## 8. Narrowing systems

### 8.1 Pyright (and mypy)
Sources: type concepts advanced https://raw.githubusercontent.com/microsoft/pyright/main/docs/type-concepts-advanced.md [F]; mypy comparison https://raw.githubusercontent.com/microsoft/pyright/main/docs/mypy-comparison.md [F].
- Narrowing of names, member-access chains, and subscripts with non-negative int or string-literal index; guards: `is None`, `isinstance`, `==` literal, `in`, truthiness, `TypeGuard`/`TypeIs`, aliased conditions (local, assigned once).
- **Declared vs narrowed type**, narrowing on assignment to the assigned type within the declared bound (`float|str|complex` assigned `int` gives `int`); merge points produce a *union*. Pyright always unions; mypy joins (reveals `object` where pyright reveals `str | int`) and loses information [F].
- `Any` is not narrowed on assignment (mypy is inconsistent) [F]. `Literal['a']` kept by pyright after assignment; mypy widens to `str` [F].
- **Truthiness is a one-sided narrowing**: `float | None` narrows only the positive branch, since `0.0` still reaches else [F]. This is exactly the "then-branch is a filter, else-branch is not the complement" pitfall; a complement-based engine must carry the *exact* predicate set.
- **Implied-else narrowing / exhaustion**: after `if/elif` chains over literal unions, enums, or isinstance, fall-through is `Never` and treated unreachable; restricted to simple annotated names for performance [F].
- **Synthesized intersections**: `isinstance(x, B)` for `x: A` where neither subclasses the other synthesizes `<subclass of A and B>` (unless provably disjoint, e.g. both `final`) [M/F partial]. TypeVar narrowing yields "conditional types" shown with `*` [F].
- **Invalidation [F]**: captured variables keep narrowing only if not reassigned after capture; TypedDict key proofs are lost on calls, loops, deletes. Member-access narrowing is *not* invalidated by calls (unsound by choice).
- Invariance: `list`/`dict` literal inference uses the expected type (bidirectional) and otherwise infers a union of element types [F, mypy-comparison].

### 8.2 Kotlin smart casts
Source: https://kotlinlang.org/spec/type-inference.html [F].
- Flow facts are pairs `P × N` (types the expression definitely has / definitely does not have); lattice with `⊔ = LUB(P) × GLB(N)`, `⊓ = GLB(P) × LUB(N)`. Merge points join predecessors. Transfer: `x is T` meets with `(T × ⊤)`, `!is` with `(⊤ × T)`.
- Smart-cast type = `typeOf(e) & P & approxNegationType(N)` where negation is *approximated*: `Any` if `Nothing? <: N`, else `Any?`; there are no negation types in the language [F].
- **Stability** rules decide where smart casts apply (immutable `val`, effectively-immutable local `var` not redefined in a lambda, immutable properties of stable ones in the same module; never mutable class `var`s, delegated or custom-getter properties) [F]. Loop bodies do not propagate facts except `while(true)`/`do-while` [F]. Must-alias "bound smart casts" are implementation-defined [F].
- Smart cast types are used for overload resolution and inference except in direct property declaration (a declared `var c = a` keeps the declared type) [F]: a deliberate split between *flow type* and *declared type*.

### 8.3 Typed Racket occurrence typing
Sources: Tobin-Hochstadt and Felleisen, "Logical types for untyped languages" (ICFP 2010) https://www2.ccs.neu.edu/racket/pubs/icfp10-thf.pdf (PDF unreadable) [S]; guide https://docs.racket-lang.org/ts-guide/caveats.html and https://docs.racket-lang.org/ts-guide/occurrence-typing.html [S]; Fu, Angiuli, Tobin-Hochstadt, "Revisiting soundness for occurrence typing, semantically" https://arxiv.org/pdf/2609.16299 [S].
- Typing judgments produce *propositions* (`x:T`, `x∉T`, and/or/implication) per branch plus object paths (selectors like `car x`); environments are propositional contexts; core operations are `restrict(T, S)` (then) and `remove(T, S)` (else) [M].
- Mutation: a variable `set!`'d in its defining scope cannot be narrowed; workaround is rebind with `let` [S]. Aliasing reasoned only for non-mutated ids and immutable accessors [S]. Predicates must carry proposition annotations to narrow across function boundaries [S].
- **Pitfall [S]**: the 2026 paper reports that "substitution into types" produced multiple flaws in the original formalism and its syntactic soundness theorem, replicated in follow-on papers, and a soundness bug in Typed Racket itself; they propose a semantic soundness proof. Lesson: *substitution of narrowed facts into dependent types must be justified semantically*; do not let narrowing facts leak into types of other expressions.
- Castagna et al. extend occurrence typing with set-theoretic types (typecase refinement of the whole function input plus overload inference by union elimination) [M]; the essay [F abstract] lists it as the third practical restriction.

### 8.4 Flow
Source: https://flow.org/en/docs/lang/refinements/ [S].
- Refinements by `typeof`, `===`, truthiness, `instanceof`, disjoint union tags; **refinement invalidation** on any function call, since Flow does not track side effects; recommended workaround is copy to a local before calling anything [S]. Later Flow rewrites type-check by "normalizing" with exact objects to enable disjoint-union reasoning [M].

## 9. What fits Istalang: nominal, mostly invariant generics

Istalang's features: nominal structs and enum variants, literal types, unions/optionals, tuples (variadic, names ignored for identity), arrays/maps/futures, marked function types, bounded generics, trait objects, computed types.

**Recommendation: a semantic (set-based) algebra, restricted and nominal, with explicit atoms, and no general arrow reasoning.**

1. **Atoms are nominal and finite-per-declaration.** Every struct, every enum variant, every primitive, every literal, `None`, and every trait-object-or-trait-bound is an atom or a disjoint family. Disjointness is decidable from the declaration table (as in Ceylon, via nominal hierarchy: distinct structs/variants disjoint; a trait-object type and a struct overlap iff the struct implements the trait, so `struct & Trait` reduces to the struct or to `never` and never needs "synthesized subclass" types, since structs are closed and traits are not sub-classable in the Pyright sense). This makes `&` mostly trivial and gives negation a closed universe: `~T` = (union of all other atoms of the universe) intersected with the context, so *negation never stays symbolic on closed families*. Keep symbolic negation only for open families (type variables, trait objects of unknown implementers).
2. **Literal types are an atom family with a base-type parent**: `1 <: Int`; `Int & ~1` is representable as a base atom with an *exclusion set of literals*; `Int & ~1 & ~2 ... ` stays finite. `"a"|"b"` over `String` same. Fractional literals need exact representation (the key is the canonical value, not text). Exclusion sets must be normalized at construction (the AGENTS.md "normalize at construction" principle); `isEmpty(Int & ~Int)` is the only literal-empty case; for finite domains (Bool, enums, a union of literals vs. base) enumerate.
3. **Compound constructors (tuples, arrays, maps, futures, functions) per-constructor DNF with invariant-generic shortcut.** Because generics are mostly invariant, `G<A> <: G<B>` iff `A == B`; so for invariant constructors treat `G<A>` as an *atom keyed by the equivalence class of its arguments*, with disjointness `G<A> & G<B> = never` iff A and B are provably disjoint (inhabited-ness caveat: `G<Never>` may be inhabited, e.g. empty array; Ceylon-style) and otherwise leave as an intersection of two atoms (or reject as unsatisfiable by decision). Only covariant constructors (tuples, futures, read-only views) need the full product rule: emptiness of `∧(s_i × t_i) ∧ ¬(s'_j × t'_j)` by the standard product decomposition, which is exponential only in the number of negations and rare in practice. Variadic tuples: add *rest* as a sequence type (`T*`) with the usual regular-type emptiness; names do not enter identity, so normalize by dropping names at construction.
4. **Functions: do not implement the full semantic arrow rule.** Following Luau and Elixir's pragmatic fallbacks: function types ordered by the mark and by contravariant parameters/covariant results; intersections of functions mean overload sets (kept, ordered); *unions of functions are kept as unions* (never merged); emptiness of a function type is only "has no never-domain trick"; disjointness of two function types is never asserted (conservative: may-overlap). This loses exact `~(A -> B)` reasoning, which no narrowing use needs (narrowing on "is a function of mark X" is a mark comparison).
5. **Type variables stay atoms.** An *unresolved inference variable* is a record of `[lower, upper]` intervals as in Luau's LTI/Simple-sub: lower bounds accumulate by union, upper bounds by intersection, and a query involving a variable is a *constraint* (add a bound) unless the call is a probe; probes must not mutate (matches the AGENTS.md "probes do not mutate" principle: Luau binds variables only at generalization and not during subtype checks). Bounded generic parameters inside a body are rigid atoms with upper bound = their trait bounds (a rigid `T: Num` is disjoint from nothing and subtype only of `Num`).
6. **Computed types** (`keyof`, mapped tuples, type-level match) reduce to the algebra *before* any query: reduce at construction when the input is ground; keep a deferred node when blocked on a variable (TypeScript's deferred conditional types, and the Typed Racket "no substitution into types without semantic justification" lesson). A type-level `match` on a union distributes over members (TypeScript distributive conditional) which in the algebra is just a map over the DNF members; non-exhaustive match arms use difference to compute the remaining set, which is the same engine as pattern exhaustiveness.
7. **Widening**: copy Scala 3's soft/hard union distinction: an inferred union at a binding site (`let x = if c {1} else {"a"}`) is "soft" and widened by a deterministic rule (literal to its base type; optionally join to a common trait); an annotation-written union is "hard" and kept. Never join via LUB-to-supertype (mypy) for `|` since nominal enums and `T | None` need exactness; joining is union, widening is the *separate* literal-to-base step.
8. **Narrowing** = intersect with the guard's *exact* denotation (then) or its *exact* complement (else), where each guard form declares both denotations (truthiness has an inexact one: Pyright's `float | None` case). Fact environment keyed by *places* (name, field chain, constant index); facts invalidated by writes to the place or its prefixes and by calls that may mutate captured/aliased state (Kotlin stability, Typed Racket ban, Flow invalidation). Istalang's value semantics and lifetimes may make aliasing sound by construction; confirm in the proposal (open question: do `live`/`durable` marks and futures introduce suspension points that must invalidate facts?).

**Why not the alternatives**: MLsub/Simple-sub give excellent inference but no negation or nominal reasoning (rules out narrowing and exhaustiveness); TypeScript-style ad hoc reductions are what the user wants to escape (order-dependent, unsound); full CDuce gives completeness but needs EXPTIME arrow reasoning and tallying for polymorphism, with no nominal shortcuts; Kotlin/Pyright prove that narrowing without a real negation is workable but leaks precision.

## 10. Minimum set of operations and laws

**Operations (all total, all pure):**
- Constructors that normalize: `union(...)`, `inter(...)`, `neg(T)` (or `diff(A,B)`), atoms (nominal, literal, base), constructor types (tuple, array, map, future, fn), `never`, `unknown`.
- `isEmpty(T)` (the single decision primitive, with a memo keyed by the interned normal form and a coinductive in-progress set for recursive types).
- Derived (defined once, via `isEmpty`): `isSubtype(A,B)`, `equiv(A,B)`, `disjoint(A,B)`, `isNever`, `isTop`, `exhausts(scrutinee, [patterns])`.
- Syntactic fast path before `isEmpty` (Luau): pointer/interned equality, `never <: T`, `T <: unknown`, member-of-union, equal constructor with equal arguments. A "yes" from it must always be sound.
- `substitute(T, σ)` rebuilds through the same constructors (never constructs a raw node).
- `reduce(computedType)` to normal form or a deferred blocked node.
- `widen(T)` (literal to base; soft union rule).
- `narrowBy(T, guard, positive)` as `inter(T, denotation)` and `inter(T, neg(denotation))`.
- For inference: `addLower(var, T)`, `addUpper(var, T)` with immediate check `lower <: upper` using `isSubtype` (non-mutating `canAdd` probe first), `resolve(var)` (lower bound if covariant-only, upper if contravariant-only, per Luau RFC), and a `join`/`meet` that are just `union`/`inter`.

**Laws (state as properties; fast-check them over generated types from a small universe of atoms):**
1. Lattice: commutativity, associativity, idempotence, absorption, identity (`never`, `unknown`) of `|` and `&`; distributivity `A & (B | C) = (A & B) | (A & C)`.
2. Complement: `A & ~A = never`, `A | ~A = unknown` (on closed families), De Morgan, `~~A = A`.
3. Order consistency: `A <: B iff A & B == A iff A | B == B iff isEmpty(A & ~B)`; reflexive, transitive, antisymmetric up to `equiv`.
4. Normal-form canonicity: `equiv(A,B)` implies `normalize(A)` and `normalize(B)` structurally equal (this is "one representation per meaning"); idempotent normalization; normalizing never changes the denotation (tested against a *brute-force finite-universe oracle*: enumerate values of small bounded domains, compare set membership; the Simple-sub random differential test is the template [S]).
5. Substitution commutes with the operations (`σ(A | B) = σ(A) | σ(B)`, same for `&`, `~` on ground σ) and preserves `<:` (monotone in covariant positions, anti-monotone in contravariant).
6. Narrowing soundness: for every concrete value `v : T` and guard `g`, if `g(v)` is true then `v ∈ narrowBy(T, g, true)`, else `v ∈ narrowBy(T, g, false)`; and the two branches partition `T` (union equals `T`, intersection is `never`) for exact guards.
7. Exhaustiveness agrees with brute force: `exhausts(T, ps)` iff every value of a bounded enumeration of `T` matches some pattern.
8. Inference monotonicity: adding a bound never widens the interval; a failed `canAdd` leaves no state; solving order of independent constraints does not change the result (confluence).
9. Termination/size: normalization has a cost cap with a conservative fallback (Luau "code too complex", TypeScript depth cap): on cap hit, answers must err toward *not subtype* / *not empty* (never claim emptiness or subtyping unsoundly), and the cap must surface as a diagnostic, not a silent result.

## 11. Open questions for the proposal
- Is `G<Never>` considered inhabited (empty array)? Decides whether `Array<A> & Array<B>` with disjoint A, B reduces to `never`.
- Are trait objects closed (all implementers known at compile time of a program) or open? Open means `~Trait` stays symbolic.
- Do suspension points (`await`, `live`/`durable` calls) invalidate narrowing facts for mutable places?
- Is the mark ordering a subtype relation on function types or a separate effect lattice? (Affects whether `~Fn<mark>` is expressible.)
- Do literal exclusion sets get a size cap, as with TypeScript's union limits?
