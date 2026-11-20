---
description: verified research — prior art for a sound type algebra (semantic subtyping, Elixir, Luau, TypeScript, Ceylon, Scala 3, MLsub, occurrence typing), what each offers and gives up, what fits Istalang, and where the preliminary scout was wrong; read when designing or reviewing the type-algebra proposal
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, research]
---

# Prior art for a sound type algebra (verified)

This file supersedes the leads in `prior-art.md` (the scout). Every claim carries one tag:

- **[V]**: verified this session in a primary source: a paper's extracted text, a spec, a design
  doc, or compiler source. The URL is given, with the line or section where it helps.
- **[Vs]**: verified only from an abstract, a search snippet or a summary of the page.
- **[I]**: my inference or judgement, not stated by a source.
- **[U]**: the scout's claim that I could not verify. It is kept only as a lead.

The papers were downloaded with curl and their text extracted with `pdftotext`. The unreadable
PDFs (Frisch et al., the Elixir papers, Typed Racket, Ceylon) all extracted cleanly. The MLsub
preprint returned 403, so Dolan's thesis was read instead. Ceylon's spec site is gone (it redirects
to Eclipse), so Ceylon rests on the OOPSLA paper.

## 0. Verdict in brief

1. **Every query reduces to emptiness** in the semantic family: `s ≤ t ⇔ s \ t ≃ 0` [V, Frisch
   JACM §5.4]. Narrowing is `t ∧ ⟦p⟧` and `t \ ⟦p⟧`. Exhaustiveness is `t ≤ ∨⟦pᵢ⟧`. Redundancy is a
   branch whose input is empty [V, Castagna essay §5.1]. Of all the systems below, only one with real
   difference answers these uniformly.
2. **The shape that fits Istalang is a CDuce-style engine restricted to the ground fragment**:
   - one component per constructor kind;
   - literal sets kept finite or cofinite, and Int literals as interval unions;
   - lazy BDDs, or plain DNF, for tuples and covariant nominal arguments;
   - functions as opaque, non-negatable atoms, ordered by a structural rule;
   - type parameters as opaque atoms that are never empty;
   - every question about an *inference* variable answered three-valued (yes / no / not yet).

   The reasons are in §5. [I]
3. **The scout dismissed algebraic subtyping wrongly.** MLstruct (OOPSLA 2022) already combines a
   Boolean algebra *with negation*, nominal class tags, matching on classes and principal inference.
   It pays for that in precision Istalang needs (§3.8).
4. **Performance is a representation problem, not an algorithm problem.** The fixes that worked in
   production were:
   - a cheap syntactic check first (Luau);
   - lazy unions (CDuce, then Elixir in three releases);
   - a partition by kind (CDuce, Elixir);
   - memo tables keyed by interned forms (TypeScript);
   - a fuel budget that ends in a diagnostic (Luau 0.698, TypeScript caps, Rust, Swift).
5. **Testing that found real bugs:**
   - random types checked against set laws;
   - a naive implementation run against the optimized one (Kent's tutorial; Simple-sub against
     MLsub on a million terms, which uncovered several bugs in MLsub);
   - a mechanized prototype (Luau's Agda model).

   No production checker documents a lattice-law property suite. Elixir has a 5,400-line suite of
   examples and none of properties.

## 1. Where the scout was wrong or incomplete

| # | Scout claim | Verdict | Evidence |
|---|---|---|---|
| 1 | Elixir's design paper "deliberately defers" parametric polymorphism | **Wrong.** The paper's system "is a polymorphic type system with local type inference" (`… when a: term(), b: term()`). What is deferred is the *shipped compiler's* signatures: the v1.20.5 docs ship inference only, with signatures as milestone 3. | [V] arXiv 2306.06391 lines 115–125, 368–380; [V] elixir.hexdocs.pm/gradual-set-theoretic-types.html |
| 2 | Elixir "tuples and lists use homogeneous approximations" | **Half wrong.** Tuples are precise and may be closed or open (`{:ok, binary(), ...}`). Lists are `list(a) = empty_list() ∨ non_empty_list(a)`. | [V] Elixir docs page above |
| 3 | Elixir lazy BDDs have a "third child", and "unions remained the bottleneck" | **Incomplete.** A node holds an atom and three children (constrained, uncertain, dual). A final "lazier BDD" step followed, after which "most projects now type check faster than in Elixir v1.18". The 2026-03-18 note removes the equal-node special cases of *difference*. | [V] elixir-lang.org/blog/2025/12/02/lazier-bdds-for-set-theoretic-types/ |
| 4 | Strong-arrows blog at `/strong-arrows-gradual-set-theoretic-types/` (404) | **Wrong URL.** It is https://elixir-lang.org/blog/2023/09/20/strong-arrows-gradual-typing/ | [Vs] search |
| 5 | Elixir "tests not documented" | **Incomplete.** `descr_test.exs` has 5,402 lines of example tests (union, intersection, difference, subtype, `empty?`, `disjoint`) and a `describe "performance"` block of blow-up regressions. No property tests were found. | [V] github.com/elixir-lang/elixir lib/elixir/test/elixir/module/types/descr_test.exs |
| 6 | Full semantic subtyping is "EXPTIME [M]" | **Not in the JACM paper.** The paper proves decidability through simulations and points to Frisch's thesis for the algorithms. What is verified: the product rule ranges over every subset `N′ ⊆ N` of the negated products, and the arrow rule over subsets of `P`, so it is exponential in the number of literals. XDuce's inclusion (tree automata) is EXPTIME-complete. | [V] JACM §6.2, §6.9; [V] Castagna LMCS 2020 eq. 4.7–4.8; [Vs] Hosoya–Vouillon–Pierce TOPLAS 2005 abstract |
| 7 | "MLsub/Simple-sub: no negation, no nominal ⇒ rules out narrowing and exhaustiveness" | **Misses MLstruct.** It has a Boolean algebra with `¬`, nominal class tags with `#C₁ ∧ #C₂ ≡ ⊥` for unrelated classes, matching on classes, and principal inference without backtracking. | [V] MLstruct (OOPSLA 2022) §2.2, §3.3 |
| 8 | "Istalang generics are mostly invariant" | **Wrong.** Variance is derived per declaration. `Array<gives T>` is covariant, `Map<K, gives V>` covariant in `V`, tuples covariant. Only handles are always invariant. Covariant, product-like reasoning is therefore the common case. | [V] `research-raw/forms.md` §2.3, §2.5 |
| 9 | Flow invalidates a refinement "on any function call" | **Wrong today.** "A bare call does not, on its own, drop a refinement on a local binding". Calls drop property refinements, and closure-captured bindings the call could invoke. | [V] flow.org/en/docs/lang/refinements/ |
| 10 | Pyright: member-access narrowing "not invalidated by calls" [F]; synthesizes `<subclass of A and B>` | **Not found in the current docs.** The docs describe class-pattern narrowing to "a subclass that satisfies both types" for runtime-checkable protocols. The `<subclass of …>` rendering is mypy's. | [V] pyright docs/type-concepts-advanced.md |
| 11 | Effective TypeScript's "five turtles" means "the checker cannot check its own assumptions" | **Unsupported.** The article says the author never found the source of the joke. | [V] effectivetypescript.com/2021/05/06/unsoundness/ |
| 12 | Luau negation is "internal, no surface syntax" | **Outdated.** The RFC proposes surface `~T`, restricted to *testable* types (singletons, primitives, classes). Negating a structural type or a generic is an error. | [V] luau-lang/rfcs docs/negation-types.md |
| 13 | Law "`equiv(A,B)` ⇒ `normalize(A)` and `normalize(B)` are structurally equal" | **Not achievable** for products, functions or recursion with DNF or BDDs. Only the base components (finite/cofinite tag sets, interval unions) have a unique representation. `(Int,Int) ∨ (Int,String)` and `(Int, Int∨String)` are different BDDs with one meaning. Equivalence must go through emptiness. | [V] Castagna LMCS 2020 §4.3 ("this representation is unique" for base types only); [I] for the counterexample |
| 14 | "Systems that ship (Luau, Elixir, TS, Scala) all treat unresolved variables as opaque atoms" | **Elixir ships no type variables yet** (milestone 3). The rest holds for rigid parameters. For *unresolved inference* variables, Luau keeps bounds and never binds during a subtype check. | [V] Elixir docs; [V] Luau LTI RFC |
| 15 | TypeScript unions depend on creation order "in older versions" | **Confirmed and extended.** TS 5.8 still sorts constituents by type id (creation order). typescript-go (TS 7) sorts with a deterministic structural `CompareTypes` (flags, names, file index, source position). | [V] TS v5.8.3 checker.ts:17428; [V] typescript-go internal/checker/utilities.go:415 |
| 16 | Typed Racket `restrict`/`remove` [M] | **Confirmed, with nuance.** `remove(τ,σ)` drops only the union members that are subtypes of σ, so it over-approximates the difference. `restrict(τ,σ)` returns σ when τ is not a subtype of it. | [V] ICFP 2010 Fig. 9 |
| 17 | Ceylon: "interfaces never prove disjointness" | **Unverified.** The paper only assumes "a decidable and sound, but not necessarily complete" disjointness relation on classes. | [V] empower §6.2 |
| 18 | Scala's exhaustiveness is a space engine "known-incomplete for generics" | **The engine is confirmed** (Liu, SCALA 2016, which Dart also cites). **The incompleteness is unverified.** | [Vs] infoscience.epfl.ch/record/225497; [V] Dart exhaustiveness.md |

Also missing from the scout:

- MLstruct, Dart's and Rust's exhaustiveness engines, and Scala's match-type spec (SIP-56).
- TypeScript's three-valued deferral of conditional types.
- Rust's "type must be known at this point".
- Kotlin's postponed (builder) variables.
- Swift's constraint solver, which ranks overloads by counting conversions.
- Elixir's "surely / possibly accepted" types for inexact tests.
- Kent's implementation tutorial.
- Castagna's tutorial (LMCS 2020): the canonical recipe, with memo tables, BDDs, lazy unions and
  the partition by kind.

All of these are covered below.

## 2. Sources read

| Source | URL | Read |
|---|---|---|
| Frisch, Castagna, Benzaken, *Semantic subtyping*, JACM 55(4) 2008 | https://www.irif.fr/~gc/papers/semantic_subtyping.pdf | full text |
| Castagna, *Covariance and contravariance: a fresh look* (LMCS 16(1) 2020; §4 is an implementation tutorial) | https://www.irif.fr/~gc/papers/covcon-again.pdf | §4 |
| Castagna, *Programming with union, intersection, and negation types* (essay) | https://arxiv.org/abs/2111.03354 | §3.3, §4.1, §4.2.5, §5.1 |
| Kent, *Down and dirty with semantic set-theoretic types* | https://pnwamk.github.io/sst-tutorial/ | full |
| Castagna, Duboc, Valim, *Design principles of the Elixir type system* | https://arxiv.org/abs/2306.06391 | §1–2 |
| Castagna, Duboc, *Guard analysis and safe erasure gradual typing* | https://arxiv.org/abs/2408.14345 | §2 |
| Elixir *Lazier BDDs* blog; v1.20.5 docs; `descr.ex` and its tests | links in §1 | full |
| Luau semantic subtyping blog; LTI RFC; negation RFC; cast-by-inhabitance RFC; releases 0.675 and 0.698 | https://luau.org/news/2022-10-31-luau-semantic-subtyping/, https://rfcs.luau.org/local-type-inference.html, https://github.com/luau-lang/rfcs/tree/master/docs, https://github.com/luau-lang/luau/releases | full |
| TypeScript checker v5.8.3 source; typescript-go source; TS 2.1 and 3.9 release notes; design goals | https://github.com/microsoft/TypeScript/blob/v5.8.3/src/compiler/checker.ts, https://github.com/microsoft/typescript-go | named functions |
| Muehlboeck, Tate, *Empowering union and intersection types*, OOPSLA 2018 (Ceylon) | https://users.cecs.anu.edu.au/~fabian.muehlboeck/papers/empower-oopsla18.pdf | §2, §4.1, §6 |
| Scala 3 reference: union types, union-types spec, match types; SIP-56 (match types spec) | https://docs.scala-lang.org/scala3/reference/new-types/union-types-spec.html, …/match-types.html, https://docs.scala-lang.org/sips/match-types-spec.html | full |
| Dolan, *Algebraic subtyping* (thesis 2016) | https://www.cs.tufts.edu/~nr/cs257/archive/stephen-dolan/thesis.pdf | ch. 1 |
| Parreaux, *Simple essence of algebraic subtyping*, ICFP 2020 | abstract via Crossref, doi 10.1145/3409006 | abstract |
| Parreaux, Chau, *MLstruct*, OOPSLA 2022 | https://lptk.github.io/files/[v8.0]%20mlstruct.pdf | §2–3 |
| Kotlin spec, type inference and smart casts | https://kotlinlang.org/spec/type-inference.html | relevant sections |
| Pyright docs (type-concepts-advanced, mypy-comparison); PEP 742 | https://github.com/microsoft/pyright/tree/main/docs, https://peps.python.org/pep-0742/ | relevant sections |
| Tobin-Hochstadt, Felleisen, ICFP 2010; Typed Racket guide; Fu, Angiuli, Tobin-Hochstadt (arXiv, Sept 2026) | https://www2.ccs.neu.edu/racket/pubs/icfp10-thf.pdf, https://docs.racket-lang.org/ts-guide/occurrence-typing.html, https://arxiv.org/abs/2609.16299 | relevant sections |
| Dart 3 exhaustiveness spec | https://github.com/dart-lang/language/blob/main/accepted/3.0/patterns/exhaustiveness.md | relevant sections |
| rustc `rustc_pattern_analysis` (usefulness.rs, lib.rs); rustc `structurally_resolve_type` | https://github.com/rust-lang/rust | doc comments |
| Swift type checker design doc | https://github.com/swiftlang/swift/blob/main/docs/TypeChecker.md | constraints, solving, performance |

## 3. Systems: what each offers, gives up, and how it fits Istalang

### 3.1 Semantic subtyping (CDuce): the reference model

- **Model** [V, JACM §2]. A type denotes a set of values. `≤` is inclusion. Connectives are
  `∨ ∧ ¬`, and difference is `∧¬`.
  - The JACM paper lists its payoff. Subtyping is complete with respect to the set reading: "when
    t ≤ s does not hold, it is possible to exhibit an element … (this property is used in CDuce to
    return informative error messages)".
  - Transitivity and the distributivity laws come for free.
  - A syntactic system silently loses any distributivity rule it forgets, such as
    `(t1∨t2)→s ≃ (t1→s)∧(t2→s)`.
- **Algorithm** [V, Castagna LMCS 2020 §4.2], the canonical recipe:
  1. Turn `S ∧ ¬T` into DNF.
  2. Split each conjunction by constructor kind. Two different kinds in positive position make it
     empty. A positive atom of one kind against a negative of another drops the negative.
  3. For base kinds, decide directly: tags by set membership, intervals by bounds.
  4. For products, check emptiness for **every** `N′ ⊆ N`:
     `∧S₁ ≤ ∨_{N′}T₁  or  ∧S₂ ≤ ∨_{N∖N′}T₂`.
  5. For arrows, find some `T₁→T₂ ∈ N` with `T₁ ≤ ∨S₁`, and then check over the subsets of `P`.
  6. Memoize: "we have recursive types so we memoize intermediate results … we memoize the type and
     decompose it". This is coinduction: an emptiness query in progress is assumed to hold.
- **Representation** [V, LMCS §4.3]:
  - A type is a record with one field per kind (`tags`, `ints`, `prod`, `arrw`). Every operation is
    applied field by field.
  - Tags are a finite set plus a polarity flag (finite or cofinite).
  - Ints are a finite union of disjoint intervals.
  - Products and arrows are BDDs with lazy unions.
  - "This representation is unique" holds for the base fields only (row 13 above).
  - Recursion can occur only inside product and arrow atoms, so contractivity holds by construction.
- **Polymorphism** [V, essay §3.3].
  - Read naively, "a type with variables is the set of all its ground instances", subtyping is
    "both untreatable and counterintuitive".
  - Castagna and Xu's convex models solve this, with variables read as labels on values:
    - "a type is empty if and only if all its instances are empty";
    - a variable is never empty;
    - `α ∧ Int` is not empty;
    - one variable is below another only if they are the same variable;
    - subtyping is preserved by substitution.
- **Inference** [V, essay §4.1.2, §4.2.5].
  - Instantiation needs *tallying*: find every σ with `tσ ≤ t′σ`. It is decidable, but the answer
    is a *set* of incomparable substitutions. For example, `(α1×α2)σ ≤ (β1×β2)σ` has three of them.
  - The full framework "cannot be effectively implemented". The effective restrictions are three:
    - explicitly typed polymorphism, which gives up reconstruction;
    - Hindley–Milner, which gives up intersections of arrows, i.e. overloading;
    - a monomorphic system with union elimination, which gives up polymorphism.
- **Gives up:**
  - cost: exponential product and arrow rules;
  - a principal answer once variables are solved;
  - ergonomics: e.g. `(never) → A ≤ (never) → B` for any(A) and B (Luau rejects this, §3.4).
- **Fit for Istalang** [I]. Adopt the ground fragment as the meaning of types, and the per-kind
  record plus finite/cofinite literal sets as the representation. Skip tallying and the semantic
  arrow rule: Istalang annotates generic signatures and has explicit overloads, so the third
  restriction (union elimination) is never needed.

### 3.2 Elixir: the same engine under production load

- **Representation** [V, `descr.ex` header]:
  - "Types are represented as maps of non-overlapping unions. A bitmap is used to represent
    non-divisible types". This is CDuce's partition by kind.
  - BDD nodes carry an `:erlang.phash2` hash.
  - `empty?` threads a `seen` map as an *argument*. It is the coinductive assumption set, passed
    functionally, with no global mutable memo.
- **History** [V, *Lazier BDDs* blog]:

  | Release | Representation | What happened |
  |---|---|---|
  | v1.17–1.18 | DNF | intersections are "Cartesian products" that blow up; unions accumulate duplicates |
  | v1.19 | BDDs, ordered by Erlang's total term order | inference of anonymous functions brought negations, and "some projects [took] minutes to compile"; BDDs then "traded faster intersections/differences for slower unions" |
  | v1.19 RCs | lazy BDDs for function types | some projects still took minutes |
  | later | lazier BDDs for all types | "most projects now type check faster than in Elixir v1.18" |

  A note dated 2026-03-18 removes special cases that "led to a performance degradation in Elixir
  v1.20".
- **Guards** [V, arXiv 2408.14345 §2]. A test that no type expresses exactly (e.g. "the first two
  tuple elements are equal") gets two types:
  - a **surely accepted** type, an under-approximation;
  - a **possibly accepted** type, an over-approximation.

  A clause is typed with *possibly(clause) ∖ ∪ surely(earlier clauses)*. Exhaustiveness asks
  domain ≤ ∪ surely. Redundancy is an empty clause input. When the two types coincide the test is
  exact. A footnote explains why both are needed: the best approximation in either direction may not
  exist, because types are closed only under *finite* unions.
- **Tuples and maps** [V, docs]:
  - closed tuples and open tuples `{t1, t2, ..}` ("at least two elements");
  - maps that are closed by default, open with `...`, with `if_set` for optional keys;
  - lists as `empty_list ∨ non_empty_list(a)`.
- **Gives up:** soundness is gradual (`dynamic()`, strong arrows), and Istalang does not need that.
  Signatures and type variables have not shipped.
- **Fit for Istalang** [I]:
  - **Guards: adopt.** Generalize every narrowing test to a (surely, possibly) pair. Exact patterns
    give equal pairs. Inexact tests (`x == 1.0` against a float-carrying union, a guard expression,
    truthiness if Istalang ever has it) give unequal ones. That makes Pyright's one-sided truthiness
    and Typed Racket's "one-sided propositions" one rule instead of a special case.
  - **Open tuples: adopt.** Elixir's open tuple is the precedent for proposal 12's variadic tuples
    as a product with a rest component.
  - **Arrays: adopt.** Read `Array<T>` as `empty ∨ non_empty(T)`. This settles the scout's open
    question: `Array<A> ∧ Array<B>` with disjoint `A`, `B` is `Array<Never>` (the empty array),
    not `⊥`.

### 3.3 Luau: semantic subtyping retrofitted onto a shipping checker

- **Normalization** [V, blog]. A normal form is a union of normalized nil, number, boolean,
  ⋯, and function parts.
  - The function part is "either never or an intersection of function types".
  - Mismatched primitive intersections become `never`.
  - A union of functions is *merged* into one overload: `((A)→B) ∨ ((C)→D)` becomes `(A∧C) → (B∨D)`.
  - Luau consciously drops the set-theoretic reading of functions, including the `(never) → A`
    rule.
- **Performance** [V, blog]:
  - Eager normalization made some code go "from typechecking in less than a minute to running
    overnight", because normalization turns pointer-identical types into ones that are equal but
    not identical, which defeats the cheap reflexivity check.
  - **The fix:** run the syntactic algorithm first and normalize "only if the syntactic algorithm
    fails". A syntactic yes is sound.
  - Types are cached, and the checker gives up with "Code Too Complex" when the cache grows too
    large.
  - Subtyping is NP-hard: graph colouring reduces to it through overloaded functions.
- **Fuel** [V, release 0.698, 2025-10-31]: "fuel-based limits for normalization … in lieu of trying
  to check static limits on the size of its inputs. This may result in seeing more 'code too
  complex' errors but should dramatically reduce the number of cases where Luau becomes unresponsive
  and uses several gigabytes of memory."
- **Inference** [V, LTI RFC]:
  - A free type is an interval, starting at `never <: 't <: unknown`. Lower bounds grow as values
    flow in, and upper bounds shrink.
  - "We never bind free types when dispatching a subtype constraint … We only bind free types
    during generalization."
  - At generalization, a type that occurs only covariantly becomes its lower bound, only
    contravariantly its upper bound, and with no bounds a generic. Both polarities would need
    bounded generics, which the RFC leaves out.
  - Assignments after the declaration widen the type: `local x = nil` followed by assignments of
    `41` and `"fourty one"` gives `number | string | nil`.
  - Release 0.675 (2025-05-27): "generalize types as soon as the last constraint relating to them is
    finished", to cut down `*blocked*` types.
- **Negation** [V, RFC]:
  - The basis set is `unknown`, *not* `any`. Otherwise `~~any` fails to come back to `any`, and
    "`~*error*` is `*error*`".
  - Only testable types can be negated; negating a generic is illegal.
  - Refinement produces cofinite sets such as `string & ~"a"`.
- **Casts** [V, inhabitance RFC]. `e :: T` is an error iff `typeof(e) & T` is uninhabited. With
  `noop(e :: never)` in a final `else`, this doubles as a user's static exhaustiveness check.
- **Testing** [V, blog]: an Agda prototype (github.com/luau-lang/agda-typeck) gave unit tests and
  mechanized checks. Performance problems surfaced only in production.
- **Fit for Istalang** [I]. Adopt:
  - the syntactic check before the semantic one;
  - fuel that ends in a diagnostic;
  - "only testable types are negatable" (Istalang's `is` can test nominal types, variants,
    literals and primitives, never function shapes);
  - variables bound only when settled;
  - error-type absorption under negation, since Istalang has an `error` kind that unions absorb
    (`forms.md` §2.7).

### 3.4 TypeScript: a syntactic system with ad hoc reductions

All of the following is read in v5.8.3 `checker.ts`:

- **Union reduction** [V]:
  - `getUnionType` defaults to `UnionReduction.Literal`, which drops literals subsumed by their
    base.
  - `UnionReduction.Subtype` (`removeSubtypes`, line 17455) is quadratic and cached in
    `subtypeReductionCache` by the id of the type list.
  - It first rejects pairs whose unit-typed discriminant properties differ.
  - After 100,000 checks it estimates the rest: past 1,000,000 it reports "Expression produces a
    union type that is too complex to represent". The comment notes this "caps union types at 1000
    unique object types".
- **Intersections** [V]:
  - Distributing `X & (A|B) & (C|D)` checks the cross-product size first: 100,000 or more is an
    error (`checkCrossProductUnion`).
  - With three or more constituents it divides and conquers `(A&B)&(C&D)`, because "intersections
    of unions often produce far smaller unions … due to some intersections becoming never".
  - Since 3.9, an intersection whose discriminants conflict reduces to `never`
    (`isDiscriminantWithNeverType`; PR #36696 [V, 3.9 notes]).
- **Narrowing** [V, `getNarrowedTypeWorker`, l. 29322]:
  - The true branch maps over the candidate's constituents, keeping the more specific of each
    related pair. If nothing relates, a generic constituent whose constraint relates is intersected
    with the candidate (`T & C`). The last resort is `type & candidate`.
  - The false branch *filters* the declared type's constituents, removing those that are subsets of
    the true-branch type. There is no negation type, so a non-union declared type keeps its whole
    type in the false branch.
  - Results are cached by `(type id, candidate id, assumeTrue, checkDerived)`.
- **Conditional types are three-valued** [V, `getConditionalType`, l. 19116]:
  - **Definitely false**: the *permissive* instantiations (variables → wildcard) are not assignable,
    so "no instantiations will be".
  - **Definitely true**: the *restrictive* instantiations (variables with constraints erased) are
    assignable. The restriction stops `T extends {x:any}` from wrongly resolving.
  - **Otherwise** the type is deferred.
  - Tail-recursive resolution stops at 1,000 steps.
  - Instantiation stops at depth 100 or 5,000,000 instantiations per statement (l. 20365).
- **Widening** [V, 2.1 notes]. A `const` initializer gets a *widening* literal type; a `let` takes
  its widened base. An explicit literal annotation gives a *non-widening* literal. Provenance, not
  the value, decides.
- **Later-use inference** [V, 2.1 notes]. An unannotated `let x;` or `let x = []` *evolves* with
  each later assignment, `push` or index write. Its type at a read is the merge of the preceding
  writes along the control flow. It is refused in a nested function, where the type "cannot be
  determined".
- **Ordering** [V]:
  - Union constituents are sorted by type id (l. 17428), i.e. creation order.
  - typescript-go replaces this with a deterministic `CompareTypes` (utilities.go:415).
  - Intersections keep written order "so that overload resolution … can be deterministic"
    (checker.go:26170).
- **Gives up** [V, design goals]: the non-goal "Apply a sound or 'provably correct' type system". Of
  the unsoundness sources listed by Effective TypeScript [V], "function calls don't invalidate
  refinements" is the one that bears on narrowing.
- **Fit for Istalang** [I]:
  - **Adopt:**
    - the three-valued conditional with permissive/restrictive instantiation, for type-level
      `match` on open types;
    - provenance-based literal widening;
    - memoization keyed by interned ids;
    - a cap that ends in a diagnostic;
    - a *deterministic* atom order, by qualified name, never creation order.
  - **Reject:** filter-only negative narrowing and quadratic subtype reduction as the
    normalization.

### 3.5 Ceylon: union and intersection integrated into a nominal checker

- **What Ceylon wanted, all encoded as subtyping** [V, empower §2]:
  - principal types;
  - disjointness: `C ∩ C′ <: ⊥` when neither class inherits the other, which is sound under single
    inheritance;
  - null safety, via `T? = T ∪ Null` and `filterNulls: Iterable<E∩Object>`;
  - exhaustive `switch`, via `C⟨τ⟩ <: C₁⟨τ⟩ ∪ … ∪ Cₙ⟨τ⟩` when `C of C₁…Cₙ`;
  - flow typing, by intersecting a variable's type with the tested type, which "loses [no] other
    information".
- **Principal instantiation** [V, §2, §6.3]: `C⟨τ⟩ ∩ C⟨τ′⟩ <: C⟨τ∩τ′⟩` for covariant `C`, and
  `<: C⟨τ∪τ′⟩` for contravariant `C`. The paper notes this is unsound with C#-style
  multiple-instantiation inheritance; Java and Ceylon forbid it.
- **Technique** [V, §4.1]. Transform only the left-hand side to DNF ("integrate" distributivity),
  then extend with intersectors (disjointness, enumerated cases). Decidability is proven.
- **Disjointness** [V, §6.2] needs only "a decidable and sound, but not necessarily complete"
  relation between classes.
- **Gives up** [I]: there is no negation, so no difference. The exhaustiveness check is subtyping
  against the union of cases, and branch types come from intersection only.
- **Fit for Istalang** [I]. Istalang's nominal structs have one instantiation per value and no
  inheritance, so `C<A> ∧ C<B> = C<A∧B>` for covariant arguments is sound. Its enums are closed
  like `of`. The sound-but-incomplete disjointness relation is the right contract for the
  conformance oracle that `any(Trait)` needs.

### 3.6 Scala 3: unions, joins, and match types

- **Unions** [V, union-types spec]:
  - `A ≤ A|B`; `A ≤ C ∧ B ≤ C ⇒ A|B ≤ C`; `&` distributes over `|`. The least upper bound of a set
    of types *is* their union.
  - **Join**: "the smallest intersection type of base class instances". The **visible join** drops
    transparent traits and classes.
  - A **hard** union is written in the source. A **soft** union "arises from type checking an
    alternative of expressions". When inferring the type of a `val`, `var` or `def`, or a type
    argument not bounded above by a union, a soft union becomes its visible join.
  - So `if c then name else password` infers `ID`, not `UserName | Password` [V, union-types page].
- **Match types** [V, reference and SIP-56]:
  - A case reduces if `S <: Pᵢ`. It is skipped only if `S` is *provably disjoint* from `Pᵢ`.
    Otherwise reduction is **stuck**, which is not an error.
  - An empty scrutinee such as `String & Int` does not reduce.
  - Every position in a match type is invariant.
  - Disjointness rests on class facts:
    - single inheritance, `final`, `sealed` children;
    - distinct constants and enum cases;
    - abstract types judged through their upper bounds;
    - `Foo[Int]` and `Foo[String]` disjoint for invariant `Foo`, while a covariant parameter needs a
      field of that type to count.
- **SIP-56's motivation** [V]. The old reduction "is not specified, and its implementation is by
  nature not specifiable", depended on the inference black box, and broke the property "**if X
  reduces to R and Y <: X, then Y should reduce to R**". Patterns are now restricted to *legal*
  ones; an illegal pattern is an error.
- **Termination** [V]: cycles are found by "turning selected stack overflows into type errors", with
  "Recursion limit exceeded".
- **Gives up:** there is no negation. Exhaustiveness uses a separate space engine (§3.10).
- **Fit for Istalang** [I]:
  - The spec already separates a total `union` from a partial `join` (`spec-and-proposals.md` §0.2).
    Scala shows join as a *policy* layered on union, decided by where the type is inferred. Keep it
    out of the algebra.
  - Istalang's type-level `match` already has a three-valued matcher (`'match' | 'fail' |
    'undecided'`, `consumers.md`). SIP-56 provides:
    - its reduction law: monotone under subtyping and substitution, which fast-check can test;
    - "skip a case only if provably disjoint";
    - a legal-pattern restriction for patterns whose stability can't be guaranteed.

### 3.7 Algebraic subtyping: MLsub, Simple-sub, MLstruct

- **Dolan** [V, thesis ch. 1]:
  - Types are "a coproduct of distributive lattices". The aim is *extensibility*: "no typeable
    program becomes untypeable by the addition of new types".
  - He rejects *vacuous reasoning* such as `τ_fun ⊓ τ_rec ≤ bool`. More importantly, he rejects
    reading type variables by quantifying over ground types, because it "assume[s] a closed world":
    Pottier's example `(⊥→⊤)→⊥ ≤ (α→⊥) ⊔ α` holds over the ground types but fails once a new
    function type is added.
- **Simple-sub** [Vs, abstract]: under 500 lines. "An experimental evaluation of Simple-sub against
  MLsub on a million randomly-generated well-scoped expressions, showing that the two systems agree
  … our evaluation uncovered several bugs" in MLsub.
- **MLstruct** [V, §2–3]:
  - **Algebra:** the connectives form a Boolean algebra. `#C₁ ∧ #C₂ ≡ ⊥` for unrelated classes,
    as in Ceylon.
  - **Inference:**
    - Each variable has lower and upper bounds, with the invariant "the union of all lower bounds …
      remains a subtype of the intersection of all its upper bounds".
    - A cache of in-progress constraints handles cycles, which terminate because types are regular.
    - Decomposition is *lossless*.
    - Negation makes constraints on variables solvable: `τ₁ ≤ τ₂ ∨ α` ⇒ `τ₁ ∧ ¬τ₂ ≤ α`, and
      `α ∧ τ₁ ≤ τ₂` ⇒ `α ≤ τ₂ ∨ ¬τ₁`.
    - Rigid variables (skolems) become **flexible nominal tags**, which "coexist with unrelated tags
      without reducing to ⊥". Trait tags are encoded the same way.
  - **Gives up, to stay principal:**
    - intersections can't encode overloading, by the non-set-theoretic rule
      `(τ₁→τ₂) ∧ (τ₃→τ₄) ≤ (τ₁∨τ₃) → (τ₂∧τ₄)`;
    - `{x:τ₁} ∨ {y:τ₂} ≡ ⊤`, and `List[Int] ∨ List[Str]` is identified with `List[Int∨Str]`;
    - no `{x:⊥} ≤ ⊥`;
    - only regular class definitions.
- **Fit for Istalang** [I]:
  - **Adopt** the bounds invariant, the in-progress cache, and the negation trick if inference ever
    has to solve against unions.
  - **Adopt** the *flexible tag* treatment for rigid type parameters and for `any(Trait)`. It is the
    same answer as Castagna–Xu's "a variable is never empty and `α ∧ Int ≠ ∅`" and Dolan's "no
    closed-world quantification".
  - **Reject** the precision-losing identifications. Istalang's unions of nominal and literal
    members, and its exhaustiveness, need `Array<Int> | Array<String>` kept apart from
    `Array<Int | String>`.

### 3.8 Narrowing systems

- **Kotlin** [V, spec, smart casts]:
  - The facts are `P × N` pairs ("definitely has" / "definitely does not have"). Join is
    `LUB(P) × GLB(N)`, meet `GLB(P) × LUB(N)`.
  - The smart-cast type is `typeOf(e) & P & approxNegationType(N)`, where the approximation is `Any`
    if `Nothing? <: N` and `Any?` otherwise. There is no negation type.
  - Narrowing needs a **stable** sink: an immutable local or property without delegation or a custom
    getter; an effectively immutable local `var` with no nested redefinition; immutable properties
    of stable values in the same module.
  - Loop bodies don't propagate facts outwards, except for `while(true)` and `do-while`.
  - Must-alias ("bound") smart casts are implementation-defined.
  - A smart-cast type feeds overload resolution and inference, *except* a direct property
    declaration (`var c = a` keeps the declared type).
- **Pyright** [V, docs]:
  - It narrows names, member chains, `x[int]` and `x["lit"]`.
  - Assignment narrows within the declared type (`float|str|complex` assigned an `int` reads as
    `int`).
  - Merges are *unions*, never joins. "Mypy typically uses a 'join' … discards valuable type
    information."
  - `Any` is not narrowed on assignment. Truthiness narrows one side only (`float|None`: `0.0`
    reaches the else branch).
  - Implied-else exhaustion applies only to annotated simple names, "because this functionality
    would otherwise have significant impact on analysis performance".
  - Narrowing a TypeVar gives a "conditional type" shown with `*` (an intersection with the
    variable).
  - Overload choice expands union arguments and stops at 64 signatures, to avoid "a combinatoric
    explosion" (e.g. 10⁴).
- **PEP 742** [V]: `TypeIs[R]` narrows to `A ∧ R` and, in the negative branch, to `A ∧ ¬R`. It
  needs the guard to be exact (true iff the value is an `R`; otherwise "unsound type checking that
  checkers can't detect"). Checkers are to approximate as they do for `isinstance`.
- **Typed Racket** [V]:
  - Propositions (`x ∈ τ`, `x ∉ τ`, `∧ ∨ ⊃`) are attached to types. Updates go through object paths
    such as `car x`.
  - Accessors of immutable structs narrow. A variable that is ever `set!` never narrows ("concurrent
    modification"); the workaround is a `let`.
  - [V, Fu–Angiuli–Tobin-Hochstadt 2026] "The fundamental challenge of substitution into types
    resulted in multiple flaws in the formalism and the syntactic type soundness theorem of
    [ICFP 2010]. These flaws are replicated in several other papers … and also surface as a
    soundness bug in Typed Racket itself". They repair it with a semantic proof, step-indexed
    logical relations formalized in Lean.
- **Flow** [V]: refinements are dropped only when intervening code could change the refined
  location (row 9). The workaround is to bind the value to a `const` before the call.
- **Fit for Istalang** [I]:
  - Proposal 19 narrows only `const`s, by-value parameters, pattern bindings and field/position
    paths from them, "since a value is copied whole (§7.2)". `let`s, `&` parameters, handle reads,
    indexes and calls never narrow. That is Kotlin's stability rule, satisfied *by construction*, so
    the algebra needs no invalidation machinery.
  - The Typed Racket lesson still applies to computed types: a narrowed fact must change only the
    *reading* of a name, never be substituted into another type (e.g. a `keyof` of the narrowed
    name's type that was reduced earlier). Proposal 19 already says narrowing "never moves a value".

### 3.9 Exhaustiveness engines

- **Castagna essay §5.1** [V]: `⟦p⟧` is the accepted type of a pattern; branch `i` is typed with
  `t ∧ ⟦pᵢ⟧ ∖ ∨_{j<i}⟦pⱼ⟧`. Exhaustive iff `t ≤ ∨⟦pᵢ⟧`; a branch never typed is redundant.
  Exhaustiveness is *one* emptiness query.
- **Rust** [V, usefulness.rs]:
  - It uses Maranget's usefulness algorithm, adapted. "Computing exhaustiveness is NP-complete,
    because we can encode a SAT problem."
  - Speed comes from *constructor splitting*: integer ranges grouped by the arms that match them,
    non-matching variants grouped together ("crucial to having exhaustiveness run in reasonable
    time" [V, rustc-dev-guide]).
  - Relevancy turns a 2ⁿ case (#118437) into a linear one.
  - It stops at a `complexity_limit` with an error.
  - Constants that can't become patterns are `Opaque` and "do not participate in exhaustiveness".
  - The engine is a crate generic over a `PatCx` trait, so rust-analyzer shares it.
- **Dart 3** [V, exhaustiveness.md]:
  - It uses Maranget's algorithm "modified to handle subtyping", with Liu's *spaces* (a type,
    restrictions and properties).
  - Exhaustiveness runs after inference.
  - Only `sealed` types expand, because "compile errors in a file should be determined solely by
    the files that file depends on". A whole-program closed world would let a downstream subclass
    break an upstream switch.
  - Generic type parameters are *over-approximated*: a contravariant one by `Never`, otherwise by
    its bound or by `Object?`, "to calculate exhaustiveness soundly even … [when] concrete
    instantiations aren't known".
- **Fit for Istalang** [I]:
  - With a difference operator, exhaustiveness and the "remaining type" (§11.3) are the same
    emptiness query, so Maranget's matrix is unnecessary.
  - Adopt Rust's *grouping* idea as the representation itself: interval unions for Int literals,
    variant sets for enums.
  - Dart's modularity argument is the deciding input for whether `any(Trait)` is closed (§6, Q1).

### 3.10 Later-use inference and overload choice

- **Rust** [V, `structurally_resolve_type`]. Before structure is needed (method lookup, field
  access), resolve the variable after selecting the pending obligations
  (`deeply_resolve_ignoring_regions_with_obligations`). If it is still a variable, emit E0282 "type
  annotations needed" and continue with the error type.
- **Kotlin builder inference** [V]. A lambda receiver's type arguments are *postponed variables*
  until the body is processed. "Any attempt to use an expression with type which is a postponed type
  variable is a compile-time error." Otherwise, inference processes statements "strictly in the
  order of their appearance … the type of property in statement S1 … cannot be inferred based on
  how S1 is used in S2".
- **TypeScript's evolving arrays and Luau's free types**: §3.4 and §3.3.
- **Swift** [V, TypeChecker.md]:
  - It distinguishes Bind, Equal, Subtype and **Conversion** constraints. Its subtype relation "is
    [not] transitive": `X < Optional<X>` and `Optional<X> < any(P)` don't give `X < any(P)`.
  - Overloads are disjunctions explored in *solver scopes* whose data structures have "reversible
    operations". A guess for a variable starts at the join of the types below it, then falls back to
    supertypes.
  - Literals default (`Int`) only when nothing else decides them.
  - Solutions are ranked by a **score vector** that counts, among others, value-to-optional
    conversions, collection conversions and literals of non-default types.
  - The constraint graph splits a system into independent connected components.
  - Overload resolution is NP-hard (in Swift and C#, per the Swift generics book). The cap is
    `-solver-memory-threshold`, ending in "the compiler is unable to type-check this expression in
    reasonable time".
- **Fit for Istalang** [I]. The spec's first finding is that "overload ranking … depend[s] on which
  kind of conversion a fit takes" (`spec-and-proposals.md` §0.1). Swift is the precedent:
  - keep the algebra's `≤` (set inclusion) apart from `fit` (which may rebuild a value);
  - rank candidates by counting conversions, as a separate layer over the algebra;
  - make speculative probes reversible, matching AGENTS.md's "probes do not mutate".

## 4. Answers to the four questions

### 4.1 The fewest operations and laws that serve both narrowing and later-use inference

**Primitive.** `isEmpty(t)`, which returns a witness when `t` is not empty [V: JACM §2.2(1),
§5.4]. Everything else is defined once, through it:

| Operation | Definition | Who needs it |
|---|---|---|
| `union`, `meet`, `diff` | Boolean connectives; `diff(a,b) = a ∧ ¬b` relative to an internal top [I: Istalang has no surface top, `forms.md` §1] | narrowing, exhaustiveness, remaining type, join policy |
| `isSubtype(a,b)` | `isEmpty(diff(a,b))` | fitting, overloads, bounds checks |
| `equivalent` | `≤` both ways | identity across forms, tests |
| `disjoint(a,b)` | `isEmpty(meet(a,b))` | match-type case skipping (SIP-56), "always false" warning |
| `accepted(pattern) → (surely, possibly)` | a pair, equal for exact patterns [V: Elixir guards] | narrowing both branches, exhaustiveness |
| `narrow(t, test, branch)` | then `meet(t, possibly)`, else `diff(t, surely)` | proposal 19 |
| `exhausts(t, tests)` | `isSubtype(t, ∪ surely)` | §11.4 |
| `substitute(t, σ)` | rebuilt through the same constructors | instantiation |
| `reduce(computed)` | normal form, or a *stuck* node naming its blockers | keyof, mapped, type `match` |
| bounds on an inference variable | `addLower` (union), `addUpper` (meet), keeping `lower ≤ upper` [V: MLstruct §3.2] | later-use inference |

**Laws, each checkable by a property test:**

1. **Boolean algebra** over the ground fragment:
   - commutativity, associativity, idempotence, absorption and distributivity of `∨`/`∧`;
   - `a ∧ ¬a = ⊥`; `¬¬a = a` (with Luau's error-type caveat); De Morgan.

   These hold by construction in a semantic engine [V: JACM §2.2(3)].
2. **The order agrees with the operations**: `a ≤ b ⇔ a ∧ b ≡ a ⇔ a ∨ b ≡ b ⇔ isEmpty(a ∖ b)`.
   `≤` is a preorder, and antisymmetric up to `≡`.
3. **Branches**:
   - for an exact test, `narrow(t, p, then) ∨ narrow(t, p, else) ≡ t` and the two branches are
     disjoint;
   - for an inexact test, they *cover* `t` (`then ∨ else ≥ t`) without being disjoint [V: Elixir
     guards].
4. **Witnesses**: `¬isEmpty(t)` ⇒ `member(witness(t), t)`. `isEmpty(t)` ⇒ no enumerated value is a
   member. `member` is written independently of the engine (§4.4).
5. **Substitution preserves `≤`**: `a ≤ b ⇒ aσ ≤ bσ` for ground σ [V: essay §3.3].
   `(a op b)σ ≡ aσ op bσ` for `∨` and `∧`. Not for `¬` over a variable: Luau forbids negating
   generics [V].
6. **Reduction is stable**: if `X` reduces to `R` and `Y ≤ X` (or `Y = Xσ`), then `Y` reduces to
   `R` (or `Rσ`) [V: SIP-56].
7. **Inference**:
   - adding a bound never widens the interval;
   - a failed probe leaves the state unchanged [V: Swift's reversible scopes; Luau never binds during
     a subtype check];
   - the order of independent constraints doesn't change the result [I].
8. **Budget**: when fuel runs out, a query answers `unknown` and reports a diagnostic. It never
   answers "empty" or "subtype" [V: Luau, TS, Rust, Swift all end in an error].

**Dropped from the scout's list:** "equivalent ⇒ structurally equal normal forms" holds for base
components only (§1, row 13).

### 4.2 Answering open types soundly

There are four kinds of open input, and the prior art answers each differently:

| Open input | Recommended answer | Precedent |
|---|---|---|
| Rigid type parameter (inside a generic body) | **Two-valued.** An opaque atom, never empty, overlapping everything except where its bound decides. `T ∧ Int` stays symbolic and is non-empty unless `T`'s bound is disjoint from `Int`. The answer must hold *for every instantiation, including types added later*. | [V] Castagna–Xu convexity (essay §3.3); Dolan's extensibility; MLstruct's flexible tags; TS `T & C` and Pyright `T*` |
| Unresolved inference variable | **Three-valued**: yes, no, or `unknown(blockers)`. A query never binds; the caller adds a constraint, defers, or forces resolution. | [V] Luau ("never bind … when dispatching a subtype constraint"); Rust E0282; Kotlin postponed variables |
| Computed type blocked on a variable | **A stuck node**, reduced once the blockers resolve. Decide true or false early only when *every* instantiation agrees. | [V] TS permissive/restrictive instantiation; Scala "stuck unless provably disjoint"; Luau blocked type functions |
| Open family (`any(Trait)`, if conformance is modular) | **A flexible tag.** Its meet with a concrete type reduces only where the conformance oracle answers definitively. Its complement stays symbolic. | [V] MLstruct; Ceylon's "sound but incomplete"; Dart's modularity argument |

**Over- or under-approximate, but never guess.**

- Then-branches may over-approximate (possibly accepted).
- Else-branches subtract only what is surely accepted.
- Exhaustiveness asks for surely accepted coverage.
- Generic scrutinees are over-approximated by their bounds, as in Dart.

Every approximation errs toward *more* values in a branch and toward *not exhaustive*. That is sound
for safety and costs warnings only [V: Elixir guards §2; Dart "Overapproximation"].

A query that must *decide* now (an `if` the checker reports as always true, overload choice) and
gets `unknown` should first drain the pending constraints, as Rust does, and only then report
"cannot decide yet". That is an error or a "no decision", never a silent default [I, from Rust and
Kotlin].

### 4.3 Performance risks and mitigations that worked

| Risk | Where it bit | Mitigation that worked |
|---|---|---|
| DNF blowup of intersections and negations | Elixir v1.17–1.19 (minutes) [V] | BDDs with a total atom order → lazy unions → "lazier" BDDs; faster than v1.18 [V] |
| Eager normalization destroys pointer-equality fast paths | Luau (overnight) [V] | syntactic check first, normalize on failure; interning normal forms gives the pointer check back [I] |
| Product and arrow rules exponential in the number of literals | inherent [V: LMCS 4.7–4.8] | partition by kind (mixed kinds decided at once) [V]; early-exit checks in Φ [V: LMCS §4.2]; keep functions out of the semantic rule (§5) [I] |
| Quadratic subtype reduction | TS [V] | do it only on demand; fast reject by discriminant; cache by list id; cap at an estimated 10⁶ checks [V] |
| Cross-products of unions | TS [V] | divide and conquer; error at 10⁵ constituents [V] |
| Runaway instantiation or recursion in computed types | TS, Scala [V] | depth 100, 5M instantiations, 1,000 tail steps (TS); stack overflow turned into a type error (Scala) [V] |
| Overload × union explosion | Pyright, Swift, C# [V] | stop union expansion at 64 signatures (Pyright); score-ranked disjunctions, connected components, memory threshold (Swift) [V] |
| Exhaustiveness, which is NP-complete | Rust [V] | constructor splitting, relevancy, `complexity_limit` [V] |
| Unbounded normalization in the IDE | Luau [V] | fuel instead of static size limits (0.698) [V] |
| Nondeterministic canonical order | TS ≤ 5.x [V] | structural `CompareTypes` (TS 7) [V]; for Istalang, order atoms by qualified name, not by the `identityOf` counter [I] |
| Recursive types | all | coinductive `seen` set passed as an argument (Elixir) [V]; memo the in-progress type (CDuce) [V]. Don't cache results computed under an assumption that later failed [I] |

### 4.4 How such engines are tested

- **Set laws over random types** (QuickCheck, redex-check) **and naive against efficient**
  implementations. "This approach helped us discover several subtle bugs … that simpler hand-written
  unit tests had not yet exposed" [V, Kent §6].
- **Differential testing against an independent implementation**: Simple-sub against MLsub on 10⁶
  random expressions found MLsub bugs [Vs].
- **A mechanized prototype**: Luau in Agda. It caught feature interactions, but "performance … only
  surfaced in production" [V].
- **Example and regression suites**: Elixir's `descr_test.exs`, with a `performance` block; Rust's
  #118437-style cases [V]. TS uses baseline files [U].
- **Witness checking** [V: JACM §2.2(1), CDuce's error messages]: non-emptiness yields a value, and
  a test checks it with an independent membership function.

**For Istalang, with fast-check beside the code** [I]:

1. **A finite universe.** Generate types over a small fixed set of atoms:
   - two structs, one generic covariant struct, one enum with three variants;
   - literals `{0, 1, 2}`, `{"a", "b"}`, `true`, `None`;
   - tuples of depth ≤ 2, `Array`.

   Enumerate values up to a size bound. The **oracle** is the runtime's own `is`/pattern matcher, or
   a `member` written once from the spec. Every law in §4.1 then becomes
   `∀v. member(v, op(a,b)) ⇔ op′(member(v,a), member(v,b))`. Emptiness is checked one way by
   enumeration and the other by the witness.
2. **A naive twin**: a plain-DNF engine with no laziness and no fast paths, used only in tests.
   Every query must agree between the two (Kent's recipe).
3. **Variables**: treat them as fresh atoms in the finite universe (Castagna–Xu labels). Check that
   substitution preserves `≤` by instantiating with generated ground types.
4. **Probe purity**: snapshot the inference state, run a failing probe, and compare.
5. **Budget**: blow-up regressions taken from Elixir's and Rust's cases (a union of 25 tuple types
   minus a few; 2ⁿ boolean tuples). Assert that the budget is respected and that the result is
   `unknown` plus a diagnostic, never a wrong yes.
6. **Narrowing agrees with `match`** over generated values. Proposal 19's implementation note 7
   already plans this.

## 5. What fits Istalang, and why

**Recommended shape** [I, grounded in the [V] items cited]:

1. **Meaning.** A type means a set of values. `≤` is inclusion over the ground fragment, which is
   what makes narrowing, the remaining type, exhaustiveness and disjointness one engine (§3.1, §3.9).
   The "fit" relation, which may *convert* (wrap into an optional, rebuild an array, shape ↔
   nominal, `(T,)` ↔ `T`), is a separate layer over `≤`, as Swift keeps conversion constraints apart
   from subtype ones (§3.10).
2. **Representation: one component per constructor kind, CDuce/Elixir style.**

   | Kind | Component |
   |---|---|
   | `Int` | a union of disjoint intervals of literals |
   | `String`, `Float` | a finite or cofinite set of canonical literal values |
   | `Bool`, `None`, `Unit` | bits |
   | each enum | a finite set of variants, with the payloads as products |
   | each nominal struct | an atom keyed by entity, with covariant arguments as product components and invariant ones as exact keys |
   | tuples | products with an optional rest component (Elixir's open tuples, proposal 12) |
   | `Array` | `empty ∨ non-empty(T)` |
   | functions | §5.3 |
   | `any(Trait)` | a flexible tag |
   | type parameters | non-empty atoms |
   | `error` | absorbs |
   | marks | their own small ordered atom kind instead of `String` literals ("one representation per meaning", `forms.md` §2.2 punning) |

   Variants stay "no type" at the surface (proposal 19 Rule 3). Inside the engine they are atoms,
   which is how variant facts and `case Rejected(...)` narrowing become plain meets.
3. **Functions.** They are never negatable, since Istalang can't test a function's shape at run
   time (Luau's testable-only rule). Their order is structural (contravariant parameters, covariant
   result, the mark order, sendability). They stay out of the semantic arrow rule and tallying, so
   the exponential arrow decomposition never runs. Overloads are explicit declarations, not
   intersections (MLstruct makes the same choice).
4. **Tests as (surely, possibly) pairs**, with exact patterns as equal pairs (Elixir). This one rule
   covers `x is P`, `is not`, `== none`, `and`/`or`/`not` and any future inexact test.
5. **Open types** as in §4.2:
   - rigid parameters are atoms;
   - inference variables are intervals that a query never binds, so queries answer yes, no or
     `unknown`;
   - computed types reduce only when every instantiation agrees, and are stuck otherwise.

   This matches the existing three-valued type-`match` matcher and the constraint scope's
   placeholders, which already take a lower and an upper bound (`consumers.md`, `freshLiteralOf`).
6. **Join and widening are policies over `union`, not algebra operations**: Scala's soft and hard
   unions, TypeScript's widening and non-widening literals, Kotlin's declared type against its
   smart-cast type. The spec's partial join (§4.2, §8.1) stays a rule in inference.
7. **Performance from the first commit**:
   - a syntactic fast path before the semantic check;
   - interned normal forms, with atoms ordered by qualified name;
   - lazy unions in product components;
   - a functional `seen` set;
   - one fuel budget per query that ends in a diagnostic.

   The representation stays behind constructors and queries, so it can change from DNF to lazy BDDs
   without touching callers. That is Elixir's lesson: three representations in three releases.

**Not adopted, and why** [I]:

- **The full semantic arrow rule and tallying.** Not effectively implementable in general (§3.1).
  Istalang annotates generic signatures and has explicit overloads.
- **Gradual `dynamic()` and strong arrows.** Istalang is statically typed.
- **Filter-only negative narrowing** (TypeScript, Typed Racket's `remove`). It loses `T ∧ ¬P` on
  non-union types and on literal ranges.
- **MLsub/MLstruct's identifications.** `{x}∨{y} = ⊤` and `G[A]∨G[B] = G[A∨B]` merge types
  Istalang's exhaustiveness must keep apart.
- **Reading variables by quantifying over ground types.** Closed world, and fragile (Dolan).
- **Whole-program reasoning for open families.** Not without an explicit "sealed"-like decision
  (Dart).

## 6. Questions this research raises for the proposal

1. **Is trait conformance closed per program or per module?** Dart's rule, "errors in a file depend
   only on files it depends on", argues for keeping `any(Trait)` open unless the trait is sealed or
   local. Proposal 18 (packages) decides whether downstream code can add conformances. The answer
   decides whether `S ∧ any(T)` reduces and whether `¬any(T)` is ever concrete.
2. **`Array<Never>` is inhabited** (the empty array). So `Array<A> ∧ Array<B> = Array<A ∧ B>`, never
   `⊥`, if `Array` is read the Elixir way. The same question applies to every nominal type with a
   value that holds no `T` (e.g. `Map`, a struct whose fields are all optional).
3. **Float literal identity.** Literal sets need a canonical value, and how NaN and `-0.0` behave
   under `==` decides membership. TypeScript sidesteps this, since NaN is not a literal type [I].
4. **An internal top.** The surface has none (`forms.md` §1). Complement needs a basis: Luau uses
   `unknown`, not `any`, and keeps the error type absorbing under `¬`.
5. **Fit against `≤`.** Which of the spec's six conversions should count in overload ranking, Swift
   style?
6. **Is a budget-exhausted `unknown` in narrowing a warning or an error?** Luau and TypeScript make
   it an error; Pyright silently skips implied-else narrowing.
