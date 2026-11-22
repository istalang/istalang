---
description: plan for type consumers — answers collapsed by two named questions, one combinator for what a meet or difference value is, one folder for fields, items, keys and writes, and one answer per pattern for what a case takes; read before forking or reviewing any phase of it
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-22
tags: [plan, type-consumers, type-algebra, exhaustiveness]
---

# Type consumers — plan

**Goal.** Proposal 21 (`docs/proposals/done/21-type-algebra.md`) added meet, difference, `any(…)`,
per-instance layout and not-yet answers. Outside the engine each consumer picks its own helper, and
the picks disagree, which already produced bugs; and one pattern walk answers "what a case takes"
twice, in two representations built by separate rules. This plan gives each of these questions one
home: how an answer is collapsed (A), how a type decomposes and what a value's fields, items, keys,
direct requirements and present part are (B), and what a case takes and what a difference takes out
(C). Fitting and relating, conversions into an `any`, and walking a type's parts are already behind
the engine and stay as they are. Evidence: `research.md`; the reviews: `plan-review-*.md`.

**Scope.** Structural, except where a row names a behaviour change. Lands on `type-algebra` before
it merges, since that branch made the debt.

**Process.** Two waves. Wave 1 is structural: A1 (answers and every rename B and C need, one
implementer, because both touch the same ~100 files) and A2 (a meet or difference over an unknown waits, as a computed type does) in parallel.
Wave 2: B and C in parallel; with the renames done in A1 their files and names are disjoint, and
neither consumes the other. Each phase is structure first, then behaviour, in separate commits. Every
phase gets QA and a review (soundness of fields, writes and coverage). After the last merge, a merge
review over all phases against the checkpoint (`6a51a055`), then end-to-end QA. Implementers run the
quick suite plus the editor tests they touch; the tech-lead runs the full verify per phase.

| Wave | Phase | Scope | Needs |
|---|---|---|---|
| 1 | **A1. Answers and names** | two collapse questions with the budget reading stated at every site; the renames that free each exported name to one meaning; no behaviour change | — |
| 1 | **A2. Types over unknowns wait** | a meet or difference over an unknown waits for the instantiation: bugs 5, 6; B163 kept as a row | — |
| 2 | **B. Value queries** | one combinator for what a meet's or difference's value is; fields, items, keys and writes in one folder; three named layout predicates; typed accessors and a boundary test; bugs 1, 2, 4, 7 | A1, A2 |
| 2 | **C. What a case takes** | the walk's two answers derived from one; what a difference takes out moved beside `differenceOf`; bug 3 and the coverage rows | A1 |
| — | **Merge** | merge review, then end-to-end QA | all |

Contracts, truth table, names, file ownership and rows: `phases.md`.

## Acceptance criteria

**A1.** `answers.ts` exports `mustHold` and `mayHold`, each taking the site's budget reading, and no
other collapse; every site reproduces its current answer (the truth table in `phases.md`). Reading
an answer's kind is left only where a site keeps the question open (returns or defers it) or reports
5381. The renames in `phases.md` are done, and no exported name means two things. Every existing
test passes, edited only by mechanical renames of imports and calls.

**A2.** A meet or difference over a type not known yet waits for the instantiation where a choice
depends on it (`reducesOnceKnown`; `awaitsInstantiation` gains the meet): equality and type matches
answer not yet (inference through a meet or difference: Follow-up D1). `fn first<T>(x: T & Int, y: T)
-> T: y` with `first(1, 2)` gives an `Int` (5001 before); `case Int` on `T & Int` is not yet, not no;
each changed caller has a row and each unchanged one a reason (`phases.md`). Rows red first; the
`T - None` analogues stay green.

**B.** One combinator (`askGuaranteed`, beside `guaranteedTypesOf`) asks a question of each type
a value of a meet or difference is a value of and combines the answers, replacing the hand-written
copies; no new view of the kinds. Fields, items, keys and write permission are one folder,
`types/traits/fields/`, keeping today's results (`FoundField`, `FieldRead`, `fieldType(of, key)`,
`keysOf(of, without)`, a constrained parameter's extra keys), the reason a write is refused (5153,
5152), and §4.2 (a field read on a union is still 5013). The layout predicates are named in `phases.md`, at the layers named
there. `outerLayoutOf` returns a laid-out type, and a boundary test guards the migrated value
consumers. The exports
`phases.md` lists as gone are gone; lines moved and removed are listed, and growth is only what
`phases.md` names. First, structure (existing tests
edited only by mechanical renames); then bugs 1, 2, 4 and 7, red first, and the laws.

**C.** Each pattern head yields one typed `Take`, from which both what it surely takes and its
matrix row are derived, so the two agree by construction; a test a downcast makes is distinct from an
explicit guard, and alternatives keep their children (`phases.md`). What a difference takes out of a
part (`constructorsTaken`, partial tuple rows included) shares one split with `differenceOf`, and
`outside-values.ts` maps its answer to shapes; `typeShape` is gone. No cache unless the merge's
timing row fails. §11.3's binder rule is unchanged. These rows hold, red first: bug 3 and C's
coverage rows; and C's laws. Every existing pattern and exhaustiveness test passes. Lines removed
(`typeShape`, the walk's shape copy) are listed; what C adds is behaviour, each part tied to a row.

**Merge.** The merge review approves. End-to-end QA, run by the tech-lead's QA agent, checks every
row through its observation point (`phases.md`). Checking the golden corpus takes at most 10% longer
than at `6a51a055`, measured as merge QA measured proposal 21 (CPU time, interleaved rounds).

## Verification

| Phase | QA | Review | Note |
|---|---|---|---|
| A1 | yes: every collapse site against the truth table | yes | read ts-refactor/tsm first; structural only |
| A2 | yes: bugs 5, 6, B163 and every changed caller | yes | soundness of choices made now |
| B | yes: bugs 1, 2, 4, 7, the laws and the preserved field rules | yes | read ts-refactor/tsm first |
| C | yes: the coverage rows and witnesses | yes | read ts-refactor/tsm first |
| merge | end-to-end | yes, the whole set | then architecture.md, reuse docs, tracker |

## Shared decisions (architecture.md before wave 2)

- The combinator lives in `types/type`; the field folder in `types/traits/fields/`; the layout
  predicates in `types/type` and `types/parts`. No fold sits above its callers; no new layer.
- Raw kinds stay legitimate in: printing, identity keys, rebuilding and substitution, codecs,
  variance, fitting, inference, lowering's concrete types, pattern space, the algebra, `answers.ts`,
  and the folds. The boundary test names the value consumers it guards, opt-in: a new consumer is
  guarded once added to it, the price of not failing on the legitimate raw-kind sites.
- Lowering keeps its `concreteIn` edge. Pattern space (`Shape`, witnesses, array lengths, guards)
  stays in `constructs/patterns`; the algebra answers in types only.

## Follow-up D: least surprise (human decisions, 2026-11-22)

Rule: the spec chooses what surprises the fewest people, the common choice of comparable languages.
Each item changes the spec text and the code together, red first, on `type-algebra` before merge.

| Part | Decision | Owner |
|---|---|---|
| D1 | A value given for a meet or difference bounds the variable below by its type, as a value given for `T` does (Scala, TypeScript): `only(1)` for `x: T & Int` infers `T = Int`; an `Int?` into `T - None` stays 5001; invariant and function-parameter positions infer too (`Slot<T & Int>` given `Slot<Int>`). §4.2 and proposal 21 lose "neither infers a type argument". | A2 |
| D2 | Among generic overloads that match, the more specific wins (C#, Kotlin, Swift): `f<T>(x: T & Int)` beside `f<U>(x: U)` declares fine and `f(1)` takes the first; a clash only where neither is more specific (§6.3); a candidate whose type arguments meet their bounds is preferred, at calls and in witness searches alike (a trait goal reached while it runs counts as unmet there). | A2 |
| D3 | §6.3 says a candidate whose relation is not yet decided counts for no overload among several (Q113). | A2 |
| D4 | A tuple literal's elements keep their literal types where the expected type reaches them through a conversion (TypeScript): `(1,)` into `Int - 0` and `3` into `(Int,) - (0,)` pass (Q110, §4.3). | A2 |
| D5 | `name: Type` in a struct constraint is exact, so a meet meets it when its field comes out exactly that type: `T & U`, both `a: Int`, passes; `T & { a: 1 }` stays 5134 (Q109, §8.1). | B |
| D6 | A type parameter may head a case, with no warning on a case it overlaps for some instantiation (C#, Swift): `case T` then `case Int` on `T \| Int` (Q107, §11). | C |
| D7 | A union meets a trait by one rule, used by conformance and by conversion into `any` alike (Swift, Rust): its own function where one is declared (`describe(self: Int?)`), else each member's; `const d: any(Describe) = m` for `m: Int?` converts whole, into one `any` variant running its own function, and `g<Int?>(5)` no longer crashes (B174). | B |
| D8 | Each value an `any` holds is held by its own member type (B175, human 2026-11-22): `5` from an `Int?` and `5` from an `Int` are one value to `==`, keys, printing, encoding and tests; a call finds the union's own function through the member (`describe(self: Int?)` for an `Int`). Two declared union functions of one trait covering a common member (`describe(Int?)`, `describe(String?)` on `None`) are a compile error at the declaration, as Rust's overlapping impls. `unionsHolding` and `switchIntoUnions` go; §8.3 loses its interim rule. A member with no function of its own meets the trait through a union holding it, everywhere (so `any(Describe) & Int?` is `Int?`, reversing D7's per-member reading); the member's own function wins, and a narrower union's beats a wider one's (§6.3 ranking); a union naming a type parameter covers no member; the overlap error is its own code, 5141. | B |

## Out of scope (tracker)

Q98, B139's type match, B142, B143, B145, B147, B148, B152, B154, B156, B162, Q89, and B159's residuals (B182, B185).
