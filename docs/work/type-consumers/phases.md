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

**Rows.** Every existing test passes unedited; the merge reviewer checks the truth table at each site.

## A2. Bug 5

`types/inference/relate.ts` and `equal.ts` answer `pendingAnswer` for a computed type holding a
variable; a meet or difference holding one falls to a definite no. Rows (`test/unions/` or the
inference tests): `first(1, 2)` for `fn first<T>(x: T & Int, y: T) -> T: y` is an `Int`, red first;
`first(1, "a")` is refused; the `T - None` analogue stays green; relating and invariant equality each
get a row. A2 owns `relate.ts` and `equal.ts`; A1 touches them only for collapse sites, and A2
rebases over A1.

## B. Value queries

**Decomposition** (`types/type/`, one kind-keyed table, the only place that splits these kinds):

```ts
type Decomposed =
  | { kind: 'laidOut'; type: Type }                        // concrete: struct, shape, tuple, nominal…
  | { kind: 'parts'; parts: readonly Type[] }               // a meet: read each, met; read only
  | { kind: 'without'; of: Type; minus: Type }              // a difference: read `of`; writes as below
  | { kind: 'members'; members: readonly Type[] }           // a union
  | { kind: 'constrained'; type: Type }                     // a parameter, variable, any(…), computed
  | { kind: 'error' };
decomposed(type: Type): Decomposed;                         // unfolds recursion first
```

`guaranteedTypesOf` and `outerLayoutOf` become views of `decomposed` (one level each), not rules of
their own.

**Folds**, each at the layer its question needs:
- **Fields, items, keys** — `types/traits/known-fields.ts` (with `struct-keys.ts`): `fieldOf` keeps
  returning `FoundField` and `FieldRead` (position, required, named, keyed), lazy per name; it gains
  `writable` (false through `parts`, and through `without` where `minus` holds a tuple, unless a
  struct constraint names the field). `TypeRules.fieldType(of, key: Type)` and `keysOf(of, without)`
  keep their signatures and read the fold. A `members` decomposition reads no field (§4.2: 5013).
  `checked-field.ts`'s `namedFieldRead`/`structFieldOf`, `storedFieldOf` and `lookup`'s field listing
  read the fold; `resolution/calls/places.ts` reads `writable`.
- **Items** — the tuple items a value reads, in the same fold (`tupleItemsOf` folded in);
  `rules/flow/build/parts.ts` and `constructs/expressions/literals/tuples.ts` read it.
- **Direct requirements** — `types/traits/known-requirements.ts` answers one holder;
  `resolution/choosing/candidates.ts` keeps discovering holders nested in argument types and
  deduplicating them, reading the fold for each.
- **Present part** — `types/algebra/` `presentPart` with `unwrapped`'s `any` rule folded in; it stays
  on the checker surface for lowering and signature help.
- **Layout awaits an instance** — `isOpaque`, `awaitsInstantiation` and `layoutDecided` answer three
  questions today and disagree on a meet. B writes down each caller's question, keeps one predicate
  per distinct question at the lowest layer its callers share (`types/type` or `types/parts`), and
  names each for it.
- **The five tables** (`known-constraints.ts` ×2, `disposable.ts`, `sendability.ts`, `value-walk.ts`)
  read `decomposed` for meet and difference instead of listing them.

**Allow-list test** (`test/type-kinds.test.ts`, in the style of `test/vscode-grammar.test.ts`): fails
when `kind === 'meet' | 'difference'` (or a `case` of either), `tupleElements` or `decomposed`
appears outside: `types/type/`, `types/identity/`, `types/text/`, `types/algebra/`, `types/parts/`,
`types/variance/`, `types/properties/value-walk.ts`, the folds above, `rules/boundary/json-forms.ts`,
`src/compiler/lowering/synthesized/boundary/`, `src/compiler/lowering/tables/`, `src/definition/`.

**Rows.** Structure first: every existing test unedited. Then, red first:
- bug 1: for `fn f<T is struct { a: Int }>(x: T - None)`, `keyof(T - None)` is `"a"` and
  `(T - None)["a"]` is `Int`; for `{ a: Int } & T`, `keyof` is `"a"`; with `T` unconstrained,
  `x.a` on `T - None` is 5013;
- bug 2 (editor, `src/editor/language-service/completion/`): `.0` and `.1` offered on a
  `(Int, Int) - (0, 0)` value; `a` offered on a `{ a: Int? } & T` value; on `A | B` with `a: Int`
  each, `a` not offered (5013 stays);
- bug 4: the flow IR read of `t.0`, `t: (Int, Int) - (0, 0)`, and of a recursive tuple alias, has
  the item's type;
- preserved: every write `readOnlyPart` refuses today is still 5153; a field a struct constraint
  names is still writable.

## C. What a case takes

**Today.** One walk yields, per pattern head, `surely: Type` and `shape: Shape`, built by separate
rules and reconciled only in `remainingOf` (`exhaustiveness/remaining.ts`) through `isTakenWhole`.
`outside-values.ts` `typeShape` re-derives how a difference's `minus` splits a part, beside the
algebra's `differenceOf`/`isTestable`, with gaps (`None`, argument-free nominals and `any` types on an
open part; variants and fields). Evidence: `research-raw/pattern-coverage.md`.

**Contract.**
- **Algebra** (`types/algebra/`, types and answers only): `constructorsOf(type, rules)` stays;
  `constructorsTaken(part, minus, rules): 'all' | readonly Type[] | undefined` — which constructors
  of `part` a difference's `minus` takes wholly — moves `typeShape`'s rule beside `differenceOf`,
  memoized in the checker's dependency-tracked entries (one checker, keyed by spelled key).
- **Patterns** (`constructs/patterns/`): each head yields one take; `surely` and the shape are both
  derived from it, so they agree by construction except in the named gaps: a selection that is a
  guard to exhaustiveness but has a type (a downcast, a literal through an `any`, an undecided test),
  and a take no type expresses (one variant, a tuple with a tested item), bridged by `isTakenWhole`.
  `outsideShape` becomes a map from `constructorsTaken` to shapes, memoized per `longer` within one
  match only. `Signature` reads the decomposed layout before `arrayElement`.
- `Shape`, witnesses, array lengths, guards, or-rows and the Maranget matrix stay in patterns.

**Rows**, red first:
- bug 3 (editor, `completion/places/patterns/pattern.ts`): downcast completion on an `any(Shows) - Int`
  value offers a type meeting `Shows`, and not `Int`;
- `fn f<T>(d: (T, Int) - (None, 0))` with `case (none, 0)`: ruled out (5422);
- `type Rose = Array<Rose>`, `match x: case []: … case [_, ..._]: …`: no missing case;
- `match x: case Int: 1; case Int: 2; case _: 3` on `any(Shows)`: the second case unreachable;
- `fn f(d: (Bool, Bool) - (true, true))`, `case (false, _): …; case v: …`: `v` is `(true, false)`;
- two matches on one array of tuple differences with different pattern lengths, in both orders,
  give the same missing cases as each alone; every existing pattern and exhaustiveness test passes.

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
