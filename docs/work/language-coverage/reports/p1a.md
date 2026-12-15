---
status: done
---
PHASE p1a — done

SHIPPED:
- Tree: test/conformance/<chapter>/<section>/, 392 .ista files moved in by spec section from
  test/corpus, test/suites, test/regressions and test/golden/amended. Every expectation kept:
  632 `# error:` headers became 649 markers, the extra 17 being 11 warnings the old reader never
  asserted and 6 checker errors in the binder's names fixture. All 261 outcome/panic headers are
  now `#@ outcome:`/`#@ panic:`.
- Harness (test/conformance/harness/):
  - tree.ts: the three file kinds, read once per file. Markers and directives are parsed there,
    and an error names its file.
  - stated.ts: markers (`#~^`/`#~v`, `#~?^`), directives, fitting, the `-u` rewrites.
  - batch.ts: `batchOf`. Generalizes reportedAt and corpus-isolation; one program per kind;
    starts by key; a case that breaks the batch is built alone, which names it.
  - chapter.ts: per-chapter runners through slices.ts (`<chapter>-<n>.test.ts`, quick tier), one
    `it` per checked file, whole program and suite test.
  - coverage.test.ts: the codes and sections ratchets, seeded (251 codes, 27 sections), plus a
    check that every chapter has a runner.
- Deleted: the old readers (`errorsAsStated`, the `# error:` parser) and compile.test.ts'
  corpus test.
- Std and runtime:
  - `failing(reason, test)`: one public `Marks` struct and one combining function (`_within`).
  - runTests: `failing` outcome, a suite index on each report, crash mode.
  - CLI: `x` mark and its count.
  - Spec §18 says all of this.
- Run modes over the tree (slow): conformance group (golden: frames/logs/host calls only; the
  runner is the one asserter of outcomes), conformance-checked group (new `acceptedLowers`: a
  module with its erroring declarations blanked, if it checks clean, lowers), conformance-suites
  group (crash-every-await and optimizing). `#@ modes: -<check> (<reason>)` is honoured by every
  check (`sweptFor`). The golden suite handler went: suites are held elsewhere (test:std, the
  examples' and CLI tests, the runner).
- One update trigger: vitest `-u`, written after the files (test/updating.ts, test/updating-setup.ts),
  for markers, outcomes and goldens; GOLDEN=update is gone. `-u` refuses to write markers that
  don't fit.
- Catalogs: factories expose `severity`; test/diagnostic-catalogs.ts `declaredCodes` reads the
  catalogs themselves.
- Docs: architecture.md, AGENTS.md (move rule), test/AGENTS.md, docs/reuse/testing.md (units,
  one-way rules, "Add a conformance test"), docs/reuse/diagnostics.md, golden.md.
- Merged with p1b: its renamed sweeps repointed; check.test.ts' whole-corpus accept cases dropped
  (the runner runs every whole program); vitest.config.ts gives each project the -u setup.

DEVIATED:
- test/cyclic-programs stays as TS soup fragments, approved by the lead. Recorded in test/AGENTS.md.
- Markers stand on their own line only (`#~^ code \`text\``, `#~v` before a template line). At a
  code line's end the formatter places the comment by line breaks it treats as meaningless
  (whitespace.test.ts, format.test.ts failed): B300.
  **design.md §1's example and wording ("on a code line") need amending; that is the lead's.**
- Markers name errors and warnings, not hints (what `ista check` reports), so the codes ratchet
  covers non-hint codes. design.md §1–2 say "every diagnostic": amend.
- Suite crash mode holds conformance suites only. Std and spec suites test what replays show (mock
  records, re-drawn seeds), and 4 differ under it.
- names-main.ista (the binder fixture) carries 6 markers for checker errors it never asserted.

PLAN IMPACT:
- P3 writes markers own-line (`#~^`), by the recipe in docs/reuse/testing.md.
- `-u` goes after the files: `npx vitest run <files> -u`. `-u <path>` reads the path as the flag's
  value and runs everything.
- A new chapter folder needs its slice file (coverage.test.ts fails without one).
- Ratchet chapter groups for codes come from the citing spec section, else from the catalog file
  (parser and scanner → 02, binder and packages → 13, …). A P3 that finds a code in the wrong group
  moves it through the lead.
- Corpus files were mapped to sections from their § citations, with overrides for files citing
  proposal numbering. The owning P3s may move misfiled ones.

DEFERRED: per-chapter cost targets (§2) are measured by the lead after the P1 merge (the plan's
checkpoint); my one measurement attempt kept losing the shared lock.

DEBT FILED:
- B300 (tracker): the formatter places an end-of-line comment by line breaks it treats as
  meaningless.
- B301 (tracker): crash mode plus a mocked call from a started instance throws a TypeError in
  settling. functions.test.ista opts out of crashEveryAwait citing it.

QA: (vohelo, round 1) VERDICT: fail — 1. cyclic-programs not moved (plan P1a). 2. a lone CR (§2.1)
  breaks marker/directive reading (it.fails test added). 3. probe.test.ts committed. Uncovered: the
  formatter round trip doesn't compare a formatted suite's results; hints exempt from markers (spec
  and design should say); `failing` nesting precedence unpinned; corpus-isolation at 18.7 s of its
  20 s hook limit under load. Root causes: a second line-break definition beside the line map; the
  move rule met a TS-fragment corpus.
  (round 2) VERDICT: pass (recorded as `approve`) — tests pass, lint clean, lone CR passes, -u keeps
  CRLF; cyclic-programs is the approved deviation; probe gone; the notes above stand as non-blockers.
  (round 3, after the p1b merge) VERDICT: pass (recorded as `approve`) — harness, 04-types and
  18-testing slices pass, lint clean; the p1b merge itself not examined, full sweeps not re-run.

REVIEW: (foza, round 1) VERDICT: changes required — must fix:
  1. one stated-ending shape;
  2. one marks representation in std testing;
  3. a check that every chapter has a runner;
  4. delete probe.test.ts;
  5. read severities from the catalogs, not a regex;
  6. `suite: -1` sentinel;
  7. a double standard in mode opt-outs.
  Correctness: design.md/test/AGENTS.md marker placement; `-u` inside templates.
  (round 2) changes required — QA scratch files committed (qa-tmp, qa-whole, qa-edges); one banner
  over width.
  (round 3) approve.
  (round 4, 673946da3) approve — lone-CR fix matches markedOf; nit: runner.test.ts rebuilds
  fitsOf by hand (done: it calls chapter.ts `fitsOf`).
  (round 5, 3977e615e and merge a6d05f0e9) approve — nit closed; merge resolutions are import
  repoints, no stale test/corpus refs, typecheck clean; dropping check.test.ts' whole-corpus accept
  cases is redundant with the runner, fine.

VERIFY (mine, after the p1b merge, under the lock): quick 10176 passed, 1 timeout under load
(accepted-aliases, 120 s; passes alone); slow sweep + isolation + fmt-corpus + p1b's renamed
sweeps 4634 passed; biome, tsc, knip, cohesion, citations clean.

RISK:
- corpus-isolation's hook nears its limit under load (QA saw 18.7 s of 20 s).
- The whitespace formatter property is random: own-line markers held across 5 runs, but a rare
  variant could still hit a comment-placement quirk (B300).
- Batching is held to building alone by corpus-isolation (slow) only, not in quick.
