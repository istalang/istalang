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

---

PHASE p4b REOPEN: the tokens debt. Done.
SHIPPED:      The test build keeps counting `clone` holders per node (decided with dara). The aliasing property now runs with `checksCopyCauses` (counted and crashing-every-await): 80 runs × 3 ways pass, and std is 279/279. Its two false failures were holder leaks, never the count: a held read kept to return (p2a reopen fixed it) and a loop's iterable kept to the loop's end, fixed here. The flow IR makes the iterable a header (loops.ts `itemLoop`), whose temporaries are released once `iterate` took it, so lowering lets go of it there as of a variable at its last use. That saves a hold per loop in production. `for x in clone(xs): xs.push(x)` is now pinned in copy-causes.test.ts, red before the fix. Headers claim through one `FlowBuilder.claimedIn` (the review's debt).
DEVIATED:     none. dara decided (a), the iterable's release, over tokens with causes inherited through holds.
PLAN IMPACT:  A comprehension's or spread's iterable is released at `iterate` too (same `itemLoop`). Spec §18 now says a node counts its `clone` holders. The stale-credit miss (`ys = clone(xs); zs = xs; <ys dies>; zs.push`) stays as an accepted limit, stated in §18 and the copy-causes.ts banner.
DEFERRED:     none
DEBT FILED:   The review's `claimedIn` debt was paid here.
QA:           (reopen) VERDICT: pass. VIOLATIONS none. E2E added: copy-causes.test.ts, a `for` over `clone(xs)` that breaks early and one that awaits in the body, each passing compiled and failing with causes stripped. Ran copy-causes (12), the aliasing property with `checksCopyCauses` (3 ways), flow/lowering-flow/holders (411), std 279/279. CLI probe: `for x in xs: xs.push(x)` without `clone` gives 5230, with a `clone` fix. UNCOVERED: comprehension and spread cases can't be stripped-Definition tests, since the `clone` dies with the construct; they share `itemLoop`. The stale-credit miss is undetected by design. ROOT CAUSES none. | re-exam of 14727275b: VERDICT: pass, recorded with `herd verdict p4b approve`. Final head 6aeebdc08: conflict resolution `{ audits: true, checksCopyCauses: true }` under `holderTestMode` as briefed. Full suite (`npm run test:full`, once, under the lock): 14 failed, 25193 passed, in 6 files; the same 14 fail on feat/visible-copies (4024f39ef), so none count against p4b: slice-4 sweep 9 (`live-disposal-wins.ista`), proposal-13-transients 1, browser-bundle 1, several-any-members 1, mocks 1, let-narrowing 1. Worth tracking on the task branch: new error 5230 (disposal-may-copy) in live-disposal-wins, proposal-13-transients, mocks, several-any-members; let-narrowing hits "Maximum call stack size exceeded" in `originOf` (rules/copies/flow-values.ts); browser-bundle expects built-ins `buffer` and `util` and gets none. Not filed in debts.md. 14727275b: pure refactor, targeted tests passed. VIOLATIONS none. ROOT CAUSES none.
REVIEW:       (reopen) changes required: (1) spec §18 still said "each hold records whether `clone` made it" → fixed to the per-node count; (2) an orphaned JSDoc in aliasing.test.ts → moved onto `ways`; debt filed: the madeIn+claim pair ×6 → paid with `claimedIn` (4 sites; statement and block keep their own claim). CORRECTNESS none: the iterable is claimed as a header and released after `iterate`, and `Scopes.exit` skips owned values, so no double release. | re-review: approve. "Spec §18 now describes the per-node count. The orphaned comment is back on `ways`. claimedIn covers the four headers. The statement and block keep their own claim, which is right."
RISK:         Each iterating construct now lets go of its iterable right after `iterate`, so a user `iterate` whose cursor borrows its argument without holding it would see it released. Closures hold their captures, so none does today.

---

PHASE p4b REOPEN 2 (P4d QA false fail) — done
SHIPPED:      A test build's `clone` copies at once (`Lifetimes.cloned` → `adopt(copied(value))`): every node at every depth gets a copy, and handles stay shared. Each clone holder is its own node, which acts as rule 3's token, so a write copying an `Array`/`Map` another holder shares fails (`checkCopyCause`). `let a = xs; let b = clone(xs); b.push(2)` passes (red before, green after). `ys = clone(xs); zs = xs; zs.push(1)` fails, and so does the stale-credit case the count missed. Codegen reads `r = cloned(src)`. Production's `cloned` holds and gives the same value back.
DEVIATED:     Approved by dara (#71733): a deep copy at clone instead of tokens or a count. The count, its holders−1 bound, `copied` propagation, the release hook and snapshot `clones` are deleted; snapshot format v9. Spec §18 "Copies' causes" rewritten, stale-credit limit dropped.
PLAN IMPACT:  A test build never runs production's share-then-copy path after `clone`. That path stays covered by aliasing.test.ts copyingEveryWrite, sharing.test.ts's production case and copy-causes.test.ts's production case.
DEFERRED:     none
DEBT FILED:   by QA: the p4a checker (`clone-uses.ts handsItsSourceOn`) treats a clone at its source's last use as handing the source on (5233), even while an earlier plain alias holds it. The test build now catches it.
TIMING:       std tests (`ista test src/stdlib`, 279/279): 16.4s and 8.2s after, against 23.9s and 23.8s before, on a loaded machine. No measurable slowdown.
QA:           (dolu, r67) VERDICT: pass, recorded with `herd verdict p4b approve`. VIOLATIONS none for P4b's criteria: a hand-written copy without a `clone` cause fails and the same copy with one passes; a native returning a cached array is caught; production builds carry no tokens. The P4d QA false fail now passes, and the stale-credit case now fails. E2E added (copy-causes.test.ts, each also failing with causes stripped): a clone given back by a call (`pair(xs)`), a clone in a tuple, a clone of a map of arrays with a write inside, a clone of a struct holding a `Shared` handle (handle stays shared), and a clone across `spawnCrashingEveryAwait` (two separate arrays after read-back, snapshot v9). UNCOVERED: a `clone` inside a closure capture (p4e's debt). ROOT CAUSES: the checker's unneeded-clone rule ignores an earlier plain alias; the test build now reports that disagreement. Full suite on f2ad34509, once, under the lock: 14 failed, 25227 passed, 4 expected fail, 1 skipped. The 6 failing files all fail on b3f422644 too: let-narrowing 1, proposal-13-transients 1, browser-bundle 1 (likely environmental), several-any-members 1, slice-4 sweep 9 (`live-disposal-wins.ista`), mocks 1 (5230, in debts.md).
REVIEW:       (nila, r66) VERDICT: approve. QUALITY must fix: none. The fix is a net deletion that replaces the count, bound, propagation and snapshot record with "a test build's `clone` copies at once", reusing `adopt(copied(…))`, with each holder's identity as the token. Nits: the banner line was too long (fixed in 587e32bff, re-approved), and this report section with std timing (above). CORRECTNESS none found: holds balance in both modes, handles and externs stay shared, disposal waits for both holders, pinned sources give an unpinned copy, and v9 is fine. ARCHITECTURE DOC still accurate. ROOT CAUSES: the cause belongs to each holder per rule 3; giving each clone holder its own node puts it there.
RISK:         `clone` is O(size) in every test build. A program cloning large values in a loop would slow its tests, though the std tests show none.
