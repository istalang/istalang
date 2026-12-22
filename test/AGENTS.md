# test

Inputs that tests across phases share, and every language-level test. Unit tests live beside their code (`src/**/*.test.ts`).

- `conformance/`: every language-level test, by spec section, `conformance/<chapter>/<section>/` with folder names copied from `docs/spec/`; a test whose only input is `.ista` text and whose only assertion is diagnostics, a run value or a run outcome lives here, one calling a compiler unit's own API stays beside that unit. A std module's suites stay beside it (`src/stdlib/`), its compile errors come here. Its format (`#~^` markers on lines of their own, `#@` directives, the three file kinds), its runner and its coverage lists are in `conformance/harness/` and `docs/reuse/testing.md` ("Add a conformance test"). `conformance/combinations/` generates the combinations of features no file states by hand: contexts, equivalence sets, grids and dense programs, run in quick at a sample and in slow whole, and swept by every run mode (`docs/reuse/testing.md`, "Add a combination").

- `spec-examples.ts`: the spec's fenced examples, read from the chapters of `docs/spec/` when tests load, through `src/documentation/`. An example is `elided` when it contains `…` placeholders; its fence's info string says when it isn't a whole module (` ```ista statements`, ` ```ista fragment`).
- `documents.ts`: the documents Istalang is learned from (the README, the skill, the site's pages) and their setups; `documents.test.ts` checks every example of them.
- `soup.ts`: random sequences of given fragments, for totality properties.
- `broken.ts`: valid texts with lines or tokens deleted, duplicated or swapped, for totality properties.
- `cyclic-programs/`: fragments closing a cycle through a disposable at run time, each across one language construct, which static lifetimes must reject (`lifetimes-soups.sweep.test.ts`). They are statements a soup's prelude and `_main` wrap, inputs to the soups property as `soup.ts`'s fragments are, so they stay TS beside it rather than conformance programs.
- `diagnostic-catalogs.ts`: every phase's diagnostic catalog by path, for tests reading what users read (`spec-cited-codes.test.ts`, `spec-spellings.test.ts`).
- `form-builder.ts`: FormBuilder's sample forms and their paths, read from its `src/forms/` folders, for the tests and benchmarks that run them.
- `forms-library/`: a host's forms library over FormBuilder, a package the lifetimes messages' test reads its errors off (`separation-messages.test.ts`).
- `subset.ts`: the M2.4 subset program and its outcome, which the checker's and `ista run`'s tests share.
- Never copy spec text into the conformance tree.
- `golden/`: what every program, suite and host scenario showed on the interpreter before the IR-first rewrite, which every pipeline is held to (`golden/golden.md`).
- `slices.ts`: a long run's slices, a test file each, so vitest runs them side by side: a slice `<sweep>-<n>.sweep.test.ts` (slow tier) or `<sweep>-<n>.test.ts` (quick tier, a conformance chapter's) calls the registering function of its module with its `import.meta.url`.
- `sweep/`: the corpus sweep, every golden subject compiled once and every whole-program check run over that compile, a row each (`sweep/checks.ts`), in slices vitest runs side by side; the conformance tree's run modes are rows of it.
- `updating.ts`: whether a run records expectations instead of checking them, vitest's `-u`, the one trigger for conformance markers and outcomes, goldens and snapshots.
- `spec-suites/`: hand-written test modules for spec examples whose tests the spec elides, each run by an end-to-end test against the spec's own example code, written beside it at run time.

Principles:
 - Test commutation across transformations. Where the pipeline transforms a representation (generic → instantiated, fresh → incremental, in-memory → persisted), assert the commute law as a property: transforming then running must agree with substituting first and running directly, including degenerate inputs that collapse cases into one.
