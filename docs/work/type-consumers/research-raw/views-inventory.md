# Brief

Repo checkout (read only): /Users/arash/Projects/istalang/.claude/worktrees/ta-research (a TypeScript compiler for the Istalang language). Checker type model under src/compiler/checker/types/ (subfolders type, identity, text, marks, algebra, parts, written, variance, properties, fitting, inference, traits). Reuse index for types: docs/reuse/types-and-fitting.md. Architecture: docs/arch/architecture.md (checker section).

WHY: a recent branch added meet (A & B), difference (A - P), any(Trait & Trait), per-instance ("undecided") layout of type parameters, and three-valued answers (yes/no/not-yet, plus past-budget) to the type model. Code consuming a Type outside the engine must handle all of them, which makes writing new type-consuming code harder. The human asks whether that complexity can be encapsulated, i.e. a layer on top that presents a type to consumers by the question they ask, so they never switch on these kinds. Before designing it we need to know what already exists of such a layer: which functions already present a normalized "view" of a type, whether they overlap or compete (a double standard: two ways to ask one question), whether consumers can find them, and where they leak. Judge and flag anything relevant to that decision, not only what is listed below.

Return evidence (paths with line numbers, short quotes), then your observations:
1. Every function that presents a Type to consumers in a normalized or viewed form. Look for, not limited to: guaranteedTypesOf, outerLayoutOf, concreteIn, tupleItemsOf, meetFieldType, storedFieldOf, fieldOf, namedFieldRead, unionLayoutOf, memberUnionOf, membersOf, requirementsOn, knownConstraints, structConstraintsOn, reduce*/widened, instantiated*, settled*, holdsNow, rulesOut, isBelow, equivalent, holdsOneValue, layoutDecided, soleMemberBesideNone, constructorsOf, and any "apparent"/"look through"/"view"/"shape"/"layout"/"parts" helper. For each: name, file:line, one-line signature, its TSDoc summary (quote), what it does for meet, difference, any, union, type parameter, and production caller count with folders (rg, exclude *.test.ts/*.test-kit.ts).
2. Overlaps: pairs answering the same or nearly the same question (quote both summaries), and whether they agree on each kind.
3. Discoverability: what docs/reuse/types-and-fitting.md tells a consumer about which function answers which question (quote), and what is missing from it.
4. Leaks: functions whose callers must still special-case a kind after calling them (quote a caller doing so).
5. Your observations on what a consumer-facing layer would reuse vs replace, and any bugs or inconsistencies you noticed (say plainly).
Under 250 lines. Say "not found" where nothing matches.

# Report

I found about a dozen view functions, but they cover only part of what a consumer needs. There is no single place that presents a type by question. The views already disagree with each other on meet and difference, and the reuse doc points consumers at the raw helpers rather than the views.

Paths below are under `src/compiler/checker/` unless they start with `src/` or `docs/`. Call counts are production call sites, definitions excluded. "types/" means inside `checker/types`, "checker/" means elsewhere in the checker.

## 1. Functions that present a type in a normalized or viewed form

**Layout and Rule 6 views (types/type, types/algebra)**
- **`guaranteedTypesOf(type): readonly Type[]`**, `types/type/value-guarantees.ts:18`. "The types a value of `type` is a value of, one step down: a meet's parts, a difference's left side, any other type itself." The banner calls it "The rule's one home".
  - Meet gives its parts, difference gives `[of]`, everything else (any, union, parameter) gives `[type]`.
  - The union case is deliberate: "A union is not one of these forms".
  - 8 calls, all inside types/. None in checker/, lowering or editor.
- **`unfolded(type)`**, `types/type/computed-types.ts:167`. Unfolds a recursive type only. About 50 calls across checker/, lowering, editor and types/.
- **`outerLayoutOf(type): Type`**, `computed-types.ts:176`. "The type whose outer form a value of `type` is laid out in: `unfolded`, and a difference as its left side ... it reads the outermost level only."
  - Difference becomes its `of` (repeated); meet, union, any and parameter come back unchanged.
  - 17 calls: 7 files in checker/ (`surface/checked-field.ts`, `resolution/conformance/conformance.ts:252`, `resolution/calls/places.ts`, `patterns/walk/selections.ts`, `patterns/walk/parts.ts:52`, `exhaustiveness/outside-values.ts`, `literals/tuples.ts`) and 7 in types/.
- **`withoutDifferences(type, rules)`**, `types/algebra/layout.ts:27`. "every `A - P` read as `A` (Rule 6), unions and meets built again."
  - Works at any depth: difference becomes `of`, unions and meets are rebuilt, recursive types are mapped.
  - 5 calls: `src/compiler/lowering/declared-types.ts:145` (this is `concreteIn`), `wiring/body/facts/instantiation.ts:129`, and `fitting/as-is.ts`.
- **`tupleItemsOf(type, rules)`**, `layout.ts:52`. "The items of the tuple a value of `type` is laid out as at its outer level ... a meet's those of its parts laid out as tuples, met."
  - Difference reads through `of`; meet gives the meet of its tuple parts; parameter or any gives undefined.
  - 1 caller: `constructs/expressions/literals/tuples.ts:57`.
- **`concreteIn(substitution, type)`**, `src/compiler/lowering/declared-types.ts:144`. Substitutes, then applies `withoutDifferences`. About 6 calls in lowering. Lowering's type table treats `meet` and `difference` as `unreachableInLowering` (`src/compiler/lowering/tables/type-table/index.ts:167-168`), so **lowering is already insulated behind this one function**.
- **`layoutDecided(type): boolean`**, `types/fitting/as-is.ts:67`. "Whether every instantiation lays `type` out as its differences dropped say: not where a meet, a difference or a computed type holds a type not known yet." 3 calls, all in `types/fitting`.
- **`awaitsInstantiation(type)`**, `types/parts/type-parts.ts:175`. "a type not known yet, or a difference over one." **A meet is not included** (see section 5). 2 calls in checker/.
- **`isOpaque`** and **`isComputed`**, `computed-types.ts:127` and `:105`. About 17 calls each. A meet or difference counts as neither.
- **`meetsIn`**, `type-parts.ts:159`; **`isKnown`**, `type-parts.ts:166`.

**Fields and constraints (types/traits, surface)**
- **`fieldOf(checker, given, name, through?)`**, `types/traits/known-fields.ts:27`. "The field `name` of `type`, read on the type its value is laid out as, a difference's left side ... on a type known only per instantiation or a meet, one it stores (`storedFieldOf`), else one a trait of its constraints requires."
  - Applies `outerLayoutOf` first. A meet goes through `storedFieldOf`, then `typeRules.fieldType`. An `any(A & B)` gives the meet of the field types from each constraint requiring it.
- **`storedFieldOf(...)`: `'named' | 'part' | undefined`**, `known-fields.ts:81`. "How a value of `type`, known only per instantiation or a meet, stores the field `name`." Its `part` case uses `guaranteedTypesOf`. 3 calls (`known-fields.ts`, `places.ts:238`).
- **`fieldTypeOf(checker, of, key)`**, `types/traits/struct-keys.ts:209`, reached through `TypeRules.fieldType` (`wiring/program/program-type-rules.ts:180`, which applies `unfolded` only). "The type of the field `key` names in `of`." A meet goes to the private `meetFieldType` (`:249`), "their meet; the error type where no part has it". **A difference has no branch and falls to the error type** (section 5).
- **`keysOf`**, `struct-keys.ts:68`. Handles a struct, a mapped type, and `isOpaque` types through `structConstraintsOn`. **A meet or difference gives `errorType`.**
- **`namedFieldRead`**, `surface/checked-field.ts:81`. "on the type the value is laid out as (a difference as its left side ...): by name on a type known only per instantiation or a meet". 3 calls.
- **`structFieldOf`**, `checked-field.ts:107`, and **`checker.fieldsOf` / `fieldNamed`** (`constructs/declarations/layout/index.ts:126`, `:149`). These read structs only, with recursive types unfolded. A meet or difference gives undefined.
- **`knownConstraints(checker, type)`**, `types/traits/known-constraints.ts:37`. "The constraints `type` meets by what it is, each with `Self` the type itself: a type parameter's, an `any` type's, a computed type's ... and those of each type a value of a meet or a difference is a value of (Rule 6)."
  - Built as a `Handlers` table. A union gives none; `any` maps its constraints; meet and difference go through `guaranteedTypesOf`.
  - 10 calls: 3 in checker/, 6 in types/.
- **`structConstraintsOn`**, `known-constraints.ts:42`. Same pattern. 8 calls.
- **`requirementsOn(checker, on: TypeParameter | AnyType | ComputedType | MeetType)`**, `types/traits/known-requirements.ts:29`. "Every function the constraints on `on` require". **The signature excludes difference.** 2 calls, both in `resolution/choosing/candidates.ts` (`:330`, `:438`).
- **`TypeRules.constraintsOf`**, `types/type/type-rules.ts:104`. "The constraints after `is` on the type parameter `type` stands for ... none for any other."
- **`TypeRules.memberUnionOf`**, `type-rules.ts:81`, and **`memberUnionOf(checker, parameter)`**, `struct-keys.ts:147`. These are two functions with one name: one takes a type, the other a declaration.

**Unions, optionals and exhaustiveness**
- **`membersOf(type)`**, `types/type/index.ts:464`. "a union's, or the type itself". It does not unfold a recursive type.
- **`optionalInner`**, `types/identity/identity.ts:66`; **`mayBeNone`** and **`presentPart`**, `types/algebra/index.ts:47` and `:71`.
- **`unwrapped(type, rules)`**, `types/fitting/unwrapped.ts:23`. "What a value of `type` is where it isn't `none`." It checks `any` members with `mayBeNone`; a parameter, meet or difference gives undefined. 6 calls. `heldBesideNone` is at `:38`.
- **`constructorsOf(type, rules)`**, `types/algebra/constructors-of.ts:22`. "a difference's left side's ... else it is open (`Int`, `String`, an `any` type, a type parameter, a meet over one)". 6 calls, all in exhaustiveness.
- `soleMemberBesideNone` is private (`types/text/type-text.ts:294`). It duplicates the one-member case of `optionalInner`.
- `unionLayoutOf`: not found. `concreteIn` as a checker function: not found (it exists only in lowering).

**Answers and set questions**
- **`isBelow`**, **`equivalent`**, **`isEmpty`**, **`areDisjoint`**, `types/algebra/questions.ts:75`, `:96`, `:67`, `:117`. These return `Answer`.
- **`holdsOneValue`**, `questions.ts:152`, returns **boolean, not `Answer`**. `holdsOneValueByForm` is at `types/type/primitives.ts:128`. A meet, a difference or a recursive type gives `false`.
- **`holdsNow` / `rulesOut`**, `types/type/answers.ts:63` and `:71`. "Whether `answer` holds where a choice is made now: a yes; a question past its budget only where `rules` say it holds." 8 and 6 calls; `rulesOut` is used only in inference.
- **`isYes` / `isNo`**, `answers.ts:42` and `:50`. "where a choice must be made now, 'not yet' counts as no." **27 and 2 calls.**

**Other views**
- `widened` and `heldWidened`, `types/parts/widening.ts:41` and `:60`. A difference keeps its `minus` and only `of` widens (`:85-87`).
- `partsOf(view, type)`, `types/properties/value-walk.ts:191`, plus `heldTypes` and `typesHeld`. Their meet and difference entries (`:173-174`) use `guaranteedTypesOf`.
- `takenApart` and `ownTypeOf`, `constructs/patterns/walk/parts.ts:51` and `:56`. These are `outerLayoutOf` over a pattern part.
- `CheckedBody.instantiated` and `instantiatedFits` give an instantiated view of a body, not of a type.

## 2. Overlaps (two ways to ask one question)

- **`isYes` vs `holdsNow`, and `isNo` vs `rulesOut`.** Both pairs answer "does it hold now?" They disagree only on a `budget` answer. The reuse doc (line 57) mentions only `holdsNow` and `rulesOut`, while `isYes` has three times the callers. Both are used in the same feature:
  - `exhaustiveness/remaining.ts:55` uses `holdsNow(isBelow(left, taken, rules), rules)`.
  - `exhaustiveness/outside-values.ts:105` uses `isYes(isBelow(part, type, rules))`.
- **Field type, five routes.** `fieldOf`, `fieldTypeOf` (`TypeRules.fieldType`), `namedFieldRead`, `storedFieldOf`, and `structFieldOf` / `checker.fieldNamed`.
  - On a **meet** they agree: each takes the meet of the parts that have the field.
  - On a **difference** they don't. `fieldOf` and `namedFieldRead` apply `outerLayoutOf`, but `fieldTypeOf` does not, and `structFieldOf` / `fieldNamed` give undefined.
- **Tuple items.** `tupleElements` (`primitives.ts:54`) is "tuple only". `tupleItemsOf` reads differences and meets. The reuse doc line 19 points consumers at `tupleElements`. `tupleItemsOf` is not in the doc at all.
- **"Known only per instantiation", three predicates.** `isOpaque` covers parameter, variable and computed. `awaitsInstantiation` adds a difference over an unknown type, but not a meet. `layoutDecided` covers meet, difference and computed. Their answers differ on a meet.
- **Layout.** `outerLayoutOf` (outer level) and `withoutDifferences` (every level) are distinct on purpose, and both docs say so. `places.ts:229-233` re-implements `outerLayoutOf` by hand, because it must also inspect each `minus`.
- **Constraints.** `knownConstraints` (all kinds) vs `TypeRules.constraintsOf` (parameter or variable only) vs `checker.constraintsOf(parameter)`.
- **Meet vs exhaustiveness.** `tupleItemsOf` gives `(Int, Int) & T` the items `Int, Int`, while `constructorsOf` calls the same type `open`. This is defensible, but the views disagree.
- **Name collisions.** These break the reuse doc's own rule at line 140, "An exported name has one meaning":
  - `membersOf` exists at `types/type/index.ts:464` and at `lookup/members.ts:54`.
  - `fieldOf` exists at `types/traits/known-fields.ts:27` and at `src/compiler/lowering/flow/parts.ts:214`.
  - `memberUnionOf` exists both as a `TypeRules` member and as a function in `struct-keys.ts`.
  - `partsOf` exists both as `TypeRules.partsOf` (nominal parts) and in `value-walk.ts`.
- **Overloaded vocabulary.** "meet" means the `&` kind (`meetOf`), trait membership (`TypeRules.meets`) and "a type meets a constraint". "undecided" is both a `Fit` kind (`fit/index.ts:96`) and a pattern judgment (`types/written/pattern-types.ts:255`), on top of `NotYet` with cause `pending`.

## 3. Discoverability (`docs/reuse/types-and-fitting.md`)

What it says:
- Line 57 gives the one Rule 6 entry point: "what a value of a meet or a difference is a value of (Rule 6: a meet's parts, a difference's left side) has one home → `guaranteedTypesOf` ... which ... what a type is known to meet reads (`knownConstraints`, `structConstraintsOn`)".
- Line 57 also covers answers: "a question past its budget as the caller's rules say (`TypeRules.budgetHolds`) → `holdsNow`, `rulesOut`".
- Line 109 says each part is taken apart "as ... a difference's left side (Rule 6) → `takenApart` ..., over `outerLayoutOf`".
- Line 27 covers layout: "`layoutDecided` ... not so for a meet or difference over a type not known yet".
- Line 89 covers fields through `fieldOf`, `structFieldOf`, `namedFieldRead` and `keyedFieldRead`.

What is missing:
- `isYes` and `isNo` (29 calls) are absent, so the doc names neither standard as the one to use.
- `tupleItemsOf`, `storedFieldOf` and `isKnown` are absent, and line 19 actively steers to `tupleElements`.
- `outerLayoutOf` appears only inside the pattern entry, and is never listed as the general "read a value's outer form" answer.
- There is no entry organized by question ("I have a Type and want its fields, items, constraints, members or None-ness"). Answers are spread across lines 22, 57, 59, 89, 91, 100 and 109, inside very long bullets.
- There is no statement of which functions are safe for a consumer and which callers must still handle meet, difference, `any` or `notYet` themselves.
- `docs/arch/architecture.md` mentions `Answer` (line 112) but has no consumer-view section.

## 4. Leaks (callers still special-case a kind)

- **`resolution/calls/places.ts:228-238`**, after `unfolded`, `outerLayoutOf` and `storedFieldOf`:
  ```ts
  while (laidOut.kind === 'difference') { if (membersOf(laidOut.minus).some((member) => outerLayoutOf(member).kind === 'tuple')) ...
  if (laidOut.kind !== 'meet') { return undefined; }
  ```
  No view answers "is this part writable?"
- **`surface/checked-field.ts:87`**: `if (isOpaque(laidOut) || laidOut.kind === 'meet' || isPrimitive(laidOut, 'Never'))`.
- **`exhaustiveness/outside-values.ts:61`**: `if (value.kind === 'difference') { const left = outerLayoutOf(value.of); ...`.
- **`rules/boundary/json-forms.ts:191-195`**: `meet: (_, type) => { const forms = type.parts.map(...)` reads `type.parts` directly instead of `guaranteedTypesOf`. It also invents a `difference` JSON form, which then leaks into `src/compiler/lowering/synthesized/boundary/encoder.ts:76` and `decoder.ts:87` as `case 'difference'`.
- **`types/properties/value-walk.ts:277-278`**: `type.kind === 'meet' && fold.meet` uses `type.parts.map` directly. This is inside the engine.
- **`resolution/type-matches/type-match-patterns.ts:131`** (`case 'difference': return type.of`) and **`:222-223`** (`meet: matchesItself, difference: matchesItself`).
- **`resolution/choosing/candidates.ts:387-397`**: `RequirementHolder = TypeParameter | AnyType | ComputedType | MeetType` is assembled from `openKeysIn`, `anyTypesIn`, `computedTypesIn` and `meetsIn`, i.e. the caller enumerates the kinds itself.
- **`resolution/conformance/conformance.ts:252`**: `if (derivation === undefined && outerLayoutOf(type) !== type)` re-conforms on the laid-out type.
- **`Answer` consumers outside types/** switch on `.kind === 'notYet'` and `budgetAnswer` by hand: `resolution/type-matches/type-matches.ts:286,310,313,350` and `types/written/pattern-types.ts:242`.
- **Fit `'undecided'`** is handled case by case in `rules/computation/forms.ts:116`, `patterns/walk/selections.ts:116`, `rules/lifetimes/dispatch.ts:157` and `src/compiler/lowering/functions/fits/index.ts:126`.
- **Editor and lookup** never handle meet or difference. `lookup/members.ts:87-104` `fieldsOf` uses `tupleElements(type)` and `checker.fieldsOf(type)`, and the raw body type reaches it from `src/editor/language-service/completion/places/member.ts:204-208`.

## 5. Observations

**What a consumer-facing layer would reuse:**
- `guaranteedTypesOf`, `outerLayoutOf`, `withoutDifferences` and `concreteIn` are sound building blocks.
- The `knownConstraints` / `structConstraintsOn` `Handlers` tables already answer "what does this meet" for every kind, so a new kind fails to compile there.
- `fieldOf` is the closest thing to a by-question field view.
- `unwrapped` and `mayBeNone` cover the None questions; `constructorsOf` covers exhaustiveness.
- `holdsNow` / `rulesOut` with `budgetHolds` cover answers.
- Lowering's `concreteIn` plus the `unreachableInLowering` entries prove the pattern works: lowering never sees meet or difference.

**What it would replace or merge:**
- `tupleElements` for consumer use (keep it as the raw accessor).
- One of `isYes` / `holdsNow`.
- The three "known per instantiation" predicates.
- The hand-written difference loops in `places.ts` and `outside-values.ts`.
- The direct `.parts` reads in `json-forms.ts` and `value-walk.ts`.
- `lookup/members.ts` `fieldsOf`, which should read through `fieldOf` / `tupleItemsOf`.

**Bugs and inconsistencies.** These are suspected, not confirmed by tests:
1. **`fieldTypeOf` has a meet branch but no difference branch** (`struct-keys.ts:209-245`), and the wiring applies only `unfolded`. So `TypeRules.fieldType(T - None, "a")` reaches `namedFieldType`, where `isOpaque(difference)` is false, giving `errorType`. Meanwhile `fieldOf` on the same type succeeds through `outerLayoutOf`. `keysOf` gives `errorType` for both a meet and a difference (`:94`). Expect `(T - None)["a"]`, `keyof (T - None)` and `keyof ({a: Int} & T)` to be errors while `x.a` works.
2. **Completion misses members.** It shows no `.0`/`.1` on a `(Int, Int) - (0, 0)` value and no `a` on a `{ a: Int? } & T` value, because `lookup/members.ts:88` uses `tupleElements` and `checker.fieldsOf`, which read neither kind. `variants` is limited to `type.kind === 'nominal'` (`:69`).
3. **`awaitsInstantiation` leaves out a meet** (`type-parts.ts:175-177`), while `layoutDecided` counts one. The algebra docs say a meet only survives over unknown types, so a meet always awaits instantiation. Callers use the predicate for witness choice, so the omission looks inconsistent.
4. **Duplicate requirements are possible for a meet.** `requirementHoldersIn` collects both `T` (via `openKeysIn`) and `T & X` (via `meetsIn`), so `T`'s requirements may come in twice with different origins (`constraint` vs `members`). I did not verify this.
5. **`requirementsOn`'s signature excludes difference.** It works today only because `openKeysIn` finds the `T` inside `T - P`.
6. **Budget handling differs within exhaustiveness**, `remaining.ts` vs `outside-values.ts` (section 2). It matters only when a question is re-asked with `budgetHolds`, but it is a real double standard.
7. **`holdsOneValue` returns boolean**, unlike the other algebra questions, and gives false for a meet like `T & 1`. That is conservative but inconsistent.
8. **Three exported name collisions** (`membersOf`, `fieldOf`, `memberUnionOf`) break the doc's own one-meaning rule, and they make "find the view" by name unreliable.

**For the design:** the insulation that already exists works at two edges: lowering, through `concreteIn`, and constraints, through the `knownConstraints` tables. In between (field and key reads, tuple items, writability, JSON forms, tools, answers) every consumer picks its own primitive, and the picks don't match on difference and meet. A question-shaped layer should start from `fieldOf`, `tupleItemsOf`, `knownConstraints`, `unwrapped`, `constructorsOf` and `holdsNow`. It should fix items 1 to 3 as part of that work, and replace the long bullets in the reuse doc with one by-question table.