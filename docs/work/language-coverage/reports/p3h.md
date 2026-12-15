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
OPT-OUTS: `#@ modes: -crashEveryAwait` for B803 (context-after-panic.ista) and B805 (re-runs,
  segments, spawn-options, host-types, instances, mocks suites); segments' reason notes B801's
  case passes in that mode.
QA:
REVIEW:
RISK: B801's repro depends on what the test does after hearing the panic; the B800/B801 `failing`
  marks flip to red once fixed, as intended. Six suites skip crash-every-await until B805 is fixed,
  so that mode doesn't check mocks answering other instances meanwhile. A sweep filtered by path
  misses the chapter-wide subject `conformance-suites test/conformance/<chapter>`: filter by chapter.

## Rows of research/coverage-ch14-19.md, thin or missing

Covered: a conformance file states the rule. Host/CLI: the rule is a host API or CLI behaviour, which
the tree (`.ista` in, diagnostics, value or outcome out) can't state; the test named covers it.

| Row | Outcome |
| --- | --- |
| 14.2 live waits in memory | Host: runtime/host/contexts.test.ts, await.test.ts; the store isn't observable from `.ista` |
| 14.4 callee's first await | Covered: 14/segments.test.ista |
| 14.6 await at any depth | Covered: segments.test.ista (200 deep, read back each await) |
| 14.10 disposal at an await | Covered: segments.test.ista |
| 14.11 now() per segment | Covered: 14/now-in-a-segment.ista (real-time sweep moves the clock) |
| 14.13 reachability | Untestable in the tree: a snapshot's contents aren't observable from `.ista`; crash-every-await's count audits remain its check |
| 14.15 sharing survives a commit | Covered: segments.test.ista, values-across-commits.test.ista |
| 14.16 256 levels | Covered: segments.test.ista, B800, B801 |
| 14.17 extern effects re-run | Covered: 18/instances.test.ista ("run each segment twice"), 14/re-runs.test.ista |
| 14.23 a job's panic | Covered: 14/job-panic.ista |
| 14.24 versioning | Host: two deploys of one program; deploy.test.ts, contexts.test.ts |
| Budgets (spec text newer than the table) | Host: the host sets them; src/live/budgets.slow.test.ts |
| 14 combos: snapshot × value kinds, × COW, × depth, delegate × generics | Covered: values-across-commits.test.ista, segments.test.ista, delegate-generic.ista |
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
| 18.15–18.18 mocking twice, across instances, spawn forms, calls() | Covered: mocks.test.ista |
| 18.21 FakeQueue | Covered: host-types.test.ista |
| 18.23 idle, reaches, waitingAt, state | Covered: instances.test.ista |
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
