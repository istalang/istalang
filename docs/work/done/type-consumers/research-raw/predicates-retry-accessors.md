# Brief

Repo checkout (read only): /Users/arash/Projects/istalang/.claude/worktrees/ta-research (TypeScript compiler for Istalang; checker under src/compiler/checker/). Read docs/work/done/type-consumers/plan.md and phases.md, and the review at /Users/arash/Projects/istalang/.claude/worktrees/tc-review-fable/docs/work/done/type-consumers/plan-review-fable.md (findings 5, 3, 1).

WHY: a plan reviewer asked that two contracts be decided in the plan before phase B forks, instead of deferring them to the implementer, and proposed typing raw accessors so the compiler refuses an undecomposed type. The tech-lead must write fixed names, homes and one acceptance row, and judge whether the typed-accessor approach is feasible. Flag anything that would change these decisions, including bugs or inconsistencies.

1. Layout predicates. `isOpaque` (types/type/computed-types.ts), `awaitsInstantiation` (types/parts/type-parts.ts) and `layoutDecided` (types/fitting/as-is.ts), plus `withoutDifferences` and `outerLayoutOf` and `unfolded`. For EVERY production caller (exclude *.test.ts/*.test-kit.ts): file:line, which layer the caller is in (the checker's layer order is in .dependency-cruiser.mjs `typeModelLayers` and `checkerLayers`), and the exact question it asks in one phrase (e.g. "is this type known only per instantiation, for choosing a witness", "may layout differ between instances", "is this a type parameter-like thing whose keys come from constraints"). Then group callers by question, and for each group propose: one predicate name, its exact definition per kind (meet, difference, computed, parameter, variable, any, tuple holding one of these), and the lowest layer every caller in that group can import. Say where the three predicates disagree today and whether any caller gets a wrong answer because of it.
2. Budget retry reach. `TypeRules.budgetHolds` / `budgetHolding(...)` (types/type/type-rules.ts) re-ask questions with a past-budget answer counted as holding (callers: resolution/choosing/choice.ts, wiring/body/conflicting-uses.ts, wiring/body/reported-fits.ts). Can a retry's rules reach `constructs/patterns/exhaustiveness/remaining.ts` remainingOf, `outside-values.ts`, or `types/algebra/constructors-of.ts`? Trace the call paths precisely (which rules object each receives) and answer yes/no with evidence. If yes, give a program that would show remaining vs outside-values disagreeing.
3. Typed accessors. Callers of `tupleElements` (types/type/primitives.ts), `checker.fieldsOf` / `fieldNamed` (constructs/declarations/layout/index.ts), and of `outerLayoutOf`: for each, what static type does the argument have at the call site today, and could it be narrowed to a `LaidOutType = Exclude<Type, MeetType | DifferenceType | UnionType | RecursiveType | TypeParameterType | VariableType | AnyType | ComputedType | ErrorType>` (or a narrower Exclude) without a cast — e.g. it already came out of a kind check, concreteIn, or a switch arm? Count how many sites would need a change and what kind (a fold call, a narrowing check, a cast). Note any site where narrowing is impossible or would cost precision.
4. The combination rule: list every place that asks a question of each of a meet's parts / a difference's left side and combines the answers (meetFieldType, fieldOf's meetOfAll over requirers, tupleItemsOf, the five Handlers tables known-constraints ×2, disposable, sendability, value-walk, and any others). Quote each, and say whether one combinator `(type, ask, combine)` over guaranteedTypesOf could serve all of them, or where they differ (what they combine with: meet, every/some, concat).
Return evidence with paths and line numbers, then a short recommendation per item. Under 220 lines.

# Report

I read the code only and ran nothing. Places I mark "by reading" are traced from the source, not confirmed by a test. Paths are under `/Users/arash/Projects/istalang/.claude/worktrees/ta-research/src/compiler/checker/` unless they start with `lowering/` or `editor/`, which are under `src/compiler/` and `src/` of the same checkout.

**Two findings that change the reviewer's proposals:**
- **Finding 5(a)'s home is not allowed by the layer order.** It proposes `types/algebra/layout.ts` for the layout predicates. In `.dependency-cruiser.mjs` `typeModelLayers`, `types/algebra` sits below `types/parts`. `layoutDecided` and `awaitsInstantiation` need `openKeysIn` and `isKnown`, which live in `types/parts/type-parts.ts:115,166`, and nothing in `types/algebra` imports `types/parts` today. Those helpers depend only on `types/type` (`typeChildren`, `isLeafType`, `boundParameters` in `types/type/type-children.ts`, plus `memo`). So the possible homes are `types/parts`, or `types/type` if `openKeysIn`, `computedTypesIn` and `isKnown` move down.
- **Finding 3 says lowering's concrete sites "already hold the narrow type". They don't.** `DeclaredTypes.concreteIn` returns `Type` (`lowering/declared-types.ts:87`), and so do `withoutDifferences` and `packElements(concrete: Type)` (`lowering/calls/packs.ts:21`). No function anywhere returns a laid-out type today.

## 1. Layout predicates

**What each predicate says today**

| kind | `isOpaque` (`types/type/computed-types.ts:127`) | `awaitsInstantiation` (`types/parts/type-parts.ts:175`) | `layoutDecided` (`types/fitting/as-is.ts:67`) |
|---|---|---|---|
| parameter, variable | true | true | **true** (no children) |
| computed | true | true | false |
| meet over `T` | **false** | **false** | false |
| difference over `T` | false | true | false |
| `any(…)` | false | false | true (binds `Self`) |
| `(T - None, Int)` | false | false | false (checks children) |
| `(T, Int)` | false | false | true |

**Callers, by the question they ask**

*Group A: "is this known only through its constraints, so read its fields, keys or traits from them"*
- `types/traits/struct-keys.ts:94` (keysOf, opaque keys from struct constraints), traits layer
- `struct-keys.ts:270` (namedFieldType, opaque field type), traits
- `types/traits/known-constraints.ts:196` (fieldRule: does a field's type meet traits rather than being exact), traits
- `known-constraints.ts:223` and `:237` (associated declarations, keyed field types), traits
- `resolution/calls/places.ts:203` (holdsFieldByTrait), resolution
- `resolution/conformance/shortfalls.ts:149` (struct shortfall read from constraints), resolution
- `surface/checked-field.ts:87` (read by name: `isOpaque ∨ meet ∨ Never`), surface (contract)
- `editor/language-service/hover.ts:178` (show the bounds), editor

*Group B: "may an instantiation reduce this to another type, so answer not-yet or choose later"*
- `resolution/type-matches/type-matches.ts:333` (with `mayBecomeUnion`), resolution
- `resolution/type-matches/type-match-patterns.ts:162`, `:329`, `:378` (pending, not no), resolution
- `wiring/program/program-type-rules.ts:195` (`unsolved`: computed-type inputs still hold variables), wiring
- `known-constraints.ts:190` (does a mapped value vary with its key), traits
- `types/traits/sendability.ts:130` (`'depends'`), traits
- `resolution/conformance/conformance.ts:322` and `surface/witness-closing.ts:140` (`awaitsInstantiation`: choose the witness at instantiation)

*Group C: "may the layout differ between instances"*
- `layoutDecided` at `types/fitting/as-is.ts:85`, `types/fitting/fit/index.ts:239` and `:250`. All three are in fitting.

*Separate question: "what is a value laid out as"*
- `withoutDifferences` (deep): `as-is.ts:88-89` (fitting), `wiring/body/facts/instantiation.ts:129` (wiring), `lowering/declared-types.ts:145`.
- `outerLayoutOf` (outermost level):
  - algebra: `types/algebra/constructors-of.ts:32`, `types/algebra/layout.ts:53,58`
  - written: `types/written/pattern-types.ts:454`, `types/written/pattern-forms.ts:148`
  - traits: `struct-keys.ts:251`, `types/traits/known-fields.ts:33,93`
  - resolution: `places.ts:230`, `conformance.ts:252-253`
  - patterns: `constructs/patterns/walk/parts.ts:52`, `walk/selections.ts:74,222`, `exhaustiveness/outside-values.ts:62`
  - surface: `checked-field.ts:86`
  - printing only: `constructs/expressions/literals/tuples.ts:67`

*"What a recursive type stands for": `unfolded`* (all ask the same thing)
- identity: `types/identity/unfolding-pairs.ts:37`
- algebra: `types/algebra/index.ts:61`
- written: `pattern-types.ts:314`, `pattern-forms.ts:146`
- properties: `types/properties/value-walk.ts:169,275`
- fitting: `types/fitting/expected.ts:65,78`, `part-pairs.ts:51`, `unwrapped.ts:26,31`, `fit/index.ts:222-223,302,466`
- resolution: `type-match-patterns.ts:101`, `shortfalls.ts:152`, `places.ts:228,233`
- rules: `rules/boundary/json-forms.ts:180`, `rules/computation/forms.ts:135-136`
- patterns: `constructs/patterns/matching.ts:73`, `walk/parts.ts:105`, `outside-values.ts:55`
- declarations: `constructs/declarations/layout/index.ts:131,151`
- expressions: `constructs/expressions/postponed.ts:139,161,173`, `structs/literal-types.ts:111`, `control/match.ts:43,101`
- wiring: `program-type-rules.ts:181,183`, `wiring/body/body-checker.ts:255,260,300`, `instantiation.ts:166,339,385`
- lowering: `synthesized/boundary/encoder.ts:38`, `tables/constants.ts:65`, `functions/fits/parts.ts:147-148`, `functions/fits/index.ts:148-149`, `flow/parts.ts:191`

**Wrong answers today (by reading)**

1. **Type match on a meet over `T`** (`type-match-patterns.ts:162`): `isOpaque(T & Int)` is false, the pattern kind differs from `meet`, so the result is a definite `noAnswer`. `case Int` on `T & Int` is then skipped, although at `T = Int` it matches. A difference over `T` goes the same way (`difference: matchesItself`, line 223 region). This is not B139.
2. **Struct shortfall on `T - None` or `{a: Int} & T`** (`shortfalls.ts:149-154`): not opaque, `unfolded` is not a struct, so it reports "is no struct type". But `structConstraintsOn` (`known-constraints.ts:131-132`) already decomposes both. So `T - None`, with `T is struct { a: Int }`, passed where `struct { a: Int }` is required is likely refused. This is the same class as bug 1.
3. **Bug 1's root**: `struct-keys.ts:94` and `:270`, and `program-type-rules.ts:181,183` (`unfolded`, not `outerLayoutOf`). Also `unsolved` at `:195` reduces `keyof(V & {a: Int})` immediately.
4. **Possible, unverified**: `conformance.ts:322` on a meet over `T` with a derived JSON codec. `awaitsInstantiation` is false, so `derived.call` is chosen now. `json-forms.ts:191-193` gives the meet the form of its first part that has one (e.g. a record `{a: Int}`), while the instance may be a wider struct.
5. The parameter disagreement (`layoutDecided(T)` is true) is correct: `T` is laid out as `T`. The meet is the real gap.

**Proposed predicates**

- **Group B: `awaitsInstantiation`.** Parameter, variable, computed: true. Meet or difference with `!isKnown`: true (adds the meet). `any`: false. Tuple or other structure: false, since its parts are judged where they are reached. Home is `types/parts` (now) or `types/type` if `openKeysIn` moves down; every caller is at or above traits. `sendability.ts:130` can keep `isOpaque`, because the value walk reaches a meet's parts anyway.
- **Group C: `layoutDecided`, unchanged.** Parameter, variable, `any`: true. Computed: false. Meet or difference over an open type: false. Tuple: true only if all its children are. Move it from fitting down to `types/parts` beside `awaitsInstantiation`; its callers allow either layer.
- **Group A: `knownByConstraints`.** Parameter, variable, computed: true. Meet or difference: true if any guaranteed type is. `any`: false (`places.ts:200` handles it first). Tuple: false. Home is `types/type`, next to `guaranteedTypesOf`. Behaviour changes at `shortfalls.ts:149`, `struct-keys.ts:94,270` and `hover.ts:178` (bugs 1 and 2 above). `type-match-patterns.ts:329,378` belong in B: pending rather than no.
- **Keep `isOpaque`** only as the plain kind guard; no caller relies on its narrowing. Delete `layoutDecided`'s private copy of the kind test.

## 2. Can the budget retry reach coverage? No.

- **What the retry changes**: `budgetHolding(rules)` returns `{ ...rules, budgetHolds: true }` (`types/type/type-rules.ts:128-130`) and is called at exactly three places:
  - `choice.ts:199` passes `budgetHolding(checker.fitting)`. That goes to `choose`, then `takenBy` (`resolution/choosing/applicability.ts:83`, `new Inference(…, fitting, …)`) and ranking (`choice.ts:257`). Argument types are computed before `choose`, so no body or pattern is checked under it.
  - `reported-fits.ts:45` uses it only for `fitOf`.
  - `conflicting-uses.ts:65` uses it only for `settles`.
- **What coverage reads**:
  - `remainingOf(checker: ShapeChecker, …)` reads `checker.typeRules` (`remaining.ts:42`). `ShapeChecker = Pick<Checker, …'typeRules'>` (`shapes.ts:42`).
  - Its only callers pass `context.checker` (`match.ts:43,107`).
  - `outside-values.ts` uses `checker.typeRules` (lines 63, 82) and `isYes` (lines 105, 112).
  - `constructorsOf` gets `checker.typeRules` from every caller (`walk/covers.ts:163`, `shapes.ts:55,163`, `outside-values.ts:82,108`) and uses only `isYes`.
- **Layers**: `constructs/patterns` is above `resolution` and `types/*`, so a retry cannot import it.
- **Result**: `budgetHolds` is never set on `checker.typeRules`. `remainingOf`'s `holdsNow(…, rules)` always reads `'fails'`, so all three agree and no disagreement program exists.
- **The row**: C's "otherwise" branch applies, so `question-budget.test.ts:84-94` ("leaves a member past the budget among what … is left") is the one row. `remaining.ts:10-13` already documents this.

## 3. Typed accessors

**`tupleElements`: 15 calls, none of which holds a narrow type today.**
- **Probes, where "not a tuple, so undefined" is the right answer** (packs can be parameters):
  - `types/type/function-types.ts:103,120,147`
  - `resolution/choosing/named-functions.ts:450`
  - `rules/lifetimes/externs.ts:56`

  These 5 would each need a guard, which is churn for no gain.
- **Value reads that should call the fold**:
  - `lookup/members.ts:88` (bug 2)
  - `rules/flow/build/parts.ts:143` (bug 4)
  - `rules/computation/forms.ts:166-167` (only `unfolded`)
- **Pattern sites after `outerLayoutOf`, owned by C**: `pattern-types.ts:464` and `pattern-forms.ts:148`. A meet such as `(Int, Int) & T` is not seen as a tuple there.
- **`outside-values.ts:125`**: members of `minus`. A recursive member is missed; it needs `unfolded`.
- **Lowering**: `calls/packs.ts:22`, `flow/parts.ts:191`, `flow/places.ts:260`. Each is concrete but typed `Type`, so it needs a cast or a typed `concreteIn`. `concreteIn` cannot be typed as laid out: `withoutDifferences` keeps unions and recursive types (`mapRecursive`). `Exclude<Type, DifferenceType>` is the most it can claim, and only with an internal cast.

**`fieldsOf` / `fieldNamed`: about 33 sites plus 8 through lowering's `DeclaredTypes.fieldsOf(type: Type)` seam.**
- **Already narrowed to a struct, nominal or anonymous (about 13)**:
  - `isStructType`: `struct-keys.ts:80,259`, `type-match-patterns.ts:338`
  - nominal: `part-pairs.ts:151`, `value-walk.ts:109`, `program-type-rules.ts:296`, `json-forms.ts:218`, `layout/index.ts:202`, `constructs/expressions/structs/structs.ts:196`, `rules/computation/index.ts:421`, `editor/…/completion/presentation/entity-items.ts:130`
  - `forms.ts:191` (`to`)
  - `shortfalls.ts:165`, which only needs its parameter retyped
- **Probes that need a guard (about 6)**: `part-pairs.ts:56`, `lookup/members.ts:102`, `constructs/patterns/walk/kinds/struct-fields.ts:36`, `shapes.ts:252`, `hover.ts:319`, `editor/…/completion/places/patterns/matched-type.ts:81`.
- **Hold a plain `Type` (about 10)**:
  - `known-constraints.ts:242`
  - `types/written/declared-fields.ts:44`
  - `checked-field.ts:109`
  - `lookup/key-denotations.ts:97`
  - `walk/parts.ts:149`
  - `structs/literal-types.ts:144`
  - `structs/literal-fields/index.ts:215`
  - `computation/index.ts:201`
  - the `formAt` callbacks at `constructs/declarations/constants.ts:160` and `computation/index.ts:315`
- **Precision**: both functions accept `recursive` and unfold it (`layout/index.ts:130,150`). Excluding it means callers must call `unfolded` first, which is a behaviour risk.
- **Better parameter type**: `StructValueType | RecursiveType` is strictly better than `LaidOutType`, because every other laid-out kind already returns undefined.

**`outerLayoutOf`: 18 calls, all holding `Type`.** Narrowing its return to `Exclude<Type, RecursiveType | DifferenceType>` breaks no caller. It needs a cast inside, because `unfoldRecursive` can return a recursive type (`?? type`, `computed-types.ts:160`).

**Verdict**: feasible but weaker than claimed. About 50 sites change: about 13 retypes, about 20 narrowing guards, 3 lowering casts, and the rest fold calls. A guard like `isLaidOut(t) ? tupleElements(t) : undefined` compiles and brings back the silent "no". The compiler forces a decision at each site, but not the right one.

## 4. The combination rule

| Site | Asks of | Combines with |
|---|---|---|
| `meetFieldType`, `struct-keys.ts:249-255` | `outerLayoutOf(part)` of a meet only (no difference: bug 1) | drop errors, `meetOfAll`, error if none |
| `fieldOf`, `known-fields.ts:54-56` | the requiring constraints, not the parts (they come from `knownConstraints`) | `meetOfAll` over the requirers' field types |
| `storedFieldOf`, `known-fields.ts:92-95` | `outerLayoutOf(part)` is a struct with the field | `some` |
| `tupleItemsOf`, `layout.ts:57-61` | `outerLayoutOf(part)` filtered to tuples | `meetOfAll` of whole tuples, then `.elements` |
| `known-constraints.ts:78-79`, `95-102` | each guaranteed type, not laid out | `flatMap` (concat) |
| `known-constraints.ts:131-132`, `148-153` | each guaranteed type | `flatMap` (concat) |
| `disposable.ts:24-25`, `41-42` | each guaranteed type | `some` |
| `value-walk.ts:173-174` | children = guaranteed types | the fold's `join` |
| `value-walk.ts:277-278` | each part of a meet (`fold.meet`) | for sendability: `qualifierMeet` on levels, `lessOf` on relevance (`sendability.ts:108-115`) |
| `sendability.ts:166-167` | nothing: `alwaysSendable`, deferring to the walk | n/a |
| `json-forms.ts:191-195` | each part's form | first part with a form; a difference keeps its own form |
| `places.ts:228-241` | difference: `minus` holds a tuple; meet: is the field named | write refused, with different rules for each |
| `known-requirements.ts:35-48` | a meet as a whole | its own origin, `members` |
| `conformance.ts:252` | difference's left side only | recursion |

`(type, ask, combine)` over `guaranteedTypesOf` fits 8 of these: `meetFieldType`, `storedFieldOf`, `tupleItemsOf`, both constraint tables, `disposable`, `value-walk.ts:173-174` and `json-forms`.
- **What differs**: the combiner (meet, concat, some, first), whether each part is laid out first, and the empty case (error or undefined).
- **What it cannot serve**:
  - `fieldOf`'s requirer meet (over constraints, not parts)
  - `value-walk`'s `fold.meet` (cycle-aware stepping)
  - `places.ts` and `json-forms`' difference arm (meet and difference treated differently)
  - `known-requirements` (an origin, not an answer)

**Recommendation**: one combinator, `askGuaranteed(type, ask, combine)` in `types/type/value-guarantees.ts`, with `ask` receiving `outerLayoutOf(part)`. The tables become `Exclude<Kind, 'meet' | 'difference'>` plus one call. Leave the requirer meet, the walk's `fold.meet`, the write rule and `known-requirements` as they are, and list them as such.

## Recommendations
1. Name three predicates: `knownByConstraints` (`types/type`), and `awaitsInstantiation` (with the meet added) plus `layoutDecided`, both in `types/parts`. Drop the claim that `types/algebra/layout.ts` can be their home. Acceptance rows: `case Int` on a type match over `T & Int` is not-yet, not no; `T - None` meets `struct { a: Int }`.
2. For C, write the single row: coverage cannot be reached by the retry, so `question-budget.test.ts`'s member-past-budget row pins it. Delete the "if".
3. Type `outerLayoutOf`'s return and `fieldsOf`/`fieldNamed(StructValueType | RecursiveType)`. Keep `tupleElements(Type)` as a probe for packs and written types, and send the value reads (bugs 2 and 4, `forms.ts`) to the fold. Don't rely on the compiler alone: keep a small boundary test for the value consumers.
4. Adopt the combinator for the 8 sites that fit and write down the 4 that stay outside it.