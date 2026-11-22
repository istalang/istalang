---
description: end-to-end QA of type-consumers (A1, A2, B, C, follow-up D) — rounds 1–3 (V1, V2) and round 4 at c367084b (approve); rows run as programs against 6a51a055, golden timing, root causes; read before judging the merge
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

---

# Round 2 — `a47b17f9`

Verdict: **approve**. There is no spec violation. V1 is fixed, and the B168 fix holds. Every row
in `phases.md` (as amended for A2) holds through its observation point. The golden timing is within
10%: about 0% at low load.

## Method

- **Rows:** the same programs as round 1, plus 22 new ones (`w-*`) for the amended A2 rule, V1's
  variants, B168, overloads, receivers and results. Each ran with `ista check`/`ista run` on
  `6a51a055` and on `a47b17f9`.
- **Tests:** the row, law and editor files (`test/unions/{case-takes*,fields-and-keys-through-parts,waiting-on-unknowns}`,
  `test/type-consumers.test.ts`, `rules/flow/build/parts.test.ts`, `walk/takes.test.ts`,
  `types/{inference,fitting/fit,algebra}/`, editor `completion` and `hover`): 35 files, 590 tests,
  green.
- **Quick suite:** `npm test`, 359 files: 9312 passed, 1 expected fail, 1 skipped. No full verify
  was run.
- **Q1 and nit 3** are structural, so the C rows below (unchanged from the baseline where expected)
  and `walk/takes.test.ts` cover them.

## Rows

Every round-1 row gives the same result as at `98da12a9`, except where the A2 amendment
(§4.2: "neither infers a type argument") changes the expected result:

| Row | Baseline | Branch | §4.2 reading |
|---|---|---|---|
| `first(1, "a")` | 5001 | 5001 | `y` gives `T = String`; `1` is no `String & Int` |
| `only(1)` over `T & Int` / `T - None` | 5001 / runs | 5100 / 5100 | nothing else gives `T` |
| `one(v)`, `v: U & Int` or `1 \| 2`; `sum(v)` over `((Int, Int) - (0, 0)) & T` | 5001 | 5100 | the same |
| `get(S{a: 7})` into `({ a: Int } & T) - None` | 5002 | 5100 | the same |
| `only<Int>(1)` | runs `0` | runs `0` | written |

| New row | Baseline | Branch |
|---|---|---|
| V1 `first(v, y)`; parameters swapped; `(U & Int) - 0` into `(T & Int) - 0` | 5001 ×3 | clean ×3 |
| `fn f<T>(x: T & Int) / fn f(x: Int?)`, `f(1)`; with `y: T` given | runs `1` / `1` | the same |
| receiver `1.m(2)` with `self: T - None` | runs `2` | the same |
| result `T & Int` once `y` gives `T` (`r(4, 5)`) | 5001 ("Expected Int, found Int") | runs `5` |
| result `T - None`; result into `String` with `T = String` | runs `5`; 5001 | the same |
| B168 `f((0,))` into `Int - 0`; `f((0,), 1)` into `T - 0` | runs `0` ×2 (unsound) | 5001 ×2 |
| B168 `t: (Int,)` into `Int - 0`; `f(0)` into `(Int,) - (0,)` | clean; runs `0` | 5001; 5001 |
| `f((none,))` into `Int? - None` | 5001 | 5001 |
| C rows (5422 open part, 5401 repeated downcast, guarded one clean, the rest as listed in round 1) | as round 1 | the same |

## Not a violation: literals converted into a difference (Q110, B159)

The B168 fix tests the value a conversion leaves, and a literal reaches that test widened. So two
literal programs that ran on the baseline (by the unsound path) are now refused:

- `f((1,))` and `const a: Int - 0 = (1,)` for `Int - 0`, which is Q110 exactly;
- `f(3)` and `const b: (Int,) - (0,) = 3` for `(Int,) - (0,)` (tupling: "found Int"). This is the
  mirror direction, which Q110 doesn't name.

`const c: (Int,) - (0,) = (3,)`, with no conversion at all, is refused on both trees. That is B159.
§4.3 leaves the literal's type unspecified here (Q110), so this isn't a violation. Q110 should list
the tupling direction too, and be decided together with B159: they are one question.

## Timing

The same method as round 1: CPU ms of `diagnose` over the 274 subjects, each tree from its own
`dist`, three rounds per process, interleaved base, branch per pair.

| Pair | Load | Base | Branch | Branch mean against base |
|---|---|---|---|---|
| 1 | 37 | 37,868 / 25,929 / 30,887 | 39,823 / 30,112 / 24,704 | 0.0% |
| 2 | 36–42 | 29,865 / 37,253 / 37,569 | 45,549 / 39,941 / 39,036 | +19.0% |
| 3 | 38–39 | 46,593 / 34,741 / 24,074 | 29,670 / 24,694 / 23,851 | −25.8% |
| 4 | 8–16 | 28,364 / 24,226 / 23,614 | 28,466 / 24,641 / 23,911 | +1.1% |
| 5 | 4–5 | 28,242 / 24,323 / 24,480 | 28,616 / 24,309 / 23,543 | −0.7% |
| 6 | 4 | 28,245 / 24,263 / 23,475 | 28,428 / 24,253 / 23,695 | +0.5% |

Pairs 1–3 ran at load 36–42 and swing ±26%, so they decide nothing. Pairs 4–6 ran at load ≤16.
There, warm (rounds 2–3) is 24,064 ms on base and 24,059 ms on the branch: **0.0%**. Over all 36
rounds the branch is −1.3%, and +0.3% by minimum. That is within 10%.

## Root causes

**V1's fix is a spec reading, not a new case.** Round 1 traced V1 to inference relating only an
expected meet by its parts. The fix instead follows §4.2's "neither infers a type argument": a meet
or difference over an unknown answers not yet and waits for another argument. One rule replaces
the per-form mirroring, and it closed every V1 variant, swapped order included. That is the
direction round 1 asked for. The inference and difference laws over the universe kit
(`inference-laws.test.ts`, `difference-laws.test.ts`) now pin the class, and the B168 unsoundness
was found by one of them. That a law found a pre-existing bug the rows never reached supports the
round-1 recommendation: laws over the universe catch this class, rows don't.

**A literal is judged against a difference after it has lost its literal type.** Q110, B159 and the
two refusals above share one cause. A literal is open (Rule 3) while it is fitted, and any step
between it and the difference's test widens it before the test asks whether it is apart from what
the difference takes out: a tuple around it, an untupling or a tupling. Only a bare literal
fitted straight into `Int - 0` keeps its type. B168's fix was right to move the test after the
conversion, but that widened the reach of this cause. The fix belongs in one place: settle a
literal's type before a difference tests it, or carry the literal type through `convertedValueOf`.
Patching each conversion would not fix it. That needs the spec decision Q110 asks for first.

**The A2 rule changed three times inside one feature.** It went from "relates through each part"
(the plan), to "relates found and expected by parts" (the V1 suggestion), to "infers nothing"
(§4.2, already in the spec). §4.2's sentence was in the spec before A2 was planned. The plan read
Rule 6 ("a value of a meet is a value of each part") as an inference rule without checking §4.2.
That is a process gap: the plan review rounds, round 1 here included, did not catch it either. A
plan that adds an inference path should cite the spec paragraph that grants it.

---

# Round 3 — `637152b45` (follow-up D)

Verdict: **changes required**. There is one spec violation, V2: D4's own sentence fails where a
literal is a call's argument. The tracker already notes that form under B159, which is out of
scope, so the choice is the tech lead's: fix it, or narrow §4.3's sentence until B159 lands. Apart
from V2, D1–D7 hold as `plan.md` states them. Rounds 1–2's rows change only where D1 or D4 reverse
them. The golden timing passes, at about +5%, up from 0.0% in round 2.

## Method

- **Rows:** every program from rounds 1–2, plus 53 new ones (`d*`, `e-*`) for D1–D7, run on
  `6a51a055` and `637152b45`.
- **Tests:** `test/unions`, `declarations/functions/clashes`, `patterns/walk`, `resolution`,
  `types`, `rules/flow/build/parts`, `test/type-consumers.test.ts`, editor `completion` and
  `hover`: 108 files, 1581 passed, run four times. One run failed: `recursive-types.test.ts`
  "substitutes then closes…", seed -75588454. That seed fails identically on `6a51a055`, so it is
  pre-existing; B164's class.
- **Quick suite:** `npm test`, 9394 passed, 1 expected fail, 1 skipped. No full verify was run.

## Rows

| D | Row | Baseline | Branch |
|---|---|---|---|
| D1 | `only(1)` for `T & Int` (returns `T`) | 5001 | runs `1` |
| D1 | `only(1)` for `T - None`; `nz(5)` / `nz(0)` for `T - 0` | runs `1`; runs `5` / 5001 | the same |
| D1 | `Int?` into `T - None`; `Array<Int?>` into `Array<T - None>`; `Array<Int?>` into `Array<T & Int>` | 5001 | 5001 |
| D1 | `Cell<T & Int>` given `Cell{v: 4}` and a `Cell<Int>`; `Array<T & Int>` given an `Array<Int>` | 5002 / 5001 | clean, runs `4` |
| D1 | `fn(T & Int) -> Int` given `inc`, alone | 5100 | runs |
| D1 | V1 `first(v, y)`; `one(v)` for `v: U & Int` | 5001 | clean |
| D1 | `first(1, "a")`; `r("a", 1)` (bounds `Int` and `String`) | 5001 | 5100 |
| D1 | `get(S{a: 7})` into `({ a: Int } & T) - None` | 5002 | 5001 (§5.2: `{ a: Int } & S` is empty) |
| D2 | `T & Int` beside `U`: `f(1)`, `f("a")` | `"11"` | `"01"` |
| D2 | `Array<T>` beside `U`; `T is Stringable` beside `U` (`f(1)`, a function) | 5105 at the declarations | `"01"`, `"01"` |
| D2 | `T & Int` beside `U & Int?`: `f(1)`, `f(none)` | 5002 | `"01"` |
| D2 | `T is Stringable` alone, given a function | 5101 | 5101 |
| D2 | `T` / `T?`, `Array<T>` / `Array<T?>` clash; concrete `Int` beats `T & Int` | 5105; runs `1` | the same |
| D3 | `T & (Int,)` beside `Int?`, `f(1)` | runs `1` | runs `1` |
| D4 | `3` into `(Int,) - (0,)`; `0` there | runs `3`; runs `0` (unsound) | runs `3`; 5001 |
| D4 | `const a: Int - 0 = (1,)`, `const b: (Int,) - (0,) = 3`; return `(1,)` as `Int - 0`, `3` as `(Int,) - (0,)` | clean | clean |
| D4 | **`f((1,))` into `Int - 0`; `f(("a",))` into `String - ""`; `only((1,), 2)` into `T - 0`** | runs (unsound path) | **5001** (V2) |
| D4 | **`(1,).m()` for `self: Int - 0`** | runs `1` | **5214, "has no field or method"** (V2) |
| D4 | `f((0,))` into `Int - 0`; `t: (Int,)` into `Int - 0` | runs `0`; clean | 5001; 5001 |
| D4 | `f(([],))` for `Array<Int>`; `f((1,))` into `Int`; `v: 1 \| 2` into `(Int,)`; `(1 \| 2,)` into `Int` | runs; runs; 5001; 5001 | the same |
| D5 | `T & U`, both `struct { a: Int }`, into `S is struct { a: Int }`; `T & A1` | 5134 | clean, runs `3` |
| D5 | `T & { a: 1 }`; `T & U`, `U` unconstrained; a constraint naming other fields | 5134 | 5134 |
| D5 | write `y.a` through `T & U`: both constrained / `U` unconstrained | clean / clean | clean / 5153 |
| D6 | `case T` then `case Int` on `T \| Int` | 5400, 5422 | no warning, runs `"121"` |
| D6 | `case T` on `any(Shows)`; on an `Int` (`f<0 \| 1>(7)`) | 5155; 5402 | runs `"121"`; runs `"1212"` |
| D6 | `case T` twice; `case T` alone on `T \| Int` | 5400, 5422 | 5401; 5400 |
| D7 | `const d: any(Describe) = m`, `m: Int?`: `5`, `none` | 5101 | `"maybemaybe"` |
| D7 | `g<Int?>(5)`, `g<Int?>(none)`, `g(5)` | runs | `"maybemaybeint"` (no crash) |
| D7 | `case Int` through that `any`: `5`, `none` | 5101 | `"Iother"` |
| D7 | `Int?` into `any(Describe)?`; `Int \| String` into `any(Describe)` | `"intN"`; `"intstr"` | the same |
| D7 | `any(Describe) & Int?` is `Int`; `h(none)`; `None` alone into `any(Describe)` | clean; 5001; 5101 | the same |

The changes against round 2 are exactly D1's and D4's: `only(1)`, `one(v)`, `z-meet-*` and
`b-meet-diff-items` now infer (`"read 3 refused"`), `3` into `(Int,) - (0,)` runs, and
`first(1, "a")` gives 5100.

## Spec violation

**V2: a one-element tuple literal given as a call's argument loses its literal type** (§4.3, as D4
wrote it: "`(1,)` into `Int - 0`"; §4.5: "`(1,)` keeps `1` where an `Int - 0` is").

```ista
fn f(x: Int - 0) -> Int: x
fn main2() -> Int: f((1,))       // 5001: Expected Int - 0, found (_,)
fn m(self: Int - 0) -> Int: self
fn main3() -> Int: (1,).m()      // 5214: (Int,) has no field or method 'm'
```

The same value checks as a `const` with a written type and as a returned value. Only an argument
fails: plain, generic (`only((1,), 2)` for `x: T - 0, y: T`, "found (Int,)") and receiver. The
receiver form also misreports: it says there is no such method, though there is one. `plan.md`
D4's row names this form ("`(1,)` into `Int - 0` … pass"), and the spec sentence has no
qualification. `e83cea64` closed Q110 and moved the call form to B159. That keeps the tracker
consistent, but D4's acceptance and §4.3 are not met as written. Before follow-up D the baseline
ran these programs by the unsound path that B168 closed.

## Not this feature, but stale

`phases.md` A2 still states the round-2 rule and rows, which D1 reversed: "infers no type argument
(§4.2) … else 5100", "`first(1, "a")` 5001, `only(1)` through a meet or difference 5100". So does
`plan.md`'s A2 paragraph ("infers nothing (§4.2)"). Merge acceptance reads those rows, so two of
them now fail by design. Amend them to D1.

## Timing

The same method: CPU ms of `diagnose` over the 274 subjects, each tree from its own `dist`, three
rounds per process. There were 10 pairs, at load 4.8–87, with pairs 5–7 and 9 running the branch
first.

| Pair | Load base / branch | Base | Branch | Warm, branch against base |
|---|---|---|---|---|
| 1 | 73 / 87 | 50,814 / 40,536 / 38,613 | 41,310 / 26,516 / 24,811 | −35.3% |
| 2 | 33 / 26 | 30,938 / 26,357 / 31,975 | 41,150 / 26,827 / 33,489 | +3.4% |
| 3 | 28 / 38 | 49,915 / 41,167 / 33,940 | 49,206 / 44,881 / 41,635 | +15.3% |
| 4 | 48 / 29 | 44,491 / 33,298 / 24,895 | 30,624 / 32,711 / 38,828 | +22.8% |
| 5 | 24 / 40 | 30,970 / 27,000 / 26,660 | 41,619 / 26,834 / 25,935 | −1.7% |
| 6 | 9 / 15 | 31,013 / 26,024 / 24,219 | 30,002 / 26,427 / 26,437 | +5.2% |
| 7 | 6 / 7 | 29,860 / 25,613 / 25,437 | 30,652 / 28,600 / 27,115 | +9.1% |
| 8 | 5 / 6 | 29,665 / 26,904 / 25,917 | 30,892 / 27,940 / 26,684 | +3.4% |
| 9 | 12 / 5 | 30,276 / 27,425 / 26,403 | 41,500 / 29,668 / 25,210 | +2.0% |
| 10 | 9 / 7 | 31,050 / 27,338 / 26,602 | 33,339 / 31,146 / 33,767 | +20.3% |

- **All 60 rounds:** +3.2% (warm +3.3%).
- **By minimum:** 24,219 against 24,811 ms, +2.4%.
- **The five low-load pairs (6–10):** the median pair is **+5.2%**. The aggregate is +8.1%, but
  pair 10's branch process alone climbed to 33,767 ms in its third round.

That is within 10%. Round 2 measured 0.0% at low load, so follow-up D costs about 3–5%. The margin
is narrower than it was; a run on a quiet machine would firm up the number.

## Root causes

**V2 comes from a call typing its arguments before it knows what each is expected to be.** A
`const` or a `return` has the expected type in hand, so the literal is fitted against it and keeps
`1`. A call first types its arguments for choosing and inference. The literal is then open (Rule 3)
or widened, and the conversion's value is tested against the difference while still open, so the
test fails instead of settling the literal (B159's mechanism). D4 fixed the path that had an
expected type. The receiver's 5214 suggests the same thing one step earlier (read from the symptom, not traced): the method search filters
candidates by the receiver's widened type, `(Int,)`, before any conversion is considered. That
makes it a second kind of diagnostic for one cause. The fix is one place: let a literal argument
settle against the candidate's parameter type, as the `const` path does. Patching each conversion
in turn would not fix it. That is B159's fix, so D4 and B159 cannot really be separated.

**Follow-up D reversed decisions inside the feature, and the docs did not follow.** A2 was amended
twice in round 2 ("infers nothing", §4.2), then D1 reversed it on a least-surprise rule. The spec
moved each time, but `phases.md` and `plan.md` A2 kept the middle state. Nothing ties a row in
`phases.md` to the spec sentence it tests. So a reversal that edits the spec and the tests leaves
the acceptance rows behind, and a merge QA reading them finds rows that fail by design.

**The least-surprise rule moved complexity into overload choice.** D1, D2 and D7 each widen what
matches: inference through meets, generic specificity, unions converting whole. Witness search now
judges bounds inside the search (B177, B178). The timing moving from 0% to about +5% is that cost.
Ranking generic candidates as declared means trial instantiation and bound checks per candidate
pair. It is within budget now, but it scales with overload sets, and B178 is still open. A
benchmark of overload-heavy subjects (std `Optional`/`Array` methods) belongs with B178's fix
before more rules land in `choice.ts`.

---

# Round 4 — `c367084b`

Verdict: **approve**. There is no spec violation. V2 is fixed, and D8 holds as `plan.md` states
it. Rows from rounds 1–3 change only where V2's fix or D8 says they should. The golden timing is
within 10%: +2.1% across the low-load pairs, +3.0% as the median of 12 pairs.

## Method

- **Rows:** every program from rounds 1–3, plus 28 new ones (`f-*` for V2 and the B159 forms D4's
  spec now names, `g-*` for D8), on `6a51a055` and `c367084b`.
- **Tests:** `test/unions`, `checker/declarations`, `patterns/walk`, `resolution`, `types`,
  `rules/flow/build/parts`, `lowering/values`, `test/type-consumers.test.ts`, editor `completion`
  and `hover`: 109 files, 1623 passed, twice, green.
- **Quick suite:** `npm test`, 362 files: 9437 passed, 1 expected fail, 1 skipped. No full verify
  was run.

## Rows

Changes against round 3, every one as V2's fix or D8 says:

| Row | Round 3 | Round 4 |
|---|---|---|
| `f((1,))` into `Int - 0`; `f(("a",))` into `String - ""`; `only((1,), 2)` / `f((5,), 1)` into `T - 0` | 5001 | runs `1`; `"a"`; `1` / `5` |
| `(1,).m()` for `self: Int - 0` | 5214 | runs `1` |
| `const d: any(Describe) = m`, `describe(Int)` beside `describe(Int?)`: `5`, `none` | `"maybemaybe"` | `"intmaybe"` (the member's own function) |
| `any(Describe) & Int?` returned as `Int` | clean | 5001 (it is `Int?` now) |
| `None` alone into `any(Describe)`, `describe(Int?)` declared | 5101 | clean |

| New row | Baseline | Branch |
|---|---|---|
| `(1, 2)` into `(Int, Int) - (0, 0)`: call, `const`, generic `T - (0, 0)`, meet `(Int, Int) & T` given `(3, 4)` | 5001 | runs / clean |
| `(0, 0)` there; `(x, 2)` there (B159 as narrowed) | 5001; 5001 | 5001; 5001 |
| `(1, 2)` into `((Int, Int) - (0, 0)) \| String`; `((1,), 2)` into `((Int,), Int) - ((0,), 0)` | 5001 | runs `1`; runs `2` |
| `f((1,))` with `f(Int - 0)` beside `f(String)`; `f((0,))` there | runs `"19"`; clean (unsound) | `"19"`; 5001 |
| `(1,).m()` with `m(self: (Int,))` beside `m(self: Int - 0)` (own type first) | runs `1` | runs `1` |
| `(0,).m()` for `self: Int - 0`; `3.m()` for `self: (Int,) - (0,)` | clean; runs `3` | 5214; runs `3` |
| D8 `m.describe()` statically on `m: Int?` (5) | — | `"maybe"` (`conv`: `"int,maybe,maybe"`) |
| D8 `==` and map keys: `5` from `Int?` against `5` from `Int`; `none` against `5` | 5101 | `true`, one key; `false`, two keys |
| D8 `case Int` / `case None` through `any(Describe)`, `5`, `none` | 5101, 5422 | `"IN"` |
| D8 `describe(Int?)` beside `describe(String?)` | clean | 5141; with `describe(None)` added: `"abn"` |
| D8 `describe(Int?)` beside `describe(Int \| String \| None)`: `5`, `"s"`, `none` | 5101 | `"narrow,wide,narrow"` |
| D8 `g(5)`, `g<Int?>(none)` for `T is Describe`, only `describe(Int?)` | 5101 | `"maybemaybe"` |
| D8 recursive `List = (Int, List) \| None` covering `None` | 5101 | `"list"` |
| D8 `describe<T>(self: T?)` alone, `None` into `any(Describe)` | 5100 | 5100 (refused, see below) |
| D8 `any(Describe & Stringable)` given an `Int?` | 5101 (`None` isn't `Stringable`) | the same |

## Not violations

- **`describe<T>(self: T?)` alone, `none` into `any(Describe)`, is refused with 5100** ("Can't infer
  'T' for 'describe'"), not 5101 ("None doesn't satisfy Describe"). §8.2 says that function covers
  no member, so refusing is right, but the message points at inference, not at conformance. It is
  the same on the baseline.
- **A literal receiver its methods refuse reports 5214** ("(Int,) has no field or method 'm'"),
  where an argument reports 5001 with the expected type. `0.m()` on a plain `Int` reports the same,
  so this is how receivers report everywhere, not new here.
- **`plan.md`'s D8 row has a fourth cell.** The text after the first "| B" ("A member with no
  function of its own…") renders as an extra column, which the header doesn't have. "Out of scope"
  still lists B159, though D4 and V2's fix took part of it; the tracker narrows B159 correctly.

## Timing

The same method, 12 pairs, alternating which tree runs first, at load 5–85.

| Pair | First | Load base / branch | Base | Branch | Warm, branch against base |
|---|---|---|---|---|---|
| 1 | base | 23 / 15 | 32,145 / 28,414 / 27,250 | 41,479 / 38,218 / 28,438 | +19.7% |
| 2 | branch | 16 / 29 | 32,016 / 28,686 / 29,166 | 36,089 / 31,520 / 29,154 | +4.9% |
| 3 | base | 14 / 8 | 33,009 / 28,075 / 28,077 | 31,630 / 27,761 / 27,433 | −1.7% |
| 4 | branch | 22 / 8 | 48,340 / 38,856 / 35,489 | 36,021 / 33,250 / 42,496 | +1.9% |
| 5 | base | 80 / 85 | 45,837 / 42,374 / 43,003 | 49,342 / 44,159 / 45,781 | +5.3% |
| 6 | branch | 57 / 55 | 40,451 / 26,771 / 25,556 | 50,978 / 44,065 / 40,410 | +61.4% |
| 7 | base | 21 / 12 | 30,118 / 27,787 / 26,140 | 33,536 / 26,883 / 26,009 | −1.9% |
| 8 | branch | 8 / 11 | 30,930 / 27,365 / 26,672 | 33,519 / 28,948 / 27,211 | +3.9% |
| 9 | base | 5 / 7 | 30,351 / 27,361 / 25,759 | 31,461 / 27,392 / 26,817 | +2.1% |
| 10 | branch | 36 / 5 | 41,173 / 34,334 / 25,909 | 41,946 / 36,717 / 36,576 | +21.7% |
| 11 | base | 27 / 35 | 41,831 / 39,525 / 25,993 | 31,395 / 28,744 / 26,162 | −16.2% |
| 12 | branch | 16 / 16 | 42,550 / 39,615 / 32,344 | 32,076 / 27,135 / 26,405 | −25.6% |

- **Low-load pairs (both ≤16: 3, 8, 9):** −1.7%, +3.9%, +2.1%; the median is **+2.1%**.
- **All 12 pairs:** the median pair is +3.0%; by minimum, 25,556 against 26,009 ms, +1.8%.
- **Aggregates the outlier pairs (1, 6, 10) skew:** warm +5.0%, all rounds +3.2%.

That is within 10%, in line with round 3's estimate of about +3–5% for follow-up D.

## Root causes

**V2 is fixed in the one place that owns it.** An argument or receiver written of literals is now
typed by the parameter once the function is chosen (`written-literals.ts`, `argument-fit.ts`). That
is the same path a `const` takes, so the call, the generic call, the receiver and the tuple of
literals all came right at once. The overload with `f(String)` beside `f(Int - 0)` shows the order
is right: choose, then type. That is the direction round 3 asked for. It also closed most of B159,
which the plan had put out of scope. The feature's own spec sentence pulled it in, so "out of
scope" there was a statement about effort, not a real boundary.

**D7 and D8 reversed each other in a day.** "Membership stays per member, so `any(Describe) & Int?`
is `Int`" (D7) became "`Int?`" (D8). §8.2 and §8.3 were rewritten twice, and lowering's per-union
holdings were built and then deleted (`holdings.ts` −109). The end state is simpler and more
consistent: one value has one identity, and a member meets a trait through any union holding it.
The churn came from deciding the conversion rule before deciding what value an `any` holds. D8
answers the second question, and that answer fixes the first. In a spec change with a value-model
question and a dispatch question, the value-model question goes first.

**The timing criterion is not reliable on this machine.** At load 20–85, a pair swings from −26% to
+61% while the low-load pairs agree within ±4%. CPU time under heavy contention includes cache and
SMT interference, which `process.cpuUsage` counts as the process's own. Interleaving cancels the
drift, not this variance. Getting a decision took 12 pairs here, and 10 in round 3. A count of
instructions (`perf stat -e instructions` on Linux, or the checker's own operation counters) would
make the 10% criterion checkable in one run, whatever the load.
