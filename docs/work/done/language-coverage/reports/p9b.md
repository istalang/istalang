---
status: done
---
PHASE P9b — done
SHIPPED:      The 13 editor corpus sweeps now run on one corpus client per slice. Before, each had its own test file and server: 24 files, counting completion's 10 slices and rename's 3. Now each sweep is a `CorpusSweep` listed in `src/editor/lsp/editor-corpus.sweep.ts`, run in 8 `editor-corpus-<n>.sweep.test.ts` slices; every sweep deals its own items round the slices. Each slice checks the corpus once, in process and in its server. `corpus-client.test-kit.ts` owns the client, now holding the diagnostics published when every document opened, and a private workspace. Edits reach that workspace only through `readEdited`, which writes the text back in a `finally`. The rule test `test/editor-sweeps.test.ts` fails on three things: an editor `*.sweep.test.ts` that isn't a slice, a sweep module the entry doesn't list, and a sweep module opening a server or workspace. It shares the scan in `test/spellings.test-kit.ts` with `run-path.test.ts`.
DEVIATED:     none to the plan. Inside the sweeps:
              - references reads where each name's definition lands from the program (`nameAt`); the definition sweep pins the server to that. It now asks the server only for its own documents' references, one test per document. The old single test timed out at 120 s in the baseline.
              - diagnostics compares, per module, against the published diagnostics, with `ista check`'s load (`projectProgram`) as the expected side.
              - left-open runs on the shared workspace over the corpus, as 3 tests of 20 cuts; before it used a workspace over the whole conformance tree.
              - two one-off scenarios moved to provider tests: the unopened document to `definition.test.ts`, and the field loop's none-active case to the new `signature-help.test.ts`.
PLAN IMPACT:  A new editor sweep is a `CorpusSweep` added to `editor-corpus.sweep.ts`'s list. The rule rejects a sweep file of its own.
DEFERRED:     none
DEBT FILED:   - [ ] Rename sweep, "spells shorthands out": renaming `retries` in rest-patterns.test gains 5014/5013. It depends on the seed and reproduces at base 9c1f1d238, so it predates P9b; the QA examiner found it.
QA:           VERDICT: pass. No violations for P9b. One failure surfaced, not P9b's: `editor-corpus-3`, "renaming across the corpus > spells shorthands out", failed on a random seed. It reproduces at base 9c1f1d238 and is filed in debts.md. Acceptance: one shared unit; the rule fails on a stray sweep test file and on a stray unlisted module. CPU was measured on a loaded machine, not under the lock, so it is indicative only:
              - base: 24 files, 8008 tests, 2167 s CPU, 574 s wall.
              - HEAD: 8 slices, 8226 tests, 1731 s CPU, 223 s wall.
              CPU falls about 20%, and no test was lost. Coverage moved: the references sweep reads definition landings from the program, and the definition sweep covers the server's answers. UNCOVERED: sweep files outside `src/editor`; a server opened by a constructor the regex doesn't know; the files run in another order. Root causes: none for P9b.
REVIEW:       First pass, changes required:
              - single-scenario tests mutated the shared server (slice-0 branches);
              - the shared workspace's write-back was a convention, not code;
              - `editor-sweeps.test.ts` duplicated `run-path.test.ts`'s scan;
              - `definition.sweep.ts` had no banner.
              Questions: the diagnostics oracle shared the server's loader; the path match was relative to `lsp/`.
              Recheck at ee16e7550, APPROVE. The slice-0 scenarios moved to `definition.test.ts` and a new `signature-help.test.ts`. `readEdited` restores in a `finally` and the workspace is private. The scan is shared through `spellings.test-kit.ts`, and `definition.sweep.ts` has a banner. The diagnostics sweep checks against `projectProgram` again, and `specifierOf` handles paths outside `lsp/`.
              Recheck at 29bc4974f, APPROVE.
AFTER MERGE:  `herd phase update` brought P8a, P8b and P8c in.
              - `run-path.test.ts`: P8c's version, a table of rules each tested against the spellings it bans, with the editor "no server or workspace of its own" rule added to the table.
              - `test/spellings.test-kit.ts`: deleted.
              - `editor-sweeps.test.ts`: keeps the two file-structure checks.
              - corpus kit: on P8c's `sampledWithImports`.
              Floor clean (tsc, biome, knip, cohesion, citations). Quick rule files 26/26; slow provider tests 27/27; editor slices 8223/8223, run at load average 66.
RISK:         CPU and wall time, measured on one base under the heavy lock:
              - before: 2268 s user CPU, 477 s wall, 24 files, 8008 tests, with the old references test timing out.
              - after, first commit: 1531 s user CPU (−32%), 180 s wall (−62%), 8 slices of 125–144 s each, 8226 tests, all passing.
              A rerun after the review fixes ran at load average 77, with other agents' runs outside the lock. Every sweep, the untouched rename and completion included, ran about 4× slower: 1992 s user CPU, 673 s wall, all 8224 tests passing. Treat that run as noise.
              Outside P9b, the base fails lint (unsorted imports in `test/conformance/combinations/equivalences.ts`) and knip (unused export `shares` in `generators.ts`); mifu was told.
