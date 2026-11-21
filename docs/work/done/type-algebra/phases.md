---
description: the full scope of each phase of proposal 21's plan — design sections, units, kind-table entries, behaviour rows, spec sections, docs and tracker items per phase, and how the parallel phases run — read with plan.md before running a phase
owner: tech-lead
status: draft
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-21
tags: [plan, proposal-21, type-algebra]
---

# Type algebra — phases in detail

`plan.md` gives the order, the acceptance criteria, the examiners, the contracts and the shared
files. This file gives each phase's full scope.
- "Design n" is a section of `engine-design-v2.md`.
- A "row" is a row of proposal 21's "What changes in behaviour" table, quoted by its code column.
- Rows are tested as `.test.ista` cases grouped by area, beside the code they exercise. A row that
  changes a run-time result runs its program.

## 1. Structure

No behaviour change. Design 1.1, 1.2, 2.1, 2.2, 4.5 and 8, with §12 steps 1–2.

- **The moves of design 1.1:**
  - `type-children.ts` and `computed-reduction.ts` down to `type/`;
  - `normalizedMembers`, `absorbingMember`, `literalBase`, `baseOf` and `hasOneValue` down to `type/`
    unchanged, and `hasMember` and `literalsBase` to `identity/`;
  - `type-text.ts` up to `types/text/`; `function-kinds.ts` up to `types/marks/`, leaving
    `persistenceOf`; `struct-constraint.ts` up to `parts/`;
  - `isHandleDeclaration` down to `type/`; `enumsExpected` into `written/named-types.ts`;
  - the assignability relations to `fitting/assignable.ts`.
- **What leaves `types/unions/`,** as pure moves to the homes the design gives (review P2):
  - `widening.ts` to `parts/widening.ts`;
  - `common-type.ts` to `fitting/join.ts`;
  - `equality.ts` to `fitting/equality.ts`, since it calls `fitOf`;
  - `writtenLiteral` to `written/`;
  - `literalOrBase` to `types/parts/literal-types.ts`, since inference imports it;
  - `insideOptional` to `resolution/calls/`, beside `stopped-operations.ts`, since
    `constructs/closures/` imports it.

  What is left of `unions/`, today's union constructor (`unions.ts`), takes rank 4 as a named
  interim, until 4a deletes it.
- **The seam:** `qualifierOf`, `memberUnionOf` and `varianceOf` move from `Fitting` to `TypeRules`
  (design 1.2). The `type-rules.ts` banner names `program-type-rules.ts`.
- **Renames only:** `sameType` to `sameNormalForm` and `sameTypeSpelled` to
  `sameNormalFormSpelled`, every caller unchanged. Moving the semantic callers to `equivalent` is 4a's
  job. One `simpleMark`; `sameMark` deleted.
- **Kind tables:** every switch design 2.1 lists becomes compile-checked.
- **Raw construction sites** go through the constructors that exist now. The raw `any` sites wait
  for 4a.
- **`instantiationBy`:** one base, `substituted`, with `concrete` as `unfolded ∘ substituted`
  (design 8).
- **Lowering's one substitution,** `concreteIn(substitution, type)`, replacing its 13 `substitute`
  calls (design 8).
- **Lowering's one reader of declared types,** `lowering/declared-types.ts` (design 8), exporting
  only concrete readers built on `concreteIn`: type-taking reads (`fieldsOf`, `variantsOf`,
  `sharedValueOf` of a concrete type) pass their types through it with the empty substitution, and
  declaration-taking reads (`parametersOf`, `resultOf`) take the substitution. The 36 or so calls to
  those checker methods, in 15 lowering files, move to it.
- **The `variable` kind,** with its two origins, replaces the twins, `standingFor`'s copies and the
  `Placeholder` declaration kind. Its builders are `inference/variables.ts` and
  `rules/placeholders.ts`.
- **Last:** the sublayers in `.dependency-cruiser.mjs`, `unions/` at rank 4.
- **Docs:** architecture.md's `types/` row, Layers and checker surface, with the `unions/` interim
  noted; the docs/reuse lines of every moved unit, `unionOf`'s wrong home among them.

## 2. Algebra

Design 2.1 (`meet`, `difference`), 2.3, 3, 4.5's per-form table and 11, with §12 step 3. No verdict
reads any of it yet.

- **Kinds:** `meet` and `difference`, with **the final entry in every kind table** (review P1).
  Phases 5 and 6 build on these entries rather than writing their own:

  | Tables | Entry |
  | --- | --- |
  | `typeChildren`, `withTypeChildren`, `withListedParts`, `withPartsTaken`, `partsMapped` | a meet's parts; a difference's `of` and `minus` |
  | `structureKeyOf`, `spelledKindKey` | a meet keyed by its parts sorted by key; a difference by `of` and `minus` |
  | `typeText` | `A & B`, `A - B` |
  | `heldPartsOf`, finiteness `holds`, `isDisposable`, `ownSendability`, `json-forms#form` | a meet folds as its stronger side, a difference as its `of` (design 4.6); `json-forms#form` derives no form for a difference until phase 5 |
  | `matchParts` (`resolution/type-matches/`) | a difference matched whole meets its `of`'s case; a meet matches exactly |
  | lowering's `reference`, `ownKeyType` | unreachable, as for `parameter` (design 8) |

- **The new seam members** `meets` (membership), `partsOf`, `constraintsOf`, `boundOf` and
  `traitImplies` are implemented in `program-type-rules.ts` (design 1.2). Only the algebra reads
  them until 4a. `absorbs` stays beside `meets` until then.
- **`Answer`** and its four interned constants, in `type/answers.ts`.
- **The per-form variance table** `type/form-variance.ts`, which only the algebra reads until 4a.
- **`types/algebra/index.ts`,** with every function of design 3.2 at the signatures plan.md pins,
  and the reductions of 3.3, function meets at their greatest lower bound among them.
- **The descriptor** (design 3.4), memoized per type object, with one coinductive guard.
- **The budget and the fast paths** (design 3.5).
- **The algebra's entries tables,** registered by `programTypeRules` through
  `algebraTables(rules, table)`. Only top-level answers are kept, and the stand-in is
  `pendingAnswer`.
- **`recursiveOf`,** unused until 4a.
- **The strip after substitution,** in `substituted` and in lowering's `concreteIn`, both
  `withoutDifferences ∘ substitute`, inert until something produces a difference. Instance keys keep
  their differences.
- **Tests** (design 11), over a **universe covering every descriptor component** (review P6):
  - bits, integer intervals, and finite and cofinite strings;
  - one-element and longer tuples;
  - a nominal type with an invariant argument, an enum with an empty variant, an extern type;
  - functions differing in passing, marks and packs;
  - `any` with trait sets, type parameters, and a recursive type.

  The checks are the set laws, the naive twin (`types/algebra/naive.test-kit.ts`), substitution
  preserving below, the cache checks, and the budget cases.
- **The oracle sweep** (`slow` project) compiles `x is P` probes and runs them.
  - It reads a meet or a difference by composing tests: `v` is in `A - B` when it matches `A` and
    fails `B`.
  - One-element tuples stay out until phase 6, since today's matcher sees through them (B131).
- **Docs:** architecture.md, for the algebra owning set questions, `identity/` owning keys only,
  the normalization split, the tables registered at checker build, the per-form variance table and
  the strip; docs/reuse, for the algebra's API and the `None` helpers as the only spellings of
  `None` questions.

## 3a. Syntax

Design 9, less the resolution of `&` and `-`. It runs beside phase 2 and needs nothing from it.

- **Parser:**
  - the type levels: the difference and the meet;
  - the call-like `any(…)` and `keyof(…)`, each taking one operand;
  - the bare `any` node, recording its form;
  - constraints after `is` and inside `any(…)` through one reader;
  - §8.1's widened type-argument rule.
- **Words:** `keyof` becomes a keyword. `typeWords`, completion's word lists and semantic tokens
  follow.
- **Resolution, without the algebra:**
  - a call-like `any(…)`, and a bare `any` whose names are all traits, build through today's
    `any` constructor;
  - the grouping function in `written/` computes each bare node's split; turning a split into a meet
    is 3b's.
- **Printers and the formatter:**
  - call-like spellings, and the `(any(X) & T)?` grouping;
  - `keyof(S) - "a"` in place of `keysText`'s form;
  - the precedence test kit.
- **The grouping handoff:** a `compiler/compile` entry returning each bare node's split. `ista fmt`
  and the language server's formatting pass it to `formatModule`.
- **The VS Code grammar** and its test.
- **Respelling:** `.ista` sources by `ista fmt`; the about 157 spellings in `.test.ts` strings by
  script; the spec's 43 occurrences.
- **Rows:** `x: any Stringable`, `keyof S` (`ista fmt` rewrites them); `any X & T?` through
  `ista fmt`.
- **Spec:**
  - §2.2;
  - §4.2's Precedence bullet and the operators' syntax;
  - §8.1's Parsing rule;
  - §8.3's forms and respelling;
  - §5.2, §10.2, §10.5 and §11.2 for `keyof`, and the field-loop header;
  - §11.3's `case any(X)`;
  - the cheat sheet.
- **Docs:** docs/reuse/syntax-and-trees.md, for the new nodes; architecture.md, for the formatter's
  grouping handoff through `compiler/compile`.

## 3b. Written operators

After 4a, since every relation fitting `Int - 0` must understand a difference.

- **First, B140:** lowering's `synthesized/trait-objects.ts` finds an `any`'s constraint by trait,
  wrong once one trait is held twice (`any(Conv<Int>) & any(Conv<String>)` is one `any`).
- **Resolution:** written meets and differences through `meetOf` and `differenceOf`, at plan.md's
  pinned signatures. A `-` whose right side isn't testable is refused (Rule 6), through the algebra's `isTestable`.
  Extern keys spell a written difference, which they treat as unreachable today. A bare `any`'s split,
  read through 3a's `anyGroupingOf` so that `ista fmt` and the checker never disagree, becomes
  `any(X) & T`. 5108 is deleted.
- **Rows:**
  - `b: Int - 0`, `fn f(x: any(Stringable) - Int)`, and `difference-codec.test.ts` written with a
    real `code: Int - 0` field in place of its `withDifferenceField` patch;
  - `x: any Stringable & T`;
  - `(fn(Int) -> Int?) & (fn(String) -> Int)`;
  - a struct field and an enum payload of a difference type (`code: Int - 0`), compiled and run;
  - a generic parameter `T - None` instantiated at an optional (`f<Int?>`), compiled and run, the
    frame and the body agreeing on `Int`. `laidOutAlike` strips differences, so a fit recorded as-is in the
    generic body over `T - None` changes layout at the instance; the row checks lowering converts it.
- **Spec:** §8.3 states that a parenthesized trait list (`T is (A & B)`, `any((A & B))`) is refused:
  parentheses make a type, and a trait is not one. 3a writes the operators' syntax and 4a their
  meaning (§4.2), what `-` takes included.

## 4a. Relations

Design 4.1–4.5, Rules 4, 5, 11, 14.1, 14.6 and 14.7, with §12 step 4. The rewrite that deletes the
old relations: one phase, examined at its end.

- **Relations, fit, joins and widening:**
  - every relation in design 4.1 onto the algebra, and every unit it marks "delete" deleted;
  - fit's as-is case on `isBelow`, with `metInstantiation`'s uniqueness after it (design 4.2);
  - `joinOf(types, fitting)` in `fitting/join.ts` and `widened(type, origin, rules)` in
    `parts/widening.ts` (design 4.3), replacing the moved bodies.
- **The semantic callers of `sameNormalForm` move to `equivalent`** by design 2.2's criterion (review
  P5): a verdict a user sees is semantic; a table or cache key, or lowering, is identity. 4a sorts
  the callers in its own files; 4b and 5 sort those in theirs by the same criterion
  (`fitting/equality.ts`; `traits/sendability.ts`, `value-kinds.ts`, `json-forms.ts`).
- **Unions and differences:** `algebra.unionOf` everywhere, and the old `unions/unions.ts` deleted
  with `unionOfNormalized`. `fitting/equality.ts`'s `decidedEquality` stays for phase 6.
- **`meets` as membership** replaces `absorbs` and `mayHold`. The core drops its absorbing step and
  its `rules` parameter, and `unionOf` and `recursiveOf` take the merge over (design 1.2, 2.3).
- **Variance:** the per-form table serves every reader, the five encodings are deleted, and marks
  and packs are settled (design 4.5); the ordered entry for `Fn`; `Future<Never>` inside every
  `Future<T>`.
- **Raw `any` sites** move to `anyOf`.
- **Lowering and editor callers** (design 8): lowering's `holdsNone` calls `mayBeNone`, and
  `signature-help.ts` calls `presentPart`. QA runs programs to check lowering.
- **Rows:**
  - `type A = Box<"s"> | Box<String>`; `sendable fn() -> Int | fn() -> Int`;
  - `any(A & B) | any(A)` (B135); `String | keyof(S)` (B129);
  - the swapped `if c: x else: y` (B125); `x ?? "b"` (B132);
  - `fn widen(s: Slot<Never>)` (B123); `let g = f` (B128);
  - `take<A, B>(s: Shared<…>)` (B126); the mapped types with reordered fields (B127).
- **Performance:** checking the golden corpus takes at most 10% longer than on main, on one
  machine, and no corpus program answers `budgetAnswer`.
- **Spec:**
  - §4.1 (a type as a set of values, the six conversions);
  - §4.2 (the merge rule, the join, `??`, the operators' meaning);
  - §4.3 (a literal's base in its identity, agreeing values widening);
  - §6.4;
  - §7.1 (widening);
  - §8.1 (the variance table, `Fn`, what a type parameter means);
  - §8.3 (normalizing `any`);
  - §19.1.
- **Docs:** docs/reuse/types-and-fitting.md, replacing the `absorbingMember`/`mayHold` rule and
  dropping the `holds`, `commonType` and `presentType` lines; architecture.md, for the variance
  table and the end of the `unions/` interim.
- **P59 first:** the algebra's `unionOf` asks a full question per pair of members (2048 one-value
  tuples take 167 s); it scales before callers move onto it. `traitImplies` answers an `Answer`, and
  the queries are read from `algebra/questions.ts`.
- **Tracker:** B123, B125–B129, B132, B135, P59.

## 4b. Conformance and equality

Rules 12, 14.2 and 14.3, in folders 4a doesn't touch: `resolution/conformance/`'s witness search,
`traits/` member bounds, `fitting/equality.ts`'s legality part, and the equality construct. Moved
out of 4a on review P8, rather than adding a checkpoint inside it, so each is examined once, at its
end.

- **`Never`'s traits:** `Never` meets every trait none of whose requirements runs without a value,
  and its associated types are `Never`.
- **A member union in a trait bound,** allowed for traits whose requirements don't mention that
  member parameter, and checked for user traits by the same rule.
- **Its own `sameNormalForm` callers** sorted onto `equivalent` by design 2.2's criterion, as 4a does
  elsewhere.
- **`==` legality:** between unrelated types only where one side is a literal or `none`. The rule
  lives in `resolution/calls/equality.ts` (`equalityOf`), read by `==` and by patterns, built from `comparable`,
  `comparableAsMembers`, `isLiteralLike` and `fitEqualSides`.
- **Rows:** `show<T is Stringable>(xs: Array<T>)` given an `Array<Never>`.
- **Spec:** §8.1 (a member union in a trait bound), §8.2, §10.2.
- **Docs:** docs/reuse lines for the conformance and equality units.

## 5. Properties

Design 4.6. It runs beside 4a and 4b, in `properties/`, `traits/sendability.ts`,
`traits/disposable.ts`, `value-kinds.ts`, `rules/boundary/json-forms.ts` and
`rules/parametricity/opaque-types.ts`.

- **One walker,** `properties/value-walk.ts`, and the folds for sendability, disposability and the
  data kind, each answered in an entries table registered at checker build. Encodability is decided
  in the conformance search instead, since each part crosses through its own codec.
- **Meets and differences** keep phase 2's entries.
- **A difference's decoder** checks membership: its derived form in `json-forms.ts` and the codec code
  lowering synthesizes for it. Nothing writes a difference before 3b, so phase 2's entry refuses one.
- **Its own `sameNormalForm` callers** sorted onto `equivalent` by design 2.2's criterion, as 4a does
  elsewhere.
- **Rows:** `struct A { b: B, u: Int | String }` with `struct B { a: A? }` (B133); `s.k` for
  `S is struct { k is DataKind<"live"> }` (B134).
- **Docs:** docs/reuse lines for the walkers and folds.
- **B141:** a meet holds its sides as well as their held parts (`valueKindsOf(Session & T)` is empty
  today). Closed before 3b or 6 lands.
- **Tracker:** B133, B134, B141.

## 6. Patterns

Design 7, Rules 7, 8, 9, 13, 14.4 and 14.5. It runs beside 3b and 7.

- **Covers and selection** (as built, design 7): `walk/covers.ts` `coverOf` (`covers`, `surely`,
  `tests`) and one judge, `coverJudged` (`types/written/pattern-types.ts`), on a union and off
  one: none rules a pattern out, undecided never does (phase 6 refused an undecided type test;
  6b tests it per instantiation, as its meet, B157). What remains is `exhaustiveness/remaining.ts`
  `remainingOf`: the subject less what each case surely matched, less what Maranget finds taken
  whole, since a variant's coverage is no type. `leftOf`, `namesOtherType`, `literalPart` and
  exhaustiveness' own constructors are deleted; `memberTaken` stays, reading the judge;
  `remainingType` became `remainingOf`.
- **The one 5421 and 5422 producer,** against the subject, replacing `decidedEquality`,
  `literalsOf`, `isKnown` and the never-matching producers. `decidedEquality`'s
  `literalAgainstKnown` is deleted, not ported: `equalityOf` holds the one literal-or-none side.
  `x is P` is always true where `P` leaves nothing of its subject (`remainingOf`).
- **A literal side** (§10.2): a side whose type has one value, or one written as a literal,
  parenthesized or not. A Float literal counts once proposal 6 gives it a literal type; a
  collection literal and a union of literals don't. §10.2 says so. 5401 stays Maranget's.
- **Exhaustiveness:** `signatureOf` on `constructorsOf`, and `witnessText` on `sampleOf` for open
  leaves.
- **Type `match`:** exact; `NotYet` in place of `'undecided'`; members without type variables first,
  and one binding per variable. A difference matched whole meets its `of`'s case, through phase 2's
  entry.
- **Lowering of a test** (review P7): `lowering/values/members/tests.ts` and the pattern lowering
  follow the checker's recorded selection, so a `(None,)` tested against `none` takes the false
  branch when run.
- **Moved to 6b** (plan.md): the equivalent-tuples conversion, and the `any(X)` pattern with its
  run-time trait test, with their rows below.
- **The oracle** adds one-element tuples.
- **Rows:**
  - `match r: case Ok(v): v` on a `Result<Int, Never>`;
  - `match flag: case true: … case b: …`;
  - `x is String` with `x: "a"` (B136);
  - `x is none`, `x == none` with `x: (None,)` (B131), run as a program;
  - `case 1..=3` and `case 0..9` (B130);
  - `(Int, String | Bool)` where `(Int, String) | (Int, Bool)` is expected, run as a program (6b);
  - `case rest` after `case Int` on an `any(Stringable)`;
  - `Tag<String - "">`;
  - `x is any(X)` and `case any(X) as v`, a pattern no phase had owned (6b).
- **Spec:** §4.1 (`Bool` everywhere), §4.5, §4.6, §11.3 (tests as membership, and the `case any(X)`
  bullet 3a held), §11.4.
- **Docs:** docs/reuse, for the pattern units and the `remainingType` line.
- **Tracker:** B130, B131, B136, B146 closed; B156 and B157 filed.

## 7. Inference

Design 6, Rules 2 and 3. It runs beside 3b and 6.

- **"Not yet":**
  - the four deferred `true`s answer `NotYet`, and `#deeper` keeps the pair pending;
  - a choice made now settles first, then reports `pending` or `budget`;
  - `MatchNotes` move onto `BoundStore`'s undo log (B124);
  - the inference's fallback to the error type for an unsettled variable (`notes.ts`' `metError`,
    `fallbackOf`) answers `NotYet` instead.
- **The error type means an error** (review P5). Meanings 9 and 11 of forms-deep §2.16 get their
  own forms: a rule given open inputs returns the unreduced computed type itself, and "names one
  type, bounds nothing" gets its own answer in `memberUnionOf` (27 callers). Meanings 1–8, 10 and
  12 are errors and stay.
- **Use-site inference:**
  - open locals and the block constraint system;
  - `CallSystem` renamed `ConstraintSystem`;
  - bounds by position, with sites, and `matchReceiver` relating the callee's own parameter;
  - settling through `settleOne` with `joinOf` and `widened`;
  - the escape check for 5300;
  - record rewriting for every fact table;
  - `closed()` limited to finished systems;
  - hovers reading the settled block.
- **The record sweep:** over the corpus, no fact table holds a `variable` once its block has
  settled.
- **Rows:**
  - `let xs = []`, then `xs.push(1)`;
  - `const xs = []`, then only `xs.length`;
  - `fn fresh(): []`, `fn append(x: Int, xs = [])`, and `fn make():` returning `xs`;
  - the pushes, then `takes(xs)`;
  - `xs.includes("a")`, then `xs.push(1)`;
  - `const hold = holder()`, then `hold.it work()`.
- **Spec:** §3.3, §7.1 (open arguments decided by their uses), §8.1's receiver sentence, §9.
- **Docs:** architecture.md, for use-site inference; docs/reuse/calls-and-resolution.md, for the
  `ConstraintSystem` rename.
- **B142:** the stable key spells a type parameter with its declaration, a trait with its module and
  a variable without the counter, so no tie falls back to the run-dependent identity key.
- **Tracker:** B124, B142.

## 8. Layout at instantiation

A meet or difference over a type not known yet takes its layout only at an instance (`T - None` is an
`Int` at `T = Int?`), and Rule 4 may merge a member into a wider one there. Today the checker records
a layout in the generic body and patches it after substitution, in several places: `substitutedFit`,
`Fit.mergedInto` (4a), the `instantiated` fit kind and `undecidedFit` (3b), `layoutDecided` in
`fitting/as-is.ts`, and `constantValue`'s concrete layout. QA's crashes in 4a and 3b all came from
there.

- **The contract.** A fit recorded in a generic body says what goes where, in the body's own types.
  At an instance, lowering fits the substituted types (`fits/index.ts` `fitBetween` already does for
  concrete ones), keeping the union member the generic check chose (§8.1: a generic body is checked
  once) and choosing afresh only the conversion into it.
- **Deleted:** `Fit.mergedInto`, the `instantiated` fit kind, `substitutedFit`'s patches, and whatever
  of `undecidedFit`, `layoutDecided` and `constantValue`'s special case the refit subsumes.
- **Kept, as built:** a payload-free `undecided` conversion kind (the tech-lead's ruling,
  2026-11-21). The generic body records it for a value whose layout only an instantiation decides
  (`layoutDecided`: a meet, a difference or a computed type over a type not known yet), since its own
  decisions need that fit non-exact (a copy, a spread's copied or iterated). It carries no types, and
  nothing resolves or patches it: every instantiation fits its own types again, as for every kind.
- **Then the branch's code-quality debt**, DRY and cohesion first, each in its own commit:
  - Q91: one "map, keeping the very array" helper;
  - Q92: one list of a trait's parts for variance and requirements;
  - Q94: one "holds one value" predicate;
  - Q96: `entersAny` reads `meetsEach` instead of re-walking it;
  - Q97: one rule for a set inside a type (an `any`'s traits and a union's members);
  - B151: one shape for which constraint of an `any` a use goes through;
  - B139: `boundOf` bounds `S[K]` by its entry (behaviour, its own commit);
  - every code-quality item phases 6 and 7 file with this phase as owner.
- **Docs:** design 8 and architecture.md (the checker-to-lowering contract), docs/reuse.
- **Tracker:** Q99, Q91, Q92, Q94, Q96, Q97, B151, B139, and 6's and 7's code-quality items.

## How the parallel phases run

- **Forks and worktrees.** Each phase is a fork of the tech-lead. Parallel phases work in their own
  worktrees, reset to the integration branch's head first, since worktrees start at an old base.
  They lint against a cloned `node_modules`, since a symlinked one makes Biome falsely clean.
- **Iterating:** on the affected tests only; the full suite runs once, before the examiners.
- **Examiners:** spawned once per phase, when it is finished. The same ones re-review the fixes.
- **Discoveries:** a blocking one goes to the tech-lead, never to a sibling phase. What a later phase
  owns is deferred to it, not fixed early.
