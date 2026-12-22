---
status: done
---
PHASE P3b — done

SHIPPED:
- A top-level constant may call an unmarked function, generic ones included. The checker runs the call while it checks, and the constant holds what it gave.
  - What the value can hold: structs, enums, unions, maps and `any` values; a function it names (a std function too, however it was lowered); a lambda the constant passed in; a function converted to a wider type.
  - The result is read as a value, so no codec of it runs.
  - Conformance: `called-constants.test.ista`, `called-constant-functions.test.ista` (QA's).
- Errors at the call:
  - 5971 for a refused capability: clock, random, log, a host extern. Zone data is allowed.
  - 5970 for a panic or `todo()`, with message and trace.
  - 5972 for running out of fuel.
  - 5973 for a lambda the call made.
  - A constant reading a failed one reports nothing more.
  - Conformance: `invalid-constant-calls.ista`.
- Fuel: 50,000,000 units by default (`defaultSideFuel`, definition/runs/side-programs.ts). `--constant-fuel` sets it on `build`, `run`, `check`, `test` and `lsp` alike.
- Wiring:
  - `Program.sideRunner` is an app seam, like the loaders.
  - `compile.ts` `checkerOf` is the one way an app gets a program's checker. It gives the checker the evaluator of its runner. `checker/wiring/program/program-checking.ts` is held to compile.ts and tests by dependency-cruiser.
  - The CLI loads the runner lazily (`cli/compile-entry.ts` `loadedSideRunner`).
  - The LSP's projects evaluate too, and show a constant's failure.
  - Tests use `runtime/host/side-program.test-kit.ts`.
- Memo: keyed by the side Definition's bytes, with each module's line starts cut after the last offset its code cites. So an edit elsewhere, or after the code a call runs, runs nothing again. Covered by an LSP test and a checker test. The runs are a table of the checker's entries (reopen), so they live as long as the last two snapshots that asked for them.
- Robustness: lowering a constant's call meets code before checking has finished. It stops, and the call runs nothing, at:
  - a body or module with any error (`checkedClean`, the one rule the reach walk shares);
  - a constant read with no value;
  - an error type left by a mistaken declaration.

  The mistake itself is reported where it is. A property test breaks programs with constant calls and requires `diagnose` never to throw. 1000 runs found nothing; it is committed at 60.
- Spec §5.1, §13.2 and §17.3, `architecture.md` (Build-time execution), `definition.md` (format v26), design.md and the reuse index are updated. The stale "slots" and "one build" entries in the hosted-app wishlist are removed.

DEVIATED (each approved by noda, or within the design):
- Side runs are synchronous: one start body, a generator with two drivers (`startRunNow`, `startLiveNow`), because the checker is synchronous. Approved by noda.
- A start's `encode` is optional, absent only for a side call read as a value (`SideCall.reads`). `LiveEnd.finished` moved `outcome`/`text` into an optional `encoded` field. This is a public `istalang/live` shape change. Definition v26, run tables v8. Approved by noda.
- `ConstantCode.named` holds `{instance, binding}`, which is all its readers used, instead of a `FunctionCall`. Done so a run's function value maps back to a form.
- The `ConstantEvaluator` seam gained a third argument, `CheckedClean(module)`, and an outcome `{ reachesMistake }`. Lowering learns which bodies are clean through `LoweringOptions.checkedClean`.
- `lower.ts` is split: side programs are in `synthesized/side-programs/`, and `describeProgram` is beside the interface. `lowerInstance` (P3a's probe) is gone; conformance and checker tests cover re-entrancy.
- An annotation on code the call lowers that reads the constant back is reported as an annotation cycle (5961), per the existing rule in rules/annotations/cycles.ts. QA had left this open: cycle or clean.
- Item checks have a stand-in for re-entry: the check already running finishes the item.

PLAN IMPACT: none for later phases (P3b is the last). For the merge:
- `checkerOf` is the only app entry to a checker.
- Any new lowering entry kind whose key doesn't spell what it runs needs `programLocal` (std reuse).

DEFERRED: none.

DEBT FILED (docs/work/orm-foundations/debts.md):
- [x] The evaluator's memo never let go of an end (korazo): paid in the reopen. Runs are kept as every checking result is, by the checker's entries, taken over by the next snapshot or let go of with their own. LSP test: 12 edits, at most 3 of 14 runs held (all 14 before).
- [ ] Pre-existing at 61a247b37, before P3b: annotation.test.ts (2 cases), completion-scenarios-an-st AN-05, and signatures.test.ts std heads. They fail the same on that commit. For the lead.
- [ ] Build-time `Error.trace` is built on the open question's default, option (a). It awaits the human.
- [x] The `lowerInstance` debt was paid in P2. The §5.1 trace wording is written.

QA (r15 gilaze), verbatim:
- First verdict, fail:
  1. "a mistake in a function the call gets as a VALUE crashes the compiler"
  2. "an annotation on code the call reaches, reading that constant, crashes"
  3. "re-checking an unchanged constant after an unrelated edit ... only true for edits in modules the call doesn't lower"
- Rechecks:
  - fail: "LoweredMistake only fires where lowering meets an `unknown` op"
  - fail: "checkedClean is asked only AFTER lowering"
  - fail: "a function passed as a value that reads a constant with NO VALUE crashes"
  - pass at 11c8679b3
- Final: "p3b recheck: pass (07c709e27). No crash in my mistake probes, mistaken-type-in-unchecked-module ones included; lint, typecheck, lowering + 05-declarations + harness + LSP diagnostics tests clean. Full/slow tiers not run."

REVIEW (r14 korazo), verbatim:
- First verdict, changes required:
  1. "a program's evaluator is stated twice ... completion is broken in the editor now"
  2. "evaluating a constant also JSON-encodes its result"
  3. "fuel belongs to the project but is an option of `build` alone"
  - Correctness: "Whether a std function can be a constant's result depends on what was lowered before it"; "`functionForm` inverts only `named`".
- Rechecks:
  - "approve with debt" at 965c0a33d
  - "changes required ... 'does this call's reach hold a mistake?' now has two owners, and they disagree"
  - "changes required ... The gate covers bodies and constants, not the types lowering lays out"
- Final: "VERDICT: approve with debt ... The remaining crash is fixed where I hoped: an error type reaching the type table stops lowering, with no third walk, and the property test guards the class. ... 288 generated programs, all broken on purpose ... None throws and each reports at least one error. ... Not run: the full suite, and the rest of the editor tier since 965c0a33d. Run both before merge. One note, not blocking: `LoweredMistake` now also replaces `unreachable` for an error type in an ordinary build."

REOPEN (the memo debt), c4bb16e3d, verbatim:
- korazo: "VERDICT: approve. ... The memo debt I filed is paid, and in the right place: runs are a table of the checker's entries, so they use the existing snapshot lifetime instead of a second cache with its own eviction. ... One accepted cost: a result dropped for a snapshot (say, while the code is mid-edit and broken) runs again when the code comes back."
- gilaze: "p3b recheck: pass (c4bb16e3d). Runs now live with checker snapshots and unrelated edits still rerun nothing; typecheck, lint and targeted tests (...; 1040) clean."
- The seam changed: `ConstantEvaluatorOf` is also given the checker's entries, and the evaluator is made with its checker, not lazily.
- QA's test "runs nothing again after an edit" now checks the edit after the snapshot before it, as an editor does; it had relied on the process-wide memo.

REOPEN 2 (verify failed `run-path.test.ts`, "reads codes through the one codes reader"): `constant-call-reaches.test.ts`, `constant-calls.test-kit.ts` and `manifest-calls.test.ts` now read codes through `codesIn`. Tests only.

REOPEN 3 (slow tier on the merged branch), 59d27fc1a and the commit after its review:
- `check-totality.sweep`: two expectations were stale, from P3a's split of a constant's type from its value. A default reading its constant's type is no cycle: `retries: Int = o` is 5001 (its real mistake), `= o.retries` 5026 (a constant's field is not computed, as on main without a cycle). A value cycle is still 5027, now a case of its own.
- `loadProject` and the language server's loaders now require `sideRunner` (korazo's debt, paid): a caller says `undefined` where it reads no constant's value (`fmt`, `sync`), so none leaves it out by forgetting.
- Every test loader standing for an app gives its program a side runner: `corpus-isolation.sweep`, `examples.slow`, the golden loaders, the editor's corpus kit and rename sweep.
- Checking the examples is no slower than main. CPU time, main vs here: showcase 52.5s vs 53.1s, views-test-app 48.1s vs 47.1s, no constant's call run in either. The full slow run's timeouts were machine load.
- `hosted-app passes kit/drawing-nodes.test.ista` ("no test found") is not P3b's: the module holds helpers only, unchanged from main.

REOPEN 4 (merge review r19, zenuda), one commit per item:
- d30d1e19d: main merged. The Definition is format 28 and the run tables 9, each past both sides' numbers, since the merged shape is neither side's.
- eccf53917: a rest leaves what it took out of a struct keyed by a key set. `withoutKeys` is `differenceOf` and nothing else. Conformance: `rest-patterns.test.ista`, `invalid-rest.ista` (§11.3).
- ec0c17ab1, found by that case, from P1: `[for k, _ in ...r: k]` over `Pick<R, K>` crashed lowering ("A parameter type can't reach lowering"). A collected key over a key set now widens to String, as one over `R` does. Conformance: `key-sets.test.ista`.
- a20a4a0ba: lowering alone decides whether a constant's call runs. It names each function whose body it reads, and `checked-clean.ts` checks that function's whole item before answering. The checker's walk and its table are gone. The tests that leaned on the fake evaluator run on the real runner and assert that nothing ran.
  - One answer differs: with no evaluator, a call reaching a mistake or its own constant is 5974 at the call, not 5027 or silence, since nothing walks its reach.
- 3d58d57e4: `Program.dataModules` says which modules an app reads as data. This also fixed `declaredManifest` and `declaredLock`, which gave no check and so reported a manifest's call as 5974, not 5975.
- 67952fb03: 5971 and 5972 use the names and the out-of-fuel sentence of `failure-messages.ts`.
- Not P3b's, on main too: `run-path.test.ts` fails on `fingerprints.test.ts` and `keep-keys.test.ts`, which import `/std/runtime` outside the main-runs kit (stable-persistence's).
- Checked: conformance, checker, lowering, definition, CLI, project, live, goldens and the editor's diagnostics, 15325 passed. Three failed: `run-path` (above), `never.ista` (in todo.md) and `constraint-scope/index.test.ts`, which timed out under load and passes alone (53s here, 103s on main, of its 120s). Typecheck, lint and build are clean; cohesion has main's three hits only. The sweeps and slow tiers were not run, but for `check-totality`.
- korazo (r14): "VERDICT: approve ... QUALITY, must fix: none. ... CORRECTNESS: none found." It filed the `run-path` failure in debts.md, for the lead.
- gilaze (r15): "recorded approve on p3b."

REOPEN 5 (verify 5 regressed), 9b00a71c5, then main b71fd7980 merged in (eb0c119bc) and 9289a5d1b:
- Ours, fixed (9b00a71c5), a P1 gap: `editor-corpus-5.sweep`, "renaming … rest-patterns.test email". A key given for a key set (`Pick<S, "email">`, `K: keyof(S)`) wasn't linked to its field. Reopen 4's new `rest-patterns` case exposed it. The same gap let another module write `Pick<Box, "_n">`; that is now 5031 (§5.2). `argumentKeyType` (`written/keys/key-types.ts`) is the one reading of a key given as a type argument. Conformance: `invalid-field-privacy-domains.ista`, `field-privacy-structural.ista`; editor: `rename.test.ts`.
- Ours, fixed (9289a5d1b): merging main left `examples.slow.test.ts` importing `checkProgram` from where it no longer is, so typecheck failed. It takes `checkerOf`.
- Main's, still failing there:
  - Ownership sweeps and grid holders: every one that failed in verify 5 also fails on main (ee7949839; 9e0ae5fbc too). The chapter sampled (08) passes at 989fed85e, before main was merged. Fix: 6690118f5, on stable-persistence. Not rerun here.
  - `implements-clauses.sweep`: its clauses are random per run, and main fails a different handful each time (7 files, 8 files), on a differing fingerprint. The files sampled pass at 989fed85e. No fix known: check it once stable-persistence is in.
  - `15-concurrency > crashEveryAwait`: fails on main 9e0ae5fbc. 60cf2e2bd on stable-persistence looks like its fix, untested.
  - `run-path`: fails on main. Fix: 312c168e1, on stable-persistence.
- Load, not a regression. Each passes here when rerun with 2 workers: condition-rewrites, absorption, constraint-scope, the examples' "checks with no error", `purchase/request`, the prelude hover, `optimizing` for FormBuilder and 15-concurrency, and hosted-app's kitchen, views, showcase, scenario and web app.
  - Showcase timed out in two of my runs (load average up to 111 when the second was queued) and passed in the third: 79.7s here, 84.0s on main ee7949839. Its build hook takes 60s of its 120s limit with the load at about 20, so a loaded verify can time out again.
  - "showcase is read before its build" is that same timeout. The kit's top-level `beforeAll` binds to a worker's first file (`isolate: false`), so when that build times out, the later files in the worker fail at once. `host.test-kit.ts` is as on main.
  - CPU time of `diagnose` on FormBuilder: 31s before the merge, 28s on main, 28s here.
- Passing here with main merged in: `never.ista`, `drawing-nodes`, AN-05, `fmt-corpus.sweep`, revisions, release-size, bench-programs, signatures.
- Checked on the merged branch: build, typecheck and lint clean; conformance 4470, checker 1580, editor navigation and completion 409, the keyed rename sweep 134. Not run since: lowering, the goldens, the whole sweeps, and the build/hosting slow tests (`lightningcss` was missing in verify 4 and 5).
- korazo (r14): "VERDICT: approve ... QUALITY, must fix: none. ... CORRECTNESS: none found. ... NOT RUN BY ME: sweeps, slow tiers (examples.slow included), goldens, build; nor your claims about main's failures and machine load." It filed main's failing sweeps in debts.md, for the lead.
- gilaze (r15): "p3b recheck: pass (90a5d427a). Typecheck, lint, build, 1119 targeted tests, memo and mistake/cycle probes clean. Sweeps/slow tiers not run."

REOPEN 6 (stable-persistence landed on main, 047573b3a), 29c8ab531 and 5ff9cd955:
- 29c8ab531: main merged in, its 11 conflicts resolved keeping both sides. The Definition is format 29 and the run tables 11, each one past main's.
  - A side program starts as any start does: `deployed` gives both its starts a world that knows the program it runs (`running`), and `startLive` and `startLiveNow` share main's `onlyProgram`.
  - A side program lowers no field defaults: only `lowerProgram` asks for them, since they complete instances' older snapshots and a side program keeps none.
- 5ff9cd955: main's new `definition/run/` stood beside our `definition/runs/`. `live-ends.ts` and `side-programs.ts` moved into `definition/run/`; nothing else changed.
- Failed only on main's account before, passing now: the ownership sweeps, grid holders included (401 checks), `crashEveryAwait`, the WeakMap std test (the std's tests: 375 passed), `run-path`.
- Still failing, and main's: `implements-clauses.sweep`, 10 files here, 8 on main 047573b3a. The cause, read in the code and not proven by a fix: a function's fingerprint covers the normalized code of each declared type it reaches (`fingerprinted-code.ts` `#codeOf`), its `implements` clause included. So adding a clause the type already meets moves the fingerprint, and the build differs in that alone. Every counterexample, here and on main, is a lone `Sendable` or `Inert`. Either the fingerprint leaves the clause out, or the test allows for it: stable-persistence's owner decides.
- Checked: build, typecheck and lint clean. Quick: definition, live and codegen 229; runtime 336; lowering and optimizer 140; checker 1580; conformance and run-path 4493; CLI and project 322; goldens and the recorded sweep 12; unions, condition-rewrites, uikit and FormBuilder 716. Slow: live 19; LSP diagnostics, corpus isolation, revisions and navigation 480. `FormBuilder/src/styling.test.ts` couldn't load: `lightningcss`'s binary isn't installed here. Not run: the rest of the sweeps, the examples' slow tests, the rest of the editor tier.
- korazo (r14), at a8517ff49: "VERDICT: changes required (one crash, P3b's own, not from this merge ...) ... The checker throws on two constants of one name whose calls each take a lambda." Fixed in 3d4a3653e.
  - `CheckedClean` was asked only as a body was read, but a lambda's entry is keyed by its constant's declaration first. A constant's call now asks it of a declaration's module before giving that declaration's key (`lower.ts` `cleanCodeOnly`), so 4005 stops it by the same rule.
  - Asking only for the constant's own module, as proposed, would leave one crash: two lambdas imported by a clean module from one holding the duplicate.
  - Three fixed cases in `constant-call-reaches.test.ts`, red before the fix. korazo's seed passes, and so do 1500 runs of the property.
  - `keyOf` moved from `DefinitionTables` to `FunctionTable`, which already held what it reads.
- korazo (r14), at 67d7fffd7: "VERDICT: approve ... CORRECTNESS: none open. The crash is fixed at the level that owned it ... NOT RUN BY ME: sweeps, slow tiers, goldens, build, the language server; your korazo-seed and 1500-run results are yours."
- gilaze (r15): "p3b recheck: pass (67d7fffd7). Typecheck, lint, build, 1008 targeted tests, memo, mistake/cycle/duplicate-declaration probes and a 600-run property clean. Sweeps/slow tiers not run."

EXPERT (r13 ronuva): std reuse kept a std-anchored side call under its program-local key, so a later side program ran another's call. Fixed by `EntryIdentity.programLocal`.

RISK:
- The full suite and the slow/editor tiers last ran at 965c0a33d (quick tier: only the pre-existing failures). Run verify before merge.
- Two items are open with the human: the build-time trace, and whether fuel should be a manifest setting rather than a per-command option.
