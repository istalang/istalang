---
description: QA of proposal 21's phase 2 (the algebra), cold, against Rule 1's table and Rules 2, 4, 6, 8, 9 and 10 — verdict, reproductions, and the tests added
owner: qa
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [qa, proposal-21, type-algebra]
---

# Phase 2 (algebra): QA

Verified at **a973279c**: phase 2 rebased onto type-algebra, with phase 3a and the round-1
review fixes in. Earlier passes ran at f70527ec and 2db1fec2. Every violation below reproduces at
all three commits. Tests are on branch **`qa/type-algebra-p2`** (54eb081b, one commit on
a973279c).

```
VERDICT: fail
```

## Violations

1. **Rule 6 ("a value of `A & B` … has the guarantees of either side: sendability, disposability"),
   and phases.md's kind-table row ("a meet folds as its stronger side").** `foldedPart` folds a
   meet as its first part that isn't opaque, else its first part in text order. So a meet of two
   type parameters takes only the guarantees of whichever name sorts first. A concrete part also
   wins over an opaque one that guarantees more: `U & any(Show)`, with `U is Sendable`, folds as
   the `any` and is not sendable.
   - repro: `git checkout qa/type-algebra-p2 && npx vitest run src/compiler/checker/types/type/folded-part.test.ts`
   - observed: for `fn sides<A, Z is Sendable, B, Y is Disposable>`,
     `isSendable(meetOf(A, Z))` is `false` and `isDisposable(meetOf(B, Y))` is `false`.
   - expected: `true` for both, since `Z` and `Y` alone are sendable and disposable.

2. **Rule 4 ("Unions with the same members are one type whatever their order"), and note 3
   ("Identity is one key comparison, exact up to the normal form").** `withoutWithin` keeps the
   *first* of two equivalent members or parts. So a union or a meet of two equivalent types with
   different keys takes its key from the order it was given.
   - repro: `npx vitest run src/compiler/checker/types/algebra/laws.test.ts -t "one key"`
   - observed: 16 pairs, among them:
     - `unionOf([Box<(Int, String) | (Int, Bool)>, Box<(Int, String | Bool)>])` is the first,
       and the reversed call gives the second;
     - `meetOf` behaves the same way;
     - so do the empty structs: `Void | Box<Never>` is `Void`, and `Box<Never> | Void` is
       `Box<Never>`.
   - expected: one key in either order.

3. **Rule 2 (a budget measured on the size and depth of the types read, past which a question
   answers "not yet"), and plan criterion 2 ("A question past its budget answers
   `budgetAnswer`").** Note 9 lists "2ⁿ boolean tuples" as a budget case. With four `Bool`s, the
   question never returns.
   - repro (repository root):
     ```sh
     node --input-type=module -e "
     const { boolType, literalType, tupleType } = await import('./src/compiler/checker/types/type/primitives.ts');
     const { noProgramRules } = await import('./src/compiler/checker/types/type/type-rules.test-kit.ts');
     const { unionOf } = await import('./src/compiler/checker/types/algebra/index.ts');
     const { isBelow } = await import('./src/compiler/checker/types/algebra/questions.ts');
     const each = Array.from({ length: 16 }, (_, b) => tupleType([0, 1, 2, 3].map((i) => literalType(((b >> i) & 1) === 1))));
     console.log(isBelow(tupleType([boolType, boolType, boolType, boolType]), unionOf(each, noProgramRules), noProgramRules));"
     ```
     The test is `spec-rules.test.ts` › "Rule 2". It asks in a child process, capped at 20 s.
   - observed: no answer after 10 minutes at f70527ec, and none after the 3-minute cap at
     2db1fec2. At a973279c the test's child process runs into its 20 s cap. With three `Bool`s the answer is `yes` in 5 ms. `differenceOf` on the same types
     hangs too, since it asks `isBelow` first.
   - expected: `yesAnswer`, or `budgetAnswer`, at once.
   - likely cause: `productSplit` (`components.ts`) never reads the budget, and
     `someAnswer`/`everyAnswer` keep going after a `notYet`. Once the budget runs out, every
     nested question answers `budgetAnswer` right away, but the split still walks its whole
     exponential tree of branches.

## Ambiguities (reported, not resolved)

- **Rule 1, the function row: "Positions that don't order make the meet empty: … async against
  not."** §6.4 makes `ista async fn() -> Int` the same type as `ista fn() -> Future<Int, "ista">`,
  so asyncness is no position. By the row's own rule ("results met"), the meet with
  `ista fn() -> Int` is `ista fn() -> Never`. That meet is not empty: a function that never
  returns is a value of both types. Design 3.3's example `fn() -> Future<Int> & async fn() -> Int`
  writes one type twice. The code follows §6.4 and gives `ista fn() -> Never`, not empty. The
  spec should drop "async against not", or say what makes that meet empty.
- **Rule 8, "An optional field of type `Never` is a field left out."** Today's language has no
  optional fields, only fields with defaults (§5.2). `partsOf` reads every field as required, so
  the rule can't be checked until the spec says which fields it means.

## Deferrals honoured

- A difference's JSON form and membership-checking decoder: phase 5 (phases.md, as of
  19e7c250). The phase-2 entry refuses one.
- `Future<Never>` inside every `Future<T>`, and the ordered entry for `Fn`'s marks as nominal
  arguments: 4a.
- One-element tuples in the oracle: phase 6.

## Tests added (`qa/type-algebra-p2`)

- `src/compiler/checker/types/algebra/spec-rules.test.ts`, the cases algebra.test.ts leaves out:
  - **Rule 1:**
    - a contravariant argument (`Sink`), and `Array` by its items;
    - `any` through a trait's variance (`IntSource` inside `any(Conv<Int?>)`);
    - the three conversions kept out of inclusion (shape, async, `(T,)`);
    - function meets across arities and a pack against fixed parameters;
    - the mark and sendability meet;
    - a member parameter: below `String`, never empty;
    - `T & any(C)` for a `T is C`.
  - **Rule 2:** the budget, in a child process.
  - **Rule 4:** `Array<Int> | Array<Int?>`; a struct apart from its shape; factored forms with
    two keys and one set.
  - **Rule 6:** an `any` meet by inclusion.
  - **Rule 8:** `Opt<Never>`, `Tag<Never>`, `Array<Never>`, `Map<String, Never>` and
    `Slot<Never>` all hold values.
  - **Rule 9 (phases.md's `matchParts` entry):** `Tag<String - "">` is `"str"`, and
    `Box<Int - 0>` doesn't meet `case Box<Int>`.
  - **Rule 10:** an `Int` literal stays out of `Float`.
  - **Design 8's strip after substitution:** checked at both entrances, `instantiationBy`'s
    `concrete` and lowering's `concreteIn`.
- `src/compiler/checker/types/type/folded-part.test.ts`: a meet sendable or disposable where
  either side is, and a difference holding its left side's guarantees (violation 1).
- `laws.test.ts`: an exhaustive law, "a normal form has one key whatever the order of its parts",
  over unions and meets (violation 2).
- `universe.test-kit.ts`: the universe gains forms it lacked:
  - a contravariant nominal type;
  - a trait conformer and the `any(Conv<Int?>)` above it;
  - a struct and its shape, and two spellings of one set;
  - a member parameter (`K in Mark`);
  - two arities, async, `ista` and `inert` functions;
  - `Opt<Never>`, `Tag<Never>`, `Slot<Never>`, `Map<String, Never>` and `Array<Int?>`.

  Every existing law, the twin and the cold, warm and shuffled check now range over these forms,
  and pass.
- `naive.test-kit.ts`: the twin's pool of values is the literals each question names, plus one
  value none names. Its hard-coded pool had no `"simple"`, `"live"` or `"ista"`, so it read
  `K in Mark` as empty. That was a bug in the twin; the algebra was right.
- `substitution-order.test.ts`: `K` is kept out of the instantiations.

Four tests fail now, one per violation and two for violation 1: `folded-part.test.ts` (2),
`laws.test.ts` › "one key" (1) and `spec-rules.test.ts` › "Rule 2" (1). The Rule 2 test takes its
full 20 s until the budget is fixed.

## Checked, passing

- The oracle sweep (`slow` project) agrees with the run time's matcher.
- The set laws, the naive twin, substitution preserving below, and the cold, warm and shuffled
  caches pass over the extended universe.
- A deep question (150 nested tuples) answers `budgetAnswer`, the same cold and warm.
- No verdict reads the algebra. Outside `types/algebra/`, only inert paths call it:
  - `withoutDifferences`, which returns its input when it holds no difference;
  - meets and differences rebuilt in substitution, which nothing produces yet;
  - the `traitImplies` seam.

  The full suite at a973279c, with the QA branch: 18,318 passed. The only 4 failures are the
  QA tests above. Typecheck and Biome are clean.

## Uncovered

- Instance keys keeping their differences (design 8), and a difference reaching lowering through
  a written type: nothing can write a difference before 3b.
- Questions holding inference variables (`pendingAnswer`): nothing builds an open system the
  algebra is asked about before phase 7.
- A computed type's bound beyond `keyof(S)` below `String`: `boundOf` knows no other yet, and the
  universe holds no computed type.

## Round 2

Verified at **d145b853**, cold: the fixes are in 27e4febb, and the budget stop moved inside one
question in 08d12660; the diff since my verdict is a973279c..d145b853. Tests are on branch
**`qa/type-algebra-p2-r2`** (5146fef0, one commit on d145b853).

```
VERDICT: fail
```

### Round 1's violations: fixed

1. A meet now takes the least sendability of its parts and is disposable where either part is.
   Both round-1 tests pass.
2. Of two equivalent types, the first in `byKey` order is kept. The exhaustive "one key whatever
   the order" law passes.
3. The four-`Bool` question answers `yes` in 8 ms. From five `Bool`s up to twelve (4,096 members)
   it answers `budgetAnswer` within 70 ms. The proposal's 25-tuple case is decided (`no`,
   10 ms).

### New violations

4. **Rule 6 and phases.md's `heldPartsOf` row (a meet folds as its stronger side).** This is a
   regression from 27e4febb. `heldPartsOf` gives a meet no parts (`holdsNone`), so the walk over
   what a value holds stops at a meet. Must-use (`rules/disposal/must-use.ts`), lifetimes'
   `type-reach.ts` and the data kind (`value-kinds.ts`) all read that walk. A value of
   `T & (Lease, Int)` holds a `Lease`, but the walk finds none, so must-use would let the value be
   dropped undisposed. At a973279c the meet was walked through `(Lease, Int)`, and the `Lease` was
   found.
   - repro: `git checkout qa/type-algebra-p2-r2 && npx vitest run src/compiler/checker/types/traits/meet-guarantees.test.ts -t "either side holds"`
   - observed: `heldType(meetOf(T, (Lease, Int)), isDisposable)` is `undefined`.
   - expected: `Lease`, as for `(Lease, Int)`.

5. **Rule 2: the budget is "measured on the size and depth of the types it reads, never on steps
   taken, so … every checking order gives the same verdict".** The budget counts the reads made
   during the search. So whichever clause is explored first decides between a verdict and
   `budgetAnswer`. `areDisjoint(x, y)` and `areDisjoint(y, x)` are one question, with one key in
   the entries table (the types as a set), yet they answer differently. In a checker, the first
   order asked fills the table for both, so the verdict depends on which code asks first.
   - repro: `npx vitest run src/compiler/checker/types/algebra/spec-rules.test.ts -t "one verdict"`
   - observed: with `x = Int | (Bool, …, Bool)` (six `Bool`s) and
     `y = ((Bool, …, Bool) - its 64 one-value tuples) | Int`, `areDisjoint(x, y)` is `no` and
     `areDisjoint(y, x)` is `budgetAnswer`. The same split held at 2a923cc5.
   - expected: one answer for both orders: `no` for both, or `budgetAnswer` for both.
   - likely cause: the limit is a count taken along the search. Rule 2 asks for one fixed from the
     size and depth of the types before the search starts.

### Ambiguity (new)

- **Rule 1: a covariant struct.** The table puts tuples and structs together ("values built from
  values of its parts"), but it also orders a nominal type's arguments "by variance".
  `(Bool,)` is below `(true,) | (false,)`. `Box<Bool>`, for `struct Box<T> { v: T }`, is not below
  `Box<true> | Box<false>`: the algebra treats a nominal value as having one type of its own
  (design 3.4), and doesn't split it by its parts. Which reading applies to a struct?

### Tests added (`qa/type-algebra-p2-r2`)

- `traits/meet-guarantees.test.ts`: "a meet holds what either side holds" (violation 4).
- `algebra/spec-rules.test.ts`: Rule 2, "one verdict whatever order the types of one question
  come in" (violation 5).

Two tests fail now, one per violation.

The full suite at d145b853, with the round-2 branch: 18,321 passed. The 2 tests above fail, and
so did one slow editor sweep (completion grammar, "at the declared values of the corpus"), which
passes run alone: a timeout under load, not this phase. Typecheck and Biome are clean.

## Round 3

Verified at **298da10c**, cold: the fixes are in 18c6944d and df14f0aa, and the diff since my
round-2 verdict is 5146fef0..298da10c. Tests are on branch **`qa/type-algebra-p2-r3`** (dd8045d3,
one commit on 298da10c).

```
VERDICT: fail
```

### Round 2's violations

- **4: fixed.** A meet's held parts are both sides' parts, so the walk finds the `Lease` in
  `T & (Lease, Int)`, and the round-2 test passes. A meet that pairs a sendable-only side with a
  part holding a handle (`Z & (Lease, Int)`, with `Z is Sendable`) is empty, and reduces to
  `Never`, so the union of held parts weakens no guarantee there.
- **5: fixed for spelling and written order.** A question now walks its types, a union's members
  and a meet's parts in identity-key order. `areDisjoint(x, y)` and `areDisjoint(y, x)` agree.
  A 31-member union written in either order answered `budgetAnswer` one way and `no` the other at
  654283c1; at 298da10c it gives one verdict. My test for that is added, and passes.

### Violation

5c. **Rule 2 ("every checking order gives the same verdict") and note 3 ("The order of atoms is
   the same in every run: by qualified name … Never a creation counter").** `canonical` sorts by
   identity key. An identity key numbers each declaration from a process-wide counter, when it is
   first keyed (`type-keys.ts` `identityOf`). So the order a question walks nominal types depends on
   which declaration was keyed first, and near the budget line that decides the verdict. Which
   declaration is keyed first follows the checking order: which body, module, or file in the
   editor comes first.
   - repro: `git checkout qa/type-algebra-p2-r3 && npx vitest run src/compiler/checker/types/algebra/spec-rules.test.ts -t "keyed first"`
   - observed: one program, `struct A { n: Int }` and `struct B { n: Int }`, checked twice.
     The question is `(A | B, Bool, Bool, Bool, Bool)` below the union of its one-value tuples but
     one. It answers `budgetAnswer` when `A` is keyed first, and `no` when `B` is. Other choices of
     the missing tuple split too, at widths 5 and 6.
   - expected: one verdict whatever was keyed first.
   - likely fix: walk in an order that doesn't depend on the run: qualified names for
     declarations, structure for shapes, sites for parameters and variables (note 3). Or make the
     budget itself independent of the order the search takes.

### Tests added (`qa/type-algebra-p2-r3`)

`algebra/spec-rules.test.ts`, Rule 2:
- "gives one verdict whatever order a union was written in": violation 5b, now passing.
- "gives one verdict whatever declaration was keyed first": violation 5c, failing.

The full suite at 298da10c, with the round-3 branch: 18,324 passed. The one test above fails, and
so did `cut-names.test.ts` › "is reported by the parser alone", which passes run alone, twice: a
timeout under load, as in round 1. Typecheck and Biome are clean.

## Round 4

Verified at **6b53014e**, cold: the fix is in f87e96ba, and the diff since my round-3 verdict is
dd8045d3..6b53014e. The test is on branch **`qa/type-algebra-p2-r4`** (c38ad19b, one commit on
6b53014e).

```
VERDICT: fail
```

### Round 3's violation (5c): fixed only near the old line

The budget is now a measure taken before the search: at most 20,000 distinct types, nested at
most 100 deep (`measures.ts`). The round-3 test, at 5 wide, passes. But the search keeps a step
cap, 2,000,000 reads, at 100 levels deep. The banner says only a pathological walk reaches that
cap, yet small questions do. `Bool^8` below its 256 one-value tuples is about 260 distinct types,
and it answers `budgetAnswer` from the cap, in about 0.7 s. So for every question between the
measure and the cap, the verdict is still a count of steps along a walk. That walk's order
follows identity keys, so it still depends on which declaration was keyed first.

### Violation

5d. **Rule 2 ("measured on the size and depth of the types it reads, never on steps taken … every
   checking order gives the same verdict") and note 3.** This is round 3's question at 7 wide:
   about 140 distinct types, far inside the measure.
   - repro: `git checkout qa/type-algebra-p2-r4 && npx vitest run src/compiler/checker/types/algebra/spec-rules.test.ts -t "keyed first, 7 wide"`
   - observed: missing tuple 0 gives `budgetAnswer` when `A` is keyed first and `no` when `B` is.
     Missing tuples 1, 32, 37 and 64 split too, at 7 wide, and missing tuples 127 and 255 at 8
     wide. Only a union's written order no longer matters: forward, reversed and shuffled agree,
     within one keying.
   - expected: one verdict whatever was keyed first. Either a question within the measure is
     always decided, so the step cap can't be reached below the measure, or the walk order is
     independent of the run (note 3: qualified names, structure and sites, never a creation
     counter).

### Tests added (`qa/type-algebra-p2-r4`)

`algebra/spec-rules.test.ts`, Rule 2: the keyed-first test now runs at 5 and 7 wide. The 7-wide
case fails; it is the one failing test, and takes about 2.4 s.

The full suite at 6b53014e, with the round-4 branch: 18,325 passed. The one test above fails;
under the full run's load it took 5 s. The completion-grammar sweep ("at the declared values of
the corpus") failed too, and passes run alone, as in round 2. Typecheck and Biome are clean.

## Round 5

Verified at **1d8e3084**, cold: the fix is in aba45671, and the diff since my round-4 verdict is
c38ad19b..1d8e3084. The test is on branch **`qa/type-algebra-p2-r5`** (66cad4d5, one commit on
1d8e3084).

```
VERDICT: fail
```

### Round 4's violation (5d): fixed

- **The walk order is the same in every run.** Declarations are spelled by module and name,
  recursive types by their canonical graph, and the identity key only breaks ties. The
  keyed-first test passes at 5 and 7 wide.
- **Disjoint product branches** decide what used to reach the step cap:
  - `Bool^n`, against its one-value tuples, all of them or all but one, in any order, is decided
    up to `n = 10` in about 0.6 s;
  - `(Int | String)^10` likewise, in about 0.5 s.
- **Left, not demonstrable:** the identity counter still breaks ties between two traits of one
  name from different modules, between two type parameters of one name (note 3 asks for the
  declaring site), and between variables. Ties print alike, and decide a verdict only at the step
  cap. Variables reach the algebra in phase 7.

### Violation

5e. **Rule 2: the budget is "measured on the size and depth of the types it reads, never on steps
   taken".** The step cap is still reached by small questions inside the measure, which then
   answer `budgetAnswer` for steps, not size.
   - repro: `git checkout qa/type-algebra-p2-r5 && npx vitest run src/compiler/checker/types/algebra/spec-rules.test.ts -t "well inside the measure"`
   - observed: `isBelow(Int, (Int - 0) | (Int - 1) | … | (Int - 19))` answers `budgetAnswer`
     after about 0.7 s. That is about 40 distinct types, two levels deep. At 10 differences it
     answers `yes` in 5 ms. `(Int, Int)` below 20 differences of the form `(Int, Int) - (i, i)`
     behaves the same.
   - expected: `yes`. Every `Int` is in all of these differences but one, and the question is far
     inside the measure.
   - likely cause: `#clauseEmpty` splits every negative that isn't an atom before it looks at the
     atoms. A difference's first branch adds its left side, `Int`, as a negative atom, which already
     covers the clause. But the remaining 19 differences are split first, so the cost doubles with
     each one.

### Tests added (`qa/type-algebra-p2-r5`)

`algebra/spec-rules.test.ts`, Rule 2: "decides a question well inside the measure: Int below
twenty differences of it". It is the one test failing now.

The full suite at 1d8e3084, with the round-5 branch, the oracle sweep among it: 18,327 passed.
The one test above fails. Typecheck and Biome are clean.

## Round 6

Verified at **e6d136cc**, cold: the fix is in 65623466, and the diff since my round-5 verdict is
66cad4d5..e6d136cc. No tests added: the merged ones cover every violation, and all pass.

```
VERDICT: pass
```

### Round 5's violation (5e): fixed

Before a split that branches (a meet or a difference among the negatives), the clause is checked
against its atom negatives alone, and every branch is skipped where they already empty it. That is
sound: more negatives only remove more values. `Int` below 20 differences `Int - i` answers `yes`
in 4 ms. The variants decide in milliseconds too, at 10, 20 and 40 differences:
- `(Int | String) - i`, below either `Int` or `Int | String`;
- `(Int, Int) - (i, i)` and `(Int, Int?) - (i, i)`, below `(Int, Int)` (80 ms at 40);
- `Int - (2i | 2i+1)`.

### Open: an ambiguity, and what is left

- **Rule 2's "never on steps taken", for questions that are hard to search.** The budget is the
  measure (`measures.ts`, at most 20,000 distinct types and 100 deep), and the search keeps a step
  cap. A random 3-SAT instance written as `Bool` tuples with wildcards is about 90 distinct types.
  It reaches the cap and answers `budgetAnswer` after about 1 s; 85 clauses over 20 variables do
  so, and 102 over 24. No size measure that admits such a question can bound its search. The verdict is now the
  same in every order and every run, since the walk order doesn't depend on the run. So Rule 2's
  purpose holds ("a cached answer never changes it and every checking order gives the same
  verdict"), but its wording can't be met as written. The spec should say whether a stop by steps,
  in an order that is the same in every run, is acceptable, or whether the measure must bound the
  search.
- **The ambiguities of rounds 1 and 2 stand:** "async against not" in a function meet (§6.4);
  Rule 8's "optional field"; and a covariant struct not split by its parts (`Box<Bool>` is not
  below `Box<true> | Box<false>`).
- **Ties still broken by the identity counter, not demonstrable** (round 5): same-named traits
  from different modules, same-named type parameters, and variables, which reach the algebra in
  phase 7.

The full suite at e6d136cc, the oracle sweep among it: 18,328 passed, none failing. Typecheck
and Biome are clean.
