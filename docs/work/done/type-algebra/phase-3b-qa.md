# Phase 3b QA — written operators

## B138 round 2: diff `6332ddd2..2eb2e9ff`

VERDICT: pass

- **Violation 1 (§4.2 Collapse) is fixed.** `L<Int>` for `type L<T> = T & (Int, L<T>)?` is `Never`, as `type Q = Int & (Int, Q)?` is. My test is committed unedited and passes. `algebra.test.ts` now compares the two, not the tuple.
- **Generic and hand-written agree elsewhere too:** each recursive alias at its argument is the same normal form as the one written with that argument, and fitting treats them alike (`-> String: x` accepted only where empty):
  - `R<Int>` for `T & (T, R<T>)?`: empty, like its written twin;
  - `S<Int | String>` for `T & ((Int, S<T>) | String)`: `String`;
  - `P<(Int, Int)?>` for `T & (Int, P<T>)?`;
  - `N<Int>` for `(T - 0, N<T>)?`;
  - `M<Int>` for `(T & any(Stringable), M<T>)?`;
  - `V<(Int, Never)?>`.
- **`meetOfAll`'s new early empty answer leaves ordinary meets as they were:**
  - `any(Stringable) & Int` is `Int`, `T & Int` stays as written, `Int & 0` is `0`, `Int? & None` is `None`;
  - `"a" & Int`, `(fn() -> Int) & Int`, `Point & struct{x: Int}` and `(Int, String) & (Int, Int)` are `Never`.
- Every earlier row holds.

Quick suite at `2eb2e9ff`: 8680 passed, 2 expected failures (B150, deferred to 6b, and an existing one), 0 failed.

No tests were added this round: the committed row and `algebra.test.ts` guard the fixed path, and the extra shapes above all pass.

## Second follow-up (B138, superseded): diff `e07c4ca1..6332ddd2`

VERDICT: fail

Holds:
- A recursive alias's meet or difference holding a value-carrying recursion reduces at its argument and runs:
  - `(T & any(Stringable), L<T>)?` at `Int`;
  - `(T - None, D<T>)?` at `Int?`.
  This is the author's run row.
- The non-recursive meets reduce as written: `Int & (Int, String)` and `Int & (Int, String)?` are `Never`.
- Every earlier row holds.

### VIOLATIONS

1. **§4.2 Collapse: "Substituting type arguments merges members again, as the union written with them would". Callers see a meet reduce once `T` is known.** B138's own example doesn't reduce as written with its argument.
   - `type L<T> = T & (Int, L<T>)?` at `Int` unfolds to a tuple.
   - `type Q = Int & (Int, Q)?`, the same type written with `Int`, unfolds to `Never`.
   - The two then differ in the checker: `fn f(x: Q) -> String: x` is accepted, as `Never` fits anywhere, while `fn f(x: L<Int>) -> String: x` gives 5001.
   - `Int` meets neither a tuple nor `None`, so `L<Int>` holds no value and is `Never`, as `Q` is.
   - `algebra.test.ts`, "builds a meet and a difference its parameter makes known as their constructors do (B138)", asserts the tuple: `expect(meet?.kind).toBe('tuple')`. That line encodes the divergence and needs changing with the fix. Its `isEmpty` check passes, but emptiness alone doesn't make fitting treat the type as `Never`.
   - repro: `npx vitest run --project quick test/unions/written-operators.test.ts -t "reduces in a recursive alias at its argument"`
   - observed: `Q` gives `[]`, and `L<Int>` gives `[5001]`
   - expected: `[]` for both

### E2E TESTS ADDED

`test/unions/written-operators.test.ts`, "reduces in a recursive alias at its argument as written with it". It is a checker-only behaviour test, it covers violation 1, and it fails today.

Quick suite at `6332ddd2` with it: violation 1's test fails. `src/compiler/checker/cut-names.test.ts` also failed once: it is a random-seed property test, it passed on rerun, and it is the open B137, not this phase's. 8678 passed, 2 expected failures.

## Follow-up round 2 (superseded): diff `9397e121..d1facb99`

VERDICT: pass

- **Violation 1 is fixed.** Module constants of a union holding a difference no longer crash lowering. My test ("lays out a module constant of a union holding one, a recursive alias too") is committed unedited and passes, beside the author's row for `none`, `Int? - 0` and passing such a constant as an argument.
- **Module constants that also lay out and run:**
  - collections: `Array<(Int - 0)?>`, `Map<String, (Int - 0)?>`;
  - generic structs and tuples: `Box<(Int - 0)?>`, `((Int - 0)?, Int)`, `((Int - 0)?)?`;
  - unions holding a difference: `Int - 0 | String`, `(Int | String) - 0`, `(Int - 0) | 0` (at `0` and at `5`), `L | String` for the recursive `L`;
  - meets and reductions: `(any(Stringable) & Int)?`, `Int? - None`.
- **Refused alike without a difference:** an enum variant constant and an `any` constant give 5026 with or without one. 5026 lets a top-level `const` hold only literals, lambdas, constants, structs, arrays and maps, so these are not findings.
- **B138 is reopened in the tracker** with no observable defect: its example lowers and runs, as the follow-up found. It is not in phases.md's 3b scope.
- **The field meet** and every earlier row still hold.

Quick suite at `d1facb99`: 8677 passed, 2 expected failures (B150, now deferred to 6b, and an existing one), 0 failed.

No tests were added this round: the fix's neighbours above all pass, and the committed rows already guard the fixed path.

The phase-7 notes from the follow-up (5001 or 5111 where a type argument is left to inference from a difference or meet) are unchanged.

## Follow-up (superseded): diff `a59b375d..9397e121`

VERDICT: fail, on one crash in lowering (violation 1).

Holds:
- **B150 deferred.** plan.md now gives B150 to phase 6b, so it is no longer this phase's violation.
- **A field both sides of a meet require reads as their meet** (§4.2's new sentence). `x.take` on `any(Takes<Int>) & any(Takes<String>)` is `fn(Int | String) -> Int` (the author's test). I also checked:
  - a covariant field, `any(Has<Int?>) & any(Has<Int | String>)`: `x.v + 1` reads `v` as `Int` and gives `5`;
  - passing such a meet to `U is Has<Int?>`, which reads the field through that constraint alone, as conformance asks: gives `4`;
  - the round-3 rows: they still pass.
- **B138 closed.** The tracker's `type L<T> = T & (Int, L<T>)?` at `Int` resolves and lowers. So do recursive generic aliases holding an operator, `(T - None, L<T>)?` at `Int?` and `(T & any(Stringable), M<T>)?` at `Int`, when called with their type arguments written.

### VIOLATIONS

1. **§4.2 (a value of `A - P` is laid out as `A`): reading a module-level constant whose type is a union holding a difference crashes lowering.**
   - `const c: (Int - 0)? = 2` at the top of a module, read in `main` as `c ?? 0`, throws "Unreachable: A difference type can't reach lowering."
   - The same crash comes from `const c: (Int - 0) | None`, and from `const l: L` for `type L = (Int - 0, L)?`.
   - Constants that don't crash: a local constant of the same type, a module-level `const c: Int - 0`, a `(Int - 0, Int)` tuple, and a struct.
   - The trace: `TypeTable.reference` on a union member (`type-table/layouts.ts:208`, `unionLayoutOf`). So a module constant's type reaches the type table without its differences stripped.
   - This follow-up's commits don't touch this path. Earlier rounds missed it because they tested only local constants.
   - repro: `npx vitest run --project quick test/unions/written-operators.test.ts -t "module constant of a union"`
   - observed: `Unreachable: A difference type can't reach lowering.`
   - expected: `9`

### AMBIGUITY / PHASE 7

Unchanged: a call leaving a type argument to inference from a difference gives 5001, not 5100. Two new cases, through recursive aliases:
- `count(t)` inside `fn count<T>(l: L<T>)`, for `type L<T> = (T - None, L<T>)?`, gives 5111 (endless instantiations).
- `show(t)` inside `fn show<T>(l: M<T>)`, for `type M<T> = (T & any(Stringable), M<T>)?`, gives "5001 Expected M<T>, found M<T>". Its two sides print alike.

Both run once the type argument is written (`count<T>(t)`, `show<T>(t)`). Inference is phase 7's.

### E2E TESTS ADDED

`test/unions/written-operators.test.ts`, "lays out a module constant of a union holding one, a recursive alias too". It covers violation 1 and fails today.

Quick suite at `9397e121` with it: 1 failed (violation 1), 8675 passed, 2 expected failures.

## Round 3 (superseded): diff `42c02cca..d6f89f17`

VERDICT: fail. B150 is the only violation left. It becomes a pass once plan.md or phases.md §6 names B150 as phase 6's.

Fixed since round 2:
- **Round 2's violation 1 is fixed:** an `any` side read through variance at an instance.
  - `read<Either>` and `passed<Either>` give `22`.
  - Variants also hold: the field taken as a value (`const f = x.take`), the meet converted into `any(Takes<String>)`, `T = Either?`, `T = Either | Int`, and an `ista async fn` body.
- **Required methods**, not only fields, dispatch through variance from a meet. This was round 2's unprobed item.
  - Covariant: `any(Gives<Int?>) & T` at `T = Src` gives `4`.
  - Contravariant: `any(Eats<String>) & T` at `T = Eater` gives `2`, called directly and through `U is Eats<String>`.

`d6f89f17` changes only comments and docs (`check.ts`, `resolved-call.ts`, architecture.md).

### VIOLATIONS

1. **§4.2 and proposal 21 (B150, unchanged since round 2).** `(Box<Int> | Int) - Box` gives 5020; it should be `Int`. The tracker gives it to phase 6's `coverOf`, and the test is an `it.fails`, but plan.md and phases.md still don't name the deferral.
   - repro: `npx vitest run --project quick src/compiler/checker/types/written/type-operators.test.ts -t "bare name as a type pattern"` (expected fail)
   - The spec gap from round 2 still stands. §11.3 lets a pattern on a union give type arguments, while `(Box<Int> | Box<String>) - Box<Int>` gives 5140 and §4.2 refuses `Int? - Array<Int>`.

### AMBIGUITY

- **Unchanged since round 2:** `p(y)` for `fn p<T>(x: T - None)`, `y: Int?`, gives 5001, not 5100. Inference is phase 7's.
- **Resolved by round 3's fix:** the variance-versus-bound question round 2 raised. The meet follows the `any` side's conversion, as §8.3 gives an `any` value. A bare `T is Takes<String>` still refuses `Either`, as §8.3 says.

### E2E TESTS ADDED

`test/unions/written-operators.test.ts`, "calls its any side's functions through variance, what they take and give converted". It covers a covariant and a contravariant required method through a meet, called directly and through a generic bound, and it passes.

Quick suite at `d6f89f17` with it: 8674 passed, 2 expected failures (B150 and an existing one), 0 failed.

### OUT OF SCOPE

B152, filed this round: recursive closing and substitution don't commute. It fails at the type-algebra base `24346a14` too, so it is not this phase's.

## Round 2 (superseded): diff `24346a14..42c02cca`; this round's own commits are `a1b04bf8..42c02cca`

VERDICT: fail

Fixed since round 1:
- **Violation 1 (B149):** a meet meets its parts' traits through a generic bound.
- **Violation 2:** a literal goes into a union holding a difference: `(Int - 0)?`, `Int - 0 | String`, `Array<(Int - 0)?>`, `Map<String, (Int - 0)?>`. `0` is still refused, and `none` accepted.
- **The alias ambiguity:** `Int? - Ints`, for `type Ints = Array<Int>`, is refused now (5140), as `Int? - Array<Int>` is. `Int - Point["x"]` stays refused.
- **Extern keys** spell a meet too: `main.mt(Int & T)`.

The round-1 tests are kept unedited and pass. The only exception is the B150 row, now `it.fails`.

## VIOLATIONS

1. **§4.2 and §8.3 (new): an accepted program crashes when it runs.** "A value of `A & B` has the guarantees of either side". Through an `any`, "a field it requires is read converted alike".
   - The case: `fn read<T>(x: any(Takes<String>) & T) -> Int: x.take("s")` at `T = Either`. `Either` has `take: fn(Int | String) -> Int`, so it meets `Takes<String>` only through the trait's contravariance.
   - It compiles, then the run reaches "unreachable". So does `passed<Either>`, which passes `x` on to `fn takesString<T is Takes<String>>`.
   - The `String` argument is not converted into `Int | String` before `pick` runs.
   - The same read through a plain `any(Takes<String>)` gives the right answer.
   - repro: `npx vitest run --project quick test/unions/written-operators.test.ts -t "reads its any side through variance"`
   - observed: `Unreachable: Control reached code no path reaches.`, thrown from `src/runtime/run/run.ts:431`
   - expected: `22` (`pick("s")` is `2`, through both paths)

2. **§4.2 and proposal 21 (B150, open): a generic type named without its type arguments after `-`.** `(Box<Int> | Int) - Box` gives 5020, though it should be `Int`.
   - The plan and phases.md still name no deferral. The tracker gives it to phase 6's `coverOf`, and the test is an `it.fails`. If that deferral is decided, it should be written into phases.md §6. Until then it stays a violation.
   - B150 now also notes `(Box<Int> | Box<String>) - Box<Int>` (5140). §11.3 lets a pattern on a union give type arguments, but §4.2 refuses `Int? - Array<Int>`. The spec states no rule that tells the two apart. That is a spec gap for the tech lead: the decision is whether a pattern on a union may give type arguments after `-` too.
   - repro: `npx vitest run --project quick src/compiler/checker/types/written/type-operators.test.ts -t "bare name as a type pattern"` (expected fail)

## AMBIGUITY (reported, not resolved)

- **Inference.** §4.2 says "Neither infers a type argument … `T` must be written or inferred elsewhere".
  - `fn p<T>(x: T - None) -> T` called as `p(y)`, `y: Int?`, still gives 5001 (a mismatch), not 5100 (type arguments needed).
  - The spec doesn't say which applies. Inference is phase 7's.
- **Variance and bounds.** `Either`, above, goes into `any(Takes<String>)` through variance, but `T is Takes<String>` refuses it (5101). This holds without a meet too. §8.3 says "`T is Source<Int?>` takes exactly that instantiation". So it is consistent with the spec, but violation 1's meet sits between the two readings. The fix should decide which reading the meet follows: refuse `read<Either>`, or convert the read.

## E2E TESTS ADDED

This round: `test/unions/written-operators.test.ts`, "reads its any side through variance at an instance that meets it so". It covers violation 1 and fails today.

Round 1's, all in `quick` and now committed:
- **`test/unions/written-operators.test.ts`:**
  - generic `T - None` layouts (struct field, enum payload);
  - a difference going into an `any`, an `Array` and a generic function;
  - a literal into a union holding a difference;
  - a lambda against the function meet;
  - a meet meeting a generic bound;
  - the refusal table (5001);
  - function-type contravariance;
  - extern key spellings.
- **`src/compiler/checker/types/written/type-operators.test.ts`:** `Int - Never` is refused, and the B150 row.

Quick suite at `42c02cca` with this round's test: 1 failure (violation 1), 8671 passes, 2 expected failures (B150 and an existing one).

## UNCOVERED

- **Snapshots:** a difference or meet value held across a suspension and restored. This needs a store-backed run.
- **Disposal:** the disposability of a meet with a disposable side (phase 5's folds).
- **Patterns:** `case Int as n` against `Int - 0 | String - ""` gives 5422 (phase 6, "a difference matched whole meets its `of`'s case").
- **Method requirements:** I did not probe a method requirement (not a field) read through a meet at an instance that meets the trait only through variance. It is the same path as violation 1, so it should be checked with the fix.
