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
