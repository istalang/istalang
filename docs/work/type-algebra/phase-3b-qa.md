# Phase 3b QA — written operators

## Round 3: diff `42c02cca..d6f89f17`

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
