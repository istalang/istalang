# Brief

Repo checkout (read only): /Users/arash/Projects/istalang/.claude/worktrees/ta-research (TypeScript compiler for the Istalang language; checker under src/compiler/checker/). Read docs/work/done/type-consumers/plan.md, phases.md (phase C) and research.md first, then the two plan reviews at /Users/arash/Projects/istalang/.claude/worktrees/tc-review-claude/docs/work/done/type-consumers/plan-review-claude.md (finding 5, correctness 1) and /Users/arash/Projects/istalang/.claude/worktrees/tc-review-codex/docs/work/done/type-consumers/plan-review-codex.md (quality 3).

WHY: the human has decided that exhaustiveness has a double standard with the type algebra (two models of "which values a type holds / which values a case takes or leaves") and wants a phase that removes it. Both plan reviewers rejected phase C as written: no typed contract, the premise "a second declaration walk in outside-values.ts" isn't in the code, `Shape` belongs to constructs/patterns so the algebra can't return it, and a cache keyed by type alone would be wrong (match-specific inputs: array-length partitioning `longer`, the checker, written cases). We need the evidence that lets the tech-lead write a precise, layered, typed contract for phase C: exactly where the two models are, what each answers, where they must agree and where they can disagree today, and what deriving exhaustiveness from the algebra would concretely mean. Flag anything relevant to that decision, including bugs.

Return evidence (paths with line numbers, short quotes) and then observations:
1. Every place that decides what values a case/pattern TAKES or what a subject has LEFT after earlier cases, in either representation: the algebra/type side (e.g. types/written/pattern-types.ts coverJudged, judgedCoverOf, constructs/patterns/exhaustiveness/remaining.ts remainingOf, walk/selections.ts, algebra/constructors-of.ts, isBelow/differenceOf use in patterns) and the Shape side (exhaustiveness/exhaustiveness.ts, shapes.ts, outside-values.ts, the usefulness/Maranget matrix). For each: input, output type, which question it answers, which representation, callers.
2. Pairs answering the same question in the two representations (e.g. "is this case unreachable", "what does a binder narrow to", "is the match exhaustive", "what does a difference take out"). For each pair: do they agree by construction, or can they disagree? Give a concrete program where they could (or say none found).
3. How a NEW type operation (e.g. meet, difference) had to be taught to each side in proposal 21 (git log -p on these files since main is acceptable: `git log --oneline main..type-algebra -- src/compiler/checker/constructs/patterns/exhaustiveness src/compiler/checker/types/written/pattern-types.ts src/compiler/checker/types/algebra/constructors-of.ts`). Count the edits per side.
4. What is legitimately pattern-space only (witness printing, array length partitioning, guards, Maranget specialization) and must stay in constructs/patterns.
5. Inputs a cached answer would depend on (type key, checker/program declarations, `longer`, written cases) — which facts are type-only and could be cached by the algebra under its existing dependency-tracked memo (types/algebra/questions.ts and its memo), and which are match-specific.
6. Your observations: what a layered contract could look like (which layer owns which function, signatures), or, if the evidence shows no real duplication beyond a projection, say so plainly with why.
Under 220 lines. Say "not found" where nothing matches.

# Report

I read everything at `6a51a055` (the checkout, detached on `type-algebra` plus the plan docs). I compiled and ran nothing, so the possible bugs below are from reading only. Paths are under `src/compiler/checker/` unless absolute.

## 0. The short answer

There is no second model of "which values a type holds". Every constructor split on the shape side goes through the algebra's `constructorsOf`. The real double standard is narrower, and it is about what a case takes. One walk produces two answers per pattern: a `surely: Type` and a `shape: Shape`. They answer the same question, are built by different rules, and are reconciled in only one place (`remainingOf` → `isTakenWhole`). There is also one duplicated rule: `outside-values.ts` `typeShape` re-derives how a difference's `minus` splits a part. That rule lives next to `differenceOf`, and the copy has gaps.

## 1. Every place deciding what a case takes or leaves

**Type side (answers are `Type` or `Answer`)**

| Function | Input → output | Question it answers | Callers |
|---|---|---|---|
| `types/algebra/constructors-of.ts:22` `constructorsOf` | (type, rules) → `Constructors` (members, variants, fields, tuple, open) | what a type splits into; meet, `any` and parameter are "open" (`default` at :46); a variant whose payload is empty is dropped (:70) | `shapes.ts:64,163`, `outside-values.ts:108`, `walk/covers.ts:163` |
| `types/written/pattern-types.ts:235` `coverJudged` | (own, covered, rules) → `CoverJudged` none / met{type,whole} / undecided / budget | what a pattern covering a type matches of a part: `meetOf` + `isEmpty` + `isBelow` | `covers.ts:68` `judgedCoverOf`, `membersOfType` :201, `undecidedMeets` :221, `literalMembers` :426 |
| `walk/covers.ts:60` `judgedCoverOf` / `:91` `coverOf` | (context, node, own) → `{covers, surely, tests, judged}` | what one pattern head covers, and surely covers | `selections.ts:64`, `kinds/references.ts:117`, `walk/index.ts:340` |
| `walk/selections.ts:57` `selectionOf` | → `Selection` (test, part, decided, shapeOf) / `'refused'` | which values a head selects; ruled out when `coverJudged` says none (`:111`) | `walk/index.ts:291` |
| `walk/index.ts:335` `takeRest`, `:386` `takeAlternatives` | → `Matched{shape, part, surely}` | what a pattern surely matches. It is `Never` once any test is made beyond the head (`:345-346`) | the walk |
| `walk/parts.ts:69` `narrowedTo`, `:77` `partWithin` | meet of part and covered | what a binder narrows to | the walk |
| `exhaustiveness/remaining.ts:35` `remainingOf` | (checker, subject, `TakingCase[]`) → `Type` | what earlier cases leave: `differenceOf(left, testable members of taken)` (:58) | `match.ts:43` (each case's binder), `match.ts:107` (`is` decided true) |
| `types/written/pattern-forms.ts` | the type written right of `-` → `Covered` | what a difference takes out, "by the pattern's own rule" (`namedSelection`, `isTestable`) | resolving a written `-` |

**Shape side (answers are `Shape`, `WitnessShape` or `Analysis`)**

| Function | Input → output | Question it answers | Callers |
|---|---|---|---|
| `exhaustiveness/exhaustiveness.ts:142` `analyze` | (`Signature<T>`, type, `CaseShape[]`, `outside?(longer)`) → `Analysis{missing, unreachable, ruledOut}` | Maranget usefulness: is the match exhaustive, is a case unreachable, is it ruled out by the outside values | `outside-values.ts:39` only |
| `outside-values.ts:34` `analyzedCases` | (checker, subject, cases) → `Analysis` | the above, with the outside values covering first | `match.ts:103,135`, `remaining.ts:72` |
| `outside-values.ts:54` `outsideShape` | (checker, type, `{longer, seen}`) → `Shape \| undefined` | the values a layout holds that the type doesn't, at any depth | `analyzedCases` |
| `outside-values.ts:104` `typeShape` | (rules, minus, part) → `Shape \| undefined` | a difference's `minus` projected onto the part's constructors | `outsideShape:63` |
| `shapes.ts:52` `signatureOf`, `:60` `keyedConstructorsOf` | → `ConstructorOf<Type>[]`, `{items}` or undefined | `constructorsOf` keyed for shapes; arrays become `{items}` | `analyze`, `witnessText`, `outsideShape:82` |
| `shapes.ts:152` `witnessText`, `:138` `otherWitness` | → string | how a missing case is printed (`otherWitness` uses `sampleOf(differenceOf(...))`) | `match.ts:137` |

The walk itself builds shapes in `walk/members.ts:87,102`, `kinds/comparisons.ts:122`, `kinds/arrays.ts` and `kinds/variant-calls.ts`.

## 2. Pairs answering the same question

**(a) What a case takes: `surely` vs `shape`.** These are built by separate rules in the same walk, and they do not agree by construction.
- Where `surely` is wider than the shape: selections whose shape is undefined (a guard for exhaustiveness) but which still carry a type. These are downcasts (`selections.ts:180`, `shapeOf: () => undefined`), `traitsWithin` (:213), `literalThroughAny` (:237) and `undecidedTest` (:135). `match.ts:62-63` keeps `surely` for these.
- Where the shape is wider than `surely`: any test inside the head gives `surely = Never` (`index.ts:345`). A variant of an enum with several value-holding variants also gives `Never` (`covers.ts:168`, "the values of one variant are no type").
- **Concrete divergence 1** (narrowing less precise than exhaustiveness, but sound): `fn f(d: (Bool,Bool) - (true,true)) -> Int: match d: case (false, _): 1; case v: …`. Exhaustiveness knows only `(true,false)` is left. `v` gets the whole difference: `taken` is `Never`, and the `isTakenWhole` probe with `anyShape` is still reachable.
- **Concrete divergence 2** (two duplicates, nothing reported): `fn f(x: any(Shows)) -> Int: match x: case Int: 1; case Int: 2; case _: 3`.
  - The second case's binder sees `any(Shows) - Int`.
  - But its tests are judged against the subject, not what is left (`matching.ts:73`, `knownAs([], remaining, subject)`), so it is not ruled out.
  - The shape side treats both cases as guards, so it is not unreachable either. Neither side reports it.

**(b) Is this case dead? `cantMatch(tests)` (from `coverJudged` none) vs `Analysis.ruledOut` / `unreachable`.** These complement each other. The type side runs first (`match.ts:48`), so a case it rules out never reaches `analyze`. Only the shape side sees tuple-shaped differences (test file: `/Users/arash/Projects/istalang/.claude/worktrees/ta-research/test/unions/difference-patterns.test.ts:97`). I found no case where the two report the same case twice.

**(c) Does the case leave nothing?** For an `is`, `remainingOf(...) === Never` decides it (`match.ts:107`). For a `match`, `analyze().missing` decides it (`match.ts:135`). They agree by delegation in every case I traced: `remainingOf` calls `analyzedCases` through `isTakenWhole` (`remaining.ts:62-74`), and both read `constructorsOf`. They can diverge where `surely` is wider than the shape, as in (a).

**(d) What a difference takes out: `differenceOf`/`isTestable` (`algebra/index.ts:240-264,276`) vs `typeShape`.** `typeShape` is a hand projection, and it covers less than the algebra:
- On an open part it keeps only `literal`-kind members (`outside-values.ts:116-121`). `None` is `primitiveType('None')` (`types/type/primitives.ts:30`), so it is dropped, and so are argument-free nominals and `any` types.
- `variants` and `fields` parts return undefined (:134).

Example: `fn f<T>(d: (T, Int) - (None, 0))` with `case (none, 0)`. Neither side flags the case, although for every `T` it holds no value. (The type side gives `undecided` for the literal, `selections.ts:116`.) Both sides agree here; it is a precision gap, not a contradiction.

**(e) Is this part an array? Possible bug.** `shapes.ts:54` (`signatureOf`) and `witnessText` call `arrayElement` on the raw type. `arrayElement` checks `type.kind !== 'nominal'` without unfolding (`types/type/well-known.ts:30`). Meanwhile `outsideShape` unfolds first (:55), `kindMembers` uses `outerLayoutOf` (`pattern-types.ts:449`), and `reportCoverage` passes the subject without unfolding it (`match.ts:76,135`). `type Rose = Array<Rose>` is legal (`/Users/arash/Projects/istalang/.claude/worktrees/ta-research/test/computed/recursive-match-identity.test.ts:82`). So `x: Rose` matched with `case []` and `case [_, ..._]` may fall through to `constructorsOf(Array)` instead of the length constructors, and report a false missing case. I have not confirmed this; it needs a red test.

**(f) Budget collapse.** `remaining.ts:50,55` uses `holdsNow`. `outside-values.ts:105,113` and `constructors-of.ts:70` use `isYes`. Under the diagnostic retry (`budgetHolds`), the binder and the coverage side differ on a member past its budget. The banner at `remaining.ts:10-13` admits this. Phase A covers it.

## 3. How proposal 21 taught new operations to each side

This is from `git log main..HEAD` over these files:

| | Type side (`constructors-of`, `pattern-types`, `covers`, `selections`, `members`, `remaining`) | Shape side (`exhaustiveness`, `shapes`, `outside-values`) |
|---|---|---|
| Commits touching the files | 28 | 10 (4 are renames or moves: e783473e, f31b6824, f4613804, 2cd5e71a) |
| Difference | b9df9a50 (`constructorsOf` reads the left side), ff3ab55e, f7cca2f0 (+53 `namedSelection`), 38db46b2, plus `differenceOf` in `remaining` (f50fe198) | 156566cf (shapes +89), 9f92ae2b (outside-values +141, `analyze` gains `outside`/`ruledOut` +18), cd28aef9 (+25 recursion/`seen`), b5811651 (memo removed) |
| Meet / membership | f50fe198, cebbd081, 900b3055, eba34f18, b7555b66, 9dccc3e0 | none for meets themselves: `constructorsOf` sends a meet to `open`. f50fe198 and cebbd081 changed literal keys and the `OtherShape` witness |
| Budget | 0553bcc8, dcf28b2a (`remaining.ts`) | none (still `isYes`) |

So difference cost the shape side four commits and about 270 added lines (the outside-value projection, its own recursion guard, and a new `Analysis` field). Meet cost the shape side nothing, because it reads `constructorsOf`.

## 4. What belongs only to pattern space

These must stay in `constructs/patterns`:
- the `Shape`, `LaidOutShape` and `WitnessShape` types and the Maranget `Matrix` (`exhaustiveness.ts:258-443`);
- or-rows;
- array length partitioning (`longArrays` :174, `withLengths` :207, `#constructors` :395);
- witness limit and printing (`shapes.ts:152-254`, `fieldsOfConstructor` :244, the only second declaration read, used for field names);
- literal keys (`memberKey` :90);
- guards (`CaseShape.guarded`) and the downcast/`any` "guard for exhaustiveness" rule;
- the `ruledOut` vs `unreachable` split.

`remainingOf` mixes both worlds: a type result computed from a shape probe.

## 5. What a cached answer would depend on

- **Depends on the type and the program only:**
  - `constructorsOf` reads the type plus `rules.memberUnionOf`/`partsOf` (declarations), and `isEmpty`, which is already memoized.
  - `coverJudged(own, covered)` reads a type pair plus rules; its `isEmpty`/`isBelow` are memoized by the emptiness table (`questions.ts:43-63`, `checker.entries.table` registered at `wiring/program/program-type-rules.ts:155`).
  - A "constructors of a part that `minus` holds wholly" question is the same kind.

  These could become entries in the checker's table, scoped to one checker and keyed by spelled key, as associated types are (`program-type-rules.ts:117`).
- **Depends on the match:**
  - `outsideShape` needs `longer` (from the written cases, `exhaustiveness.ts:148`), and array expansion (`outside-values.ts:66-79`) is the only place `longer` enters.
  - `analyze`, `remainingOf`, witnesses (listed keys) and guards.
- **Precedent:** b5811651 removed a `WeakMap<Type, Map<longer, Outside>>` memo because it kept shapes apart from the dependency-tracked entries.
- **Performance:** `remainingOf` runs once per case, and calls `analyzedCases` once per union member (`remaining.ts:51,72`). `outsideShape` is rebuilt every time, so about cases × members times per match, plus once in `reportCoverage`. A memo by `longer`, local to one `checkMatch`, is safe (same checker, revision and subject). This is the likely cause of a slow deep recursion, not a missing global cache.

## 6. What a layered contract could look like

Deriving exhaustiveness fully from the algebra (exhaustive iff `subject - ∪taken` is empty) is not possible as things stand. The algebra cannot express "values of one variant", "a tuple whose element is tested", or array lengths: `isTestable` excludes instances, and variants are not types. Making it possible would be a language change and would grow the code, against the criterion "production code does not grow".

What the evidence supports:
1. **Algebra** (`types/algebra/`, Type and Answer only):
   - keep `constructorsOf(type, rules): Constructors`;
   - add `constructorsTaken(part, minus, rules): 'all' | readonly Type[] | undefined`. This moves the rules from `typeShape` (`isBelow` per member, tuples element by element, literals of an open type) next to `differenceOf`/`isTestable`, and fixes `None` and nominals on an open part.

   Both could be memoized in the checker's dependency-tracked table.
2. **Patterns** (`constructs/patterns/exhaustiveness/`):
   - `outsideShape` becomes a pure map from the algebra's answer to `Shape` (keys, `memberShape`, array layout by `longer`), with a memo by `longer` local to the match;
   - `Signature` reads `outerLayoutOf` before `arrayElement`.
3. **Make the take pair agree:** state that `surely` must lie below the shape's value set or vice versa, and name the allowed gaps:
   - selections that are a guard to exhaustiveness but have a type (downcast, `any` literal, undecided);
   - takes no type can express (a variant, a tested tuple), bridged only by `isTakenWhole`.
   - Optionally judge later cases against what is left, to close divergence 2.
4. One budget collapse (phase A) across `remaining.ts`, `outside-values.ts` and `constructors-of.ts`.

That is a small phase or an add-on to A, not a "second walk" removal. Nothing in the code matches the plan's "own declaration walk" in `outside-values.ts`: not found.