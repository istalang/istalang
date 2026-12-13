---
status: done
---
PHASE p4b — done

SHIPPED:
- **`clone`'s hold carries its cause.** Definition v21: `copy` takes an optional `cause: 'clone'`. The prelude's `clone` is an own-entry kind of its own (`tables/instances/own-entries.ts`): a direct call writes `copy {cause: 'clone'}` inline, and a call through a function value reaches the compiler-written entry doing the same (`cloneEntry`). Its `.ista` body stays for the checker. Codegen emits `cloned(r)` for it, through one `held(scope, index, cause)`.
- **Test builds check copies' causes** (`run/holders/lifetimes/copy-causes.ts`, `Writes.checksCopyCauses`, set by every test world, `testBuildWrites`).
  - Each node counts its `clone` holders beside its holders, at most all of them but one (rule 2: a `clone` counts only while what it shares keeps another holder).
  - `owned()` panics on a write copying an `Array` or `Map` unless all its holders but one came from `clone`. A pinned node's holders are not counted, so a write copying one needs a `clone` holder. The running lends' discounted holds are not counted as holders.
  - A copy of a node a `clone` shared holds the parts it shares with the clone's cause.
  - A production run has no `CopyCauses`; `cloned` is then `hold`.
- **Snapshots keep the record.** Snapshot format v8: a shared `node` object carries `clones`, written from the run's record and restored as written.
- **Release walk moved out of `Lifetimes`.** `holders/lifetimes/releases.ts` (`released`, `holdOnce`), which tells each node losing a holder to the copy causes; `index.ts` is 351 lines.
- **Mock-mut crash fixed** (a69ce7576). A `mut` parameter living in a cell (passed by `&`) was handed to a rebound call as its cell. `#passedOn` loads it with `loadBehind`, now exported from `flow/places/parts.ts`. `declareFrame` returns each cell variable with its value's type. Test: `mocks.test.ts` "hand their replacement a `mut` parameter living in a cell".
- **Tests:**
  - `copy-causes.test.ts` (unit, 10): shares with and without `clone`, the bound, production, pinned arrays, a native's result something else holds (a cache), a struct copy's parts.
  - `testing/copy-causes.test.ts` (end to end, 9 cases, QA's included). Each compiles a `clone` program and runs it twice: as compiled it passes, and with the `copy` causes stripped from the Definition it fails.
  - `sharing.test.ts`: the record survives a read back (red without the restore).
- **Docs:** spec §18 ("Copies' causes"), runtime.md, codegen.md, definition.md (v21), reuse index (`testDefinitionOf`, `reportsOfDefinition`, `CopyCauses`).

DEVIATED:
- **A per-node `clone` count, not a token per hold.** A let-go can't tell which holder left, since holds move with values through moves, node fields and calls, so there is no holder identity at let-go. The count never shows fewer `clone` holders than the node really has. So the check never fails a copy the source asked for, but may miss one: credit goes stale while a node keeps two or more holders. The tech-lead should record this departure in plan.md, as the reviewer asked; the residual miss is in debts.md.
- **"Hand-written copy fails" is a stripped Definition, not source.** Once P4a demands `clone`, an unmarked copy no longer compiles, so the e2e tests take each `clone` program's Definition and remove its causes.
- **Out-of-ownership edits:** `lowering/functions/` (`frame-variables.ts`, `index.ts`, the mock fix and `cloneEntry`), `lowering/calls/emit-call.ts` and `lowering/entry-kinds.ts` (the `clone` entry), `codegen/instructions/`, and snapshot `format.ts`/`write.ts`/`restore.ts`.
- **`wellKnown.clone`:** added with exactly P3c's line, so the two merge cleanly.

PLAN IMPACT:
- P4a: every `ista test` run (std, examples, corpus tests) now fails an unmarked shared-array copy at run time. Std tests pass today (279/279). The checker's demands and this check must agree: a demand P4a misses will show up as a failing test.
- The tech-lead's generated-programs guarantee property after P4a should run with `checksCopyCauses: true`.

DEFERRED: none

DEBT FILED: debts.md "P4b review": count instead of tokens; credit goes stale while a node keeps two or more holders.

QA: VERDICT: pass (re-recorded for p4b after `0285a094c` and `9226efdf6`) VIOLATIONS none. "The hand-written-copy criterion is still covered. Each `clone` case in `copy-causes.test.ts` now runs twice: once compiled, which passes, and once with its causes stripped from the Definition, which fails. It is no longer written as a hand-written `let ys = xs` in source, so it holds once P4a demands `clone`." It ran five extra scenarios against the bound (three-way clone chains, clones inside an array literal, a clone of a nested array, writes across awaits); all passed, and production with no tokens is unchanged. UNCOVERED: a native returning a cached array is covered by a unit test only, since no std native returns one. First run: pass, adding 15 over-source cases, which I rewrote into the stripped-Definition form.

REVIEW: "p4b re-review: approve. Bound at holders−1 applied at clone and let-go; restore sets as written; loadBehind reused; held(scope, index, cause) unified; prelude comment fixed. Related tests pass (46). Remaining: plan.md departure (count, not tokens) for the tech-lead to record; residual stale-credit miss stays in debts.md." The first pass was "changes required":
1. clone credit bounded at holders, not holders − 1, so it never expired and was lost across snapshots;
2. the silent token departure;
3. `#passedOn` re-implemented `loadBehind`;

plus nits: a duplicate hold helper, a stale prelude comment, and structural and behavioural changes in one commit.

RISK:
- `ista test` now fails unmarked copies anywhere in a test's instances. Watch the merge with P4a and any corpus `.test.ista` that copies shared arrays without `clone`.
- I ran only the touched suites (runtime, codegen, lowering, live, holders, snapshot, testing) and the std tests on a fresh build, not the full verify.
