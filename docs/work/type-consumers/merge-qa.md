---
description: end-to-end QA of type-consumers (A1, A2, B, C) at type-algebra 98da12a9 — rows run as programs against 6a51a055, the one spec violation found, golden timing, and root causes; read before fixing the violation or judging the merge
owner: qa
status: active
applies_to: istalang
last_verified: 2026-11-22
last_updated: 2026-11-22
tags: [qa, type-consumers, merge]
---

# Type consumers — merge QA

Verdict: changes required. There is one spec violation. It is pre-existing at `6a51a055`, but
A2's stated rule covers it. Every row in `phases.md` holds through its observation point. The
golden timing is within 10% (+2.9% warm).

## Method

- **Checker and run rows:** I wrote every row as its own program and ran it with `ista check`, and
  with `ista run` where it has a `main`. Each program ran on the baseline (`6a51a055`) and on the
  branch (`98da12a9`), side by side. The programs are mine, varied from the phases' tests (other
  names, types and witnesses), so they don't replay the tests.
- **Editor and flow rows:**
  - the test files carrying them: `test/unions/{case-takes,case-takes-qa,fields-and-keys-through-parts,waiting-on-unknowns}.test.ts`,
    `rules/flow/build/parts.test.ts`, `walk/takes.test.ts`, the field and algebra laws, `not-yet`,
    `answers`, `meet-guarantees`, and `test/type-consumers.test.ts` (12 files, 128 tests, green);
  - `src/editor/language-service/{completion,hover}`.
- **Quick suite:** `npm test`, 357 files, 9288 passed. No full verify was run.

## Rows

| Row | Baseline | Branch |
|---|---|---|
| A2 `first(1, 2)` over `T & Int` | 5001 | runs, `2` |
| A2 `first(1, "a")` | 5001 | 5100 |
| A2 `T - None` analogue | runs, `2` | runs, `2` (green) |
| A2 type match on `T & String` in the generic body (the `case _` value) | checks: a definite no | 5001: not yet |
| A2 type match on `T - None` | 5001 | 5001 (green) |
| A2 instances (`f<String>`, `g<String?>`, `g<Int?>`) | 5001 | `"57false"` |
| B bug 1: `keyof(T - None)`, `(T - None)["a"]`, `keyof({ a: Int } & T)`, `AB`'s `"b"` | 5160 ×4 | runs, `"b4"` |
| B bug 1: unconstrained `x.a` on `T - None` | 5013 | 5013 |
| B bug 7: `T - None` where `S is struct { a: Int }` | 5134 | runs, `3` |
| B preserved: tuple-difference item write, meet field write | 5153 + reason | the same |
| B preserved: write through a struct constraint | checks, runs `9` | the same |
| B preserved: 5152 through `&any(Has)`, `&T`, `T - None` | 5152 ×3 | the same |
| B preserved: `x ?? x` on `T` / on `T?` | 5406 / clean | the same |
| B preserved: union field read (§4.2) | 5013 | 5013 |
| B bug 4: `const (a, b) = t` and `t.0`, recursive `List` item | runs, `405` | runs, `405` (flow IR row: `parts.test.ts`, green) |
| B bug 2 / C bug 3 (editor) | — | green in `fields-and-keys-through-parts`, `case-takes` (includes and excludes) |
| C `(T, Int) - (None, 0)`, `case (none, 0)` | clean | 5422 |
| C repeated unguarded `case Int` on `any(Shows)` / with `if c` first | clean / clean | 5401 / clean |
| C `case 0 \| A` then `case A`, binder `(Int - 0) \| E` | 5401, binder checks | the same |
| C `P{x == 0}`, `P{x == 1}`, `P` reachable | clean | clean |
| C `(Bool, Bool) - (true, true)`: 5422; exhaustive; binder keeps the whole difference | as listed | the same |
| C `Rose`: 5400 `[_, ..._]`; repeated `[]` 5401 | as listed | the same |
| C two array matches of different lengths, both orders | identical witnesses alone and together | the same |
| C `Bool \| String` exhaustive; repeated `case true` 5401 | as listed | the same |

The extra probes also match the baseline: `any(Shows) - Int` with `case Int` (5422), `(Int | String) - 0`,
or-pattern duplicates and their binder, `T? - None` with `case none`, a nested tuple difference,
and runtime matches over a difference, a downcast and alternatives (`"129"`, `"012"`, `"0012"`).

## Spec violation

**V1: a value whose type is a meet over another type parameter is refused where a meet over `T`
is expected** (§8.1; Rule 6, "a value of a meet is a value of each part").

```ista
fn first<T>(x: T & Int, y: T) -> T: y
fn call<U>(v: U & Int, y: U) -> U: first(v, y)   // 5001: Expected T & Int, found U & Int
```

Per §8.1, each argument fits its parameter, and what fits where `T` stands bounds it. `v` bounds
`T` below by `U & Int`, and `y` by `U`, so `T` is `U`. `first<U>(v, y)` checks, and so does the
`T - None` analogue (`v: U - None`). So does `one(v)` for `fn one<T>(x: T & Int)` with a concrete
argument (`1 | 2`), which the branch fixed. Even where inference failed, §8.1 asks for the type
arguments (5100), not a mismatch.

- **Variants:**
  - `fn one<T>(x: T & Int) -> Int` with `call<U>(v: U & Int) -> Int: one(v)`: 5001.
  - `(U & Int) - 0` into `(T & Int) - 0`: 5001.
  - `sum(v)` with `v: ((Int, Int) & T') - (0, 0)` inside a generic: 5001.
- **Status:** the same on `6a51a055`. A2's rule as written ("relating takes a value into a meet
  through each part") covers it, but A2's rows use only concrete arguments.
- **Test added (red):** `test/unions/waiting-on-unknowns.test.ts`, "infers its variable from a
  value of a meet over another type parameter". It is uncommitted.

## Not this feature

`completion/places/grammar/index.test.ts`, "at the declared values of the corpus", failed once
with seed 1518126225. That seed fails identically on `6a51a055` (replayed), so it is pre-existing,
of Q89's kind. Other runs pass on both trees.

## Timing

CPU time of `diagnose` over the 274 golden subjects that check alone (programs, and suites with a
directory project), each tree's own, from `dist`. Each tree ran in two processes of three rounds,
interleaved base, branch, base, branch, at load 4.6–8.3.

| Tree | CPU ms, process 1 | CPU ms, process 2 | Warm (rounds 2–3) mean | Against base |
|---|---|---|---|---|
| base `6a51a055` | 29,736 / 28,244 / 24,633 | 29,657 / 25,411 / 24,251 | 25,635 | — |
| branch `98da12a9` | 29,560 / 25,756 / 24,902 | 32,239 / 28,080 / 26,787 | 26,381 | +2.9% |

Over all six rounds the branch is +3.3%. That is within 10%, and outside the 7–13% band that would
call for a rerun.

## Root causes

**V1 comes from inference relating by the form of one side only.** A2 taught `relate.ts`
(`relatedByParts`) Rule 6 for an *expected* meet: a value goes into each part. It did not teach the
*found* side: a value of `U & Int` is a value of `U` and of `Int`, so for a part that holds no
variable it is enough that one of its parts fits. A found meet therefore reaches the
structural comparison (`sameNormalForm`) and is refused. (This is from reading `relate.ts`, with the
probe results above. I did not step through it.)

The deeper issue is that inference keeps a kind-by-kind second reading of the set rules, beside the
algebra that owns them. Each new form is added to inference as its own case: the computed type
first, then the expected meet. So every form that is not mirrored there falls to a definite no,
which is bug 5's own failure mode, one level down.

The phase design let it through:
- A2's rows tested the rule only with concrete arguments, never with a value of the form on the
  found side.
- The plan's "each changed caller has a row" counts call sites, not the direction of the
  relation.

A law, rather than more rows, would close the class: for every pair of types the algebra relates by
`isBelow`, inference without variables answers the same, over the existing universe kit.
