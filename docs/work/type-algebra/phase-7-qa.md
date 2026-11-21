---
description: QA of proposal 21's phase 7 (inference) against plan.md's criterion 7 and phases.md's phase 7 scope — verdict, reproductions, tests added — read before fixing phase 7
owner: qa
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [qa, proposal-21, type-algebra, phase-7]
---

# Phase 7 QA (c3ee2407..fa31b1f7)

```
VERDICT: fail
```

In every reproduction, `ista` is `node <worktree>/dist/cli/main.js` after `npm run build` at
`fa31b1f7`. Each `.ista` snippet is a file of its own. The tests ran on a clean export of
`fa31b1f7`, because the worktree had uncommitted implementer edits while QA ran.

## What holds

- **Rule 3's rows, as written:**
  - `let xs = []` then `xs.push(1)` settles to `Array<Int>`, widened.
  - `const xs = []` read only by `xs.length()` settles to `Array<Never>`.
  - `fn fresh(): []`, `fn append(x: Int, xs = [])` and `fn make():` returning `xs` each give 5300
    at the literal.
  - The pushes then `takes(xs)` settle to `Array<Int | String>`.
  - `xs.includes("a")` then `xs.push(1)` gives 5310 at the push, naming the `includes`.
  - `hold.it work()` in ista code makes `holder()` ista.
- **Other Rule 3 cases that hold:**
  - an exact `&Array<Int>` position settles the local;
  - `const n: Int? = xs[0]` alone gives `Array<Int?>`;
  - an inner `const ys = xs` doesn't settle `xs` early;
  - a lambda's uses count where it is written;
  - `push(&xs, 1)` bounds as `xs.push(1)` does;
  - a lambda's inferred result is an escape (5300).
- **Run:** `generics/local-uses.ista` runs, and a shared struct pushed into an open local is
  disposed at its block's end.
- **Hovers** show the settled type at the declaration, a use and the literal (test added).
- **B124:** both halves hold. The `Never` fallback is in the corpus, and the spurious 5130 now has
  a test, added here. The undo-log property test holds (`notes.test.ts`).
- **The four deferred `true`s** answer `pendingAnswer`, and `#deeper` keeps the pair pending.
  `relatedThroughProposed` had no test; one is added here.

## Violations

1. **Rule 2, a choice made now** ("first settles the pending uses"; design 6.1 names overload
   choice and a member read). After a use has bounded the local, an operator, a method or a field
   on its part sees a rigid `T`.

   ```ista
   fn f() -> Int:
     let xs = []
     xs.push(1)
     xs[0] + 1
   ```

   - repro: `ista check c2.ista`
   - observed: `error 5016: '+' isn't defined for T and Int.`
   - expected: no error; `xs` settles to `Array<Int>` before `+` is chosen.

   The same happens in each of these cases:
   - `for x in xs: total += x` gives 5016;
   - `xs[0].abs()` after `xs.push(-1)` gives 5214, `T has no field or method 'abs'`;
   - `xs[0].v` after `xs.push(Box { v: 1 })` gives 5013;
   - `lines.join(", ")` after `lines.push("a")` gives 5214, `Array<T> has no field or method
     'join'`.

   On main each was 5300 at the literal. Now the message leaks the unsettled parameter.

2. **Rule 2, a test that only warns stays silent.** This is Rule 2's own example.

   ```ista
   fn f() -> Int:
     const xs = []
     if xs[0] is Int:
       return 1
     0
   ```

   - repro: `ista check d1.ista`
   - observed: `error 5001: Expected T, found Int.`
   - expected: no diagnostic.

   With `xs.push(1)` first, `is String` also gives 5001.

3. **Rule 2, `budget` at a choice.** Phases.md says "then reports `pending` or `budget`", and
   Rule 2 asks for a message saying the question is too large. Nothing reports it:
   - `grep -rn budgetAnswer src | grep -v types/algebra | grep -v answers.ts` finds no caller;
   - no diagnostic says "too large";
   - `ConstraintSystem`'s rules (`system/index.ts:138,144`, and `#equal` at `:392`) fold every `NotYet` into `true`
     (`!isNo(…)`), so no choice made now ever sees one.

   With nothing bounding the local, a choice gives `error 5002: No 'over' takes (Array<T>).` for
   `over(xs)`, where `over` is overloaded on `Array<Int>` and `Array<String>`. That is neither
   "write the type" nor a settled type (see ambiguity A1).

4. **Rule 3, one call either way** (§6.2, Rule 3: "`xs.push(1)` and `push(&xs, 1)` are one
   position"). A query written as a function bounds, but a later conflict isn't reported as one.

   ```ista
   fn f():
     let xs = []
     const found = includes(xs, "a")
     xs.push(1)
   ```

   - repro: `ista check a2.ista`
   - observed: `error 5001: Expected T, found Int.` at the `1`, and a spurious `warning 5009: 'xs'
     is never reassigned`.
   - expected: `error 5310` at `xs.push(1)`, naming the `includes`, as `xs.includes("a")` gives.

5. **Rule 3, "a value flowing in adds a lower bound"** fails for an element written.

   ```ista
   fn f() -> Int:
     let xs = []
     xs[0] = 1
     xs.length()
   ```

   - repro: `ista check m3.ista`
   - observed: `error 5001: Expected T, found Int.`
   - expected: no error, `Array<Int>`.

   `let m = [:]` then `m["a"] = 1` gives 5303. The implementer filed the map half as B149 instead of
   fixing it.

6. **Rule 3, "Which locals: … a call no argument decides".** Only a mark is left open, because
   `unboundIn` (`system-reading.ts:393–398`) requires `qualifierOf`. A type argument isn't.

   ```ista
   fn make<T>() -> Array<T>: []
   fn f() -> Int:
     let xs = make()
     xs.push(1)
     xs.length()
   ```

   - repro: `ista check e3.ista`
   - observed: `error 5100: Can't infer 'T' for 'make'`
   - expected: no error, `Array<Int>`.

   This phase's §7.1 edit says "an empty `[]` or `[:]`, or a mark nothing fixes", which is narrower
   than Rule 3 (see ambiguity A2).

7. **Rule 3, one open local assigned to another.**

   ```ista
   fn f() -> Int:
     let xs = []
     xs.push(1)
     let zs = []
     zs = xs
     zs.length()
   ```

   - repro: `ista check as1.ista`
   - observed: `error 5001: Expected Array<T>, found Array<T'>.`
   - expected: the two are related, with no error.

8. **Criterion 7, the record sweep:** "no fact table holding a `variable` once its block has
   settled". Design 6.2 lists calls' type arguments and iterations among the records that must be
   rewritten. After settling, these tables still hold variables:
   - `resolved(Call|DeferredCall).typeArguments`;
   - `madeCalls[].call.typeArguments`;
   - `madeTypes[].type`, which `surface/reach.ts:133` reads without the body's substitution;
   - `iterationOf(Spread).item`, a call's variable in `arguments/rest.ista`,
     `arguments/requirements.ista` and `variants/calls.ista`. This one is the same on main.

   Corpus programs with no empty literal are affected too, since a `const x = call()` whose mark
   nothing fixes is now an open local: `callbacks/future-disposed.ista`, `concurrency/timer-order.ista`
   and `holders/select-losers.ista`.

   The phase's own sweep reads only `typeOf`, `declaredTypeOf` and `resolved`, and closes
   `resolved` through `body.substitution`, so it couldn't see these.

   - repro: `npx vitest run src/compiler/checker/wiring/body/open-locals.test.ts -t "fact table"`
   - observed: 9 programs fail, with the paths above.
   - expected: `[]` for each.

   See ambiguity A4.

9. **Criterion 7, "the error type means only an error"** (phases.md: meanings 9 and 11 get their
   own forms, moved to this phase in `dab5e47e`). Nothing here changes them:
   - meaning 9: `openWhileUnsolved` (`wiring/program/program-type-rules.ts:199`) still reads a
     rule's `errorType` as "inputs still open" and swaps in the unreduced type. Phases.md asks for
     the rule to return the unreduced type itself.
   - meaning 11: `memberUnionOf` (`types/traits/struct-keys.ts:154`) still returns `errorType` for
     "names one type, bounds nothing".
   - phases.md's "`fallbackOf` … answers `NotYet` instead": `notes.ts:99` still returns
     `errorType` (see ambiguity A3).
   - repro: `sed -n 199,205p src/compiler/checker/wiring/program/program-type-rules.ts;
     sed -n 153,156p src/compiler/checker/types/traits/struct-keys.ts`
   - observed: `reduced.kind === 'error' && … ? open : reduced`, and `return errorType`.
   - expected: neither reads the error type as anything but an error.

10. **B142** (phases.md: "a type parameter with its declaration, a trait with its module … so no
    tie falls back to the run-dependent identity key").
    - `algebra/keys.ts` `placed` spells both by name plus `segment.kind:offset`.
    - A segment is one top-level item's header (`syntax/tree/positions.ts:5`), so `fn f<T>` and
      `fn g<T>` tie, and so does `trait Show` at the same offset in two modules. They still fall
      back to the identity key.
    - No test covers the new spellings.
    - The implementer narrowed B142 in the tracker instead of closing it.

## E2E tests added

All of these are behavior tests (vitest, under 10 s). None is a CLI test.

- `src/compiler/checker/wiring/body/open-locals.test.ts`:
  - "a choice made now on an open local (Rule 2)", 7 cases: the operator, iteration, method,
    field and receiver cases (1), and the silent test (2).
  - "an open local's uses, as written", 5 cases: the function-written query (4), a generic call no
    argument decides (6), one local assigned to another (7), and an array element and a map entry
    written (5).
  - "a settled body": the three-table sweep is replaced by one that scans every fact table of
    every body, for `runPrograms` plus one program reaching a lambda, a loop, targets, a struct
    literal and a `match`. That program is also checked to have no errors (8).
- `src/compiler/checker/types/inference/not-yet.test.ts`: `relatedThroughProposed` answers
  `pendingAnswer` where several instantiations of a trait relate.
- `src/compiler/checker/types/inference/notes.test.ts`: B124's second half. A union member tried
  and refused leaves no 5130.
- `src/editor/language-service/hover.test.ts`: a local's hover shows its settled type, at its
  declaration, a use, and the literal, and `Array<Never>` for one no use bounds.

At `fa31b1f7`, 21 of these fail, one family per violation (1, 2, 4–8). The rest pass.

The full suite ran once, at `fa31b1f7` with these tests: 22 failed and 18784 passed. Those 22 are
the 21 above and `strings/linearity.sweep.test.ts` "join takes time linear in its text". Rerun
alone, that one passes, so it was a timing flake under load.

Filed: **B150**, out of scope and the same on main. A method called as a plain function doesn't
take its receiver exactly: `includes(xs, none)` on `Array<Int>` is accepted, while
`xs.includes(none)` is 5001.

## Ambiguities

- **A1.** A choice made now on a local that nothing bounds (`over(xs)` with no use before). Is the
  local settled to `Never`, its type not having left the scope yet, or is it "write the type"
  (5380 or 5300)? Rule 2 and Rule 3 each fit. Either way, a raw `Array<T>` in the message is wrong.
- **A2.** The edited §7.1 limits a call's open arguments to "a mark nothing fixes". Rule 3 says "a
  call no argument decides", whose only example is a mark. Decide one, and make the other text
  match. Violation 6 reads Rule 3 as the authority.
- **A3.** "`fallbackOf` answers `NotYet`": a settled variable needs a type, not an `Answer`. Which
  form stands for "met only the error type"?
- **A4.** Does a fact read "as checked", and closed by its reader through
  `CheckedBody.substitution` (as a generic body's are), count as "holding a variable"? Violation 8
  reads the criterion literally, as design 6.2 does ("records rewrite on settle"). The implementer
  filed the deviation as Q100.

## Uncovered

- **`budget` at a choice:** no reachable question exhausts the budget at an overload. The absence
  rests on code reading (violation 3).
- **A mark settling to `simple` with no use:** nothing a user sees shows a holder's mark when there
  is no error.
- **B142 across runs:** this needs two declaration numberings and a question at its cap. Only the
  key spelling was checked.

# Round 2 (aa4433ef..3aa7488b)

This round covers the fix commits `f37f0079`, `8adf548e` and `3aa7488b`, judged against the
tech-lead's decisions of 2026-11-21:
- **A1:** a choice made now on an open local nothing bounds is 5300 at the literal.
- **A2:** a call's type arguments no argument decides are left open.
- **A3:** a variable that met only the error type settles to the error type.
- **A4:** records are rewritten once the locals settle.
- **B142:** the residual stays filed.

Every reproduction ran on `dist` built at `3aa7488b`. The full suite ran once, on a clean export of
`3aa7488b`.

```
VERDICT: fail
```

Two violations of round 1 remain: violation 3's `budget` half, and violation 5's map half (B153).

## Round 1's violations, now

| # | Status at `3aa7488b` |
| --- | --- |
| 1, choices made now | **Fixed.** Settled first: an operator, an iterated item, an element's method and field, a method of the local, a trait requirement (`xs.sort()`, `String(xs[0])`, `show(xs[0])`), `??`, a `match` subject, `==`, and destructuring in declarations, loops and assignments. `f37f0079` regressed `String(xs[0])` to 5101 on a raw `T`, and `8adf548e` fixed it. |
| 2, a test on an open local | **Fixed, as A1 says.** With nothing bounding it, 5300 at the literal. After uses, the test is judged as on the type written: `push(1)` then `is String` warns 5421, as `Array<Int>` does. |
| 3, `pending` or `budget` at a choice | **Half fixed.** The `pending` half is fixed: one 5300 at the literal, with no 5002 or 5003 after it (`over(xs)`, `??`, `match`, `==`). The `budget` half still fails, see R2-1. |
| 4, one call either way (§6.2) | **Fixed.** `includes(xs, "a")` then `xs.push(1)` is 5310, naming the `includes`. |
| 5, an element written | **The array half is fixed:** `xs[0] = 1` gives `Array<Int>`. The map half still fails, see R2-2. |
| 6, a call no argument decides | **Fixed (A2).** `let xs = make()` then `xs.push(1)` gives `Array<Int>`. A use that lets it flow out is 5100 at the call. §7.1 now says "a call no argument decides". |
| 7, one open local assigned to another | **Fixed.** |
| 8, the record sweep | **Fixed (A4).** The sweep over every fact table is clean for every corpus program and for the program reaching a lambda, a loop, targets, a literal and a `match`. That includes `iterationOf(Spread)`, which was also wrong on main. |
| 9, the error type | **Fixed.** Meaning 9: a computed type of open inputs is left unreduced, and its rule is never asked of them. Meaning 11: `memberUnionOf`'s error type now stands only where 5135 is reported for the declaration, so it means an error. `fallbackOf` is as A3 says. |
| 10, B142 | Stays filed, per the tech-lead. |

## Violations

- **R2-1. Rule 2, "budget".** A question that runs out of budget, "an error where a choice must be
  made. Its message says the question is too large", is still reported by nothing. Phases.md says
  "a choice made now … reports `pending` or `budget`".
  - repro: `grep -rn "budgetAnswer\|too large" src/compiler/checker | grep -v "types/algebra\|answers.ts"`
  - observed: no output.
  - expected: a choice made now maps `budgetAnswer` to a "question too large" error.
  - Also, `ConstraintSystem`'s rules (`system/rules.ts:61,66`, `system/index.ts:396`) still fold
    every `NotYet` into `true`.
  - The A1–A4 decisions don't cover this. Either it is deferred, by naming a phase, or it is fixed
    here.
- **R2-2. Rule 3, "a value flowing in adds a lower bound", for `[:]`.**

  ```ista
  fn f() -> Int:
    let m = [:]
    m["a"] = 1
    m.size()
  ```

  - repro: `ista check m1.ista`
  - observed: `error 5300: An empty '[:]' needs an expected type` at the literal.
  - expected: no error, `Map<String, Int>`, as `xs[0] = 1` gives `Array<Int>` and
    `m.setIndex("a", 1)` gives `Map<String, Int>`.
  - It is filed as B153, with no phase given. Its test case has been removed twice
    (`f37f0079`, `8adf548e`), so nothing guards it now. If the tech-lead defers it, an `it.fails`
    citing B153 would keep it visible.

## Tests

- Added to `open-locals.test.ts` this round:
  - in "settles what it waits on first": trait-requirement choices (`xs.sort()`, `String(xs[0])`,
    `show(xs[0])`), `??`, a `match` on an element, and `==` on an element;
  - "asks for the type, once", for `??`, `match`, `==` and an overload with nothing bounding.
- The implementer committed all of these as they were, in `8adf548e` and `3aa7488b`, and added the
  destructuring cases, the constrained-call case and the conflicting-uses case.
- The map-entry case (B153) was removed. See R2-2.
- I also checked by hand that a program destructuring an open local's tuples in a declaration and
  a `for` runs (`"12"`).

The full suite at `3aa7488b` is green: 422 files, 18865 tests passed, 4 expected fails.

# Round 3 (3aa7488b..8ed23d64)

This round covers the commits `aff416eb` (decisions, B155), `d75883bf` (B153) and `8ed23d64`
(`budget` at a choice, which the tech-lead put in this phase). Reproductions ran on `dist` built at
`8ed23d64`.

```
VERDICT: fail
```

## Round 2's violations, now

- **R2-2, B153: fixed.** `let m = [:]` then `m["a"] = 1` gives `Map<String, Int>`. A program
  writing two entries, then iterating them into another open local, runs (`"a1,b2"`).
- **R2-1, `budget` at a choice: fixed for a fit and a call's choice, not for a pattern** (R3-1).
  - A fit gives 5381 at the value, and a call's choice gives 5381 at the call, overloaded or not.
    A value through an `if` gives the same.
  - At depth 3 the same programs are decided.

## Violations

- **R3-1. Rule 2, `budget` at a pattern's choice.** "One that runs out … is reported as any 'not
  yet' is: … an error where a choice must be made. Its message says the question is too large."

  ```ista
  type Deep = (Int, (Int, … 120 pairs … Int))
  fn f(d: Deep - (Int, Int)) -> Int:
    match d:
      case (a, b): a
  ```

  - repro: `ista check x120.ista`
  - observed: `error 5400: This 'match' doesn't handle _`, and `error 5202: This takes apart 2
    values, but the value is Deep - (Int, Int)`.
  - expected: one `error 5381`.
  - With 3 pairs it is decided with no error, so the 5400 and 5202 come from the budget.

- **R3-2. Rule 3, "uses no single type allows are an error at the later use, naming the
  earlier"**, for elements and entries written. The method form gives 5310, but the written form
  doesn't.

  ```ista
  fn f() -> Int:
    let xs = []
    xs.push(1)
    xs[1] = "a"
    0
  ```

  - repro: `ista check u10.ista`
  - observed: `error 5300: An empty '[]' needs an expected type`. That is false, since `push(1)`
    bounds it.
  - expected: `error 5310` at the write, naming the `push`.

  The same holds for these cases:

  | Code | Observed | Expected |
  | --- | --- | --- |
  | `m.setIndex("a", 1)`, `m["b"] = "x"` | 5300 at `[:]` | 5310 |
  | `xs[0] = 1`, `xs[1] = "a"` | 5001 naming nothing | 5310 |
  | `m["a"] = 1`, `m["b"] = "x"` | 5001 naming nothing | 5310 |
  | `m["a"] = 1`, `m.setIndex("b", "x")` | 5001 naming nothing | 5310 |
  | `m.setIndex("a", 1)`, `m.setIndex("b", "x")` | 5310 | 5310 (holds) |

  B155 says 5310 holds wherever the bounds can't settle together. These bounds can't (`Int`,
  `String`), so these cases are outside B155.

- **R3-3. Rule 3, the same sentence (B155).** `xs.push("a")` then `const m: Int? = xs[0]` gives
  5001 naming nothing.
  - The implementer filed it from the review, with no phase, and `decisions.md` doesn't defer it.
  - It is listed here because the plan names no deferral. If the tech-lead defers it, it is no
    violation.

## Tests

Added this round:
- `open-locals.test.ts`, "report values no one type allows at the later write, naming the
  earlier": the four write cases of R3-2. Each fails.
- `question-budget.test.ts`, "is too large to decide: a pattern's choice": R3-1, with its depth-3
  twin decided. It fails.

The implementer's `question-budget.test.ts` covers a fit, a call's choice and a local's read, and
the depth-3 control. The B153 cases now return the local through a written result. The pure
lower-bound form (`m.size()` with no result) also holds now, by hand.

The full suite ran once, at `8ed23d64` with these tests, and 7 tests failed. Five are the new tests
above. The other two pass when rerun, so neither comes from phase 7:
- `recursive-types.test.ts` "never past a trait object binding Self" fails at seed `952637751`,
  and fails at `aa4433ef` too. It is B152, already filed.
- The completion grammar's "at the declared values of the corpus" depends on the seed (Q89).

While QA ran, the worktree was being rebased, and that swept away my uncommitted test edits. They
are saved as a patch against `8ed23d64`:
`/private/tmp/claude-501/-Users-arash-Projects-istalang--claude-worktrees-ta-p7/991673cb-e08c-4c0c-ae7c-291e72035e9d/scratchpad/phase7-qa-round3-tests.patch`.
Apply it with `patch -p1` at the worktree root.

# Round 4 (f72d8dc1..3215a5c7, rebased onto phase 6)

This round covers `c7c29a00`, where a failed choice is asked again with the budget holding and a
write only bounds the local, and `3215a5c7`, where the pattern-budget row becomes an `it.fails` on
B158. Reproductions ran on a private export of `3215a5c7` with its own `dist`. The shared
worktree's `dist` was rebuilt under me mid-run once.

```
VERDICT: fail
```

One violation remains, R4-1.

## Round 3's items, now

- **R3-2, written elements and entries: fixed.** Each of the five cases gives 5310 at the later
  write, with a note on the earlier use: `xs.push(1)` then `xs[1] = "a"`, and the element, entry
  and `setIndex` mixes.
- **R3-1, `budget` at a pattern's choice: blocked on B158, which is out of this phase.** A tuple
  pattern refuses any unreduced difference, whatever the budget. `(Int, Int) - (0, 0)` with
  `case (a, b)` gives 5400 and 5202. That is the pattern constructs' scope, not inference's. The
  row is an `it.fails` citing B158, and it will flip once B158 is fixed. This needs the tech-lead's
  acknowledgement as a deferral.
- **R3-3, B155:** still 5001 naming nothing (`xs.push("a")` then `const m: Int? = xs[0]`). It is
  filed, and the tech-lead hasn't deferred it.
- Every earlier probe gives the same answer after the rebase onto phase 6, and the five run
  programs give the same outcomes.

## Violations

- **R4-1. Rule 2, "never a wrong 'yes'": an overload whose candidate runs past the budget is
  chosen around it.**

  ```ista
  type Deep = (Int, (Int, … 120 pairs … Int))
  fn takes(x: Deep - (Int, Int)) -> Int: 1
  fn takes(x: Deep) -> Int: 2
  fn f(d: Deep) -> Int: takes(d)
  ```

  - repro: `ista check o120.ista && ista run o120.ista`, with a `main` calling `f`.
  - observed: no diagnostic, and it runs, giving `"2"`.
  - expected: `error 5381` at `takes(d)`.
  - With 3 pairs the same program is refused. `Deep` is apart from `(Int, Int)`, so both
    candidates take a `Deep`, and it gives 5105 (the overloads clash) and 5003 (ambiguous).
  - Past the budget, `rulesOut` rules the first candidate out, a "no" no question answered, and
    the choice goes to the second without a word. Rule 2: "a choice that must be made now … reports
    … if it still can't decide", never deciding on a budget answer.
  - The declaration's clash check (5105) goes silent past the budget as well.

## Tests

- Added to `question-budget.test.ts`: "is too large to decide: an overload's choice, one candidate
  past it". It asserts 5003 at depth 3, which passes, and 5381 at depth 120, which fails.
- It is uncommitted in the worktree, and also saved as a patch:
  `/private/tmp/claude-501/-Users-arash-Projects-istalang--claude-worktrees-ta-p7/991673cb-e08c-4c0c-ae7c-291e72035e9d/scratchpad/phase7-qa-round4-tests.patch`.
- Untracked leftovers in the worktree are not mine: the `.orig` files from applying the round-3
  patch, and `zz-scratch.test.ts`.

The full suite ran once, on the export of `3215a5c7`, without the R4-1 test. 1 test failed and
18931 passed, with 5 expected fails. The one failure is the completion grammar's "at the declared
values of the corpus" at seed `-1105996489`: `for` is not offered in `shapes/identity.ista`. That
is Q89, already filed. The seed only lands on it here because this phase's corpus files shift which
file a seed picks; at `f72d8dc1` the same seed passes.


# Round 5 (3215a5c7..b6deabd7)

This round covers `5d6292dd` (structural), `31cad192` (B155, which the tech-lead ruled in phase 7)
and `b6deabd7` (R4-1). The tech-lead moved B158, and the pattern 5381 it blocks (R3-1), to phase 6b.
Reproductions ran on a private export of `b6deabd7` with its own `dist`.

```
VERDICT: pass
```

## Round 4's items, now

- **R4-1, an overload chosen around a budgeted candidate: fixed.**
  - At depth 120, `takes(d)` gives 5381 at the call, and the clash check gives 5381 at the later
    `takes` declaration. Neither runs any more.
  - At depth 3 it is still 5105 and 5003.
  - No false 5381 appears where every question is cheap, at depth 120:
    - `takes(Deep)` against `takes(String)`, and `takes(Deep)` against `takes(Deep, Int)`;
    - `id(d)`, `takes(Deep?)` against `takes(Int)`, two pushes of a `Deep`, and `==` on two
      `Deep`s.
- **R3-3, B155: fixed.** In each of these, the later use is 5310, with a note on the earlier one:
  - `xs.push("a")` then `const m: Int? = xs[0]`;
  - `xs.push(1)`, a choice on `xs[0] + 1`, then `xs.push(none)`;
  - `xs.push(1)` then `strings(xs)`;
  - the reverse order, `const m: Int? = xs[0]` then `xs.push("a")`.
- Later uses that one type allows with the earlier ones are still accepted:
  - `xs.push(1)` then `opt(xs)` for an `Array<Int?>`;
  - `xs.push(1)` then a read into `Int?`;
  - a read into `Int?` first, then `push(1)` and `push(none)`.
- **R3-1:** in phase 6b, per the tech-lead (B158). The row stays an `it.fails`.
- Every earlier probe gives the same answer, apart from the fixed rows. Five run programs give the
  same outcomes, and `generics/local-uses.ista` runs (`"2 2 0 2 1"`).

## Criterion 7, all of it

| Criterion | Holds |
| --- | --- |
| Rule 3's rows | yes, every row, run where it runs |
| a failed probe leaves `BoundStore` and the notes unchanged, a property test | yes (`notes.test.ts`) |
| the four deferred `true`s answer `NotYet` | yes (`not-yet.test.ts`, all four) |
| the record sweep over every fact table | yes (`open-locals.test.ts`, every table, every corpus program) |
| the error type means only an error | yes (meanings 9 and 11; A3) |

Rule 2's `budget` holds at a fit, at a call's choice and at an overload clash. At a pattern it is
deferred to 6b.

## Tests

Added this round, as guards against over-reporting. They are uncommitted in the worktree, and also
saved as `/private/tmp/claude-501/-Users-arash-Projects-istalang--claude-worktrees-ta-p7/991673cb-e08c-4c0c-ae7c-291e72035e9d/scratchpad/phase7-qa-round5-tests.patch`.
All pass:
- `open-locals.test.ts`:
  - the reverse-order B155 case, a value refused by an upper bound read before it;
  - "accept later uses one type allows with the earlier", three cases.
- `question-budget.test.ts`: "is decided past the measure where no candidate's question needs it",
  an overload by type and by count at depth 120.

## Full suite

The full suite ran once, on the export of `b6deabd7`, without this round's guards. 1 test failed
and 18935 passed, with 5 expected fails.

The one failure is the completion grammar's "at the declared values of the corpus" at seed
`978186834`: `for` is not offered in `computed/comprehensions.ista`. That is Q89's symptom.
Neither this phase nor phase 6 touches that file, the parser or completion.

## Uncovered

- **A question stopped by the step cap within the measure:** `chosenWithBudgetHolding` asks again
  only past the measure, so a choice stopped by the step cap alone would still be ruled out silently.
  I found no program that is search-hard within the measure, so this is unverified, not a finding.

# Round 6 (b6deabd7..6ba40533)

This round covers `6ba40533`. It changes which pair a 5310 names, makes `notesConflictingUses` an
`Inference` option, and gates `chosenWithBudgetHolding` on the parameters' types too.
Reproductions ran on a private export of `6ba40533` with its own `dist`.

```
VERDICT: fail
```

One small violation, R6-1.

## What holds

- **Which pair a 5310 names.** The later use is the first that leaves no one type, and the note names
  the first earlier use it can't share a type with alone. Checked in these orders:

  | Uses | Later | Earlier |
  | --- | --- | --- |
  | `push(1)`, `push(none)`, `push("a")` | `push("a")` | `push(1)` |
  | `push("a")`, `push(none)`, `push(1)` | `push(1)` | `push("a")` |
  | `push(none)` twice, `push(1)`, `push("a")` | `push("a")` | `push(1)` |
  | `push(1)`, `push(2)`, `push(3)`, `push("a")`, `push("b")` | `push("a")` | `push(1)` |
  | read into `Int`, then `push(none)` | `push(none)` | the read |
  | reads into `Int?` and `String?`, then `push(1)` | `push(1)` | the `String?` read |

- Every earlier probe answers the same, and the run programs give the same outcomes. The round-5
  guards are committed and pass.

## Violations

- **R6-1. Rule 2, "a choice made now (… a member read) first settles".** It doesn't, where the
  local itself has no such member.
  - An element's missing member is named by its settled type: `xs[0].nope()` gives "Int has no …".
  - The local's own missing member shows the unsettled variables instead:

    ```ista
    fn f() -> Int:
      let xs = []
      xs.push(1)
      const s = xs.nope()
      0
    ```

  - repro: `ista check nm2.ista`
  - observed: `error 5214: Array<T> has no field or method 'nope'.` A `[:]` with `m["a"] = 1` gives
    `Map<K, V> has no …`.
  - expected: `Array<Int> has no field or method 'nope'`, as `let xs: Array<Int>` gives.
  - With nothing bounding the local (`const xs = []` then `xs.nope()`), the report is 5300 and also
    `5214 Array<T> has no …`. A1 asks for 5300 once, as `??`, `match`, `==` and an overload give.

## Tests

Added this round, uncommitted in the worktree, and also saved as
`/private/tmp/claude-501/-Users-arash-Projects-istalang--claude-worktrees-ta-p7/991673cb-e08c-4c0c-ae7c-291e72035e9d/scratchpad/phase7-qa-round6-tests.patch`.
All three fail at `6ba40533`:
- `open-locals.test.ts`, "asks for the type, once": a member the local has none of.
- `open-locals.test.ts`, "names an array / a map by what its uses so far settle it to, where it has
  no such member", which checks the message.

## Your answer to my question

`chosenWithBudgetHolding` now also gates on the candidates' parameter types. I found no program
whose arguments are small while a candidate's parameter question runs past the budget, so this
stays unverified, not a finding.

The full suite ran once, on the export of `6ba40533` with these tests: 3 failed and 18945 passed, with 5
expected fails. The 3 failures are the new R6-1 tests.

# Round 7 (61e02fb2..962d52e2)

This round covers `962d52e2`, which settles the receiver first where an open local lacks a method.
Reproductions ran on a private export of `962d52e2` with its own `dist`.

```
VERDICT: pass
```

## R6-1, now

- **Fixed.** A member the open local lacks is named by its settled type:
  - `xs.push(1)` then `xs.nope()` gives `Array<Int> has no …`;
  - `m["a"] = 1` then `m.nope()` gives `Map<String, Int> has no …`.
- With nothing bounding the local, `[]` and `[:]` each report 5300 at the literal, once.
- The settling holds for later uses: `xs.push(1)`, `xs.nope()`, then `xs.push("a")` gives 5214, then
  5310 naming the `push(1)`.
- This also covers round 1's uncovered mark case: with no use, `hold.nope()` on `const hold =
  holder()` in ista code names `Holder<"simple">`, so a mark no use bounds settles to `simple`
  (§9.2).
- My three R6-1 tests are committed as they were and pass.
- Every earlier probe answers the same, and the run programs give the same outcomes, including
  `generics/local-uses.ista` (`"2 2 0 2 1"`).

Criterion 7 holds in full, as round 5's table gives. B158, and the pattern 5381 it blocks, are in
phase 6b, per the tech-lead.

The full suite at `962d52e2` is green: 424 files, 18948 tests passed, 5 expected fails.

# Round 8 (0243fb00..45ec94d3, after a rebase)

This round covers `45ec94d3`, the fix for the reviewer's R9-1: a missing member is looked up on a
settled copy, and the local is fixed only where a method is found, or where nothing decides it (the
one 5300). Reproductions ran on a private export of `45ec94d3` with its own `dist`.

```
VERDICT: pass
```

- **The reviewer's case:** `xs.push(1)`, `xs.nope()`, then `xs.push(none)` gives the one 5214,
  `Array<Int> has no …`, and the push is accepted (`Int?`).
- Two typos give two 5214s, and a later `push(none)` is still accepted.
- **Where the tentative lookup finds a method, the local is fixed, as Rule 2's choice made now
  requires:**
  - `xs.push("a")`, `xs.join(",")`, then `xs.push(none)` gives 5310 at the push, naming
    `push("a")`.
  - Otherwise `join` would have been chosen for an `Array<String?>`, which it doesn't take.
- With nothing bounding the local, `xs.nope()` gives 5300 once.
- Every earlier probe answers the same after the rebase. The run programs give the same outcomes,
  including `generics/local-uses.ista` (`"2 2 0 2 1"`).

Added, uncommitted in the worktree, and saved as
`/private/tmp/claude-501/-Users-arash-Projects-istalang--claude-worktrees-ta-p7/991673cb-e08c-4c0c-ae7c-291e72035e9d/scratchpad/phase7-qa-round8-tests.patch`:
`open-locals.test.ts` "fixes the local where a member found by what its uses so far settle it to is
chosen". It guards the other branch of the fix, and it passes.

The full suite at `45ec94d3` is green: 424 files, 18949 tests passed, 5 expected fails.

# Round 9 (45ec94d3..7fe1bc28)

This round covers `7fe1bc28`. R10-1: a choice made now fixes the local at its node, and a 5310 names
that choice. R10-2: a choice keeps what it settled even where it then fails, as `decisions.md`
records. Reproductions ran on a private export of `7fe1bc28`.

```
VERDICT: pass
```

- **A 5310 names the choice that settled the local.** The note "the choice that settled it" points
  at the choice in every case tried: `xs.nope()`, `xs.join(",")`, `xs[0] ?? 0`, `xs[0] == 1` and
  `xs.reduce(…)`, each followed by a conflicting `push`.
- **Where the earlier use comes first,** the 5310 still names it: `push(1)`, `xs.nope()`, then
  `push("a")` names `push(1)`.
- **The R9-1 program now gives 5214, then 5310 naming `xs.nope()`,** as R10-2 decides. That is
  consistent with §7.1: a choice "takes what the uses so far settle them to".
- The settled-records sweep moved to `settled-records.test.ts` unchanged, every fact table
  included.
- My `xs.join` guard is committed, now naming the choice.
- Every other earlier probe answers the same. The run programs give the same outcomes, including
  `generics/local-uses.ista` (`"2 2 0 2 1"`).
- **Full suite**, on the export of `7fe1bc28`: 1 test failed and 18950 passed, with 5 expected
  fails. The one failure is the completion grammar's "at the declared values of the corpus" at seed
  `329014774`: `for` is not offered in `computed/recursive-match.ista`. That is Q89's symptom, on a
  file this phase doesn't touch.

# Round 10 (7fe1bc28..c9fa9af1)

This round covers `94aa5afa` (R11-1: the node a choice made now settles at is required) and
`c9fa9af1` (Q101: conflicting uses are judged by adding them as bounds, then `settleOne`).
Reproductions ran on a private export of `c9fa9af1`.

```
VERDICT: fail
```

One violation, R10-A, introduced by `c9fa9af1`.

## What holds

- **R11-1:** a constrained call's choice is named. `xs.push(1)`, `st(xs[0])`, then `xs.push(none)`
  gives 5310 naming `st(xs[0])`.
- No earlier probe changes its codes. The run programs give the same outcomes.

## Violations

- **R10-A. Rule 3, "uses no single type allows".** Places the local is read into are judged
  conflicting where one type fits them all. Since `c9fa9af1`, settling picks one of the written
  upper bounds, and no "type below every upper bound" is considered.

  ```ista
  fn f() -> Int:
    let xs = []
    const a: Int? = xs[0]
    const b: String? = xs[0]
    xs.push(1)
    0
  ```

  - repro: `ista check pa7.ista`
  - observed: `5310` at `const b: String? = xs[0]`: "gives String?, where an earlier use gave
    Int?: no one type allows both".
  - expected: `5310` at `xs.push(1)`, naming the `String?` read, as `7fe1bc28` gave. `None` fits
    both reads, so `push(1)` is the first use that leaves no one type.
  - **It is inconsistent:** with `xs.push(none)` in place of `push(1)`, the same two reads are
    accepted, and the local settles. A later use can't remove a conflict between earlier ones.
  - Reads alone (`const xs = []`, the two reads, then `xs.length()`) are 5310 now. They were 5300 at
    `7fe1bc28`.

## Ambiguity

- **A5.** Does `Never` count as "a single type" that allows two places, for reads into `Int` and
  `String` with nothing flowing in (`ti(xs[0])` then `ts(xs[0])`)? The implementer's row says 5310.
  - Rule 3's wording, "uses no single type allows", admits `Never`, and nothing escapes, so it
    could be `Array<Never>`.
  - §8.1's step 4 settles on one written upper bound, so the uses conflict.
  - This is unlike R10-A, where `None` is a type with a value. The tech-lead should decide.

## Tests

Added this round, uncommitted in the worktree, and saved as
`/private/tmp/claude-501/-Users-arash-Projects-istalang--claude-worktrees-ta-p7/991673cb-e08c-4c0c-ae7c-291e72035e9d/scratchpad/phase7-qa-round10-tests.patch`.
Both fail at `c9fa9af1`:
- In "report a use the earlier ones refuse at it": "the value refused by reads one type (None) fits
  together".
- "accept places it is read into that one type fits together, nothing flowing in".

The full suite ran once, on the export of `c9fa9af1` with these tests: 2 failed and 18953 passed, with 5
expected fails. The 2 failures are the new R10-A tests.

# Round 11 (c9fa9af1..9c2acf8e)

lozo ruled for option (a), recorded in `decisions.md`. Settling is the one definition of "a
local's uses leave it one type". With nothing flowing in, settling takes one written upper bound,
never a type below them all, and a type with no values (`Never`) doesn't count. `9c2acf8e` changes
only that record and the tests. The production code is `c9fa9af1`'s, which round 10's full suite
covered.

```
VERDICT: pass
```

- **R10-A and A5 are settled by the ruling, so they are no violations:**
  - reads into `Int?` and `String?` give 5310 naming the pair, with or without a later `push(1)`;
  - reads into `Int` and `String` give 5310.
- **Consistent with the ruling:** the same two reads followed by `xs.push(none)` are accepted.
  There a use wrote `None`, which serves both reads.
- My two round-10 tests are committed, changed to expect the ruled pair. The body tests pass at
  `9c2acf8e`: 588 passed, 1 expected fail.

Phase 7 passes QA. Rules 2 and 3 hold as the tech-lead decided them (A1–A4, R10-2 and R10-A), and
all of criterion 7 holds. B158, and the pattern 5381 it blocks, are in phase 6b.

# Round 12 (9c2acf8e..d218b4c2, test only)

`d218b4c2` changes only `completion/places/member.test.ts`. A member probe that replaces an open
local's first use asks for the type at the `[]` (5300, A1), away from the probe. The test now
counts that as the probes' undecided answer, as it counts 5003, 5100, 5101 and 5131.

```
VERDICT: pass
```

- **The exemption is narrow.** It applies only where the probe's own span reports nothing and the
  probed program reports more 5300s than the original. A real error at the probe still counts as
  unresolved.
- Seed `-2060611014` passes, and five fresh-seed runs of the file pass (18 of 18 each).
- **What the test guards still holds:** completion at `xs.` offers an open local's members, `push`
  and `length`, with a use before it and with none. I checked this by hand.
- No production code changed, so round 10's full suite and niteva's full run at `9c2acf8e` cover it.

Phase 7 passes QA at `d218b4c2`.
