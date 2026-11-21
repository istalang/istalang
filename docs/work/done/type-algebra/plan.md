---
description: plan for proposal 21 (type algebra) — structure first; the algebra beside parsing and printing; the relations rewrite beside conformance and the properties fold; then written operators, patterns and inference — each phase with falsifiable acceptance criteria, its examiners, and the contracts and shared files between them — read before forking or running any phase of proposal 21
owner: tech-lead
status: approved
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-21
tags: [plan, proposal-21, type-algebra]
---

# Type algebra — plan

The contract is `docs/proposals/done/21-type-algebra.md`. It is built from `engine-design-v2.md`
(approved after four review rounds, `engine-design-review.md`); "design 3.6" means a section of it.
`phases.md` gives each phase's full scope, behaviour rows, spec sections and docs. This plan answers
`plan-review.md`.

**Process.** Eleven phases in five waves. A phase is split off only where it can be tested on the code
as it stands, or runs beside another in separate folders. The rewrite that deletes the old
relations is one phase, tested at its end. This follows the design's order (§12): structure before
behaviour, and the risky algebra first.

## Phases

| Wave | Phase | Scope | After |
| --- | --- | --- | --- |
| 1 | **1. Structure** | the layer moves (with `unions/` reduced to its constructor), the seam's moves, renames, the kind tables, the `variable` kind, one `substituted` base, and lowering's one reader of declared types and one `concreteIn`. No behaviour change | — |
| 2 | **2. Algebra** | `meet` and `difference` and their final entry in every kind table; the new seam members; the descriptor, queries, constructors, entries tables and strip. No verdict reads them | 1 |
| 2 | **3a. Syntax** | parsing, words, call-like `any(…)` and `keyof(…)` resolved through today's constructors, printers, `ista fmt` with the grouping handoff, the editor grammar, respelling | 1 |
| 3 | **4a. Relations** | every relation, join, widening, union and difference helper onto the algebra; `meets` as membership; the variance table; `anyOf`; semantic `sameNormalForm` callers onto `equivalent`; the old units deleted | 2, 3a |
| 3 | **4b. Conformance and equality** | `Never`'s traits (Rule 12), a member union in a trait bound (14.2), `==` legality (14.3) | 2, 3a |
| 3 | **5. Properties** | one walker and its four folds | 2, 3a |
| 4 | **3b. Written operators** | written `&` and `-`, and a bare `any`'s split into a meet, through the algebra | 4a |
| 4 | **6. Patterns** | covers, selection as meets, remaining as differences, the one 5421/5422 producer, exhaustiveness, type `match`, lowering's test of a selection | 4a, 4b |
| 4 | **6b. `any` patterns and equivalent tuples** | the `any(X)` pattern with its run-time trait test, the equivalent-tuples conversion with its lowering, B150 (a bare generic name right of `-`, selected as a pattern selects), B157 (a type test on a type parameter's value runs per instantiation, as its meet), and B158 (a tuple or struct pattern on an unreduced difference) | 8 |
| 4 | **7. Inference** | "not yet" in the relation and its callers, then use-site inference | 4a |
| 5 | **8. Layout at instantiation** | a generic body's fit records what goes where, never a layout; lowering fits the concrete types at each instance, keeping the member the generic check chose. `Fit.mergedInto`, the `instantiated` fit kind and `substitutedFit`'s patches go (Q99). Then the branch's own code-quality debt, DRY and cohesion first: Q91, Q92, Q94, Q96, Q97, B151, B139 and whatever 6 and 7 file | 6, 7 |
| — | **Merge review** | the whole branch against main, then end-to-end QA over every behaviour row | all |

**Why phase 6 waits for phase 4a** (review P9). The differences and meets phase 6 records reach fits
and joins. `rest: any(Stringable) - Int` passed where an `any(Stringable)` is expected meets the old
relations, which have no case for those kinds, until 4a moves every relation onto the algebra. The
critical path is 1 → 2 → 4a → 7 either way, since inference needs 4a's relations, so running 6
earlier would save no wave. It would only add an interface split, and parallel edits to
`decidedEquality` and type-match's calls. Phase 3b waits for 4a for the same reason: `Int - 0` as a
parameter is fitted by the relations.

## Acceptance criteria

1. **Structure.** Every existing test passes unedited, but for mechanical renames: `npm run verify`,
   and the `slow` project's goldens and sweeps run on their own. dependency-cruiser enforces the
   sublayer order with no per-file exception. `unions/` keeps rank 4 as a named interim, until 4a
   deletes the old `unionOf`. No `sameType`, `sameMark`, `Placeholder` kind or `{ ...parameter }`
   twin is left. Every switch design 2.1 lists is a compile-checked table. No lowering module calls
   `substitute` or the declaration methods (`checker.fieldsOf`, `variantsOf`, `parametersOf`,
   `resultOf`), except `concreteIn` and `lowering/declared-types.ts`, and every export of
   `declared-types.ts` returns `concreteIn` results, so none returns an unstripped type once
   phase 2 adds the strip.
2. **Algebra.** Every kind table has its final `meet` and `difference` entry, with the semantics
   `phases.md` gives. The set laws, the naive twin, substitution preserving below, and the cache
   checks (cold, warm, shuffled) pass over a universe that covers every descriptor component
   (`phases.md`). The oracle sweep agrees with the run time's matcher, in the `slow` project, with
   one-element tuples left out until phase 6. A question past its budget answers `budgetAnswer`.
   No verdict reads the algebra yet.
3. **3a. Syntax.** The syntax rows `phases.md` lists for 3a hold. `keyof` is reserved. `ista fmt`
   writes `any X & T?` as `(any(X) & T)?`, rewrites a bare `any` of one name always, and leaves one of several names that don't resolve as written (§8.3). The VS
   Code grammar test passes. No `any X` or `keyof S` is left in `.ista` sources, tests or the spec.
   **3b. Written operators.** `b: Int - 0`, `fn f(x: any(Stringable) - Int)`,
   `x: any Stringable & T` and `(fn(Int) -> Int?) & (fn(String) -> Int)` hold end to end, a
   non-testable `-` operand is refused, and the function meet gives `fn(Int | String) -> Int`. A
   struct field and an enum payload of a difference type (`code: Int - 0`), and a generic parameter
   `T - None` instantiated at an optional, compile and run. No 5108 remains.
4. **4a. Relations.** Rows B123, B125–B129, B132 and B135 hold. None of
   the units design 4.1–4.4 marks "delete" remains, and variance is encoded only in its two tables.
   Every existing test passes, or changes only where a row says so. Checking the golden corpus takes
   at most 10% longer than on main, on one machine, and no corpus program answers `budgetAnswer`.
   **4b. Conformance and equality.** The `Array<Never>` row (Rule 12) holds,
   `T is DataKind<"live" | "simple">` is accepted while `T is Tagged<"draft" | "sent">` is refused
   (14.2), and `==` between unrelated types is allowed exactly where one side is a literal or `none`
   (14.3), its legality living in the equality construct.
5. **Properties.** Rows B133 and B134 hold. Each property gives one answer in every checking order,
   checked by a shuffled-order test. One walker remains in the checker (the Definition's
   `reachesDisposable` aside).
6. **Patterns.** Rows B130, B131 (run as a program, not only warned), B136, `b: false` after
   `case true`, `Result<Int, Never>` needing no `Err`, `any(T)` needing `_`,
   `rest: any(Stringable) - Int` and `Tag<String - "">` hold. "Can't run" reports exactly one of
   5401, 5421 or 5422 per case, as design 7 assigns them. The oracle covers one-element tuples.
   **6b.** `x is any(X)`, `case any(X) as v` and the equivalent-tuples row hold, run as programs, and
   `(Box<Int> | Int) - Box` means `Int` (B150). `x is String` with `x: T` compiles and, run at `T = String`
   and `T = Int`, gives true and false (B157); no 5434 remains. A tuple pattern on `(Int, Int) - (0, 0)`
   selects, and a pattern reports the budget's 5381 (B158).
8. **Layout at instantiation.** Every existing test passes, edited only where Q94, Q97 or Q99 change
   what it asserts. No `Fit` field or kind exists only for an instantiation (the generic body's
   payload-free `undecided` kind, refit at every instance, is a generic meaning), and no lowering
   module patches a fit recorded in a generic body. The
   instantiation rows of 3b, 4a and 6 run: `T - None` at an optional, Rule 4's merges reached through a
   tuple, a shape and by parts, module constants holding a difference, FormBuilder. Q99, Q91, Q92,
   Q94, Q96, Q97, B151, B139 (its type-match half refiled) and every code-quality item 6 and 7 file
   are closed; production code grows only by the behaviour these items own. Q94's one predicate is the algebra's: a type holds one value where it is not empty and its
   values are all equal (a literal, `None`, `Unit`, a fieldless struct, and products of these), and
   `==`'s decided-true reads it.
7. **Inference.** Rule 3's rows hold. A failed probe leaves `BoundStore` and the notes unchanged, a
   property test. The four deferred `true`s answer `NotYet`. A sweep over the corpus finds no fact
   table holding a `variable` once its block has settled. The error type means only an error
   (`phases.md`).

Each phase also updates the spec sections and docs `phases.md` gives it, in its own commits.

## Verification

| Phase | QA | Reviewer | Notes |
| --- | --- | --- | --- |
| 1 | no: nothing behaves differently, and the unedited suite, goldens and sweeps included, is the check | yes | structural only |
| 2 | yes: the algebra's answers against Rule 1's table and Rules 4, 6, 8 and 10, cold | yes | the sensitive core |
| 3a, 3b | yes | yes | 3b's rows run end to end at its own end, since it starts after 4a |
| 4a | yes, lowering included (programs run) | yes | the rewrite; examiners once, at its end |
| 4b, 5 | yes | yes | beside 4a, in other folders |
| 6, 7 | yes | yes | beside each other |
| 6b | yes | yes | after 8 |
| 8 | yes: generic programs run at instances that reshape their types | yes | structural; the crash-prone area |
| merge | end-to-end QA after the last merge | yes, the whole branch | then the tracker and the architecture doc |

## Contracts between phases

- **The algebra's API** is design 3.2, with `Answer` and its four constants (design 3.1). The three
  functions written operators build through are pinned here:

  ```ts
  type AlgebraRules = Pick<TypeRules,
    'meets' | 'varianceOf' | 'memberUnionOf' | 'qualifierOf' | 'partsOf' | 'constraintsOf' | 'boundOf' | 'traitImplies'>;
  function meetOf(a: Type, b: Type, rules: AlgebraRules): Type;
  function differenceOf(of: Type, minus: Type, rules: AlgebraRules): Type;
  function anyOf(constraints: readonly Constraint[], rules: Pick<TypeRules, 'traitImplies'>): AnyType;
  ```

  The field stays the code's `AnyType.constraints`; design 2.1's "traits" means it. A change to the
  API comes to the tech-lead, who decides and tells the phases after 2.
- **Bounded interims:**
  - two `unionOf`s, from phase 2 (the algebra's, read by nothing) to 4a (the old one deleted);
  - `absorbs` beside `meets`, from phase 2 to 4a;
  - the raw `any` sites on today's constructor, until 4a moves them to `anyOf`;
  - 5108 `uncheckedTypeOperator` on a written meet or difference, from 3a to 3b;
  - the old `optionalOf` (`unions/unions.ts`) and `join.ts`' `presentPart` and `presentType`, from
    phase 2 to 4a;
  - exhaustiveness' `ownConstructors` and `declaredConstructors` beside `constructorsOf`, from
    phase 2 to 6;
  - `Fit.mergedInto` and the `instantiated` fit kind, from 4a and 3b to 8.
- **Shared files** and their owners:

| File | Owner | What the others may do |
| --- | --- | --- |
| `types/text/type-text.ts` | 2 (`meet`, `difference` cases) and 3a (call-like spellings) | the second to land resolves the overlap |
| `rules/boundary/json-forms.ts`, `traits/sendability.ts`, `value-kinds.ts` | 5, which also sorts their `sameNormalForm` callers onto `equivalent` | 4a changes only `json-forms.ts`' `optionalInner` import |
| `fitting/equality.ts`'s `sameNormalForm` callers | 4b sorts them | 4a doesn't edit the file |
| spec §8.1 | 4a (the variance table, `Fn`, what a type parameter means), 4b (a member union in a trait bound), 7 (the receiver sentence) | each edits only its own bullets |
| `wiring/program/program-type-rules.ts`, `program-kinds.ts`, `program-checker.ts` | 4a (`meets`, the absorbed table) | 5 adds only its folds' table registrations |
| `fitting/equality.ts` (moved from `unions/` in phase 1) | 4b (`comparable`, `comparableAsMembers`, `isLiteralLike`, `fitEqualSides`) | 6 replaces `decidedEquality`, `literalsOf` and `isKnown` |
| `surface/checked-pattern.ts`, `wiring/body/facts/instantiation.ts` (`instantiatedPattern`), `surface/checked-body.ts` | 6 (the shape of pattern facts) | 7 routes facts through `scopes.recorded` without changing their shape |
| `constructs/expressions/operators/decided-conditions.ts` | 6 | 7 doesn't edit it: the producer stays silent on `NotYet` by itself |
| `written/resolve-type.ts` | 3a, then 4a (`anyOf`), then 3b (meet and difference handlers), in that order | — |
| `docs/reuse/types-and-fitting.md`, `docs/arch/architecture.md` | each phase, its own lines | rebase on a conflict |

- **Integration:** one branch, `type-algebra`, off main. Each phase rebases onto its head and
  fast-forwards it, then reports the head. Phases 1 and 2 are green on the code as it stands, so
  they may land on main early if the human wants.

## Around this plan

Out of scope, filed or owned elsewhere: proposal 19's regions and facts (design 10), proposal 6's
literal step and fractional literal types, proposal 20's names, and a sealed trait. Tracker items
B123–B136 close with the phases `phases.md` maps them to.
