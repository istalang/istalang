---
description: pass-2 verification of pass-1 STALE rows B13 B77 B82 B84 B90 B111 B147 (2026-11-30)
owner: tech-lead
status: active
applies_to: docs/work/tracker.md
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [tracker, triage, research]
---

# Pass 2 — stale rows, set 2

Repros under `/tmp/p2s2/`, run with `node dist/cli/main.js check|run|test` on current main's `dist`.

| id | pass-1 | verdict | confidence | evidence | fix / remaining row text / reason |
|---|---|---|---|---|---|
| B13 | STALE | CONFIRM-STALE | high | Spec §5.1 (`docs/spec/05-declarations/01-top-level-declarations.md`, rewritten by `f52eb91d8`) now allows enum variants and says "Expected types guide construction, including union members (§4.2)"; the one-element tuple conversion is stated generally in §4.5 and §4.1 ("each fit where the other is expected"), with no constant-specific exception. 5026's message lists enum variants. `/tmp/p2s2/b13.ista`: `const last: Bound = Inclusive(-1)`, `const t: (Int,) = 3`, `const u: Int = (4,)`, `const w: Int \| String = "x"`, `const bounds = [Bound.Open, last]` all compile and run. | Wording landed and variants are no longer refused. Cancel. |
| B77 | STALE | CONFIRM-STALE | high | `src/stdlib/runtime/runtime.ista:107-114`: `call` panics on a key holding `/`, and spawned names are always `parent/n` (`runtime/host/durable-world.ts:102`). `_call` starts with `_`, so user code can't reach it (spec §13.1 exports). Test `runtime/host/contexts.test.ts:255` pins `runtime.run("x/1")` panicking after context `x` spawns. | Keys and spawned names are disjoint. Cancel. |
| B82 | STALE | CONFIRM-STALE | high | `/tmp/p2s2/b82.ista` (`make` registers `onExit` and returns a disposable shared struct; `spawn make()` and `spawn(make)`): instance `/1` and instance `/2` both log `defer` then `disposed out`. The cited `scheduler/segment/returns.ts`, `root-outcome.ts` and the `it.fails` in `spawn.test.ts` were deleted by `81fe5cb94`. | Both forms now give the same order. Cancel. |
| B84 | STALE | CONFIRM-STALE | high | `/tmp/p2s2/proj/b84.test.ista` (`ista test`): mocking a shared struct's `dispose`, then `drop` and awaiting across several commits: `calls(m).length() == 1` holds before and after later commits, and reading the recorded handle (`m.calls()[0].0->id == 7`) works. 2 passed. Old `scheduler/testing/mocks.ts` was removed in `81fe5cb94`. | No closure-check failure, and the recorded handle stays readable. Cancel. |
| B90 | STALE | CONFIRM-STALE | mid-high | The computed-forms C2 file (`git show 2e03c3663:examples/FormBuilder/forms/views.ista`) had one-line `if … is _RowView<R> as each: views.push(each)` and `if … is Node as first: rows.push(…)` inside `for`s; main splits them over two lines. Restoring the one-line form in a copy (`/tmp/p2s2/fb/forms/views.ista`) and checking it gives no 5009 (a planted error is still reported, so the file was checked). A generic reduction with a nested `fn`, an `is … as` one-line `if` push and a shared-field store (`/tmp/p2s2/b90/main.ista`) is also clean. | The original trigger no longer warns. Cancel. |
| B111 | STALE | CONFIRM-STALE | high | `/tmp/p2s2/b111/a.ista`: with `Field<T>.Scope = T` and default `N = Field<Int>`, `int(emptyScope())` checks and `text(emptyScope())` is refused, so the default really decides. `b.ista`: `id(emptyPair())` expected as `(Field<String>?, String?)` (the row's exact type) and as `(Field<String>?, String)` checks, and `(Field<String>?, Int)` is refused, so the expected `N?` part binds `N`. | Both halves fixed (likely `4bba84f13`). Cancel. |
| B147 | STALE | CONFIRM-STALE | high | `/tmp/p2s2/b147/a.ista`, `b.ista`: `if c: [k1: 1] else: [k2: 2]`, `[[k1: 1], [k2: 2]]` (with `const k1 = "a"` and so on), the same with direct literal keys, and a nested `[if c: … else: …, ["c": 3]]` all type as `Map<String, Int>` or `Array<Map<String, Int>>`. Under `let`, `m["zz"] = 3` and `n.push(["c": 5])` check. | Rule 11's widening now applies. "Same on the base of 4a" refers to a branch that has been merged. Cancel. |

## Notes

- None of these rows merge or share a fix. All 7 can be cancelled.
- Seen while checking B111, and not part of any row: a 5001 prints a projection unreduced (`found Field<Int>.Scope` where `Int` is meant). This happens for any call, including `text(scopeOf(f))` with a concrete `f: Field<Int>`, so it is a display choice for diagnostics. If it is unintended, file it as a new row.
