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

## A2. Bug 5

`types/inference/relate.ts` and `equal.ts` answer `pendingAnswer` for a computed type holding a
variable; a meet or difference holding one falls to a definite no. Rows (`test/unions/` or the
inference tests): `first(1, 2)` for `fn first<T>(x: T & Int, y: T) -> T: y` is an `Int`, red first;
`first(1, "a")` is refused; the `T - None` analogue stays green; relating and invariant equality each
get a row. A2 owns `relate.ts` and `equal.ts`; A1 touches them only for collapse sites, and A2
rebases over A1.

## B. Value queries

Evidence: `research-raw/predicates-retry-accessors.md`, `plan-review-fable.md`.

**One combinator, no new union** (`types/type/value-guarantees.ts`, beside `guaranteedTypesOf`):

```ts
askGuaranteed<A>(type: Type, ask: (laidOut: Type) => A, combine: (answers: readonly A[]) => A): A;
```

It asks `ask` of each type a value of `type` is a value of (a meet's parts, a difference's left
side, else the type), each laid out (`outerLayoutOf`), and combines. It replaces the hand-written
copies: `meetFieldType`, `storedFieldOf`'s part test, `tupleItemsOf`'s meet, the two
`known-constraints.ts` tables, `disposable.ts`, `value-walk.ts`'s holdings and `json-forms.ts`'s
meet arm; those tables then key on `Exclude<Kind, 'meet' | 'difference'>` plus one call. It does not
serve, and these stay as they are, each with a banner line saying why: `fieldOf`'s meet over the
constraints requiring a field (constraints, not parts), the value walk's cycle-aware `fold.meet`,
the write rule (meet and difference refuse differently), `known-requirements.ts` (an origin).

**Fields, items and keys: one folder, `types/traits/fields/`.** The decisions move there:
`fieldOf`, `namedFieldRead`'s and `structFieldOf`'s decisions, `storedFieldOf`, the write rule from
`resolution/calls/places.ts` (`readOnlyPart`), `tupleItemsOf` (from `algebra/layout.ts`),
`fieldTypeOf` and `keysOf`. `surface/checked-field.ts` keeps only the types (`FieldRead`,
`FoundField`) and builders without decisions; no new `CheckerContext` operation. `fieldOf` stays
lazy per name and returns `write: 'allowed' | { refused: 'meet' | 'difference' | 'required' }`
(5153's reasons, and 5152 from the `required` read: a trait-required field written through
`&any(Has)` or `&T`, `T is Has`). `TypeRules.fieldType(of, key: Type)` and `keysOf(of, without)`
keep their signatures and read the folder, including a constrained parameter's unnamed remainder
(§8.1). A union reads no field (§4.2: 5013). Direct requirements: `known-requirements.ts` answers one
holder; `resolution/choosing/candidates.ts` keeps discovering nested holders and deduplicating.

**Layout predicates, fixed:**
- `knownByConstraints(type)` (`types/type`): parameter, variable, computed: true; meet or
  difference: true where a guaranteed type is; `any`, tuple, concrete: false. Callers: keys and
  field types (`struct-keys.ts`), `known-constraints.ts`' field and associated rules, `places.ts`,
  `shortfalls.ts`, `checked-field.ts`, the editor's hover.
- `awaitsInstantiation(type)` (`types/parts`): as today, a meet over an unknown type added. Callers:
  type matches (pending, not no), `program-type-rules.ts`' `unsolved`, conformance and witness
  closing, `known-constraints.ts`' mapped values, `sendability.ts`' `'depends'`.
- `layoutDecided(type)` moves from `types/fitting` to `types/parts`, unchanged; fitting reads it.
- `isOpaque` stays only as the plain kind guard; `layoutDecided`'s private copy of it goes.

**Present part.** `presentPart` (algebra: the type less `None`) and `unwrapped` (fitting: what the
optional operators take apart; undefined for `Int`) stay two questions; `unwrapped` reads
`mayBeNone` instead of re-deriving it per member.

**Typed where it holds.** `outerLayoutOf` returns `Exclude<Type, RecursiveType | DifferenceType>`;
`checker.fieldsOf`/`fieldNamed` take `StructValueType | RecursiveType`. `tupleElements` stays a probe
(packs may be parameters); the value reads that misuse it (`lookup/members.ts`, `rules/flow/build/`,
`rules/computation/forms.ts`) read the folder. Because a guard can compile back to a silent no, a
small boundary test (`test/type-consumers.test.ts`) also holds: the migrated value consumers
(`lookup/`, `src/editor/language-service/completion/places/member.ts`, `rules/flow/build/`,
`literals/tuples.ts`) read no meet or difference kind (a check, a `case`, a table entry) and no
`tupleElements`/`guaranteedTypesOf`/`outerLayoutOf`; C's `completion/places/patterns/` is not in it.

**Gone after B** (grep finds no export): `meetFieldType`, `storedFieldOf`, `tupleItemsOf` in
`algebra/layout.ts`, `guaranteedConstraints`, `guaranteedStructConstraints`,
`disposableThroughGuarantees`, `readOnlyPart`'s own walk, `layoutDecided` in `types/fitting`, and
the field decisions in `surface/checked-field.ts`. Production lines fall.

**Rows.** Structure first: existing tests pass, edited only by mechanical renames. Then, red first:
- bug 1: for `fn f<T is struct { a: Int }>(x: T - None)`, `"a"` is a member of `keyof(T - None)` and
  `(T - None)["a"]` is `Int`; instantiated with `struct AB { a: Int, b: String }`, `"b"` is a key
  too; for `{ a: Int } & T`, `"a"` is a member of its `keyof`; with `T` unconstrained, `x.a` on
  `T - None` is 5013;
- bug 2 (editor, `completion/places/member.ts`): `.0`, `.1` offered on a `(Int, Int) - (0, 0)`
  value; `a` on a `{ a: Int? } & T` value; on `A | B` with `a: Int` each, `a` not offered;
- bug 4: both flow-IR reads `const (a, b) = t` makes for `t: (Int, Int) - (0, 0)` are `Int`;
  `t.0` there and on `type List = (Int, List?)` stays `Int` (green control);
- bug 6: a type match `case Int` on `T & Int` answers not yet (a definite no today), and at
  `T = Int` reduces to that case;
- bug 7: with `T is struct { a: Int }`, a `T - None` value passes where `struct { a: Int }` is
  required (refused today, `shortfalls.ts`);
- preserved: every write refused today keeps its code and reason (5153, 5152); a field a struct
  constraint names is still writable;
- laws (fast-check over `types/algebra/universe.test-kit.ts`): a field of `A & B` is the meet of the
  parts' fields; fields, items and keys of `A - P` are those of `A`; `k` is a key of `t` exactly
  where `fieldType(t, k)` is not the error type.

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
  | { kind: 'none' }                                            // minus takes nothing of part
  | { kind: 'all' }                                             // minus takes all of part
  | { kind: 'members'; members: readonly Type[] }  // part's values taking holds wholly, as members
  | { kind: 'rows'; rows: readonly (readonly Type[])[] };       // tuple rows taking holds, by position
constructorsTaken(part: Type, taking: Type, rules: AlgebraRules): Taken;
```

It moves `typeShape`'s rule (per-member containment, literals, `None`, nominals and `any` types of an
open part) beside `differenceOf`; on an open part it returns the testable values `taking` names, so
`constructorsTaken(T, None)` is `members: [None]`, and the pattern side keys that member as it keys
`case none`, on any part, not only an optional; for a tuple part it returns the rows `minus` holds and patterns map
each position, so a partial exclusion survives: `(Bool, Bool) - (true, true)` gives
`rows: [[true, true]]`, which keeps today's 5422 on `case (true, true)` and leaves `(true, false)`
reachable. `differenceOf`'s per-member filter and `constructorsTaken` share one split of `taking`'s members
against `part`, so the rule exists once. Its answers read the `'fails'` budget reading. No cache:
`typeShape` is uncached today; one is added only if the merge's timing row fails, keyed by its
inputs alone.

**Patterns** (`constructs/patterns/`):

```ts
type Take =
  | { kind: 'typed'; type: Type }                    // a take a type expresses: surely = type
  | { kind: 'shaped'; shape: Shape }                 // a variant or a tested item: surely Never (§11.3)
  | { kind: 'test'; type: Type; test: 'downcast' | 'throughAny' | 'undecided'; inner?: Take }
  | { kind: 'alternatives'; takes: readonly Take[] };  // `p | q`: each projection combines its children
```

A `typed` take's matrix row is the same `Taken`-to-shape map over `constructorsTaken(part,
take.type)`, so no second copy of that rule stays in the walk (`walk/members.ts`). A `test` take's
`inner` is what it then tests inside (`case P{x == 0}` on an `any`): duplicates are judged on the
whole take, never on the downcast's type alone. `alternatives` keeps each child: `surely` is the
union of the children's, and the row is the children's or-row.

Each head yields one `Take`; `surely` and the matrix row are both derived from it, so they agree by
construction, and the `test` variant is distinct from an explicit guard (`if`), so two identical
unguarded downcasts are seen as duplicates. `outsideShape` maps `constructorsTaken` to shapes, uncached. The array signature reads `outerLayoutOf` (as today's
other sites do) before `arrayElement`. `Shape`, witnesses, array lengths, guards, or-rows and the
Maranget matrix stay in patterns. Coverage reads every answer `'fails'`: `remaining.ts`,
`outside-values.ts` and `constructors-of.ts` agree, and the retry never changes what a match covers.
No retry reaches coverage (`checker.typeRules` never has `budgetHolds`;
`research-raw/predicates-retry-accessors.md` §2), so `question-budget.test.ts`'s member-past-budget
row pins the reading.

**Rows**, red first:
- bug 3 (editor, `completion/places/patterns/pattern.ts`): downcast completion on an `any(Shows) - Int`
  value offers a visible type meeting `Shows`, and not `Int`;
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
- laws: `constructorsTaken(part, taking)` agrees with the naive oracle's `part ∩ taking`
  (`types/algebra/naive.test-kit.ts`); for every `Take`, `surely` is below what its row covers.

## Ownership and observation

- A1 owns `answers.ts` and the renamed files. B owns `types/type/value-guarantees.ts`, the predicates,
  `types/traits/fields/`, the tables it rewrites, `lookup/`, `rules/flow/build/`, the boundary test and
  `docs/reuse/types-and-fitting.md`'s table. C owns `constructs/patterns/`,
  `types/written/pattern-types.ts`, `types/algebra/constructors-of.ts`, `differenceOf`'s split in
  `types/algebra/index.ts` and `completion/places/patterns/`. B's narrower `outerLayoutOf` return type
  compiles at C's call sites unchanged. `docs/work/tracker.md` is shared; conflicts are line-level.
- Filed, not in scope: B162, patterns read a meet such as `(Int, Int) & T` as no tuple
  (`pattern-types.ts`, `pattern-forms.ts`); B163, a JSON codec derived now for a meet over `T`
  (`conformance.ts`), unverified.
- Observation points: checker and run rows through `ista check`/`ista run` programs; editor rows
  through the language-service tests (`npm test` skips `src/editor`: run them directly); flow rows
  through the flow IR test kit.
- "Production lines fall": `wc -l` over `src/**/*.ts` minus `*.test.ts`, `*.test-kit.ts`,
  `*.sweep.ts`, against `6a51a055`, measured per phase over its own diff.
