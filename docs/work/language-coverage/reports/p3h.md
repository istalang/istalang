---
status: done
---
PHASE p3h — done
SHIPPED:
- Every language-level case of p3h's eight TS files is in the tree (ch14, 17, 18). Deleted:
  host-boundary.test.ts, decoder-defaults.test.ts, re-runs.test.ts. Kept in TS (option A, lead):
  the runner's own reports (failure text, `only`, filter, tick and timeout options) in
  run-tests.test.ts and mocks.test.ts; json-forms.test.ts's two message-wording cases;
  difference-codec.test.ts's lowering-names case; delegate.test.ts's host cases (host call counts,
  stores, restarts). delegate's checker case moved.
- New coverage of every thin/missing row of research/coverage-ch14-19.md's ch14, 17, 18 (table
  below), §17.3 given its folder, codes 5913, 5606, 5609, 5181, 5187 marked, and a runner test of
  §18's seeding (run-tests.test.ts).
- ch18 grouped by rule: mocks, instances, setups, host-types, suites, plus the reject files and
  program-under-test.ista (program code tests mock or name places in, keyed as a project keys it).
DEVIATED: none
PLAN IMPACT:
- uncovered-codes.ts: deleted 5606, 5609 (p3e's group) and 5181, 5187 (p3b's), which p3h's files
  mark; 5915 and 5917 stay in the ch17 group with reasons naming p3b, whose moved tests cover them.
- decoder-defaults and difference-codec are whole-program files, so the real-time sweep reads them
  from a persisted Definition, as their TS tests did.
DEFERRED: none
DEBT FILED: debts.md: the tree keys test modules `x.test.ista`, projects `/pkg/x.test`; it hides
  B804 in the tree.
BUGS FILED: B800 (an outcome counted at twice its depth against the 256 levels), B801 (a panic at a
  commit holding a too-deep value reported unheard once the test waits again), B803 (a panicked
  context answers a later call under crashEveryAwait), B804 (mock-fits tells a test module by its
  id's `.test.ista`, so `ista check` refuses a replacement writing a test module's handle; the tree
  can't hold its case, which breaks the sweep's project-loaded suites, until the keying debt is
  paid), B805 (with a test's contexts crashing at every await, what a mock's replacement does for
  another instance is lost in the test: records empty, async answers never arrive).
OPT-OUTS: `#@ modes: -crashEveryAwait` for B803 (context-after-panic.ista), B805 (only the cases a
  mock answers another instance in, kept apart, one file per section: 14 re-runs, 17
  spawn-options, 18 mocks-across-instances) and B801 (14 persisted-depth, whose failing case passes
  in that mode); every other suite keeps the mode.
QA (lefiza, final, ccf47c708):
Narrower opt-outs, everything green.
I've recorded `herd verdict p3h approve` again, now at ca8306ca7. The ch14, ch17 and ch18 `conformance-suites` sweeps pass, and so do `test/conformance` and `src/runtime/testing` in the quick tier (633 tests).

The crash-mode opt-outs are narrower than before. Only `persisted-depth.test.ista` (B801), `re-runs.test.ista` (B805), `spawn-options.test.ista` (B805) and `mocks-across-instances.test.ista` (B805) opt out, plus `context-after-panic.ista` (B803). The other ch14, ch17 and ch18 suites run under crash-at-every-await again.

REVIEW (zapela, final, ccf47c708):
RECHECK p3h (ccf47c708, ca8306ca7): APPROVE. The split works. mocks-across-instances (§18 Across instances) and persisted-depth (§14, 256 levels) each test one rule. Crash mode now stays on mocks, instances, host-types and segments, and the opt-outs left (re-runs, spawn-options, context-after-panic) are files where every case is hit. Sharing the host types through program-under-test removes a duplicate. Optional nit: waitingAt pins program-under-test:12:7, and that line has already moved twice (13, 11, 12) as the helper grew. Putting waitsUnnamed first, or in a module of its own, would hold it still. Treat this as a second opinion; validate it yourself.
(Nit left: moving waitsUnnamed would reopen both approvals for a line number.)

## Rows of research/coverage-ch14-19.md, thin or missing

Covered: a conformance file states the rule. Host/CLI: the rule is a host API or CLI behaviour, which
the tree (`.ista` in, diagnostics, value or outcome out) can't state; the test named covers it.

| Row | Outcome |
| --- | --- |
| 14.2 live waits in memory | Host: runtime/host/contexts.test.ts, await.test.ts; the store isn't observable from `.ista` |
| 14.4 callee's first await | Covered: 14/re-runs.test.ista |
| 14.6 await at any depth | Covered: segments.test.ista (200 deep, read back each await) |
| 14.10 disposal at an await | Covered: re-runs.test.ista |
| 14.11 now() per segment | Covered: 14/now-in-a-segment.ista (real-time sweep moves the clock) |
| 14.13 reachability | Untestable in the tree: a snapshot's contents aren't observable from `.ista`; crash-every-await's count audits remain its check |
| 14.15 sharing survives a commit | Covered: segments.test.ista, values-across-commits.test.ista |
| 14.16 256 levels | Covered: persisted-depth.test.ista, B800, B801 |
| 14.17 extern effects re-run | Covered: 18/mocks-across-instances.test.ista ("record each of spawnCrashingEveryAwait's runs"), 14/re-runs.test.ista |
| 14.23 a job's panic | Covered: 14/job-panic.ista |
| 14.24 versioning | Host: two deploys of one program; deploy.test.ts, contexts.test.ts |
| Budgets (spec text newer than the table) | Host: the host sets them; src/live/budgets.slow.test.ts |
| 14 combos: snapshot × value kinds, × COW, × depth, delegate × generics | Covered: values-across-commits.test.ista, segments.test.ista, persisted-depth.test.ista, delegate-generic.ista |
| 17.1.1 main's signature | CLI: run.test.ts; no checker rule states it |
| 17.1.3 program names | Manifest/CLI: packages tests |
| 17.1.9 live code can't spawn | Covered: 17/01/invalid-spawn-kinds.ista |
| 17.1.10 unused instance | Covered: spawn-options.test.ista |
| 17.1.12 crashEveryAwait inherited | Covered: spawn-options.test.ista |
| 17.1.13 retry after a resolved wait | Host: retry is a host operation |
| 17.1.18 earliest runtime serves | Host: needs two runtimes over one store; no test exists, a gap for a host test |
| 17.1.21 context options | Host: sc/crash-every-await |
| 17.1.23 call into a panicked context | Covered: context-after-panic.ista, B803 |
| 17.2.7 extern can't be reassigned | Covered: 17/02/invalid-extern-rules.ista |
| 17.2.9 handles' sendability | Covered: invalid-extern-rules.ista, invalid-live-handles.ista |
| 17.2.10 extern variance | Covered: invalid-extern-rules.ista |
| 17.2.13 marks | Covered: invalid-host-marks.ista, invalid-live-handles.ista |
| 17.2.14 live extern only through a job | Covered: invalid-extern-rules.ista |
| 17.3.2 start a constant holding a lambda | Host: starts are the host API; no test exists, a gap for runtime/host/boundary/starts.test.ts |
| 17.3.3, 17.3.9–17.3.11, 17.3.17 | Host/CLI: build.test.ts, commits.test.ts, extern-keys.test.ts, run-host.test.ts, run.test.ts |
| 17.3.15 isolated panic fails nothing | Covered: 17/03/isolated-panic.ista (real-time sweep asserts nothing unheard) |
| 17.4.10, 17.4.11 mapping, key order | Covered: json-mapping.test.ista |
| 17.4.13 rest field | Covered: json-read-defaults.ista, json-mapping.test.ista |
| 17.4.16 `_type` by @JsonName | Covered already: invalid-json.ista |
| 17.4.17 duplicate keys | Not a §17.4 rule: json.parse's (§19.2), p3i's |
| 17 combos: boundary × generics, literal unions inside, spawn × generics, crashEveryAwait child | Covered: generic-crossing.test.ista, spawn-generics.test.ista, spawn-options.test.ista |
| 17 combos: host identity, takeover, contexts × crash × delegate | Host |
| 18.2 only a test module imports one | CLI: test.test.ts; the tree keys test modules apart from projects (debts.md), so an import of one can't resolve there |
| 18.8 setups | Covered: 18/setups.test.ista |
| 18.11 overload by expected type | Covered: mocks.test.ista |
| 18.12 explicit type arguments | Covered: mocks.test.ista |
| 18.13 a replacement fits | Covered: invalid-mock-fit.test.ista; writing a test module's handle (allowed) is B804's, which the tree can't state until the keying debt is paid |
| 18.14 recorded clones | Covered: mocks.test.ista |
| 18.15–18.18 mocking twice, across instances, spawn forms, calls() | Covered: mocks.test.ista, mocks-across-instances.test.ista |
| 18.21 FakeQueue | Covered: host-types.test.ista |
| 18.23 idle, reaches, waitingAt, state | Covered: instances.test.ista, mocks-across-instances.test.ista |
| 18.30 seed from the full title | Runner: run-tests.test.ts ("draws the same random values…") |
| 18.32 default timeout, 18.34 exit 2 | CLI: test.test.ts |
| 18.35 waiting instances dropped | Covered: instances.test.ista |
| 18 combos: mock × generics, teardown × failure, marks × filter | Covered: mocks.test.ista; runner: run-tests.test.ts, mocks.test.ts |

## Peer suites

research/peer-suites.md §3.4 lists no direct peer for ch14, 17 or 18, only inspiration, so no file
ports a peer test (`#@ from:`): Temporal's replay is the crash-every-await run mode over every run
file, plus re-runs.test.ista and values-across-commits.test.ista; serde's round trips are
crossing-types.ista and json-mapping.test.ista; Rust's `ffi` ui is invalid-externs.ista and
invalid-extern-rules.ista; wit-bindgen's runtime tests are host tests.

## Earlier examiner rounds, verbatim

### QA, first (9003ddc68)

VERDICT: fail

The quick conformance and unit suites pass for ch14, 17 and 18 at 9003ddc68. The slow sweeps (`crashEveryAwait` and `optimizing`) fail on this phase's suites, so `test:full` is red.

VIOLATIONS
1. design §3 (every run file under crash-and-resume at every await) and the plan's rule that a known bug is filed and marked: three suite files fail under the `crashEveryAwait` sweep with no `#@ modes: -crashEveryAwait` opt-out and no bug row.
   - Cause: a mock's recorded calls come back empty after the context crashes and resumes at an await. A minimal run without the sweep shows it: `reportsOf(source, {crashEveryAwait: true})` on a suite that mocks an extern, spawns a child that calls it, then asserts `calls(recorded)`. The test passes without the option and fails with it.
   - repro: `npx vitest run test/sweep/slice-1.sweep.test.ts test/sweep/slice-4.sweep.test.ts -t "conformance-suites"`
   - observed (4 failures across slices 1, 4 and 5):
     - slice 1, `14-persistence` `crashEveryAwait`:
       - `re-runs.test.ista` has three failing tests: "takes a mock's answer again", "takes another instance's end again…" and "takes a test's watch on another instance again".
       - `segments.test.ista` has two failing: "an async callee's first await ends no segment…" and "disposing a call stops it at an await…". These fail with `found []`.
       - `segments.test.ista` also fails "a panic at a commit holding a too-deep value is heard by the instance awaiting it": `It passes, though marked failing (B801…)`. That test is marked `failing` for B801, but it passes in crash mode.
     - slice 4, `17-programs-and-the-host` `crashEveryAwait`: both tests in `spawn-options.test.ista` fail with `found []`.
   - expected: the same results as the base run, or a file-level opt-out with a reason and a filed bug (as B301 and B803 were).
2. Same sections and run modes (plus the project-loading contract): slice 5 `conformance-suites test/conformance/18-testing` `crashEveryAwait` and `optimizing` both fail with `test/conformance/18-testing doesn't compile its tests: failed`.
   - Cause: this is B804. The case `mock(keep<Box>, …)` at `mocks.test.ista:220` is accepted by the in-memory tree but refused with 5187 when the module is loaded as `ista test` loads it.
   - repro: `npx vitest run test/sweep/slice-5.sweep.test.ts -t "conformance-suites"`
   - observed: `mocks.test.ista:220:32: error 5187: A replacement for 'keep' may do no more to the call's arguments than 'keep' does, but it writes a Box the target doesn't (§18).`
   - expected: the sweep compiles the chapter's suites. The B804 case needs to move out of the swept suites or opt out until B804 is fixed. As it stands, a filed bug turns the slow tier red.
3. contracts.md ("a code belongs to the chapter whose section states its rule"): 5915 and 5917 sit under the `// 17-programs-and-the-host` heading of `uncovered-codes.ts` (lines 272–273). Their reasons say p3b covers them. They belong in the ch05 and ch06 groups. This is a minor ordering and grouping issue.

Failures in slice 3 (`examples/FormBuilder` `optimizing` timed out at 120 s, and the `acceptedLowers` held-check that follows it) are load timeouts and outside this phase.

E2E TESTS ADDED
- `18-testing/00-testing/skips-and-unmocked-externs.test.ista`. It covered `skip` on a test, on a group, and inside a group; an unmocked extern panicking its caller; and a mock being released. The coverage table had `only`/`skip` rules only in TS (`run-tests.test.ts`). Per the lead's 9003ddc68 message, those cases now sit in `suites.test.ista` and `mocks.test.ista`.

UNCOVERED
- §18 `only`, `--filter`, the seed drawn from the test title, stuck-test and timeout messages, suites that list differently in the instance, and failure messages stay in `run-tests.test.ts` and `mocks.test.ts`. A shared program makes `only` narrow every test of the run, and a suite can't assert a failure message. The file headers state this, but `test-ownership.md` assigned these report-line cases to be moved. Treat the remainder as untestable in the tree, with that reason.
- 17.1.18 (the earliest open runtime serves) and 14.13 (what a snapshot holds) are host-API or unobservable. I found no marker in the tree or a reason on the uncovered lists.

ROOT CAUSES
- The new suites assert exact counts of mock calls (`calls(recorded)`) across a test's own crash and resume. Mock records don't survive a segment re-run, so every suite checking them breaks under the sweep. The phase added the `calls()` expectations without running the slow modes.
- The in-memory conformance loader keys test modules differently from the project loader (the debt in `debts.md`). The quick tier can't see a project-only refusal, so a file passes in quick and fails in slow. This will recur on any rule that reads a module's `isTest`.

### Review, first (f96504306)

REVIEW: phase p3h (b813e4931..f96504306)
VERDICT: changes required

Treat this as a second opinion, not an order. Check each point yourself and decide.

QUALITY — must fix
1. clean-dev:cohesion-by-feature + E (generic names). The ch18 files are grouped by where each case came from, not by the rule it tests. Each moved TS file became one .ista file, and the new gap tests went into a grab-bag:
   - Mock rules are split across three files. mocks.test.ista has the cases moved from mocks.test.ts. testing-rules.test.ista has overload by expected type, explicit type arguments, writing a test handle, recording clones and the non-sendable argument across instances. host-handles.test.ista has the mocked host dispose, which mocks.test.ista also tests (mockedDispose/once/onceReadBack).
   - Instance rules are split in two. spawned-instances.test.ista has idle, reaches, waitingAt, state, an awaited panic and spawnCrashingEveryAwait. testing-rules.test.ista has waitingAt without a waypoint, state Panicked and the still-waiting instance that gets dropped.
   - `testing-rules` and `suites-and-jobs` are names that need "and" to describe them. The second puts a §6.5 short-form rule with a §18 job rule.
   Fix: regroup ch18 by rule, e.g. mocks / instances / setups-and-fakes (or setups + fakes) / suites (short form, failing). It is all p3h's chapter, so no contract stops you. The design asks for `<rule>.test.ista`.
   Same problem in 17/04: crossing-types.ista and the older invalid-json.ista both cover a function, a key that isn't Stringable, and toJson without fromJson (Label). json-read.ista, json-read-defaults.ista and json-mapping.test.ista each cover a missing optional field being none and a null being checked, and the last two both cover the rest field. Pick one home for each rule.
   cost if unfixed: the next mock or instance rule has three possible homes. Overlapping cases drift apart, and a rule's coverage can't be read from one file. The merge review gets 30 files to untangle and no context for them.

2. Acceptance: "the chapter's codes are gone from the ratchet lists, or listed with a reason". uncovered-codes.ts still has `[5915, 'not covered yet (p3h)']` and `[5917, 'not covered yet (p3h)']`. That is not a reason once p3h ends. Both codes state rules in §5.5 (@Warn) and §6.1 (a function needs a body or @AliasFor), so they only sit in the 17 group because they are declared in boundary.ts. Cover them, or give a reason that names their real chapter and owner ("rule in §5.5, p3b's"). Tell the lead, since their right group belongs to p3b.

3. design §1 ("span text, not a column, so … inserted lines leave markers valid"). The testing-rules.test.ista "waitingAt names an await…" test asserts `endsWith(":113:7")`, a line number inside its own file. Any line added above it breaks the test. It also accepts both spellings of the module path (the keying debt), so it can't catch the spec's spelling regressing.
   Simpler fix: move `waitsUnnamed` into a small non-test helper module, like mock-fit-program.ista (perhaps renamed for what it holds, e.g. `program-under-test.ista`). Non-test modules are keyed without `.ista` (see the golden frames), so the test can assert the exact §17.3 spelling, `/pkg/18-testing/00-testing/<helper>:L:C`. That location sits in a small file that rarely changes. The two-spelling workaround goes away. The debts.md entry then only needs to carry B804.

QUALITY — filed as debt
none

CORRECTNESS / ACCEPTANCE
1. I found no record of how the thin or missing rows of coverage-ch14-19.md were handled. Acceptance needs each one "covered, or marked untestable with a reason". I found nothing in the tree for 14.13 (reachability), 14.24 (versioning), 17.1.1 (wrong main signature), 17.1.18 (earliest runtime serves), 17.3.2 (starting a constant holding a lambda), 17.4.17 (duplicate keys; I couldn't find this rule in §17.4 itself, so it may not apply) or 18.34 (exit 2). Some of these are host/CLI rules and may rightly stay in TS. Either way, please list each row's outcome in the phase report.
2. Peer suites: no p3h file has a `#@ from:` line. research/peer-suites.md §3.4 lists inspiration for ch14/17/18 (Temporal features, wit-bindgen runtime, serde round trips, Rust ffi ui). If nothing could be ported, the report should say why.
3. Question, not a defect: uncovered-codes.ts loses 5181/5187 from p3b's group and 5606/5609 from p3e's. Removing them was forced, since coverage.test.ts fails on a listed code the tree covers. But contracts.md promises line-disjoint merges, and deleting lines next to the ones p3b and p3e will delete (5180/5182 etc.) will conflict. Tell the lead (see root causes).

NITS
- run-tests.test.ts, "draws the same random values…": `drawnOnce` rebuilds part of what `outcomesOf` already gives. Use `outcomesOf(await reportsOf(source))` twice and match `/^seeded › draws: failed: [\da-f-]{36} \d+$/`. That drops the custom mapping and the `uuidAndInteger` constant (clean-dev:dry).
- segments.test.ista banner says each test runs "read back from a snapshot at every await (spawnCrashingEveryAwait)". Half the tests use a plain `spawn`, and "values copied before a commit stay apart" isn't in the banner's list.
- json-read-defaults.ista: an outcome of eight `true`s hides which case failed and what it read. I see why it is a whole program: the ownership read-back sweep only checks programs, so that choice is fine. Making the outcome the values read (or their stringify) would still say what went wrong.

ARCHITECTURE DOC
still accurate (p3h touches no architecture surface)

ROOT CAUSES
- Moving tests one file at a time. The ch18 layout and the 17/04 overlaps follow from moving each TS file into its own .ista file, then adding gap tests to whichever file was open. The move rule says where a case goes ("the section that states it"). Inside a section, the unit is the rule, and nothing in the plan says so. After moving, the folder should be regrouped once by rule. This will happen in every P3 phase that moves a file with many cases.
- Contract vs ratchet. contracts.md promises merges that touch disjoint lines because each phase edits only its own chapter groups. But the ratchet fails when a listed code is already covered, and a code's group follows the catalog it is declared in, not its rule's chapter (5915/5917, 5187). So a phase covering a code across chapters has to edit another phase's group. The lead should either re-home the misfiled entries once, or accept these merge conflicts on purpose.

### Review, recheck (92a1553ec)

RECHECK: phase p3h (92a1553ec)
VERDICT: changes required (narrow; most of the first review is fixed)

As before, this is a second opinion: check it yourself and decide.

FIXED
- ch18 regrouped by rule: mocks, instances, setups, suites, host-types, plus program-under-test.ista.
- Each JSON rule has one home. invalid-json.ista no longer repeats crossing-types.ista, and json-read-defaults.ista's outcome now shows the values it read.
- The waitingAt test asserts the exact §17.3 path in program-under-test.ista. The debt entry is updated.
- 5915/5917 now carry a reason naming §5.5 and §6.1 (p3b).
- The seed test uses outcomesOf. The segments banner is corrected.

STILL TO DO
1. Cohesion (same finding as before, two leftovers):
   - skips-and-unmocked-externs.test.ista is a new file whose name joins two topics with "and".
     - "an extern no mock replaces panics its caller", "a mock replaces it while held" and "a mock of an earlier test is gone" are mock rules → mocks.test.ista.
     - The skip cases are suite marks, like `failing` → suites.test.ista.
     - Then delete the file.
   - host-types.test.ista ends with "a job losing a select is withdrawn…". That is a §18 rule about the jobs a test runs, not about host types, and its banner needs another "and" to cover it. Move it to instances.test.ista, beside the other rules on what a test's instances wait on, or to a jobs file of its own.
2. Acceptance evidence, not answered yet (first review, CORRECTNESS 1–2). List the outcome of each thin or missing coverage-ch14-19.md row the tree doesn't cover: 14.13, 14.24, 17.1.1, 17.1.18, 17.3.2, 17.4.17, 18.34. Say covered where, left in TS, or untestable and why. Also say why no peer-suite area was ported (no `#@ from:` lines). The phase report is enough; no code needed.

NIT
- json-read-defaults.ista: `withMemo` repeats `shown`'s match. `shown` could take what to show of an Ok value, or `withMemo` could map the Result and then call `shown` (clean-dev:dry).

ROOT CAUSE
Unchanged: the first layout came from moving one TS file at a time. The leftovers above are files written alongside the regroup, not moved ones, so check new files against the same rule-per-file test.

### Review, recheck (9003ddc68)

RECHECK p3h (9003ddc68): APPROVE. The leftovers are fixed: skip cases moved to suites, mock cases to mocks, the select job to instances, the withMemo nit done. The report now gives each thin/missing row an outcome and explains why no peer test was ported. For the lead to carry forward (no action needed on p3h): host-test gaps 17.1.18 (earliest runtime serves) and 17.3.2 (starting a constant holding a lambda), and the uncovered-codes cross-group deletions (5181/5187 in p3b, 5606/5609 in p3e), which will conflict at merge. Treat this as a second opinion; validate it yourself.

### QA and review at a5b029c93, before the lead's split of the B805 cases

QA (lefiza, final, a5b029c93):
I've recorded `herd verdict p3h approve`. At a5b029c93 the slow sweeps pass and the quick conformance and unit suites pass.

- **Slow sweeps:** the ch14, ch17 and ch18 `conformance-suites` run modes (slices 1, 4 and 5) pass. The six suites that fail under crash-at-every-await now opt out with `#@ modes: -crashEveryAwait` and bug B805. B805 covers a mock's recorded calls and answers coming back empty after a crash and resume.
- **Quick suites:** the whole `test/conformance` tree plus `src/runtime/testing` pass, 633 tests.
- **B804:** the mock case that only a real project refuses is dropped from the swept suites, so the ch18 chapter compiles again. B804 stays filed in the tracker and `debts.md`, but no conformance file shows it any more.
- **5915 and 5917:** their reasons now say p3b covers them, but they still sit under the ch17 heading of `uncovered-codes.ts`. That's the minor misgrouping from my first report.

REVIEW (zapela, final, a5b029c93):
RECHECK p3h (a5b029c93): APPROVE. The B805 opt-outs follow the design rule (filed bug, stated reason, B301 precedent), and dropping writesTestHandle is right: a check-time 5187 under project keying fails the whole suite, and `failing` cannot express that. Note for the lead, not blocking: the opt-out works per file, so six suites lose the crash-every-await mode entirely. That includes re-runs, segments and spawn-options, whose subject is re-running, though B805 touches only the cases where a mock answers another instance. A per-test opt-out (P1a harness), or moving the B805-hit cases into one opted-out file, would keep the mode on everything else. Once B805 is fixed, remove all six headers together. Treat this as a second opinion; validate it yourself.

RISK: B801's repro depends on what the test does after hearing the panic; the B800/B801 `failing`
  marks flip to red once fixed, as intended. Until B805 is fixed, crash-every-await doesn't check mocks answering
  other instances. A sweep filtered by path
  misses the chapter-wide subject `conformance-suites test/conformance/<chapter>`: filter by chapter.
