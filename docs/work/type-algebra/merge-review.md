---
description: merge review of the type-algebra branch (proposal 21) against main — the integration seams between its phases, what must change before merging, and the debt filed — read before merging type-algebra or fixing its findings
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [review, merge, proposal-21, type-algebra]
---

# Type algebra — merge review

```
REVIEW: merge (type-algebra 4ffbbc90 against main 72851af7: 272 commits, 684 files)
VERDICT: changes required — two must-fix items, both small; the rest is filed as debt
```

The branch holds together. These seams were checked and are sound:

- **Lowering's view of types is enforced by types.** `LoweringChecker` has none of the raw declaration readers, and `declared-types.ts` / `concreteIn` is the one way types are made concrete.
- **The type model's sublayers are an enforced allow-list** (`typeModelLayers`), and `unions/` is gone.
- **`Answer` is one interned type,** with no fresh literals.
- **Each per-instantiation re-decision lives with its owner:**
  - fits are fitted again (`instantiated-fits.ts`);
  - pattern tests are substituted (`instantiatedPattern`);
  - type `match`es are reduced again.

Both must-fix findings come from the seams between phases.

## QUALITY — must fix

### 1. Rule 6 has no single home, and `T - None` loses a struct constraint (a regression)

**Principles:** DRY (one home per rule); Open/Closed (a silent `default` absorbed the new kinds).

Rule 6 says a value of a meet is a value of each part, and a value of a difference is a value of its `of`. Each phase coded that itself, at a different completeness:

| Where | Meet | Difference |
| --- | --- | --- |
| `resolution/conformance/conformance.ts:251` (`conform`) | — | unwraps to `of` |
| `types/traits/disposable.ts` | per part | `of` |
| `types/properties/value-walk.ts` (`partsOf`) | parts | `[of]` |
| `types/traits/known-constraints.ts:65` (`knownConstraints`) | per part | `default: return []` |
| `known-constraints.ts:97` (`structConstraintsOn`) | `default: return []` | `default: return []` |

Narrowing now produces differences: the value left after `case none` of a `T?` is `T - None`. That reaches `structConstraintsOn` and `knownConstraints` through `fieldOf` (`known-fields.ts:24`), which `x.name` reads.

```ista
struct Named { title: String }

fn titleOf<T is struct { title: String }>(x: T?) -> String:
  match x:
    case none: "none"
    case v: v.title        # branch: error 5013 "T - None has no field 'title'"; main: accepted
```

Checked with `ista check` on both heads. Method calls still work, because `conform` unwraps the difference itself. The other callers also miss constraints: `lookup/members.ts` (hover and completion), `data-kind.ts` `boundMarksOf`, `sendability.ts` `constrainedSendability` and `met-instantiations/index.ts:208`.

**Fix:**
- Give the rule one function: the types a value of `type` is a value of. A meet gives its parts, a difference gives `[of]`, and anything else gives `[type]`.
- `knownConstraints` and `structConstraintsOn` read through it, and `conform` and `disposable` drop their own unwrapping.
- Make both switches `Handlers` tables, so the next kind is a compile error rather than `[]`.
- Add the program above as a test row.

**Cost if unfixed:** a generic function stops compiling as soon as it narrows an optional of a struct-constrained parameter. Every later kind lands silently in the same defaults (Q102).

### 2. A pattern is refused through two channels, one of them an error-count delta

**Principles:** Local reasoning; Single source of truth.

`walkPattern` (`constructs/patterns/walk/index.ts:102-112`) computes the result like this:

```ts
const errors = context.checker.errorCount();
…
refused: walk.refused || context.checker.errorCount() > errors,
```

- The walk already carries an explicit `refused` flag.
- The error-count delta is a second, implicit channel. It reads program-wide state whose timing belongs to a different unit: a body holds a pass's diagnostics until its loop settles (`contexts/passes.ts` `hold`).
- The channel was added on this branch (13aa64bc), and its first failure has already been filed as B161. In a `for` over a struct's fields, a refused case still covers what its shape says. So a later case is warned unreachable (5401), the `match` reports a missing case (5400), or an `is` is decided (5421), each beside the real error.
- B161 proposes counting at the body instead. That repairs the timing, but it keeps the second channel.

**Fix:** a report made while walking marks the walk refused at the point where it is made, for example a walk-scoped `report` that sets `walk.refused`. Then delete the count. This also closes B161.

**Cost if unfixed:** any future construct that buffers diagnostics breaks pattern refusal again, and the reader of `walkPattern` cannot tell which reports refuse.

## QUALITY — filed as debt

1. Of 27 switches over the full `Type`, 17 let `meet` or `difference` fall into a silent `default`. Must-fix 1 is what that costs. → **Q102**
2. The pattern cover's "one judge" (`coverJudged`, per the `covers.ts` banner) is re-asked outside it, and neither copy has a budget branch:
   - `traitsWithin` (`walk/selections.ts:212`) does its own `isBelow` plus `meetOf`;
   - `isNamedBelow` (`walk/kinds/references.ts:114`) does its own `isBelow`.

   → **Q103**
3. "Not yet" is combined and worded outside `answers.ts`. → **Q104**
   - Type matches hand-roll `someAnswer`, and the last "not yet" wins where `answers.ts` says budget wins (`type-match-patterns.ts` `firstMatched`).
   - Type matches also treat a budget answer as pending: `type-matches.ts` `#reduced` leaves the match unreduced, with no 5381.
   - `remainingOf` (`exhaustiveness/remaining.ts:45`) collapses with `isYes`, so a budget answer becomes "member remains", reported as a missing case (5400) rather than 5381.
4. Names that mean two things, and a union step composed twice. → **Q105**
   - Two `optionalInner`s give different answers: `identity.ts` gives the rest of the union, and `type-text.ts`'s private one gives the single other member only.
   - There are two `instantiatedPattern`s, in `wiring/body/facts/instantiation.ts` and `resolution/type-matches/type-matches.ts`.
   - `algebra/keys.ts` `keyOf` only forwards to `typeKeys.typeKey`.
   - `unionOf` runs `normalizedMembers` twice: before merging, and again inside `coreUnionOf`.
   - `algebra/recursion.ts:52` composes `mergedByInclusion` then `coreUnionOf` by hand.

## CORRECTNESS

1. The `T - None` field read (must-fix 1) is the only regression found against main.
2. The budget wording gaps in Q104 do not change which programs compile, only the message they get. The corpus has no budget answers (4a's criterion), so they are low risk.

## INTEGRATION

1. **Rule 6 across phases.** Conformance (4b), properties (5) and patterns (6) each unwrapped meets and differences in their own module, and the traits layer's two "what a type meets by what it is" functions never learned differences. This is the seam behind must-fix 1.
2. **A budget answer reaches the user four ways:**
   - fits and calls re-ask under `budgetHolding` and report 5381;
   - patterns compare with `budgetAnswer` and report 5381;
   - type matches drop the cause;
   - exhaustiveness, conformance and equality collapse it with `isYes`, silently.

   Each phase chose its own way. One rule would settle it: a verdict site either reports a budget answer or decides it through `holdsNow`/`rulesOut`, and `isYes` stays inside the algebra (Q104).
3. **Error counting arrived late** (phase 6b), as a fix of a fix. It reuses the overload explainer's `reportCount` idea (`explanations.ts`) for a question that has an explicit owner (must-fix 2).

No duplication was found across the phases' main mechanisms:
- one union core (`normalizedMembers`), with `coreUnionOf` and the algebra's `unionOf` above it;
- one join (`fitting/join.ts`); agreement's `firstPresent` is error recovery, not a second join;
- one place that builds meets and differences.

Phase 8's undecided fit and phase 6b's undecided test each defer to the instantiation in their own owner, and do not duplicate each other.

## ARCHITECTURE DOC

Needs these updates:

- `docs/arch/architecture.md:126-128`: the algebra's entry stops mid-sentence ("…merging members by inclusion (Rule 4) after the rules-free core").
- `docs/reuse/types-and-fitting.md:59` still lists "the interim `unions/`" among the sublayers. Phase 4a deleted it, and `typeModelLayers` has none.
- `docs/reuse/types-and-fitting.md:68` stops mid-sentence ("…or where a function's result is").
- `docs/reuse/types-and-fitting.md:38` gives `isHandleType` and `isHandleDeclaration` one path. `isHandleType` is in `types/properties/handles.ts`.

The rest of the checker's folder entries, and the surface list against `.dependency-cruiser.mjs`, match the code.

## Round 2 — merge-fix partition A (`11acc2fa..c41359af`)

```
REVIEW: merge-fix partition A, against must-fix 1, Q102, Q105, the doc fixes, and merge QA
        violation 2 and ambiguity 2
VERDICT: changes required: one new must-fix (R2-1), which the meet half of must-fix 1 opened;
         everything else is resolved
```

### Resolved

| Item | Status | Evidence |
| --- | --- | --- |
| Must-fix 1, differences | resolved | Rule 6 has one home, `guaranteedTypesOf` (`types/type/value-guarantees.ts`). `knownConstraints` and `structConstraintsOn` are now `Handlers` tables that read through it, and so do `disposable` and `value-walk`. The round-1 program compiles and runs (`test/unions/known-through-parts.test.ts`), and so do `v.title + "x"` and completion on `v.`. Structure went first (bd033412, a0a689d4), behaviour after. |
| Q102 | resolved | Each listed switch either became a table or states in its doc comment why its default is the rule, as Q102 allowed. The comments match the code: `namesOpaquely`'s banner now names meets and differences as never opaque, and its default says so. |
| Q105 | resolved | `soleMemberBesideNone` and `instantiatedCasePattern` replace the homonyms, the `keyOf` forwarder is gone, and the union step is named once (`mergedUnionOf`). `unionOf` and `recursiveOf` both use it, so members are normalized once. `coreUnionOf`'s `merge` callback is the seam that lets the identity layer take the algebra's rule without importing it. That is fine. |
| Doc fixes | resolved | All four lines are finished or corrected. The new units are indexed in `docs/reuse/types-and-fitting.md`. |
| QA violation 2 | resolved | `dispatchEntry` switches over the receiver as `concreteIn` lays it out, through lowering's one seam. `(Int - 0) \| String`, `(String - "") \| Int`, a three-member union with two differences, a generic `Stringable` bound and a template all run (my probe printed `3a3truetrue`), and the QA test passes. |
| QA ambiguity 2 | resolved | Ruled in §4.2: a difference's items and fields read through `A`. `outerLayoutOf` is that reading, and the tuple item, struct field, field getter and `conform` all use it. `t.0` and `t?.1` on `(Int, Int) - (0, 0)` run. |

**Two functions, two questions, which is right:**
- `guaranteedTypesOf` answers what is known of a value: a meet gives its parts.
- `outerLayoutOf` answers what the value is laid out as: a meet stays a meet, and a recursive type is unfolded.

Witnesses and positions need the layout, and constraints need the guarantees. Each function has one home, and each user's doc comment says which question it asks.

### QUALITY — must fix

**R2-1. A field read on a meet now checks clean, but its type becomes the error type when instantiated, so lowering crashes.**

**Principle:** fix the cause, not the symptom. The extension turned a refused program into a compiler crash.

`checked-field.ts` now reads a field of a meet by name (`isOpaque(laidOut) || laidOut.kind === 'meet'`), and `structConstraintsOn` answers for a meet. So the program below checks clean. At 11acc2fa it was refused with 5013 "T & any(Marked) has no field 'title'".

```ista
struct Named { title: String }

trait Marked:
  fn mark(self: Self) -> Int

fn mark(self: Named) -> Int: 1

fn titleOf<T is struct { title: String }>(x: T) -> String:
  match x:
    case any(Marked) as m:
      const t = m.title
      t + "x"
    case _: "plain"

live async fn main() -> String:
  titleOf(Named { title: "a" })
```

- **`ista check`** reports nothing.
- **`ista run`** throws `Unreachable: A error type can't reach lowering.`
- **Other uses crash the same way.** `m.title + "x"` or `` `${m.title}` `` gives `A Binary at 39 … which checking found a mistake in, is lowered`.
- **What still runs:** returning `m.title` directly, and `const t: String = m.title`. In both, a fit into the expected type stands in for the read's own type, which hides the problem.
- **The type of difference reads is fine:** `v.title + "x"` on `T - None` runs.
- **Where the cause probably is:** the type of a named field read whose receiver is a meet. At an instantiation it does not reduce to the field's type.
- **Why the test missed it:** the new test, "reads a field the struct constraint of a part names", asserts only `codesOf(...) == []`.

**Fix:** make the named read's type on a meet reduce at an instantiation, as an opaque receiver's does. Add run rows for the program above with an untyped local, a `+` and a template. If that cannot be done in this partition, take `meet` back out of the named read and `structConstraintsOn`. A meet then refuses with 5013, as before, until lowering can read it. Refusing at check is acceptable; crashing at run is not.

**Cost if unfixed:** a program the checker accepts crashes the compiler. That breaks the guarantee that lowering runs only on an error-free program, and this time no diagnostic is shown.

### Debt

None new.

## Round 3 — partition A, R2-1 (`c41359af..62543e73`, rebased on 11acc2fa)

```
REVIEW: merge-fix partition A, round 3, against R2-1
VERDICT: approve
```

`git range-diff` shows the eight round-2 commits unchanged, plus two new ones.

| Item | Status | Evidence |
| --- | --- | --- |
| R2-1 | resolved | `fieldTypeOf` types a meet's field as the meet of its parts' field types (`struct-keys.ts` `meetFieldType`). It reads the parts through `guaranteedTypesOf`, Rule 6's one home, and builds through `meetOfAll`. So the read's own type reduces at an instantiation. Where an instance reduces the meet to `Never` (`Plain & any(Marked)`), the read is by name on `Never`, and lowering reads nothing, since no value reaches it (`lowering/flow/parts.ts`). The tests now run each form at both instances: an untyped local, `+` and a template. |

My own probes ran, on the round-2 program, at a `Named` instance and at an emptied `Plain` one:
- the round-2 program itself;
- a nested field read, `m.inner.n`;
- a field of a local holding a nested struct;
- a method call;
- a field through a generic `id(m)`;
- a tuple item;
- `==` in a condition;
- an array item.

Each prints the expected `…plain`.

The spec commit (f078fc14) puts `-` beside `&` among what makes a type parameter invariant. That matches `usage-walk.ts`, which reads a computed type, a meet and a difference as invariant.

**Watch, not a finding:** `Never` is special-cased in two places, `namedFieldRead` and lowering's field step. Each says why, and both are needed: checking decides the read's form, and lowering emits it. If more operations on an emptied meet need their own case, the general rule "lowering writes no code reading a value of `Never`" should get one home in lowering. The probes above found no such operation.

## Round 4 — merge-fix partition B (`01bb0a3a..3f79f624`)

```
REVIEW: merge-fix partition B, against must-fix 2 (and B161), Q103, Q104, and merge QA violation 1
        and ambiguity 1
VERDICT: approve with debt (Q106, the narrow residual of Q104)
```

| Item | Status | Evidence |
| --- | --- | --- |
| Must-fix 2, B161 | resolved | The error count is gone from patterns; `errorCount` is left only in the overload explainer, where it was before the branch. A walk's `report` marks it refused on an error, and every report in `walk/` goes through it. A leaf or selection whose mistake was reported where something else checked it (a compared value, a `compare` call, a type that didn't resolve) returns `'refused'`. That is now the one shape: the `failed` leaf is deleted. Structure went first (a40a2109), then behaviour (9405bfc9). B161's field-loop row is a test (`test/computed/field-loops.test.ts`). An unknown name in a case, and a type argument that doesn't resolve, each report one error and nothing more. |
| Q103 | resolved | `judgedCoverOf` (`walk/covers.ts`) pairs a cover with `coverJudged`'s verdict. `traitsWithin` reads `met.whole` and `met.type`, and `isNamedBelow` became `isWhollyCovered`. Neither asks `isBelow` or `meetOf` any more. The budget case is reported once, in `judgedSelection` (5381), before either is reached. |
| Q104 (1) and (2) | resolved | `firstHolding` in `answers.ts` is `someAnswer` with the item it found, and `firstMatched` uses it, so budget wins as the rule says. A type `match` past its budget is an unreduced use with cause `'budget'`, reported as 5381 (`reduction-requirements.ts`), and `answers.test.ts` covers the combinators. |
| Q104 (3) | residual → **Q106** | `remainingOf` now decides through `holdsNow`, which is the rule. But exhaustiveness never asks again with the budget holding, as fits and calls do, so a budget answer is still reported as a missing case (5400), not 5381. Low risk. |
| QA violation 1 | resolved | `branchOnMembers` (`lowering/values/members/tests.ts`) tests a tuple member holding a literal item by item, recursing through `branchOnMembers` for each item. So the decoder refuses a value its right side holds. I ran each, and each is refused while its near miss is accepted: `(Int, Int) - (0, 0)` on `[0,0]`; `(Int, Int) - (0, Int)` on `[0,7]`; `(Bool, Bool) - (true, true)`; inside an array (`$.code[1]`) and an optional; `(Int - 0, Int) - (1, 1)` on `[1,1]`; a nested `((0, 0), 1)`; and a union item `(0 \| 1, 0)`. |
| QA ambiguity 1 | resolved | Ruled as refused: `T is (X)` and `any((X))` are refused like a list (§8.3 now says "a trait in parentheses"). `constraints.ts` no longer unwraps the parentheses, the test asserting the opposite is deleted, and `type-operators.test.ts` covers both forms. |

No new structural findings. `Reporting` (`walk/taking.ts`) is the narrow interface both the walk and assignments' targets implement. Assignments pass reports straight on, since a target refuses rather than tests.

## Round 5 — partition B rebased over A, and Q106 (`be6cfda0..dcf28b2a`)

```
REVIEW: partition B rebased over A (git range-diff 01bb0a3a..3f79f624 be6cfda0..dcf28b2a), plus
        dcf28b2a's answer to Q106
VERDICT: approve. Q106 is withdrawn: its premise was wrong, and keeping the default is right
```

**Rebase.**
- Commits 1, 5 and 6 are unchanged.
- Commits 2 to 4 differ only in tracker and reuse lines merged with partition A's, plus one code line: `AnyPattern` (`syntax/patterns.ts`) is no longer exported. Since Q103, `traitsWithin` no longer names the type, so nothing imports it. The binder and checker dispatch on its `kind`. That is knip's unused-export rule, and it is fine.

**Q106 — withdrawn; my error.**
- **What I claimed:** in Q106 (and Q104 item 3) I said that a budget answer in `remainingOf` leaves a member remaining "and the `match` reports 5400".
- **What the code does:** `remainingOf` has two callers, both in `control/match.ts`.
  - `checkMatch` passes what is left to the next case's walk, which narrows that case's binder.
  - `checkIs` decides an `is` true where nothing is left.
- **What I got wrong:** a missing case (5400) is reported from the constructor shapes (`analyzedCases`), never from `remainingOf`. So a budget answer there costs no wrong message. The member stays among what is left, a later binder is typed wider, and an `is` is left undecided. Both outcomes are sound, and neither reports anything.
- **Why re-asking would be wrong:** asking again with the budget holding, as a fit or a call choice does, would count as taken a member no case takes. That narrows a binder to a type its value may not have, and decides `d is (a, b, c)` true (a false 5421). givo is right.
- **Where it stands:** the banner of `remaining.ts` now says why the default is the rule. `question-budget.test.ts` pins all three readings (a later case, a later case's binder, an `is`) as reporting nothing, and the tracker entry is gone.

So the budget rule from round 1 stands, but more precisely: a site that reports from its answer either reports a budget answer or asks again under `budgetHolding`. A site whose answer only narrows decides through `holdsNow`, which is the sound, quiet direction.

## Round 6 — a meet's items and fields (`71f66681..5cf9c931`)

```
REVIEW: the last merge fix: a meet's items and fields read through its parts (Rule 6, merge QA
        round 2's open question), lowering fitting a read to its recorded type, §4.2, B159 extended
VERDICT: changes required: one must-fix (R6-1), a soundness hole the read rule opened for writes
```

### What holds

- **Reads.** `tupleItemsOf` (`algebra/layout.ts`) reads a meet's items through its parts laid out as tuples, met. `fieldOf` now counts a part laid out as a struct or shape having the field (`storesField`), and `meetFieldType` reads each part as it is laid out. All three go through `guaranteedTypesOf`, Rule 6's one home.
- **Lowering.** An item or field read is fitted from the container's concrete layout to the type checking recorded for the read (`readAs`). So `x.1` of `(Int, Int?) & T` at `T = (Int, Int)` holds an `Int` and is read as the `Int?` the body gives. The `Never` guard moved from the field step to the value, so it covers items too.
- **Probes that ran correctly:**
  - an item into an untyped local and `+`;
  - an item or field narrowed at an instance, read through `??`;
  - a difference's item;
  - an emptied meet's item;
  - plain struct fields and tuple items, where checking narrows no field read, so `readAs` adds nothing.
- **Spec and tracker.** §4.2 states the rule, and B159's meet case is filed.

### QUALITY — must fix

**R6-1. A write through a meet's field or item checks clean and stores a value the instance's type excludes.**

**Principle:** Rule 6 holds for what a value *is*, which licenses reads (covariant), not writes. A write needs the slot's type at every instance, and `T` may narrow it.

`storesField`'s banner says a part having the field means the meet "stores the field `name`, which code may write", and `tupleItemsOf` makes `y.1` a place. At `T = { a: Int }` the slot is an `Int`, but checking typed it `Int?` from the one part it can see:

```ista
fn clear<T>(x: { a: Int? } & T) -> { a: Int? } & T:
  let y = x
  y.a = none        # checks: the field reads as Int?
  y

fn get<T>(x: { a: Int } & T) -> Int: x.a

live async fn main() -> String:
  const r = clear<{ a: Int }>(struct{a: 3})
  `${get<{ a: Int }>(r) + 1}`     # prints "[object Object]1": none added to 1
```

- **Result:** `ista check` reports nothing, and `ista run` prints `[object Object]1`.
- **Item writes:** the same happens with `y.1 = none` on `(Int, Int?) & T` at `T = (Int, Int)`.
- **Regression:** at 71f66681 both writes were refused, with 5013 and 5200.
- **Why reads are fine:** each part's field type is an upper bound of the instance's, and lowering fits up to it.
- **Why writes are not:** the written value must fit the instance's slot, which the generic body cannot know.

**Fix:**
- A meet's part makes its items and fields readable, not places. Writing one is refused, as it was, unless a struct constraint names the field, since a constraint fixes the field's type for every instance.
- Split `storesField` into a read rule and a write rule, or have assignment refuse a meet's field and item. Then correct the banner.
- Add both programs above as rows refused at check.

**Cost if unfixed:** a checked program holds a value its type excludes. That is the unsoundness Rule 6's guarantees exist to prevent, and it shows up at run time as garbage, not as an error.

### QUALITY — filed as debt

None. One note, not a finding: a meet's items are read by meeting the tuples and then projecting (`tupleItemsOf`), while its fields are projected and then met (`meetFieldType`). For same-arity tuples they agree. Tuples of different arities meet to `Never` and read as "not a tuple", which is the right answer for an empty set. The two homes follow the layers, items needing only rules and fields needing the checker, so they are not a double standard.

## Round 7 — R6-1 (`5cf9c931..fef53926`)

```
REVIEW: R6-1: a meet part's fields and items are read only (new 5153), storedFieldOf as the one home
VERDICT: approve
```

| Item | Status | Evidence |
| --- | --- | --- |
| R6-1 | resolved | `storedFieldOf` (`traits/known-fields.ts`) is the one home for how a value stores a field. `named` means a struct constraint names it, so it is the value's own field and writable. `part` means only a meet's part has it, so it is readable but not a place. `fieldOf` reads both. In `places.ts`, `holdsFieldByTrait` and the new `meetReadOnly` both decide through it, so the place rule and the read rule cannot drift. A write through any step whose target is laid out as a meet is refused with 5153, which names the part and why. §4.2, the banner of `places.ts` and the doc comment of `layout.ts` say the same thing. |

**Probes, all at check.**

Refused with 5153:
- field assignment;
- item assignment;
- compound `+=`;
- a nested field (`y.a.b`, refused at `a`);
- destructuring assignment (`(y.1, z) = …`);
- `&y.1` passed to a mutator;
- a difference over a meet (`((Int, Int?) & T) - (0, 0)`), where `outerLayoutOf` reaches the meet.

Still allowed:
- a field a struct constraint names (`T is struct { a: Int? }`);
- a plain shape's field.

`y?.a = none` is refused by the parser (2018), as before.

**Nit, not filed:** a write into a difference's item (`y.0 = 0` on `(Int, Int) - (0, 0)`) is refused, which is sound since the difference keeps it from holding `(0, 0)`. But the message is "5001: Expected Never, found Int": the slot reads as `Never` as a place. A 5153-style message ("read through `A`, so it can't change") would say why. This predates this fix (partition A's §4.2 reading).

## Round 8 — widening a difference, and one read-only-part rule (`fef53926..16769748`)

```
REVIEW: bdb26b3f (widening keeps a difference's right side) and 16769748 (one read-only-part rule
        for meets and differences, 5153)
VERDICT: approve
```

| Item | Status | Evidence |
| --- | --- | --- |
| bdb26b3f, widening | sound | `widenedChildren` widened a difference through `mapChildren`, so its right side widened too: `(Int, Int) - (0, 0)` became `(Int, Int) - (Int, Int)`, which is `Never`, and `let y = t` lost the value. It now widens only the left side and rebuilds through `differenceOf`, keeping literal members as a union's are. The `widening.ts` banner states the rule, and `widening.test.ts` pins both a pure and a literal-holding left side. Ran: `let y = t; y = t` on a `(Int, Int) - (0, 0)` keeps the value (`"3 4"`), and `y = (0, 0)` is refused. |
| 16769748, read-only parts | resolved | `readOnlyPart` (`places.ts`) holds both reasons in one place, one message each under 5153 (`readOnlyPart`). For a difference whose right side holds a tuple, a write could make the value one it takes out. For a meet's part, an instance may narrow it, unless a struct constraint names the field. It walks through nested differences to a meet beneath. §4.2 states the difference half. This also settles round 7's nit: a difference's item write now says why, not "Expected Never". |

**Probes, at check.**

Refused with 5153 (difference message):
- `y.0 = 0` on `(Int, Int) - (0, 0)`;
- `y.0.0 = 0` on a nested `((Int, Int), Int) - ((0, 0), 1)`, refused at the outer step;
- `y.1 = 0` on `(Int, Int) - ((0, 0) | (1, 1))`.

Refused with 5153 (meet message):
- a difference over a meet;
- a meet's field.

Still allowed:
- a field of `P? - None`, whose right side holds no tuple;
- a field a struct constraint names.

**Noted, not new:** `let x: (String, Int) - ("a", 0) = ("b", 0)` is refused with 5001. That is B159 (an open tuple literal into a difference), already filed. Writing the literals' types works around it.
