---
description: merge QA of proposal 21 (type algebra), main...type-algebra at 4ffbbc90 — every behaviour row run end to end as programs, the performance and budget criteria measured, violations with reproductions, tests added, ambiguities
owner: qa
status: draft
applies_to: istalang
last_verified: 2026-11-21
tags: [qa, proposal-21, type-algebra, merge]
---

# Merge QA: type algebra

Diff `main...type-algebra` (`72851af7..4ffbbc90`, 272 commits), worktree `ta-merge-qa`. I read
proposal 21, the plan's criteria and phases.md, and spec §4.1–§4.6, §7.1, §8.1–§8.3, §11.3 and
§11.4, and wrote down what each row should do before I read any code. Every row ran as a program
through the built CLI (`ista check`, `ista run`, `ista fmt`).

```
VERDICT: fail
```

Every row of the proposal's behaviour table holds, and so does every row the plan's criteria name.
The performance and budget criteria hold too. The fail comes from two places where a difference
reaches the run time: a decoder that lets through a value outside its type, and a lowering crash
on a program that checks clean.

## Violations

**1. Rule 6 and §4.2: decoding `A - P` doesn't refuse a value of `P` when `P` is a tuple.** Rule 6
says that decoding an `A - P` decodes an `A` and then refuses a value of `P`. That holds for
`Int - 0`, `String - ""` and `Int - (0 | 1)`. It fails for every right side that is a tuple, at the
top of a field or inside an array or an optional. The program then holds a value its type excludes,
which is unsound: a `match` on it rules out the case that value would reach (§11.4).

```sh
cat > /tmp/v1.ista <<'EOF'
import * as json from 'json'

struct S { code: (Int, Int) - (0, 0) }

live async fn main() -> String:
  match json.parse<S>("{\"code\": [0, 0]}"):
    case Ok(s): "accepted " + json.stringify(s)
    case Err(e): e.message
EOF
node dist/cli/main.js run /tmp/v1.ista
```

- observed: `"accepted {\"code\":[0,0]}"`
- expected: an error, as `struct S { code: Int - 0 }` reading `{"code": 0}` gives
  `"$.code: expected Int - 0, found 0"`.
- The same happens for `(Int, Int) - (0, Int)` reading `[0, 7]`, `(Bool, Bool) - (true, true)`
  reading `[true, true]`, `Array<(Int, Int) - (0, 0)>` reading `[[1,2],[0,0]]`, and
  `((Int, Int) - (0, 0))?` reading `[0, 0]`. `(Int - 0, Int) - (1, 1)` refuses `[0, 1]` through its
  item but accepts `[1, 1]`.

**2. §4.2 ("a value of `A - P` [has the guarantees] of `A`"; "a union is … used through a trait",
§8.2): calling a trait function on a union that holds a difference crashes lowering.** The program
checks clean, then `ista run` throws while lowering. This happens whether the trait function is
called directly (`u.toString()`, a user trait's `u.sh()`), through a generic bound
(`fn bound<T is Stringable>(u: T)` given the union), or in a template (`` `${u}` ``). It doesn't
matter which side the difference is on (`(String - "") | Int`) or what the other member is
(`String`, `Bool`). A difference alone, `(Int - 0)?`, a tuple holding a difference, `==`, a map
key, `includes`, a `match`, and the conversion into `any(Stringable)` all run.

```sh
cat > /tmp/v2.ista <<'EOF'
live async fn main() -> String: show(3)

fn show(u: (Int - 0) | String) -> String: u.toString()
EOF
node dist/cli/main.js check /tmp/v2.ista && node dist/cli/main.js run /tmp/v2.ista
```

- observed: `check` reports nothing. `run` throws `Unreachable: A difference type can't reach
  lowering.` at `TypeTable.reference`, called from `unionLayoutOf` (`lowering/tables/type-table/`).
- expected: `"3"`.

## Ambiguities (reported, not resolved)

1. **A parenthesized single trait.** §8.3 says a parenthesized list of traits after `is` or inside
   `any(…)` is an error, "since parentheses group types and a trait is no type". `any((X & Y))` and
   `T is (X & Y)` are refused (5102). `T is (X)` and `any((X))` are accepted, and
   `traits/constraints.test.ts` asserts the first. The stated reason covers one trait as much as
   two, but "list" could mean two or more. The spec should say which.
2. **Reading an item of a tuple difference.** `t.0` on `t: (Int, Int) - (0, 0)` is refused:
   5200, "(Int, Int) - (0, 0) is not a tuple". `const (a, _) = t` and `case (a, b)` take it apart,
   and on `Int - 0` operators (`code >= 500`) and methods read through the left side. §4.2 lists
   which guarantees a difference has from `A` (sendability, disposability, kind, `==`), but not
   whether its items and fields read through `A`.

   ```sh
   printf 'fn first(t: (Int, Int) - (0, 0)) -> Int: t.0\n' > /tmp/a2.ista
   node dist/cli/main.js check /tmp/a2.ista
   ```

3. **`ista fmt` on a bare `any` whose one name doesn't resolve.** Plan criterion 3 says `ista fmt`
   "leaves a bare `any` whose names don't resolve as written". Spec §8.3 says it rewrites "always
   for one name". The code follows the spec: `any Unknown` becomes `any(Unknown)`, and
   `any Unknown & Other` is left alone. If the plan is stale, nothing needs to change.

## Rows that hold, run as programs

- **Rule 4:** `Box<"s"> | Box<String>`, `(sendable fn() -> Int) | (fn() -> Int)`,
  `Array<Int> | Array<Int?>`, `any(A & B) | any(A)` and `Int | any(Stringable)` print and fit as
  one member, and run. `Int | (Int,)` and `Pixel | { x: Int, y: Int }` stay apart.
- **Rule 5:** the swapped `if` (`"2,3|3,2"`), and `x ?? "b"` on `"a"?` (a `String`).
  `[x, y, z]` over `Int`, `(Int,)` and `((Int,),)` is an `Array<(Int,)>`. B126, both orders, and
  B127 hold.
- **Rules 7–10:** `Result<Int, Never>` with only `Ok`, `b: false` after `case true`, `x is String`
  on `"a"` (5421 always true; runs `true true false`), and `(None,)` (both tests warned always false,
  and they run false). `x ?? 1` on `(None,)` gives 5406. `case 1..=3` and `case 0..9` run for each
  value. `(Never, Int) | Int` is `Int`, `Opt<Never>` and `Tag<Never>` hold values, and
  `let p = 1.0` is a `Float`.
- **Rule 11, B123, B128:** `Slot<Never>` into `Slot<Int>` gives 5001. `let g = f`, then
  `g(plain)`, gives 5001, the same as `f(plain)`.
- **Rule 12:** `show<T is Stringable>` given an `Array<Never>` runs. So do `Keyed` (associated
  type), a marker trait and `Addable<T>`. `Monoid` is refused (5101, "as it runs with no value").
- **Rule 14:** `T is DataKind<"live" | "simple">` is accepted, while `Tagged<"draft" | "sent">` and
  `Producer<"live" | "ista">` give 5131. `==` across unrelated types: `u == true` on `Int | String`,
  `u == "a"` on `Int` and `u == none` on `Int` are warned always false. `Int == String` and
  `Int == P` give 5016, and a parenthesized `(1) == u` counts as a literal. `Future<Never>` fits
  `Future<Int>` of its kind but not one of another kind, and `Future<Int>` doesn't fit
  `Future<Int?>`.
- **Rule 6, syntax and `ista fmt`:** the call-like and bare forms, the precedence examples
  (`Int - 0 - 1` is `Int - (0 | 1)`, `Int - 0?` is `Int - 0`, `Int - -1`),
  `a < Int & String > (1)`, `a < Int - 0 > (1)` and `a < any(B) > (1)` as calls, and
  `a < any(b) > (c)` as comparisons. `keyof(A, B)` and `any(X, Y)` give 2056 with the suggestion,
  `any(X | Y)` gives 2057, and `keyof` is reserved. `ista fmt` writes `(any(X) & T)?`,
  `any(X & Y)?`, `any(X & Y) - Int`, `keyof(S) | Int` and `keyof(S) - "a"`, is idempotent, and
  leaves `any Unknown & Other` alone.
- **Written operators (3b):** `b: Int - 0`, `any(Stringable) - Int`, `any(Stringable) - String`,
  `x: any Stringable & T` (runs `5q3`), and `(fn(Int) -> Int?) & (fn(String) -> Int)` as
  `fn(Int | String) -> Int` all run. The function meet's empty cases are `fn() -> Never`, `Never`
  and `Never`. `Int? - Array<Int>` gives 5140 and `any(Stringable) - Box` gives 5154.
  `(Box<Int> | Int) - Box` is `Int`. A struct field and an enum payload of `Int - 0`, and
  `T - None` at `Int`, run.
- **Patterns (6, 6b):** `rest: any(Stringable) - Int`, `Int - 1 | String` after `case 1`, and
  `Tag<String - "">` (`"str"`) all hold. So does `BoxTag<Box<Int - 0>>`, which is `"other"`, exact.
  Each "can't run" case gives exactly one of 5401, 5421 and 5422. `x is any(X)` and
  `case any(X) as v` run on an `any` value and on a union. `x is String` with `x: T` runs `true`
  at `String` and `false` at `Int`, and a tuple pattern on `(Int, Int) - (0, 0)` selects. The
  equivalent-tuples row runs (`test/unions/equivalent-forms.test.ts`).
- **Inference (7):** `xs.push(1)`, `xs.push(none)` (`Array<Int?>`), `const xs = []` read only by
  `length()`, the pushes then `takes(xs)`, and a lambda's push all run. `fn fresh(): []`,
  `fn append(x: Int, xs = [])` and `fn make()` returning `xs` give 5300 at the literal.
  `includes("a")` then `push(1)` gives 5310 at `push`, with a note at the `includes`.
  `const hold = holder()`, then `hold.it work()` with an ista `work`, runs.
- **Instantiation (8):** `(T,) | (Int?,)`, `{ x: T } | { x: Int? }`, `(Box<T>,) | (Box<Int?>,)` and
  `Array<T> | Array<Int?>` at `T = Int`, `T - None` at `Int?` (as a parameter, a result and a
  field; runs `11`), `Array<T - None>` from a `T?`, and module constants holding a difference
  (`Int - 0`, `Array<Int - 0>`) all run.
- **Ruled correct on reading the spec:** `Inner<List<Int>?>` for `case List<infer T>?: T` is
  `"none"`, since a union subject distributes (§4.6). `if x is 1` doesn't narrow `x`, since
  narrowing is proposal 19's.

Filed already and seen again: B159 (`g((false, true))` into `(Bool, Bool) - (true, true)` gives
5001, found `(_, _)`).

## Measured

**Performance (criterion 4).** I measured CPU time of `diagnose` over every golden subject that
checks on its own: the corpus, regressions, amended, spec examples, FormBuilder, and the suites
with a directory project. That is 273 subjects on main and 274 on the branch, each tree's own,
through its own sources. Each tree ran in two processes of three rounds, with main and the branch
interleaved. The machine was loaded (other agents' suites, load 9–30), with lozo's agreement.

| Tree | CPU ms, process 1 | CPU ms, process 2 | Warm (rounds 2–3) mean | Against main |
| --- | --- | --- | --- | --- |
| main `72851af7` | 27,816 / 25,798 / 26,303 | 27,211 / 24,996 / 23,218 | 25,079 | — |
| branch `4ffbbc90` | 31,880 / 24,050 / 23,977 | 27,688 / 23,602 / 25,431 | 24,265 | −3.2% |

Over all six rounds, the branch is +0.8%. Either way it is within 10%, and outside the 7–13% band
that would call for a rerun on an idle machine.

**`budgetAnswer` (criterion 4).** I counted reads of `budgetAnswer` in a copy of the branch whose
constant counts its property reads. The count fires on a known 5381 case (8 reads). It found
0 reads over the 274 golden subjects and 0 over all 361 `test/corpus` files, the invalid ones
included.

## Tests added

- `src/compiler/lowering/synthesized/boundary/difference-codec.test.ts`, "refuses a value a tuple on
  its right side holds" (4 cases). These cover violation 1 and fail today. `parsed` now takes the
  field's type.
- `test/unions/written-operators.test.ts`, "calls a trait function on a union holding it as a
  member, as on its left side". This covers violation 2: directly, through a generic bound and in a
  template. It fails today.
- `test/unions/relations.test.ts`, B123: the row as written (`Slot<Never>` into `Slot<Int>`, a
  handle). Only `Cell` was tested before. It passes.

## Full suite

`npx vitest run` (the full suite, goldens, sweeps and FormBuilder included) at `4ffbbc90` with the
tests above: 19,032 passed and 6 failed. Five of the failures are the new tests for violations 1
and 2. The sixth is `types/identity/recursive-types.test.ts`, "substitutes then closes as it closes
then substitutes, never past a trait object binding Self". That is B152, already filed; this run
failed at seed -1464729928, path `252:2:0:1:1:2:3:3:3:3:5:5:5:6:5:5:5:15:5:8:7:7:5`.
`tsc -p tsconfig.json` and Biome pass on the edited tests.

## Uncovered

- The structural criteria (variance in its two tables, one walker, the deleted units, the four
  deferred `true`s, the error type, the record sweep) were examined by each phase's QA and review.
  This QA checked only that 5108, 5434, `sameType`, `sameMark`, `Placeholder`, `mergedInto` and the
  `instantiated` fit kind are gone, and that the probe-purity, shuffled-order and hover tests exist.
- Proposal 20's names (`(q: Int, r: Int)`) don't parse yet, so Rule 1's names bullet can't be run.

## Round 2 (`dcf28b2a`)

```
VERDICT: pass
```

The merge fixes are `4ffbbc90..dcf28b2a`. I reset the worktree to `dcf28b2a`, rebuilt it, and
reran every round-1 program through the CLI. The lead ruled on the three ambiguities: a
parenthesized single trait is refused; a difference's items and fields read through its left
side; and the spec is right about `ista fmt`, the plan is stale.

### Round 1's violations

- **1 is fixed.** Reading `{"code": [0, 0]}` into `(Int, Int) - (0, 0)` now gives
  `$.code: expected (Int, Int) - (0, 0), found [0,0]`. Every tuple right side is refused: in a field,
  inside an array and inside an optional (`j02`, `j04`). `(Int - 0, Int) - (1, 1)` refuses both
  `[0, 1]` and `[1, 1]`.
- **2 is fixed.** `show(u: (Int - 0) | String)` with `u.toString()` runs `"3"`, and so do the call
  through a generic bound, a user trait and a template. The module-constant union that crashed
  runs too (`g01`: `341206710532`).

### The rulings

- **1 holds.** `T is (X)` and `any((X))` give 5102, as the list forms do. Covered in
  `types/written/type-operators.test.ts`.
- **2 holds.** `t.0 + t.1` on `(Int, Int) - (0, 0)` and `t.0.1` on a nested tuple difference read
  through the left side. So do the fields of `P? - None`, `Box<Int>? - None`, `Array<Int>? - None`,
  and `T? - None` for `T is struct { a: Int }`.
- **3:** the code already follows §8.3.

The new spec text holds as well. `-` makes a type parameter invariant (`D<Int>` into `D<Int?>`
gives 5001, and `gives T` over `T - None` gives 5262), and a field both sides of a meet require
reads as their meet (`x.take` is `fn(Int | String) -> Int`).

### Every other row

Each program gives the same codes and output as in round 1.

### Ambiguity, reported and not counted

The ruling names a difference's items and fields. It doesn't say whether a meet's do. `x.0` on
`x: (Int, Int) & T` gives 5200, "(Int, Int) & T is not a tuple". §4.2 reads "a field both sides
require" as the meet, but says nothing of an item or field only one side has. A value of a meet is
a value of `(Int, Int)`, so reading through that side would be consistent with ruling 2.

```sh
printf 'fn n<T>(x: (Int, Int) & T) -> Int: x.0\n' > /tmp/meet-item.ista
node dist/cli/main.js check /tmp/meet-item.ista
```

### Measured

**Performance.** Same method as round 1: interleaved, two processes of three rounds each, at load
5 to 14.

| Tree | CPU ms, process 1 | CPU ms, process 2 | Warm (rounds 2–3) mean | Against main |
| --- | --- | --- | --- | --- |
| main `72851af7` | 24,660 / 22,680 / 21,200 | 24,988 / 22,637 / 21,318 | 21,959 | — |
| branch `dcf28b2a` | 24,406 / 21,002 / 21,194 | 26,300 / 20,861 / 22,186 | 21,311 | −3.0% |

Over all six rounds the branch is −1.1%. That is within 10%.

**`budgetAnswer`.** I used a counting copy of `dcf28b2a`. It fires on the known 5381 case (8
reads). It counts 0 reads over the 274 golden subjects and 0 over all 361 `test/corpus` files.

### Full suite

`npx vitest run` at `dcf28b2a`, with round 1's tests on the branch: 433 files and 19,062 tests
passed, 0 failed. That includes goldens, sweeps and FormBuilder. B152's sampled property passed
this run.

### Test added

`test/unions/written-operators.test.ts`, "reads a field through its left side's struct, a generic
one and a nested tuple's item". This is ruling 2's fields half: `P? - None`, `Box<Int>? - None`
and `t.0.1`. The existing test covered items only. It passes.

## Round 3 (`ab61df23`)

```
VERDICT: pass
```

This round checks the lead's ruling on round 2's ambiguity, now built (`2ed8e6ca..ab61df23`),
against §4.2's new text. Each row below is a program, checked and run through the CLI.

### Rows that hold

- **A meet's items and fields read through its parts.**
  - `x.0 + x.1` on `(Int, Int) & T` and `x.b` on `P & T` read through the part.
  - `x.a` on `{ a: Int? } & T` is an `Int?`, and `x.1` on `(Int, String?) & T` a `String?`. Each
    shows in 5001's "found".
  - On `{ a: Int? } & { a: Int, b: String } & T`, the parts meet: `x.a` is an `Int`.
  - Run at instances, the reads give `(1, 2)` → `3`, `T = { a: Int }` → `3`, and
    `T = { a: Int? }` holding `none` → `none`.
- **A part of no such form tells nothing.**
  - `x.0` on `T & any(Stringable)` gives 5200.
  - `x.2` on `(Int, Int) & T` gives 5201.
  - `x.z` on `{ a: Int } & T` gives 5013.
- **Through a meet, items and fields are read only.**
  - Writing `y.0` on a `(Int, Int) & T`, or `y.a` on `{ a: Int? } & T` or `P & T`, gives 5153.
  - Where a struct constraint names the field (`T is struct { a: Int }`), the write is accepted
    and runs (`7`).
- **A difference whose right side holds a tuple is read only.**
  - Writing `u.0` on `(Int, Int) - (0, 0)` gives 5153.
  - On `((Int, Int), String) - ((0, 0), "")`, writing `u.0.1` and `u.1` gives 5153 each.
  - Writing `u.1` on `(Int, Int) - (0, Int)` gives 5153.
  - Writing a field of `P? - None` is accepted and runs (`3`), since its right side holds no
    tuple. So is `u.1` on `(Int - 0, Int)`, a tuple holding a difference, which runs (`11`).
    Writing `0` into its `u.0` gives 5001.
- **`let` keeps a difference's right side.**
  - `let d = c` for `c: Int - 0` keeps `Int - 0`, so `d = 0` gives 5001.
  - It keeps `String - ""`, `(Int, Int) - (0, 0)` and `T - None` too.
  - `(Int | "a") - 0` becomes `Int - 0 | "a"`.
  - `("a" | "b") - "b"` reduces to `"a"`, which widens to `String`: `d = "zz"` runs.
- **Round 1 and 2 tests are still on the branch.** The meet rows moved to
  `test/unions/meets.test.ts`, and 5153 has tests there and in `written-operators.test.ts`.

### Ambiguity, reported and not counted (not new to this branch)

Does a `let` widen a union holding literals? §7.1 says a `let` widens "a literal type to its
base", and §4.3 says it widens "in each part as the part's variance allows", listing items,
fields and results. It doesn't say whether a union's member counts as a part.

- A lone literal type widens: `let d = c` for `c: "a"` takes `"zz"`.
- A tuple's item widens: `("a", Int)` takes `("zz", 1)`. Main refused this; it is new with
  Rule 11.
- A union does not widen: `"a" | "b"` and `Int | "a"` refuse `"zz"`.
- Main gives the same for the unions, so this is not a regression. The difference
  `(Int | "a") - 0` follows the union reading: it keeps `"a"`.

```sh
printf 'fn f(c: "a" | "b") -> Int:\n  let d = c\n  d = "zz"\n  0\n' > /tmp/let-union.ista
node dist/cli/main.js check /tmp/let-union.ista
```

### Not rerun

The lead said no performance rerun was needed and runs the full suite. I added no test this
round: the branch's own tests cover every row above.
