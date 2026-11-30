# P5a QA

VERDICT: pass

## Checked

- Tree state: all runs below are on commit `0d9ead7c4` plus the uncommitted edits already in the worktree (14 files, last touched 06:02, before the 20k run). The base-side red-first run used the working-tree copies of the two test files. Re-run if the tree changes again.

- Red first: ran the new `check-totality.test.ts` and `summary.test.ts` on base `670041387`. Failures there:
  - `(1, e)`, `([], e)`, `[({number: "1"}, e)]`: `RangeError: Maximum call stack size exceeded` (B204).
  - `const one: (Int,) = "s"`, the `(a, b)` tuple case and the constant-read case: `Unreachable: Only a one-element tuple is untupled` (B35).
  - `struct P` case: `Unreachable: Only a struct's value converts into its shape` (B35).
  - `summary.test.ts` property: fails (B197's order oscillation).
  - The `futures` fanout program (B197) never returns on base: the vitest run printed nothing (no pass or fail) until my 60 s timeout killed it.
  - The `(a, b): ((Int,), Int)` run produced no result line before its timeout and I did not look into why. I did not re-run it, so I can't say whether it is red on base.
  - B193 `Box<T` passes on base, as the plan says: it is a regression example only.
- Green on this branch: both files pass (13 tests, 14 s).
- Exact B204 recipe from the tracker (the `dispatch.ista` edit) now returns diagnostics instead of overflowing.
- 20 000 runs of the broken-program property (`brokenText` over subset, corpus and spec modules, `reported` must not throw), run once from a scratch test I deleted: passed, 929 s on a loaded machine.
- Probed M5 variants (tuple field read, array index, destructuring, struct shape, assignment of a misfit, chained constants, union misfit, generic call misfit, nested tuple): none throws. Each reports 5001, plus 5026 where a constant is read.

## Violations

None.

## E2E tests added

None. The phase's own tests (`check-totality.test.ts`, `summary.test.ts`) already hold each shrunk reproducer as a deterministic case, and they are fast behavior tests.

## Uncovered

- The 20 000-run property exists only as my scratch run. The committed property stays at 300 runs.
- The B197 case has no explicit time limit beyond the file's default, so a regression would show as a vitest timeout and not as a named failure.
- The `summary.test.ts` property covers effects, requirements, relations and the input lists, not cycles or conversions. Those two lists' keys are untested.
