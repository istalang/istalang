---
description: review of proposal 21's phase 6 (patterns — tests as membership, selection by meet, what a case leaves, exhaustiveness on constructorsOf; B130, B131, B136, B146), diff 742552bb..91f109ab after its rebase (three rounds) — read before fixing phase 6, reviewing its fix, starting 6b, or merging it beside phase 7
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [review, proposal-21, type-algebra, phase-6]
---

# Phase 6 review — patterns

```
REVIEW: phase 6
VERDICT: changes required
```

This review is a second opinion, not an instruction. Check each finding against the code yourself
and decide for yourself. HEAD and main (57d7d945) were both built, and the examples below run on both.

**What holds.**
- Exhaustiveness reads the algebra's one split (`constructorsOf`). The second split in `shapes.ts`
  (`ownConstructors`, its own `constructorsOf`, the member-parameter flattening) is gone, and so is
  `ShapeChecker`'s `fitting`. Open leaves get a value from `sampleOf` (`2` after `case 0`, `case 1`).
- `fitting/equality.ts` is deleted, along with its literal sets and its `isKnown` that clashed with
  another export's name. The `==` decision is now two algebra questions (`areDisjoint`, `equivalent`)
  inside `equalityOf`, its one home. `testedFit` is the one "fit a test sees through", and the checker
  and lowering share it, so B131's separate answers are now one.
- `ValuePart` has one shape for narrowing (what the value is, what may remain of it).
  `unionPart`, `leftOf` and `heldByAnyMember` are gone. `knownAs` and `narrowedTo` are the only
  places a narrowed part is built.
- Type `match` runs on `Answer` and reuses `everyAsked` instead of its own `all`. `keysBound`
  reuses `differenceOf` instead of `anyNameBut`.
- The phase filed its own workaround as B153: the host-site retry in `memberWitnesses`, kept in
  one unit with its reason written down.
- The seam with phase 7 is untouched: `checked-pattern.ts` and `decided-conditions.ts` haven't
  changed.

## QUALITY — must fix

### 1. No double standards / DRY: "does this pattern cover any of the part's values" has two homes, and they disagree on a type parameter

Design 7 has one judge: `isEmpty(meetOf(subject, covers))`, where yes rules the pattern out and
`NotYet` stays silent. The code asks this question in two places, which take opposite policies:

- **A union part:** `coveredOf` (`types/written/pattern-types.ts`), behind `membersOfType` and
  `literalMembers`. A meet that stays unreduced (`T & String`) counts as "selects nothing", so a
  pattern that selects only such members is ruled out (`memberTaken`, `selected.length === 0`).
- **Any other part:** `coverOf` with `isEmpty(meetOf(own, covered))` (`walk/selections.ts`). The same
  meet is `NotYet` there, so the pattern isn't ruled out.

```ista
fn opt<T>(x: T?) -> Int:
  match x:
    case String: 1
    case _: 2

fn isStr<T>(x: T?) -> Bool: x is String

live async fn main() -> String:
  `${opt("a")}|${isStr("a")}`
```

- **What happens:** `case String` is warned as 5422 ("No value reaches this case"), and
  `x is String` as 5421 ("always false"). The program prints `"2|false"`.
- **What Rule 9 requires:** `"a"` is a `String`, so the answer is `"1|true"`.
- **The non-union path disagrees:** the same pattern against `x: T` isn't ruled out. It is refused
  (5001).

Main behaves the same, so this bug predates the phase. But phase 6 owns Rule 9, and it rewrote both
homes. `coveredOf`'s TSDoc now presents the wrong rule as intended: "the instantiation collapses the
union, and the test with it". The test never reaches an instantiation, because the case is dropped
at check time. It also contradicts §11.3 as this phase wrote it: "a pattern covering none of its
subject's values … (not a type parameter's, §8.1)".

**Fix:**
- Build one judge. Meet a pattern's cover (a type, for type, literal and variant patterns) with the
  part's own type once, for every kind of part: `isYes(isEmpty)` rules the pattern out, and
  `NotYet` never does.
- Selection on a union reads the members of that one meet, instead of asking each member again
  under its own policy.
- What a `NotYet` selection becomes at an instantiation is the human's decision (B155). It can be
  tested per instance, or refused as `x: T` is. Until that is decided, refuse it rather than run the
  wrong branch.
- The structural selections stay as they are (a tuple of a size, an array, a shape with given
  fields), because no type expresses their cover.

**Fold the names in with this fix.** One concept, the cover, now has four names:
- `coverOf`: private in `selections.ts`, gives a type;
- `coveredOf`: in `pattern-types.ts`, gives a member's meet or `undefined`;
- `literalCoverOf`;
- `literalTypeOf`: in `members.ts`. It differs from `literalCoverOf` only in giving `Float` for a
  Float literal.

Design 7 called it one `coverOf(pattern): Cover`.

**Cost if unfixed:** generic code over optionals, the most common generic union, silently takes the
wrong branch. Each later pattern feature (6b's `any(X)` patterns among them) has to pick one of the
two policies.

### 2. No double standards: a witness's literals are encoded as strings and parsed back

`otherWitness` (`exhaustiveness/shapes.ts`) needs the literals the cases name, so that it can
subtract them before sampling. It gets them from `literalOfKey`, which splits `"IntegerLiteral:5"`
and `"StringLiteral:a"` back into the literal types that `literalValueKey` encoded. The code owns
this converter on both sides, and the key text has become a parsed protocol. Change
`literalValueKey`, for instance to key the fractional literals proposal 6 brings, and witnesses
break with no type error.

**Fix:** key literal constructors structurally (`{ literal: LiteralValue }`), compared by
`sameConstructorKey` as array lengths already are. `OtherShape.listed` then carries the values,
and `literalOfKey` goes. It's cheap.

### 3. DRY: `takesAnything` (`match.ts`) repeats the walk's `binds`

`checkIs` decides "always true" unless the pattern takes anything. That check repeats `binds`'
rule (`walk/index.ts`: a one-segment name naming a variable) outside the walk, and recurses through
`as` by itself. The next pattern that takes anything has to be taught in both places.

**Fix:** have the walk report it in `WalkedPattern`, from the branch that binds. It's cheap.

## QUALITY — filed as debt

- **B155:** a type pattern can't test a type parameter's value (`x is String` with `x: T` is 5001),
  though Rule 9 makes a test membership. It needs a spec decision (per-instance test, or refusal),
  and finding 1's fix depends on it. The number may collide with phase 7's rows (that worktree
  already has B154), so renumber at merge if needed.
- **B153** (filed by the phase): right as debt. The retry is contained, and its root (the search
  depends on its site) is outside this phase.

## Nits

- `ValuePart.narrowedFrom` now means "the value's own type" (`ownTypeOf`), but its name still says
  what it used to (E: rename when semantics change). Call it `own`.
- `MemberReduction = Type | NotYet | 'unmatched'` dispatches on `.kind` across two families
  (`typeof each !== 'string' && each.kind === 'notYet'`). `type Outcome = Answer` is a second name
  for one type. Give the reduction its own variant, and drop the alias.
- Commit fc836a76 mixes structure with behaviour (B.5):
  - it moves `conformWitnesses` to `default-witness.ts` and exports `conform`;
  - it splits `memberConstraints`;
  - it moves `Outcome` onto `Answer`.

  This is a note for 6b, not something to redo now.

## CORRECTNESS

1. The rows in finding 1 give a wrong answer at run time, after a warning that claims the case
   never runs.

## ARCHITECTURE DOC

`architecture.md` and `docs/reuse/` are accurate and carry no stale names. Three statements in
`engine-design-v2.md` §7 and `phases.md` §6 no longer match the code. Update both docs after
finding 1:

- **There is no `coverOf(pattern): Cover`.** After the fix, name the one judge and where it lives.
- **What remains isn't only `differenceOf(subject, surely)`, and "the cost note goes" is untrue.**
  `remainingOf` still runs Maranget per member and per earlier case (`isTakenWhole`). It has to:
  `surely` is `Never` for any pattern that makes a test other than a literal, because what a variant
  pattern covers (`case Ok(v)`) isn't a type. Keeping Maranget is load-bearing and stays inside one
  function whose banner explains it, which is fine, but the design should say it.
- **The "deleted" list is wrong.** `memberTaken` is kept, `literalPart` became `partLeft`, and
  `remainingType` became `remainingOf`.

---

# Round 2 — diff 007f1d48..ff1a732f

```
REVIEW: phase 6, round 2
VERDICT: approve. Fold in the two cheap items (N1, N3), and renumber B155 before the merge with phase 7 (N2)
```

## Round 1 findings

| # | Status | How |
| --- | --- | --- |
| 1. Two homes for "what a pattern covers" | **resolved** | `coverJudged` (`pattern-types.ts`) is the one judge, and both paths use it: the whole part in `judgedCover`, and each member in `membersOfType` and `literalMembers`. "Not yet" never rules a pattern out. A type or variant test that only an instantiation decides is refused (5434), and a literal is compared per instance. Round 1's program now reports 5434. `T \| String` with `case String` and `T?` with `case "a"` run right at `T = Int` and at `T = String` (`"2\|1\|1\|1\|2\|2"`). The four cover names are now one `Cover` (`coverOf`, `literalCover`, `walk/covers.ts`), and `literalTypeOf`, `literalCoverOf`, `coveredOf` and `partLeft` are gone. |
| 2. Literal keys parsed back | **resolved** | `LiteralKey { literal }`, compared by `sameConstructorKey`. `literalOfKey` is gone. A Float literal is still keyed by a string, which is fine until proposal 6 gives it a literal type. |
| 3. `takesAnything` repeats `binds` | **resolved, better than asked** | `WalkedPattern.takesAnything` comes from the branch that binds. `checkIs` now decides "always true" through `remainingOf`, the same rule a `match` uses, instead of its own `isBelow`. |
| B155 | filed by the phase | reworded to the 5434 behaviour. See N2 for its number. |
| Nits | **resolved** | `narrowedFrom` became `own` (see N3). `MemberReduction` has its own variants, and the `Outcome` alias is gone (see N4). |
| Design docs (`engine-design-v2.md` §7, `phases.md` §6) | **open** | not updated. `Cover` now exists, in `walk/covers.ts` rather than in `pattern-types.ts`. Two points still hold: `remainingOf` keeps Maranget, now for subjects of no union and for every `is` too; and the "deleted" list is wrong. The spec (§11.3 "Remaining type") does state it now. |

## New

### N1. Local reasoning: `takeRest` finds the head's test by counting (should, cheap)

`beyond = walk.found.length - before - (cover?.tests ? 1 : 0)`. This counts on every handler
pushing exactly one test for its head whenever `Cover.tests` says the head tests. That contract is
written down nowhere: neither the handlers nor `Cover` state it.
- **Today it holds:** `r is Ok(1)`, `p is P{x == 1}`, and `case Ok(1)` followed by `case Ok(v)`
  all give the right answers.
- **What breaks it:** a handler that one day decides its head test (a single variant left out, say),
  or that pushes two tests. `surely` then grows silently, and a later case's binder or an `is`
  "always true" becomes wrong.

**Fix:** have the head name its own test, either from the leaf or as a kind on `Cover`, and compare
on that rather than on a count.

### N2. B155 is taken twice (must, before merging with phase 7)

Phase 7's worktree filed its own B155 (Rule 3's later-use error, 5310) in aff416eb. Phase 6's B155 is
the undecided type test. Renumber one when the branches meet, and update the references to it: this
file, `tests-as-membership.test.ts` and `selections.ts`' `judgedCover` TSDoc, which name B155.

### N3. The rename reaches a file phase 7 edits (integration, cheap)

`narrowedFrom` → `own` also renames `PartBinding.own` in `surface/checked-pattern.ts`, and its readers
in `wiring/body/facts/instantiation.ts` and `rules/flow/build/parts.ts`. The plan's shared-files table
gives the shape of pattern facts to phase 6. Phase 7 routes those facts through `scopes.recorded` and
edits `instantiation.ts`, and its worktree still writes `narrowedFrom` there (:363–370).
- The rename itself is phase 6's to make: round 1 asked for it.
- But it is a contract change while phase 7 is mid-flight, and the plan sends such changes to the
  tech-lead. Tell them, so that whichever branch lands second renames the field and doesn't bring
  the old name back.

### N4. A TSDoc comment left with nothing to describe (nit)

`type-match-patterns.ts:57` still carries "What matching found: …", but the `Outcome` alias it
described is gone. Delete the comment. A stale comment is worse than none.

### Pre-existing, not filed

A refused case is taken as covering anything, so that exhaustiveness doesn't report it too. The case
after it is then warned unreachable (5401): `case String` refused with 5434 and then `case _` gives
5401, and 5418 does the same today. One mistake is reported twice, but the warning goes away once the
error is fixed, so it isn't filed.

## Architecture doc

`architecture.md` and `docs/reuse/` are accurate (`coverOf`, `literalCover` and `coverJudged` have
their line). The design-doc update from round 1 is still open (table above).

---

# Round 3 — 91f109ab (rebased on type-algebra 742552bb)

```
REVIEW: phase 6, round 3
VERDICT: approve
```

## Round 2 findings

| # | Status | How |
| --- | --- | --- |
| N1. The head's test found by counting | **resolved** | `isHeadTest` picks the head's own test by what it is: an `equal` or `variant` test at the part's own path, and only where `Cover.tests` says the head tests. A constant (`case MAX`) has no cover, so its comparison still counts as testing more. Which test kinds a head makes is now written both in `covers.ts` (`tests: true` for a literal or a variant) and in `isHeadTest`. They're kept apart, but it's acceptable while only two kinds exist. |
| N2. B155 taken twice | **resolved** | Phase 6's items are now B156 (the witness search's site, once B153) and B157 (the undecided type test, once B155), and the next id is B158. Nothing in `src` or `docs/arch` names the old numbers, and the test and `selections.ts` say B157. Rounds 1 and 2 above still say B153 and B155; read those as B156 and B157. |
| N3. The rename crosses into phase 7's files | **open, for the merge** | Phase 7 isn't on the base yet, and its worktree still writes `narrowedFrom` in `instantiation.ts`. The branch that lands second has to rename it. |
| N4. Orphaned TSDoc | **resolved** | deleted. |
| Design docs (`engine-design-v2.md` §7, `phases.md` §6) | **open, for the tech-lead** | They still say `coverOf` is in `pattern-types.ts` (it's in `walk/covers.ts`) and that "the cost note goes". `phases.md` still lists `memberTaken` among the deleted units. These are the tech-lead's design records, not one of the phase's docs, so this no longer blocks the phase. |

## New

None. The commit also changes one behaviour: a test that only an instantiation decides (5434) now
covers nothing, as a guard, instead of everything.
- **Gained:** the `case _` after it is reachable, so the double report from round 2's "pre-existing"
  note goes away for 5434.
- **Lost:** a `match` whose only case is refused now also reports 5400 (`fn f<T>(x: T)` with only
  `case String`: 5400 and 5434).

That is the honest reading, since the case decides nothing, and the fix the user makes anyway
(`case _`) answers both errors. A refusal through 5418 still covers everything, and so still produces
the extra 5401 after it.
