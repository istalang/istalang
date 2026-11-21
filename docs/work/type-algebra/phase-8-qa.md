---
description: QA of proposal 21 phase 8 (layout at instantiation), diff 546fd7bd..2040a7ba — verdict, violations with reproductions, tests added, ambiguities
owner: qa
status: draft
applies_to: istalang
last_verified: 2026-11-21
tags: [qa, proposal-21, type-algebra, phase-8]
---

# Phase 8 QA: layout at instantiation

Diff `546fd7bd..2040a7ba` (13 commits), worktree `ta-p8`. I read the plan's criterion 8, phases.md §8,
proposal 21 Rules 1, 4 and 6, and spec §4.2, §8.1, §8.3 and §11.1, and formed expectations before
reading the code. Every probe was run on HEAD and on a build of the base, so a result says whether it
is new.

```
VERDICT: fail
```

The refit itself holds. More than 40 generic programs ran at instances that reshape their types:
`(T,) | (Int?,)` at `T = Int`, `Box<T> | Box<Int?>`, `T - None` at `Int?`, and `T & any(…)`. They
reached those instances through assignments, destructuring, field writes, arguments, construction,
`?`, optional chains, spreads, comprehensions, `if`, `??`, maps, closures and nested generic calls.
All gave the right value, and none crashed. Two optional-chain cases that silently read `none` on
the base now give the right value. The fail comes from criterion items, listed below.

## Violations

**1. Criterion 8, "production code shrinks". It grows.**
- repro:
  ```sh
  git diff --numstat 546fd7bd..2040a7ba -- src \
    | awk '$3 !~ /\.test\.ts$|test-kit/ {a+=$1; d+=$2} END {print "+" a, "-" d, "net", a-d}'
  ```
- observed: `+605 -478 net 127`. Without blank and comment lines it is still +77 (8,743 to 8,820 code
  lines over the 49 production files changed).
- expected: a negative net.
- The largest growth: `program-type-rules.ts` +44, `witness-closing.ts` +33, `flow-builder.ts` +32,
  `algebra/index.ts` +27, `forms.ts` +24. The largest cut: `instantiated-fits.ts` −35,
  `trait-objects.ts` (checker) −36.

**2. Criterion 8, "no `Fit` field or kind exists only for an instantiation", and phases.md §8
("Deleted: … the `instantiated` fit kind"). The kind is still there, renamed `undecided`.**
- repro:
  ```sh
  git diff 546fd7bd..2040a7ba -- src/compiler/checker/types/fitting/fit/index.ts | grep -n "instantiated\|undecided"
  grep -rn -A1 "case 'undecided'" src/compiler/lowering src/compiler/checker/rules/computation
  ```
- observed:
  - `{ kind: 'instantiated', from, to }` became `{ kind: 'undecided' }`, made by the same
    `undecidedFit`. It is only recorded where `layoutDecided` is false, which takes a type
    parameter, so only in a generic body.
  - Lowering and computation both answer it with `unreachable('… reads an instance, which fits its
    own types (fitsOf)')`.
  - `instantiatedFits` needs it to be non-exact, or it would skip the refit. So only an
    instantiation resolves it. The other reader, static lifetimes, handles it in the generic body.
- expected: no such kind, or a criterion that keeps it. The tech-lead may read `undecided` as a
  meaning the body states ("fits, and only the instance says how"). If so, criterion 8 and
  phases.md §8 should say that the kind stays.

**3. Proposal 21 Rule 1 ("fitting stays below, or one conversion"), reached through B139: the algebra
now puts `S[K]` below its entries' union, but fitting still refuses it.**
- repro:
  ```sh
  printf '%s\n' \
    'fn get<S is struct { a: Int, b: String }, K in "a" | "b">(x: S[K]) -> Int | String: x' \
    'fn isBool<S is struct { a: Int, b: String }, K in "a" | "b">(x: S[K]) -> Bool: x is Bool' > sk.ista
  node dist/cli/main.js check sk.ista
  ```
- observed:
  - `1:85 error 5001: Expected Int | String, found S[K].`
  - `2:80 warning 5421: This is always false`: the test reads B139's bound and decides.
  - `algebra.test.ts`' new B139 test asserts `isBelow(S[K], Int | String)` is yes.
  - `fn u<…>(x: S[K]) -> any(Stringable): x` gives 5101, though `Int` and `String` both meet
    `Stringable`.
- expected: `get` checks, and `get<R, "b">("q")` runs as a `String` member.
- On the base the fit was refused too, but there the algebra had no bound, so the two agreed.
  Closing B139 made them disagree.
- Where only an instance decides the value's layout (`Int` or `String`), this is the case phase 8
  deals with. `layoutDecided` counts only meets and differences, so `S[K]` never reaches
  `undecidedFit`. When only one entry type is possible, it fits: `S[K]` with both entries `Int`
  goes into `Int`.

## Tests added

- `test/unions/layout-at-instantiation.test.ts` (quick project, about 2 s):
  - "runs a value reaching it through …", nine cases. Each reaches a reshaping instance
    (`(T,) | (Int?,)` at `Int`, `Box<T> | Box<Int?>`, `T - None` at `Int?`) through another
    construct than the function results the 3b and 4a rows cover:
    - an assignment (`AssignedPart.place`), and a destructuring one;
    - a field write through `&`;
    - a call's argument;
    - a struct's field and an enum's payload;
    - `?` propagation, of a merged union and of a difference;
    - optional chains;
    - a spread, a comprehension, `if` and `??`;
    - a nested generic call, and a function's result.

    Every case reads the value back, so a wrong layout fails as a wrong number, not only as a
    crash. The optional-chain case fails on the base (`-1`/`-100` read for `5`/`60`), so it is a
    regression guard for this phase's fix.
  - "keeps the member of a union the generic check chose": `tupled<Int>(5)` for
    `fn tupled<T>(x: T) -> (T,) | Int: x` is `(5,)`, not `5`. For
    `fn shaped<T>(p: P) -> T | { x: Int }: p`, `shaped<P>(…)` is the shape, not `P`. This pins the
    plan's contract (phases.md §8). See ambiguity 2.
- `test/computed/ruled-out-code.test.ts`, Q94's describe, one `it` added:
  - `==` is decided for products holding a fieldless struct, `None` and `()`, and for a generic
    fieldless struct inside its generic body (`Tag<T> != Tag<T>` is always false);
  - it is not decided for a tuple holding a type parameter, nor for an `extern struct` handle;
  - the decided branches run: the result is `12`.

## Ambiguities

1. **Q94's extent.** Criterion 8 defines "holds one value" as "not empty and its values all equal"
   and then lists examples: "a literal, `None`, `Unit`, a fieldless struct, and products of these".
   By that definition two types also hold one value, but `holdsOneValue` decides neither (no 5421):
   - `enum One { A }`: `a == b` for `a, b: One`;
   - `struct W { u: Unit }`, a struct product of `Unit`.

   Is the list complete, or only examples? §11.1 also still lists only "`==` or `!=` of two
   literals" among the decided comparisons. Its opening clause ("whose outcome its operands'
   types fix") covers the new cases, but nothing in the spec names them. Phase 6 QA's ambiguity 2
   asked the same question, and only the plan answers it.
2. **Which member a generic value takes at an instance.** The plan keeps the member the generic
   check chose (§8.1, "checked once"). §8.1 doesn't say so, and §4.2 Collapse is about `any`
   members only. So for `fn tupled<T>(x: T) -> (T,) | Int: x`, `tupled<Int>(5)` is `(5,)`, while
   the same function written for `Int` gives `5`. This was so on the base too.
   `test/unions/instantiation.test.ts`' banner says generic code "behaves as the code each
   instantiation stands for". Its type arguments never tell the two readings apart, since it has
   no tuples or shapes. The spec should state the rule, and that banner should be narrowed.
3. **"Every existing test passes unedited", against items the same criterion requires.** Four
   edits are what Q97, Q99 and Q94 require:
   - Q97: `algebra.test.ts` "is a set of constraints…" now expects written order;
   - Q97: two rows of `type-operators.test.ts` (`any(Sized & Shows)?`, `any Shows & T`);
   - Q99: `instantiation.test.ts`' `typedTablesAt` no longer checks `fitAt` or the assigned
     parts' fits for type parameters. It checks the flow's copy fits instead. Fits read outside
     flows, by computation, are no longer covered by that property;
   - Q94: `test/corpus/boundary/generic-annotations.ista` drops `const same = tag == Tag`, which
     now warns 5421 (the base program on HEAD gives `25:16 warning 5421`, outcome still 3).

   None of these looks like it hides a defect, but the criterion can't hold as written.

## Out of scope, already filed

- **B139's other half.** At the base, B139 asked for a type `match` bounded by its cases as well as
  `S[K]`. phases.md §8 scopes only `S[K]`.
  - `type Name<T> = match T: case Int: "int"; case _: "other"`: then
    `fn f<T>(x: Name<T>) -> String: x` gives 5001, and `x is Int` on it gives 5434.
  - The reviewer's uncommitted tracker edit in this worktree re-files it as B139. I filed nothing
    more.

## Full run

`npm run verify` ran once, at the end, with the tests above:
- typecheck, lint and knip passed;
- `test:full`: 424 of 426 files and 18,973 tests passed, with 2 failures, both sampled properties
  already in the tracker:
  - `completion/places/grammar/index.test.ts` "at the declared values of the corpus", seed
    -1920936232: `test/corpus/shapes/identity.ista` offset 1064, Q89;
  - `checker/cut-names.test.ts` "is reported by the parser alone", seed 867471618: a cut `Int.`
    inside a written tuple type, B137.
- `test:std`, run on its own since verify stops at the failure: 256 passed.

## Checked and holding

- The instantiation rows: `T - None` at an optional; Rule 4's merges through a tuple, a shape and
  by parts; module constants holding a difference (`relations.test.ts`,
  `written-operators.test.ts`, 53 tests); FormBuilder (`test/examples.test.ts`, 7 tests).
- `Fit.mergedInto`, `substitutedFit`, `widerHolder` and lowering's `mergedInto` step are gone.
  Lowering's `appliedFit` is one conversion, then the union.
- Q91 (`mappedItems`, every site), Q92 (`requiredTypes`, with the associated-bound decision written
  into spec §8.3), Q96 (`meetsEach` in fitting, taking a predicate), Q97 (written order, one key;
  `any(Q & P)` and `any(P & Q)` are one type, and a union of both dedups), and B151 (dispatch and
  field reads through `traitAsAny`, run by the new trait-objects tests): all closed, with their
  tracker rows removed.

## Uncovered

- Disposal of temporaries when an instance refit makes two copies (member, then wider): I found no
  disposable type that reaches a merged member through a conversion, so no program exercised it.
- Whether the changed `dispatch` and `anyField` entry identities (the constraint index replaced by
  `through`) change any persisted key: no spec section governs entry identities, so I didn't
  verify it.
