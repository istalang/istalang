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

## Round 2

Fixes `2040a7ba..3c3cb24f` (13 commits); the whole phase is `546fd7bd..3c3cb24f`. Every round 1
probe was re-run on HEAD, and on a build of `2040a7ba` where a result changed.

```
VERDICT: fail
```

### Round 1's findings

- **1. Production code shrinks: still open.** Over the whole phase, raw lines are +698 −590, net
  +108. Without comments and blank lines it is +43 (10,474 to 10,517 over the 60 production files
  changed). Round 2 itself shrank it by 19 lines. The review leaves the call to the tech-lead, and
  no plan change records one, so the criterion still fails as written.
- **2. The `undecided` fit kind: unchanged.** `{ kind: 'undecided' }` is still made only by
  `undecidedFit`, in a generic body. Lowering (`fits/index.ts:121`) and computation
  (`forms.ts:115`) still answer it with `unreachable`. Neither criterion 8 nor phases.md §8 records
  a decision to keep it.
- **3. `S[K]` into its entries' union: fixed.** `layoutDecided` now counts computed types, so
  `S[K]` fits per instance:
  - `get<R, "b">("q")` gives `"q"` as the `String` member;
  - into `any(Stringable)` gives `"42z"`;
  - into `(Int | String)?` works.

  `keyof(S)` into `any(Stringable)` (5101 on `2040a7ba`) now runs too, giving `"ba"`. B139's type
  `match` half stays filed.

### Violations

**1. Phase 8's row "`T - None` at an optional", reached by tupling: an accepted program crashes the
compiler.**
- repro:
  ```sh
  printf '%s\n' 'fn z<T>(x: T - None) -> (T,): x' \
    'live async fn main() -> Int:' '  z<Int?>(3).0 ?? -1' > tz.ista
  node dist/cli/main.js check tz.ista   # no diagnostic
  node dist/cli/main.js run tz.ista
  ```
- observed: `Unreachable: Int fits (Int?,), as its generic body was checked.` The trace runs
  `instantiatedFits` → `stepInto`, from `fitsAt` in the instance's flow.
  `fn z<T>(x: T - None) -> (T,)?: x` and `-> (T,) | String` crash the same way.
- Before this phase it also failed: on the base it compiled, then threw at run time
  (`TypeError: Cannot read properties of undefined (reading '0')`). On `2040a7ba` it gave the same
  `Unreachable`.
- Why the instance can't fit it:
  - The body fits `T - None` as its left side (`leftSideFit`), so `T` goes into `(T,)` by
    tupling.
  - At `T = Int?`, the value is an `Int`, laid out as one. `Int` where `(Int?,)` is expected is
    refused in concrete code: `fn c(x: Int) -> (Int?,): x` gives 5001, since a conversion takes a
    value once.
  - The generic check accepts what no instance can fit.
- expected: either the body is refused, or the instance runs, giving `3`. Which one is the spec's
  call (see ambiguity 4), but never a crash.
- test: `test/unions/layout-at-instantiation.test.ts`, "refuses or runs a difference tupled into
  its left side's tuple…", which fails today. It accepts either outcome.

**2. Spec §11.1, as round 2 rewrote it: `==` is not decided for a product that names one
declaration twice.**
- §11.1 now decides `==` of "two values whose types each hold one and the same value (`None`,
  `Unit`, a struct with no field or whose fields each hold one, an enum of one such variant, and
  tuples and shapes of these)".
- repro:
  ```sh
  printf '%s\n' 'struct Marker' 'struct Two { a: Marker, b: Marker }' 'struct Box<T> { v: T }' \
    'fn pairs(a: (Marker, Marker), b: (Marker, Marker)) -> Bool: a == b' \
    'fn twos(a: Two, b: Two) -> Bool: a == b' \
    'fn boxes(a: (Box<Marker>, Box<None>), b: (Box<Marker>, Box<None>)) -> Bool: a == b' \
    'fn nested(a: Box<Box<Unit>>, b: Box<Box<Unit>>) -> Bool: a == b' > eq.ista
  node dist/cli/main.js check eq.ista
  ```
- observed: no diagnostic. `(Marker, None)` and `enum E { A(u: Unit) }` are decided (5421).
- expected: four 5421 "always true".
- Cause: `holdsOneValue` (`algebra/questions.ts`) keeps one `reached` set for the whole walk, not
  for the path to the current type. So the second `Marker`, or the inner `Box` of
  `Box<Box<Unit>>`, reads as "reached again inside its own parts" and answers no. A recursive
  type such as `struct Chain { next: Chain? }` is still refused, as it should be.
- test: `test/computed/ruled-out-code.test.ts`, "is always true for products naming one
  declaration twice", which fails today.

### Tests added in round 2

- `test/unions/layout-at-instantiation.test.ts`:
  - "releases a disposable an instance converts in two steps once, when its holder goes". This
    answers the review's question 4. A `Deferred` goes through `(T,)?`, a merged `(T,) | (Deferred?,)`,
    and a merged `Box<T> | Box<Deferred?>`. Each runs exactly once, when its holder is dropped
    (`1w2m3b`). It passes, so the intermediate copies are moved, not also released.
  - the crash test above, which fails today.
- `test/computed/ruled-out-code.test.ts`: the products test above, which fails today.
- The implementer committed round 1's tests unedited (`c1b88a90`), and added the B139 run row and
  the shapes and one-variant-enum row. Those cover round 1's violation 3 and ambiguity 1.

### Ambiguities

- **1 (Q94's extent):** resolved. §11.1 now names structs whose fields hold one value, an enum of
  one such variant, and shapes, which round 2 implements.
- **2 (which member a generic value takes at an instance):** still open. §8.1 and
  `test/unions/instantiation.test.ts`' banner are unchanged.
- **3 (edits to existing tests):** narrowed. `instantiation.test.ts` is back to checking every
  recorded fit, with `fitAt` renamed `fitsAt`, a mechanical rename. The Q97 edits and the
  `generic-annotations.ista` edit remain, as in round 1.
- **4 (new): may a generic body fit a difference by converting its left side?** Spec §4.2 and
  Rule 6 read a value of `A - P` as an `A`. So `T - None` into `(T,)` is `T` tupled, and
  `Int - 0` into `(Int,)` is accepted in concrete code too. But at `T = Int?` the value is an
  `Int`, which a single conversion can't make an `(Int?,)`. Either the body is refused, which
  would make "laid out as its left side" true only once the difference is decided, or the
  instance converts the value into `Int?` first and then tuples it. The spec says neither.
  Violation 1 is the crash either way.

### Full run

- `verify`: typecheck passed. Its lint step failed only on `test/unions/zz-reviewer-scratch.test.ts`,
  a scratch file of the reviewer's that existed while it ran and is gone now. I re-ran the
  remaining steps.
- lint and knip: passed.
- `test:full`: 425 of 427 files and 18,980 tests passed. The only failures are the two new tests
  above, failing as reported. Q89's and B137's samples passed this time.
- `test:std`: 256 passed.

## Round 3

Fixes `3c3cb24f..686f3c1b`; the whole phase is `546fd7bd..686f3c1b`. Round 2's tests are committed
unedited (`5b32da42`).

```
VERDICT: fail — on criterion 8's two open items only (production code size, the `undecided` kind),
both waiting on the tech-lead; no behaviour violation remains
```

### Round 2's violations

- **1. The crash on a difference tupled at an instance: fixed, by refusing it.** `leftSideFit`
  now reads a difference as its left side only where every instantiation lays it out so
  (`layoutDecided`).
  - The body is refused with 5001 (`Expected (T,), found T - None`), for `(T,)`, `(T,)?`,
    `(T,) | String` and `(T | String,)`. Concrete code refuses `Int` into `(Int?,)` the same way.
  - No crash remains. The test passes through its "refused" branch.
  - None of these, accepted on `2040a7ba`, is newly refused:
    - `T - None` into `T?`, into `any(Stringable)?` (`T is Stringable`), and through an
      interpolation;
    - `Array<T - None>` into `Array<T>`;
    - `==` against a `T`, a generic call, a closure's result, a map literal;
    - `(T | Int) - Int` into `T | Int`.
  - Every round 1 and round 2 instance probe gives the same value as before, `S[K]`, `keyof(S)`
    and the disposables included.
- **2. `==` on products naming one declaration twice: fixed.**
  - `holdsOneValue` now tracks the path by key, so `(Marker, Marker)`, `Two`,
    `(Box<Marker>, Box<None>)` and `Box<Box<Unit>>` give 5421.
  - A recursion that grows its arguments can't loop it: `struct G<T> { n: G<(T,)> }` and
    `enum E<T> { A(next: E<(T,)>) }` stop at 5125, and `==` on them finishes.

### Still open from round 1

- **Production code shrinks:** over the whole phase, raw lines are +712 −591, net +121, and +50
  without comments and blank lines. The review again leaves this to the tech-lead. No plan or
  decision records a call.
- **The `undecided` fit kind:** unchanged since round 1. Lowering and computation still answer it
  `unreachable`, and no decision to keep it is recorded.

### Ambiguities

- **4 (a difference over an unknown type, converted through its left side):** the code now
  refuses it, and fits such a difference only by inclusion. §4.2 says only "in a generic body,
  `T - None` and `T & X` stay as written until `T` is known". Saying that such a value fits only
  where its values are below the expected type would put this in the spec.
- **2 (which member a generic value takes at an instance):** still open, as in round 2.

### Tests

None added: round 2's two tests now pass and cover both fixes.

### Full run

`npm run verify`:
- typecheck, lint and knip: passed;
- `test:full`: 424 of 427 files and 18,979 tests passed, with 3 failures, all sampled properties
  already in the tracker:
  - `completion/places/grammar` "at the declared values of the corpus", seed 1317106772:
    `test/corpus/computed/recursive-match.ista` offset 932, an indented value after
    `const small: TreeData<Tree> =`. That is Q89's case, the file unchanged by this phase.
  - `cut-names.test.ts`, seed -1354569957: a cut `Int.` in a written tuple type, B137.
  - `recursive-types.test.ts` "substitutes then closes as it closes then substitutes…", seed
    2124133750: one order keeps an `Int` member that an `any{…}` member takes whole in the
    other, B152.
- `verify` stops at `test:full`, so `test:std` didn't run. Round 3 changes no std code or
  natives.

## Round 4

One item, `138a887b..328d6227`: are mapped types and type matches pinned under `layoutDecided` by
tests that run at instances reshaping them? (`layoutDecided` counts every computed type over
unknown types as decided per instance, since `3c3cb24f`.)

```
VERDICT: fail — neither is pinned: every test, quick and slow, passes with both taken out of
layoutDecided, and no program I could write behaves differently without them
```

### Method

Mutants of `fitting/as-is.ts` `layoutDecided`, each leaving one or more computed kinds out of its
`isComputed` check, run in a scratch copy of `328d6227`:

| Left out | `layout-at-instantiation.test.ts` | Quick project | Slow project |
| --- | --- | --- | --- |
| `field` (control) | 1 fails (B139's run row) | — | — |
| `mapped` | passes | — | — |
| `match` | passes | — | — |
| `mapped`, `match` | passes | passes | passes (85 files, 9,889 tests) |
| `keys` | passes | — | — |
| `associated` | passes | — | — |
| `mapped`, `match`, `keys`, `associated` | passes | passes (342 files, 9,096 tests) | — |

- The new test "runs a mapped type and a type match put into a union an instance reshapes, each
  laid out per instance" passes with both left out. It reaches each type through `ownConversion`,
  into the very member `Copy<S>` or `Opt<T>`, and every instance refits that whatever
  `layoutDecided` says.
- I compared eleven programs between HEAD and the four-kind mutant: a computed type's function
  result into its optional, an array of one into a reshaped union, tupled into a reshaped union,
  into an `any`, an associated type with a bound into `any(Stringable)`, and others. The mapped,
  match and associated programs give the same result or the same error on both. Only `keys`
  differs.

### What this means

- **`mapped` and `match` can't be pinned by a run test today.** `layoutDecided` changes a fit only
  in two places:
  - `undecidedFit`, reached where `ownConversion` fails but the algebra still says "below". That
    takes a bound (`TypeRules.boundOf`), which exists only for `keys` and `field`. A type match's
    bound is B139's open half, and a mapped type has none.
  - `laidOutAlike`, where a computed type standing on both sides is one normal form at every
    instance.

  So including them is inert until B139's type-match half lands.
- **The tripwire is there.** "refuses a type match where only its cases' union is expected (B139)"
  flips from 5001 to accepted when B139 lands. At that point it needs a run at `T = Int` and
  `T = Bool`, which pins `match`.
- **`associated` is unpinned too.** An associated type with a bound reaches `any(…)` through
  conformance, not inclusion.
- **`keys` was not pinned either.** `1f486590`'s "struct parameter's keys" case goes into
  `String` by the base conversion. I added a test that pins it (below).

### Test added

`test/unions/layout-at-instantiation.test.ts`, "puts a struct parameter's keys into an any type
their bound meets, converted per instance": `shown<R>("bb")` for
`fn shown<S is struct>(k: keyof(S)) -> any(Stringable): k` gives `"bb"`. It passes on HEAD, and
fails on the `keys` mutant (5101, as on `2040a7ba`).

### Since round 3

- `undecided` is kept by the tech-lead's ruling, recorded in phases.md §8, so round 1's violation
  2 is closed.
- Spec §8.1 now states that an instantiation keeps the member the body chose, with the
  `tupled<Int>(5)` example. `instantiation.test.ts`' banner is narrowed to match. That closes
  ambiguity 2.
- "Production code shrinks" has no recorded ruling yet. It is outside this round's one item.
