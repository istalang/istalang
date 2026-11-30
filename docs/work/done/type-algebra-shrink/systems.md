---
description: Where Istalang reconstructs the same type information across features and which semantic differences each replacement must express. Read alongside the shrink plan.
owner: compiler
status: active
applies_to: checker, lowering
last_verified: 2026-11-23
last_updated: 2026-11-23
tags: [type-algebra, records, inference, patterns, lowering]
---

# Systems worth sharing

Paths without a prefix start in `src/compiler/checker/`. The [cost ledger](ledger.md) separates measured production lines from implementation estimates. The identified systems can be introduced behind the existing checker and lowering entry points.

## Where the decisions belong

Keep set operations, bounded questions and constructor projections in the algebra. The checker’s field service owns the row view and takes lazy declaration lookups through its existing context. Pattern syntax resolves to a selector in the pattern/type-reading layer, which asks the algebra for whole, partial and unresolved intersections. The pattern matrix owns the syntax-sensitive order used to present a counterexample. Inference owns mutation and candidate search. Fitting owns the semantic child conversions of an already chosen fit. Lowering gets that capability through its checker boundary after substituting concrete types and keeps IR and representation decisions. This direction avoids an import from the algebra into patterns, inference or lowering. Extend the existing consumer checks when migrating callers. [Current layer contracts](../../../arch/architecture.md) · [Consumer evidence](consumers.md)

## Record fields and symbolic key sets

A single language question runs through five features. Given a key of a record, what establishes the field exists, what is known about its value, and what establishes a write is safe? The answers currently have to be reconstructed from a closed declaration, a mapped record, constraints on an unknown record, or the positive parts of a meet. Look at `partKeysOf`, `partFieldOf`, `mappedStructConstraint`, `knownFields` in conformance, and `fieldPassesOver` together. The same partition into named keys and a symbolic remainder is independently constructed and consumed in different directions.

Represent that partition once as a lazy **row**, an internal view over the existing type. A closed row has named entries. An open row adds an owner and excluded names for its remaining keys. A mapped row evaluates its value with the selected key substituted for its binder. A field lookup retains the evidence for presence, exact stored type, and any trait requirements or getter origin. Looking up one name must use the checker's single-name lookup so it can run while a different field default is being checked. Enumeration asks for declaration order only when a caller needs all the fields.

| Caller | What the row gives it | Distinction the caller needs |
|---|---|---|
| `keyof`, exclusion and indexing | Named keys, remaining key domain, value at a key | A literal missing from a closed row, an empty key domain, and a key whose value type is still unknown give different results. Keep the `keyof` alias when displayed. |
| Reads, writes and completion | Supporting parts, value types, storage and requirement origins | A meet may guarantee a readable field through one part. Writing needs the field fixed through every part. An excluded tuple can invalidate a write. Keep editor origins and tuple labels. |
| Struct conformance | Actual named entries, rules for unnamed entries, and the remaining domain | A wildcard rule can constrain a field established by another bound. It cannot establish that the name exists. Keep first-shortfall order, associated-type evidence and the exact diagnostic. |
| Field loops | Ordered named keys followed by a single symbolic remainder when present | Bind the loop's own key parameter for that remainder. An empty record still checks its body once with `Never` and executes it zero times. |

Two checks establish the initial boundary. On 18 concrete records, a view built from declarations reproduced **109 of 109** named value lookups, including missing fields, and **145 of 145** key calculations with exclusions. Open rows need their own key-domain inclusion rule. On six key types obtained from the real checker for `S is struct { x: Int }`, substituting ordinary type inclusion for `isKeyWithin` changed **10 of 36** ordered answers. For example, the key domain with both `x` and `y` excluded lies inside the domain with just `x` excluded. Ordinary inclusion did not prove that. Re-run both experiments and compare public field reads, writes, shortfalls, default cycles, loop passes and their order on mapped and constrained records.

## Pattern heads, narrowing and exhaustiveness

A literal, named type, variant, tuple, array, range or record head is interpreted by several paths. `walk/covers.ts` computes possible and guaranteed coverage. `walk/members.ts` reinterprets the syntax to select tagged union members. `walk/selections.ts` reconstructs a test and downcast. Written subtraction uses parts of the same logic via `types/written/pattern-{types,forms}.ts`. `coverJudged`, `namedSelection` and `kindMembers` already provide significant common behavior. The opportunity is their outer coordination.

Resolve the head once and ask it to classify each candidate. Each result retains the original member, the slice that passed, the outcome of an unresolved or budget-limited test, and enough evidence to reconstruct how the value was reached. The checker projects these results to narrowed values, possible cover, guaranteed cover and selected members. The syntax owner handles bindings, ambiguity, span and wording. This makes the rule for a literal through `any` findable in one place. A Float literal can possibly match a Float but guarantees no expressible singleton. A variant can cover its enum completely only when it is the sole inhabited variant. A value case may require a unique choice where a type selector can collect several. Qualifying a variant name, preserving the alias on a binding and testing an unresolved slice after instantiation all need the original evidence.

The subsequent matrix can answer both reachability and missing-witness questions with **one uncovered-row search**. A reachability query constrains the candidate row. An exhaustiveness query asks for any uncovered row and records how to reconstruct it. Interpret guards and fixed/open array lengths while preparing rows at the common length threshold. The engine can also project constructor selections straight into the consumer's shape vocabulary, removing the intermediate `Taken` tree. These replace three different pieces of code.

Two independent matrix substitutions were compared on 20,000 generated analyses each. The constrained search preserved all 11,855 missing-witness entries, 31,326 unreachable entries, 2,949 ruled-out entries, and 227,396 ordered signature reads. Direct row preparation agreed on the same fixtures, including signature reads. A lazy-generator version changed 910 signature traces. Keep the eager ordering for revision tracking. The tests exercise no constructors, a finite but unmentioned signature, guarded nested cases, and prefix/suffix array patterns. The resolved-head proposal still needs a differential against actual pattern checking and emitted tests. [Maranget’s formulation of usefulness](https://cambium.inria.fr/~maranget/papers/warn/warn004.html)

## Structural type comparison and implicit conversion

Put the shared operation one level below the final yes/no answer. Two heads either disagree on structure or yield ordered pairs of child types, with a role for each pair. Function marks, sendability, reference passing, packs, contravariant arguments and covariant results are real roles. Reuse `formPositions` and the current qualifier orders. Exact matching, type-case matching and fitting interpret those pairs. A union also needs an explicit selection rule. Exact inference needs a unique pairing. Type cases can bind a residual set to one naked variable. Conversion prioritizes an existing matching member and can reject several otherwise admissible conversions. Keeping these decisions named lets two callers share decomposition without inheriting each other's search semantics.

| Across 8,100 ordered pairs of types | Exact fit | Conversion or injection | No fit |
|---|---:|---:|---:|
| Definite inclusion | 195 | 143 | 261 |
| Definite non-inclusion | 0 | 22 | 7,479 |

`Array<Int>` into `Array<Int?>` can require rebuilding despite inclusion. A one-element tuple conversion can admit `Int` into `(Int,)`. A function pack can satisfy inclusion while the conversion is unavailable. The existing coarse screen for exact union inference also ignores field names and reference modes in some candidates. In a real program the inferred call to `pair<A,B>(s: Shared<{ x: A } | { y: B }>)` on the corresponding `Int` and `Bool` records reports 5001. Supplying both type arguments succeeds. Preserve that observed boundary in the structural refactor.

After a fit has been selected, a second shared operation can describe its **concrete conversion**. Enumerate child conversions lazily, including the field name, variant, argument/result or union arm that selects the value. This replaces four independent descents for concrete layout, witness/lifetime requirements, constant evaluation and IR emission. The emitter keeps its recursive synthesized entries. The constant evaluator may decline runtime-only conversions. A generic fit can choose a union member which collapses later. Instantiate and replay its two steps before asking for the concrete recipe.

A shallow decomposition reproduced the ordered child type pairs on all 34 parts/shape fits encountered in the 8,100-pair corpus. Those included functions, fields, variants, arrays, tuples and union sources. Map, host-identity and split conversions require dedicated fixtures. Compare emitted Definition, runtime values, constant evaluation and ordered witness requirements on those fixtures before accepting the replacement.

## Bounds and speculative state

`types/inference/bounds.ts` encodes insertion, compatibility, forwarding and replay separately for lower, upper and equal bounds. Give each bound its direction, checked payload and origin, then run one ordered insert-and-propagate operation. Keep the existing settlement priorities, budgets, admission check and undo log. A lower bound may carry a fresh literal, a shape or a restriction to the current variable. These distinctions control whether it can be forwarded. One experimentally verified case makes order observable. Two equal-typed lower bounds, one restricted and one ordinary, coalesce. Restricted-first forwards zero, ordinary-first forwards one. A checker which rejected admission still accepted a lower bound and refused an upper or equal one.

There is a separate transactional defect candidate. Starting with fresh `T`, `matchExactly((T, Bool), (Int, String))` returns false and leaves `T = Int`. The constraining match on the same operands returns false and leaves `T` unbound. Exact matching mutates before validating a later tuple slot. Actual callers include overload clash checks, witness binding, choosing, and open locals. Preserve observable compiler outputs during the structural change. Conformance uses the partial evidence to explain a failed witness. Adding rollback changes a real diagnostic from 5101, wrong witness result, to 5100, cannot infer the witness type argument. A pure refactor must retain diagnostic evidence independently of committed bindings. The reproduction is recorded under B190.

## Substitution of checked facts

The registry in `wiring/body/facts/index.ts` already associates each fact with an instantiator. The repetitive part is inside each fact, and in settling's second set of adapters. Describe the **type-bearing slots** of checked facts once. For example, a binding has a value type, an optional original type and a path whose member/field steps carry types. Have settling and instantiation supply the type transformation and its few semantic operations. In the checked pattern tree, a member list may flatten after substitution, an alias may collapse to the value's own type, and a downcast retains its source `any`. Those rules belong on their respective slots. Keep explicit code for splitting field passes, re-resolving reads and refitting concrete conversions. Limit visitation to declared compiler facts so syntax nodes and recursive type graphs are opaque here. This is a lower-confidence saving. The current code already shares the main pattern and target transformations. Count only the specialized traversal and adapters this can retire. [Rust compiler's typed folding model](https://rustc-dev-guide.rust-lang.org/ty-fold.html)

## Trait witnesses from closed and open requirements

Ordinary by-value witness selection already knows how to match the receiver, bind a pack and try eligible signatures. The path that enumerates trait instantiations rebuilds part of that matcher and checks the declared parameter count against the requirement. The mismatch reaches real programs. Given a trait method taking `Int, String` and a witness with a trailing pack returning `Int`, direct boxing as `any(Source<Int?>)` reports 5101. Boxing as `any(Source<Int>)` and then widening succeeds. Giving the witness the two explicit parameters makes all three forms succeed.

Represent the requirement with its stored-field or callable source, its receiver and a lazily instantiated signature. Reuse the existing binder for passing, packs and result equations. Closed proof needs a chosen witness or its first shortfall. Open enumeration needs viable bindings, including multiple possibilities. Keep the existing priority of stored fields over getters, exact over variance matches, and reporting order versus emission order. The ledger prices this as a **conditional follow-up**. Unifying the pack rule would change an observable result. B189 records the discrepancy for its own decision. Source examples for the three correctness findings are in [verification](verification.md#new-source-level-findings).
