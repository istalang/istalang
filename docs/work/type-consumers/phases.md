---
description: type consumers phase details — the answer truth table and fixed renames (A1), bug 5 (A2), the decomposition, folds and allow-list (B), one take per pattern and the difference rule beside the algebra (C), file ownership, rows and observation points — read with plan.md before building or examining a phase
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

**Rows.** Every existing test passes, edited only by mechanical renames of imports and calls (`types/algebra/laws.test.ts`, `naive.test-kit.ts`), assertions unchanged; a unit test runs the truth table against both functions. The two "may hold none" sites (`fitting/unwrapped.ts`, `src/compiler/lowering/flow/operations.ts`) ask different questions and keep their different readings, each stated.

## A2. Bug 5

`types/inference/relate.ts` and `equal.ts` answer `pendingAnswer` for a computed type holding a
variable; a meet or difference holding one falls to a definite no. Rows (`test/unions/` or the
inference tests): `first(1, 2)` for `fn first<T>(x: T & Int, y: T) -> T: y` is an `Int`, red first;
`first(1, "a")` is refused; the `T - None` analogue stays green; relating and invariant equality each
get a row. A2 owns `relate.ts` and `equal.ts`; A1 touches them only for collapse sites, and A2
rebases over A1.

## B. Value queries

**Decomposition** (`types/type/`, one kind-keyed table, the only place that splits these kinds for
value consumers):

```ts
type Decomposed =
  | { kind: 'laidOut'; type: LaidOutType }                  // concrete: struct, shape, tuple, nominal…
  | { kind: 'parts'; parts: readonly Type[] }                // a meet: read each, met; read only
  | { kind: 'without'; of: Type; minus: Type }               // a difference: read `of`; writes as below
  | { kind: 'members'; members: readonly Type[] }            // a union
  | { kind: 'parameter'; type: TypeParameterType | VariableType }
  | { kind: 'any'; type: AnyType }
  | { kind: 'computed'; type: ComputedType }
  | { kind: 'error' };
decomposed(type: Type): Decomposed;                          // unfolds recursion first
type LaidOutType = Exclude<Type, MeetType | DifferenceType | UnionType | RecursiveType |
  TypeParameterType | VariableType | AnyType | ComputedType | ErrorType>;
```

The five tables below are keyed on `LaidOutType` for the `laidOut` arm, so they carry no entry for
a kind the decomposition already split.

Each arm carries the narrowed input its fold consumes (`known-constraints.ts` needs different
evidence for an `any`, a parameter and a computed type). `guaranteedTypesOf` and `outerLayoutOf`
become views of `decomposed` (one level each), not rules of their own.

**Folds**, each at the layer its question needs, dependencies pointing down:
- **Fields, items, keys** — the decision lives in `types/traits/known-fields.ts` (with
  `struct-keys.ts`). `FieldRead`, `FoundField` and their builders stay in `surface/checked-field.ts`,
  which the fold imports (today's direction); surface code that needs a lookup asks through a
  `CheckerContext` operation wired to the fold, never by importing it. `fieldOf` stays lazy per name
  and adds `write: 'allowed' | { refused: 'meet' | 'difference' | 'required' }`: `'meet'` and
  `'difference'` are 5153's reasons (refused through `parts`, and through `without` where `minus`
  holds a tuple, unless a struct constraint names the field); `'required'` is 5152, derived from the
  `required` `FieldRead` (a field a trait requires, written through `&any(Has)` or `&T` with
  `T is Has`). `TypeRules.fieldType(of, key: Type)` and `keysOf(of, without)` keep their signatures and
  read the fold, including the unnamed remainder a constrained parameter's keys keep (§8.1). A
  `members` decomposition reads no field (§4.2: 5013). `storedFieldOf`, `namedFieldRead`'s decision,
  `structFieldOf`'s callers and `lookup`'s field listing read the fold; `resolution/calls/places.ts`
  reads `write`.
- **Items** — the tuple items a value reads, in the same fold (`tupleItemsOf` folded in), with the
  same `write`; `rules/flow/build/` and `constructs/expressions/literals/tuples.ts` read it.
- **Direct requirements** — `types/traits/known-requirements.ts` answers one holder;
  `resolution/choosing/candidates.ts` keeps discovering holders nested in argument types and
  deduplicating them, reading the fold for each.
- **Present part** — unchanged in substance: `presentPart` (algebra: the type with `None` taken out;
  `presentPart(Int)` is `Int`) and `unwrapped` (fitting: what the optional operators take a value apart
  to; `unwrapped(Int)` is undefined) answer different questions. B documents both contracts in the
  reuse table and reads each where its question is asked.
- **Layout awaits an instance** — `isOpaque`, `awaitsInstantiation` and `layoutDecided` answer three
  questions today and disagree on a meet. B writes down each caller's question, keeps one predicate
  per distinct question at the lowest layer its callers share (`types/type` or `types/parts`), and
  names each for it.
- **The five tables** (`known-constraints.ts` ×2, `disposable.ts`, `sendability.ts`, `value-walk.ts`)
  read `decomposed` for meet and difference instead of listing them.

**Boundary test** (`test/type-consumers.test.ts`, in the style of `test/vscode-grammar.test.ts`): the
value consumers B migrates (the files named under Folds, `lookup/`, and
`src/editor/language-service/completion/`) read no `meet` or `difference` kind — neither
`kind === …`, a `case`, nor a `meet:`/`difference:` table entry — and call no `tupleElements`,
`guaranteedTypesOf` or `outerLayoutOf` directly: only the fold's exports. It names files, so a new
consumer joins it by being added; files B does not migrate (fitting, inference, lowering's packs,
patterns) are outside it.

**Rows.** Structure first: every existing test unedited. Then, red first:
- bug 1: for `fn f<T is struct { a: Int }>(x: T - None)`, `"a"` is a member of `keyof(T - None)`
  and `(T - None)["a"]` is `Int`; instantiated with `struct AB { a: Int, b: String }`, `"b"` is a
  key too; for `{ a: Int } & T`, `"a"` is a member of its `keyof`; with `T` unconstrained, `x.a` on
  `T - None` is 5013;
- bug 2 (editor, `src/editor/language-service/completion/`): `.0` and `.1` offered on a
  `(Int, Int) - (0, 0)` value; `a` offered on a `{ a: Int? } & T` value; on `A | B` with `a: Int`
  each, `a` not offered (5013 stays);
- bug 4: in the flow IR, both reads `const (a, b) = t` makes for `t: (Int, Int) - (0, 0)` have type
  `Int` (undefined today); `t.0` there and on `type List = (Int, List?)` stays `Int` (green control);
- preserved: every write `readOnlyPart` refuses today is still 5153 with its reason; writing a
  trait-required field through `&any(Has)` or `&T` (`T is Has`) is still 5152; a field a struct
  constraint names is still writable.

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
  | { kind: 'members'; members: readonly Type[] }  // members of part taking holds wholly; of an open
                                                    // part (`T`), the testable values taking names
  | { kind: 'rows'; rows: readonly (readonly Type[])[] };       // tuple rows taking holds, by position
constructorsTaken(part: Type, taking: Type, rules: AlgebraRules): Taken;
```

It moves `typeShape`'s rule (per-member containment, literals, `None`, nominals and `any` types of an
open part) beside `differenceOf`; on an open part it returns the testable values `taking` names, so
`constructorsTaken(T, None)` is `members: [None]`, and the pattern side keys that member as it keys
`case none`, on any part, not only an optional; for a tuple part it returns the rows `minus` holds and patterns map
each position, so a partial exclusion survives: `(Bool, Bool) - (true, true)` gives
`rows: [[true, true]]`, which keeps today's 5422 on `case (true, true)` and leaves `(true, false)`
reachable. It is an entry in the checker's dependency-tracked table, keyed by both `part`'s and
`taking`'s spelled keys. Its answers are read with the `'fails'` budget reading and never depend on
the retry policy, so the cached entry is the same in ordinary checking and in a retry.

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
unguarded downcasts are seen as duplicates. `outsideShape` maps `constructorsTaken` to shapes,
memoized per `longer` within one match only. The array signature reads `outerLayoutOf` (as today's
other sites do) before `arrayElement`. `Shape`, witnesses, array lengths, guards, or-rows and the
Maranget matrix stay in patterns. Coverage reads every answer `'fails'`: `remaining.ts`,
`outside-values.ts` and `constructors-of.ts` agree, and the retry never changes what a match covers.
Where A1 left `remainingOf` on `reading(rules)` and a retry reaches it, that divergence gets a row,
red first; otherwise `question-budget.test.ts`'s member-past-budget row pins it.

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
  coverage equals a fresh checker's; every existing pattern and exhaustiveness test passes.

## Ownership and observation

- A1 owns `answers.ts` and the renamed files; B owns `types/type/` decomposition, the folds,
  `lookup/`, the allow-list test and `docs/reuse/types-and-fitting.md`'s table; C owns
  `constructs/patterns/`, `types/written/pattern-types.ts`, `types/algebra/constructors-of.ts` and
  the new `constructorsTaken`. `docs/work/tracker.md` is shared; conflicts are line-level.
- Observation points: checker and run rows through `ista check`/`ista run` programs; editor rows
  through the language-service tests (`npm test` skips `src/editor`: run them directly); flow rows
  through the flow IR test kit.
- "Production code does not grow": `wc -l` over `src/**/*.ts` minus `*.test.ts`, `*.test-kit.ts`,
  `*.sweep.ts`, against `6a51a055`, measured per phase over its own diff.
