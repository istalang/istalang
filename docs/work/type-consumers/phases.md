---
description: type consumers phase details — the answer truth table and fixed renames (A1), bug 5 (A2), the combinator, field folder, layout predicates, typed accessors and boundary test (B), one take per pattern and the difference rule beside the algebra (C), file ownership, rows and observation points — read with plan.md before building or examining a phase
owner: tech-lead
status: draft
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [plan, type-consumers]
---

# Type consumers — phases

Paths are under `src/compiler/checker/` unless they start with `src/` or `docs/`. Names here are
fixed: a phase that must change one asks the tech-lead, who tells the other phases.

## A1. Answers and names

**Contract** (`types/type/answers.ts`):

```ts
type BudgetReading = 'holds' | 'fails';             // what a past-budget answer reads as, here
mustHold(answer: Answer, budget: BudgetReading): boolean;
mayHold(answer: Answer, budget: BudgetReading): boolean;
```

| | yes | no | pending | budget |
|---|---|---|---|---|
| `mustHold` | true | false | false | `budget === 'holds'` |
| `mayHold` | true | false | true | `budget === 'holds'` |

So `isYes(a)` is `mustHold(a, 'fails')`, `holdsNow(a, rules)` is `mustHold(a, reading(rules))`,
`!isNo(a)` is `mayHold(a, 'holds')`, `!rulesOut(a, rules)` is `mayHold(a, reading(rules))`, where
`reading(rules)` is `'holds'` exactly where `rules.budgetHolds` is. Each site states its reading;
no default. `TypeRules.budgetHolds` stays the retry's switch and is read only through `reading`.

**Sites.** Every caller of `isYes`, `isNo`, `holdsNow`, `rulesOut` (about 45). Reading an answer's
kind stays where a site keeps the question open (`resolution/type-matches/type-matches.ts:310-314`,
`type-match-patterns.ts:117`) or reports 5381 (`types/written/pattern-types.ts:242`), each with a
comment saying which.

**Renames** (one meaning per exported name):

| Now | Becomes | Why |
|---|---|---|
| `lookup/members.ts` `membersOf(checker, …)` | `accessibleMembersOf` | the type model's `membersOf` (a union's members) is the root |
| `src/compiler/lowering/flow/parts.ts` `fieldOf` | `laidOutFieldOf` | the checker's `fieldOf` is B's fold |
| `types/traits/struct-keys.ts` `memberUnionOf(checker, parameter)` | `declaredMemberUnionOf` | `TypeRules.memberUnionOf(type)` keeps the name |
| `types/properties/value-walk.ts` `partsOf(view, type)` | `heldPartsOf` | `TypeRules.partsOf` (what a nominal value is built from) keeps the name |
| `src/compiler/lowering/values/members/holdings.ts` `laidOutAs` | deleted for `unfolded` | same function |

**Intended readings.** A1's report carries a table: each site, the reading it keeps, and the
reading its question intends, with one line of why. A site where the two differ is flagged to the
tech-lead, who decides; A1 changes no reading itself.

**Rows.** Every existing test passes, edited only by mechanical renames of imports and calls (`types/algebra/laws.test.ts`, `naive.test-kit.ts`), assertions unchanged; a unit test runs the truth table against both functions. The two "may hold none" sites (`fitting/unwrapped.ts`, `src/compiler/lowering/flow/operations.ts`) ask different questions and keep their different readings, each stated.

## A2. A type over unknowns waits (bugs 5, 6, B163)

One rule: a type whose reduction waits on a type not known yet waits for the instantiation where a
choice depends on it. A meet or difference over an unknown infers no type argument (§4.2): the
value is fitted once another argument settles the variable, else 5100.
- `types/parts` `reducesOnceKnown(type)`: a computed type, or a meet or difference over an unknown.
  `awaitsInstantiation` is `isOpaque || reducesOnceKnown`; fitting's `layoutDecided` reads it.
- `equal.ts` and `relate.ts` answer not yet for a meet or difference over an unsolved variable
  (bug 5: `first(1, 2)` takes `T` from `y`). A pending relation counts for no overload among several
  that apply. Fitting takes a difference known now apart by its left side and tests the value a
  conversion makes against what it takes out (B168).
- Type matches (`matchType`, `matchStruct`, `variableMeets`, `memberReduced`) read
  `awaitsInstantiation`: not yet, not no (bug 6). Conformance and witness closing read it for a meet.
- Unchanged, reading `isOpaque`: `unsolved` (a computed type over a meet or difference is refused at
  its declaration, 5160; B moves it with bug 1), `known-constraints.ts`' mapped values, sendability.

Rows (`test/unions/waiting-on-unknowns.test.ts`, `not-yet.test.ts`): `first(1, 2)` is an `Int`,
`first(1, "a")` 5001, `only(1)` through a meet or difference 5100; the `T - None` analogues; each type-match site on a meet and a difference;
B163 kept as a preservation row (it did not reproduce).

## B. Value queries

Evidence: `research-raw/predicates-retry-accessors.md`, `plan-review-fable.md`.

**One combinator, no new union** (`types/type/value-guarantees.ts`, beside `guaranteedTypesOf`):

```ts
type Guaranteed = Exclude<Type, MeetType | DifferenceType>;
askGuaranteed<A>(type: Type, ask: (part: Guaranteed) => A, combine: (answers: readonly A[]) => A): A;
```

It descends through meets and differences to a fixpoint (`T & ((Int, Int) - (0, 0))` normalizes to
`((Int, Int) & T) - (0, 0)`, whose one left side is a meet: descended again) and asks `ask` of each
part it reaches, then combines. Layout is the question's business: the field, item and key questions
lay each part out (`outerLayoutOf`) and descend again where that yields a meet or difference; the
constraint and disposal tables take the part as it is, recursive parts not laid out, as today.
`guaranteedTypesOf` stays the one-step rule. `askGuaranteed` replaces: `meetFieldType`,
`storedFieldOf`'s part test, `tupleItemsOf`'s meet, the two `known-constraints.ts` tables and
`disposable.ts`, which then key on `Exclude<Kind, 'meet' | 'difference'>` plus one call. It does not
serve, and these stay as they are, each with a banner line saying why: `heldPartsOf` (the value walk
visits immediate parts), `json-forms.ts` (a difference keeps its own form; its meet arm stays),
`fieldOf`'s meet over the constraints requiring a field (constraints, not parts), the value walk's
cycle-aware `fold.meet`, the write rule (meet and difference refuse differently),
`known-requirements.ts` (an origin).

**Fields, items and keys: one folder, `types/traits/fields/`.** The decisions move there:
`fieldOf`, `namedFieldRead`'s and `structFieldOf`'s decisions, `storedFieldOf`, the write rule from
`resolution/calls/places.ts` (`readOnlyPart`), `tupleItemsOf` (from `algebra/layout.ts`, as
`laidOutTupleOf`, returning the met `TupleType`),
`fieldTypeOf` and `keysOf`. `surface/checked-field.ts` keeps only the types (`FieldRead`,
`FoundField`) and builders without decisions; no new `CheckerContext` operation. `fieldOf` stays
lazy per name. Whether a write is refused is its own question, asked only by a changed place:
`fieldWriteOf`/`itemWriteOf` answer `PartWrite`, `'allowed' | { refused: 'meet' | 'difference' |
'required' }` (5153's reasons, and 5152 from the `required` read: a trait-required field written through
`&any(Has)` or `&T`, `T is Has`). `TypeRules.fieldType(of, key: Type)` and `keysOf(of, without)`
keep their signatures and read the folder, including a constrained parameter's unnamed remainder
(§8.1). A union reads no field (§4.2: 5013). Direct requirements: `known-requirements.ts` answers one
holder; `resolution/choosing/candidates.ts` keeps discovering nested holders and deduplicating.

**Layout predicates, fixed:**
- `readsThroughConstraints(type)` (`types/type`, beside `askGuaranteed`; it is
  `askGuaranteed(type, isOpaque, some)`): parameter, variable, computed: true; meet or difference:
  true where a part it reaches is; `any`, tuple, concrete: false. Callers: keys and field types
  (`struct-keys.ts`), `known-constraints.ts`' field and associated rules, `places.ts`,
  `shortfalls/index.ts` (bug 7), `checked-field.ts`, the editor's hover. Each caller whose answer changes
  gets a row; the others a line in B's report saying why.
- `awaitsInstantiation` and `reducesOnceKnown`: A2's, read as it leaves them; B builds on
  `reducesOnceKnown` rather than a second home, and moves `unsolved` to `awaitsInstantiation` with
  bug 1.
- Inference (a value into a meet, `relate.ts`) and fitting (a value into a difference,
  `convertedInto`) decompose by parts too, but answer whether a value fits, not what its fields or
  items are; B's report states whether they read `askGuaranteed` or why they stay apart.
- `layoutDecided(type)` moves from `types/fitting` to `types/parts`, unchanged; fitting reads it.
- `isOpaque` stays only as the plain kind guard; `layoutDecided`'s private copy of it goes.

**Present part.** `presentPart` (algebra: the type less `None`) and `unwrapped` (fitting: what the
optional operators take apart; undefined for `Int`) stay two questions; `unwrapped` reads
`mayBeNone` instead of re-deriving it per member, and keeps its layout check: on an unconstrained `T`,
`mayBeNone(T)` is yes while `unwrapped(T)` is undefined, so `x ?? x` on `T` stays 5406.

**Typed where it holds.** `outerLayoutOf` returns `Exclude<Type, RecursiveType | DifferenceType>`
(no caller changes). `checker.fieldsOf`/`fieldNamed` and `tupleElements` stay probes on `Type`:
narrowing them needs about 20 guards that compile back to the silent no (research §3), on the
checker's surface and in C's files; the value reads that misuse it (`lookup/members.ts`, `rules/flow/build/`,
`rules/computation/forms.ts`) read the folder. Because a guard can compile back to a silent no, a
small boundary test (`test/type-consumers.test.ts`) also holds: the migrated value consumers
(`lookup/`, `src/editor/language-service/completion/places/member.ts`, `rules/flow/build/`,
`literals/tuples.ts`) read no meet or difference kind (a check, a `case`, a table entry) and no
`tupleElements`/`guaranteedTypesOf`/`outerLayoutOf`; C's `completion/places/patterns/` is not in it.

**Gone after B** (grep finds no export): `meetFieldType`, `storedFieldOf` from `known-fields.ts`
(it lives in `fields/`), `tupleItemsOf` in `algebra/layout.ts`, `guaranteedConstraints`, `guaranteedStructConstraints`,
`disposableThroughGuarantees`, `readOnlyPart`'s own walk, `layoutDecided` in `types/fitting`, and
the field decisions in `surface/checked-field.ts`. Lines moved and removed are listed; growth is
only the write question, the combinators with `readsThroughConstraints`, and code tied to a row.

**Rows.** Structure first: existing tests pass, edited only by mechanical renames. Then, red first:
- bug 1: for `fn f<T is struct { a: Int }>(x: T - None)`, `"a"` is a member of `keyof(T - None)` and
  `(T - None)["a"]` is `Int`; instantiated with `struct AB { a: Int, b: String }`, `"b"` is a key
  too; for `{ a: Int } & T`, `"a"` is a member of its `keyof`; with `T` unconstrained, `x.a` on
  `T - None` is 5013;
- bug 2 (editor, `completion/places/member.ts`): `.0`, `.1` offered on a `(Int, Int) - (0, 0)`
  value; `a` on a `{ a: Int? } & T` value; on `A | B` with `a: Int` each, `a` not offered;
- bug 4: both flow-IR reads `const (a, b) = t` makes for `t: (Int, Int) - (0, 0)` are `Int`;
  `t.0` there and on `type List = (Int, List?)` stays `Int` (green control);
- bug 7: with `T is struct { a: Int }`, a `T - None` value passes where `struct { a: Int }` is
  required (refused today, `shortfalls/index.ts`);
- preserved: every write refused today keeps its code and reason (5153, 5152), for fields and tuple
  items; a field a struct constraint names is still writable; `x ?? x` on `T` is 5406 and on `T?`
  checks; for `T & ((Int, Int) - (0, 0))` the items are `Int, Int` and the JSON form is a
  difference; constraints and disposal of a meet holding a recursive type are unchanged;
- laws (fast-check over `types/algebra/universe.test-kit.ts`, which gains structs, shapes and a
  struct-constrained parameter, so the laws are not vacuous): a field of `A & B` is the meet of the
  parts' fields; where `A - P` keeps its difference form, its fields, items and keys are those of
  `A` (control: `A = (Int, Int) | String`, `P = String`: `A` has no items, `A - P` has `Int, Int`);
  `k` is a key of `t` exactly where `fieldType(t, k)` is not the error type.

## C. What a case takes

**Today.** One walk yields, per pattern head, `surely: Type` and `shape: Shape`, built by separate
rules and reconciled only in `remainingOf` (`exhaustiveness/remaining.ts`) through `isTakenWhole`.
`outside-values.ts` `typeShape` re-derives how a difference's `minus` splits a part, beside the
algebra's `differenceOf`/`isTestable`, with gaps (`None`, argument-free nominals and `any` types on an
open part). An unguarded downcast and an explicit guard both enter the matrix as guarded
(`constructs/expressions/control/match.ts:58-64`). Evidence: `research-raw/pattern-coverage.md`.

**Algebra** (`types/algebra/`, types and answers only):

```ts
type Taken =
  | { kind: 'none' }                                            // `taking` takes nothing of part
  | { kind: 'all' }                                             // `taking` takes all of part
  | { kind: 'members'; members: readonly { member: Type; taken: Taken }[] }  // per member, what of it
  | { kind: 'rows'; rows: readonly (readonly Taken[])[] };  // tuple rows, what of each item, by position
constructorsTaken(part: Type, taking: Type, rules: AlgebraRules): Taken;
```

It moves `typeShape`'s rule (per-member containment, literals, `None`, nominals and `any` types of an
open part) beside `differenceOf`; on an open part it returns the testable values `taking` names, so
`constructorsTaken(T, None)` is `members: [None: all]`, and the pattern side keys that member as it keys
`case none`, on any part, not only an optional; for a tuple part it returns the rows `taking` holds and patterns map
each position, so a partial exclusion survives: `(Bool, Bool) - (true, true)` gives
`rows: [[members [true], members [true]]]`, which keeps today's 5422 on `case (true, true)` and leaves `(true, false)`
reachable. `differenceOf`'s per-member filter and `constructorsTaken` share one split of `taking`'s members
against `part`, so the rule exists once. Its answers read the `'fails'` budget reading. No cache:
`typeShape` is uncached today; one is added only if the merge's timing row fails, keyed by its
inputs alone.

**Patterns** (`constructs/patterns/`):

```ts
type Take =
  | { kind: 'typed'; type: Type }                    // a take a type expresses: surely = type
  | { kind: 'shaped'; shape: Shape }                 // a variant or a tested item: surely Never (§11.3)
  | { kind: 'selected'; type: Type; inner: Take }  // a union member selected, or a downcast: same row
  | { kind: 'alternatives'; takes: readonly Take[] };  // `p | q`: each projection combines its children
// a guard is a `Shape` (`exhaustiveness/shape-forms.ts`), never `Shape | undefined`
```

A `typed` take's matrix row is the same `Taken`-to-shape map over `constructorsTaken(part,
take.type)`, so no second copy of that rule stays in the walk (`walk/members.ts`). On a union subject
the existing member selection supplies the outer constructor and the projection runs on the member:
`true` on `Bool | String` selects the `Bool` member, and `constructorsTaken(Bool, true)` gives its
child. A `selected` take's
`inner` is what it then tests inside (`case P{x == 0}` on an `any`): duplicates are judged on the
whole take, never on the downcast's type alone. `alternatives` keeps each child: `surely` is the
union of the children's, and the row is the children's or-row.

Each head yields one `Take`; `surely` and the matrix row are both derived from it, so they agree by
construction, and a `selected` take is distinct from an explicit guard (`if`), so two identical
unguarded downcasts are seen as duplicates. `outsideShape` maps `constructorsTaken` to shapes, uncached. The array signature reads `outerLayoutOf` (as today's
other sites do) before `arrayElement`. `Shape`, witnesses, array lengths, guards, or-rows and the
Maranget matrix stay in patterns. Coverage reads every answer `'fails'`: `remaining.ts`,
`outside-values.ts` and `constructors-of.ts` agree, and the retry never changes what a match covers.
No retry reaches coverage (`checker.typeRules` never has `budgetHolds`;
`research-raw/predicates-retry-accessors.md` §2), so `question-budget.test.ts`'s member-past-budget
row pins the reading.

**Rows**, red first:
- bug 3 (editor, `completion/places/patterns/pattern.ts`): with a declared trait `Shows` met by a
  struct `P` and by `Int`, downcast completion on an `any(Shows) - Int` value offers `P` and not `Int`;
- `fn f<T>(d: (T, Int) - (None, 0))` with `case (none, 0)`: ruled out (5422);
- `match x: case Int: 1; case Int: 2; case _: 3` on `any(Shows)`: the second case 5401; with
  `case Int if c: 1` first, the second stays reachable;
- preserved, composition: with `enum E { A, B }` and subject `Int | E`, after `case 0 | A` a later
  `case A` is 5401 and the fallback binder is `(Int - 0) | E`; on `any(Shows)` with a conforming
  struct `P`, `case P{x == 0}`, `case P{x == 1}`, `case P` are all reachable in order;
- preserved: `(Bool, Bool) - (true, true)` with `case (true, true)` is 5422 and `case (true, false)`
  reachable; after `case (false, _)`, a fallback binder keeps the whole difference (§11.3: a pattern
  testing an item surely matches nothing) while coverage knows only `(true, false)` is left;
  `type Rose = Array<Rose>` with only `case []` is 5400 with witness `[_, ..._]`, and a repeated `[]`
  is 5401; two matches on one array of tuple differences with different pattern lengths, in both
  orders, give the same missing cases as each alone; after editing a declaration the subject reads,
  coverage equals a fresh checker's; every existing pattern and exhaustiveness test passes;
- preserved: on `Bool | String`, `case true`, `case false`, `case String` is exhaustive and a
  repeated `case true` is 5401;
- laws: for a part that is one member (not a union), `constructorsTaken(part, taking)` agrees with
  the naive oracle's `part ∩ taking` (`types/algebra/naive.test-kit.ts`); for every `Take`, `surely`
  is below what its row covers.

## Ownership and observation

- A1 owns `answers.ts` and the renamed files. B owns `types/type/value-guarantees.ts`, the predicates,
  `types/traits/fields/`, the tables it rewrites, `lookup/`, `rules/flow/build/`, the boundary test and
  `docs/reuse/types-and-fitting.md`'s table. C owns `constructs/patterns/`,
  `types/written/pattern-types.ts`, `types/algebra/constructors-of.ts`, `differenceOf`'s split in
  `types/algebra/index.ts` and `completion/places/patterns/`. B's narrower `outerLayoutOf` return type
  compiles at C's call sites unchanged. `docs/work/tracker.md` is shared; conflicts are line-level.
- Filed, not in scope: B162, patterns read a meet such as `(Int, Int) & T` as no tuple
  (`pattern-types.ts`, `pattern-forms.ts`).
- Observation points: checker and run rows through `ista check`/`ista run` programs; editor rows
  through the language-service tests (`npm test` skips `src/editor`: run them directly); flow rows
  through the flow IR test kit.
- "Production lines fall": `wc -l` over `src/**/*.ts` minus `*.test.ts`, `*.test-kit.ts`,
  `*.sweep.ts`, against `6a51a055`, measured per phase over its own diff.

**Laws (all phases).** Every relation that binds variables or decides layout has a soundness and a
completeness law over the universe kit, with the variable given elsewhere (`inference-laws.test.ts`,
`difference-laws.test.ts`).
