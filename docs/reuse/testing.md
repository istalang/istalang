---
description: phase test kits, fast-check arbitraries, spec-example extractors, the conformance tree and its runner, and Definition fixtures — read before writing or editing tests
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [reuse, testing, test-kit, arbitraries, fast-check, corpus]
---

# Test kits, arbitraries and corpus helpers

## Units

- assert reported diagnostic codes and span texts in any phase test → `reportedIn`, `reportedNothing`, `reportedOnce` (`src/foundation/diagnostics/diagnostic.test-kit.ts`)
- scan source text in tests or list non-`end` tokens → `scanText`, `lexemes`, `kindsAndTexts`, `soleToken` (`src/compiler/scanner/scan.test-kit.ts`)
- check scanner losslessness over arbitrary text → `losslessnessViolations` (`src/compiler/scanner/scan.test-kit.ts`); a malformed literal's report is a conformance test
- dump a `SyntaxNode` as an S-expression → `dump` (`src/compiler/syntax/tree/tree.test-kit.ts`)
- draw every way a parameter may take its argument, by reference or by value with each pair of words → `passingArbitrary` (`src/compiler/checker/types/type/functions/passing.test-kit.ts`)
- make nodes or spans by hand, in a segment that starts the text → `handMadeSpan` (`src/compiler/syntax/tree/tree.test-kit.ts`)
- build the flow of a test's function `subject`, from its body or a whole source, with its checker → `subjectFlow`, `checkedSubject` (`src/compiler/checker/rules/flow/build/flow.test-kit.ts`); never a lookup of `subject` of your own
- read where a node of a program's module stands in its text → `textSpanOf` (`src/compiler/program/program.test-kit.ts`)
- read every conformance module, its kind (whole program, suite, checked) and directives → `conformanceFiles`, `fileOf`, `moduleKeyOf`, `conformanceDirectory` (`test/conformance/harness/tree.ts`)
- compile many `.ista` cases as one program and read each case's diagnostics, compile (`compiled`, a `prepare` done to every case's module first), run its `main`, or run its suites, a case that breaks the batch built alone so it names itself → `batchOf`; how a case's run ended, or why it couldn't be built → `endedIn` (`test/conformance/harness/batch.ts`); never a loop compiling one program per case
- run something too costly for every conformance file, or every generated run, on a stable sample (a quarter of a group by default, one at least, by name hash) → `sampleOf`, each chapter's → `sampledByChapter` (`test/conformance/harness/sample.ts`); never a seeded draw of a list
- read or write a conformance file's markers and directives, or fit a module's diagnostics to its markers → `markersOf`, `directivesOf`, `markedIn`, `fitOf`, `withMarkers`, `withEnding`, `markerText`; a run's ending as a directive states it, a panic by its message → `endingAsStated` (`test/conformance/harness/stated.ts`)
- record expectations instead of checking them (conformance markers and outcomes, goldens) → `updating`, vitest's `-u` (`test/updating.ts`)
- test a value through every feature it may pass through, spellings the spec gives one meaning, or dimensions whose values meet in a run → the combination engine (`test/conformance/combinations/`: cases and contexts `templates/`, equivalence sets `equivalences/`, grids `grids/`, read from their folders by `generationsAt`, each tier's share of each kind stated once in `shares`); never a hand-enumerated list of combinations, nor a fast-check property comparing spellings outside it
- state a run as a body, its type, what it gives, the modules beside it and whether it runs persisted, and run many as one module, its tuples read back run by run → `GeneratedRun`, `RunBody`, `moduleOf`, `combinedModules`, `valuesOf`, `outcomeOf`, its name from its parts and back → `runName`, `namePartsOf` (`test/conformance/combinations/generated.ts`); a value's type → `Typed`, cases in contexts → `contextRuns`, an equivalence set's members held as written → `heldAsIs` (`test/conformance/combinations/templates.ts`); register a generation's tests → `resultsOf`, `registerCombinations` (`test/conformance/combinations/runner.ts`)
- cover every pair, or every triple, of dimensions' values under constraints → `gridRuns` over covertable (`test/conformance/combinations/grids.ts`); never a hand-written covering array
- make a value of each kind, write it in place and read it back as text, or ask which parameter words its type takes; hold it at each place a value is held (local, reassigned, field, element, map value, captured, destructured); run an event between (a wait, a commit, a cancelled call, a disposed keeper, a panic, a crash, which persists its run) in code of a mark → `kinds`, `returnedWord`, `holders`, `events`, `canRun`, `holderHelpers` (`test/conformance/combinations/holding.ts`); never a holder, an event or a helper they declare spelled again
- pass a value through a construct into a new constant, in a generator of programs of its own → the contexts of `test/conformance/combinations/templates/holders.ts`, as `dense.ts` does; never a construct spelled again
- draw programs dense with holders of many kinds, waits, commits and cancels, giving what value semantics says → `densePrograms` (`test/conformance/combinations/dense.ts`)
- run a property over every corpus file and spec example that parses clean, or explain a line past the width → `formattableInputs`, `commentTexts`, `unexplainedLongLines`; what a module's format re-parses to beside what it must, its imports compared as a set since the formatter merges and sorts them, and a struct value as the braced literal it builds since the formatter picks its form by width → `roundTripOf` (`src/formatter/format.test-kit.ts`); a dump that shows nodes as a reader takes them → `dumpViewed` (`src/compiler/syntax/tree/tree.test-kit.ts`)
- check syntax tree span nesting or list error nodes → `spanViolations`, `errorNodes` (`src/compiler/syntax/tree/tree.test-kit.ts`)
- parse a single grammar category or dump a clean parse → `parseAs`, `dumpClean`, `reported`, `lines` (`src/compiler/parser/parse.test-kit.ts`)
- generate random token soup in parser tests → `tokenSoup`, `parenFreeSoup` (`src/compiler/parser/parse.test-kit.ts`)
- generate random operator trees → `operatorTree`, `printFull`, `printMinimal`, `shapeOf` (`src/compiler/parser/grammar/expressions/precedence.test-kit.ts`)
- make a real project on disk, removed after the test → `tempProject`; write a file whose mtime is settled, as a kept reading of the disk asks (`DiskReadings`) → `settledFile` (`src/project/project.test-kit.ts`)
- talk LSP to a language server in memory (open, change, close documents; await published diagnostics, failing on an error the server logs; read highlighting decoded), or share one client among a file's tests → `connectedClient`, `sharedClient`, `TestClient` (`src/editor/lsp/server.test-kit.ts`)
- run a property over every corpus (the tree's `sampledByChapter`) and std module open in one language server, ready once the server has checked them, with the diagnostics opening them published → a `CorpusSweep` listed in `editor-corpus.sweep.ts`, dealing its items round the slices, on `CorpusClient`; `corpusDocuments`, `corpus` (`src/editor/lsp/corpus-client.test-kit.ts`); never a sweep file or a server of its own
- state the diagnostics a language server must publish, as `ista check` reports them → `checked`, `projectProgram`, `fileUriOf` (`src/editor/lsp/diagnostics.test-kit.ts`)
- read a signature help answer's active signature and parameter → `activeOf` (`src/editor/lsp/providers/signature-help.test-kit.ts`)
- ask a language server for definitions or references by position, against the corpus project loaded apart → `definitionsAt`, `referencesAt`, `namesOf`, `positionOf` (`src/editor/lsp/providers/navigation/navigation.test-kit.ts`)
- write a navigation test over in-memory modules, finding names as written and applying rename edits → `navigable`, `placeOf`, `edited` (`src/editor/language-service/navigation/navigation.test-kit.ts`)
- parse a few lines as a module for a language-service feature's test, or check them beside the std modules with a cursor marked `‸` → `treeOf`, `programAt` (`src/editor/language-service/language-service.test-kit.ts`)
- probe many edits of one program, each made and checked after it as an editor does, so only the edit is checked → `editedProgramOf` (`src/compiler/compile.test-kit.ts`); as a `MainProgram` → `editedMainProgram` (`src/editor/language-service/language-service.test-kit.ts`)
- state what a language server must answer over the corpus, from the corpus project loaded apart, and its open documents there; drive a workspace over it, as the server's, without the protocol → `corpusProgram`, `programDocuments`, `ProgramDocument`, `corpusWorkspace` (`src/editor/lsp/corpus-client.test-kit.ts`)
- tell whether a resolved name was looked up in scope (not a qualified tail, a declaring name or an ADL callee) → `isLookedUp` (`src/compiler/binder/bind.test-kit.ts`)
- build an in-memory `Program` or `ModuleLoader`, or list the modules a test owns (all but std) → `programOf`, `memoryLoader`, `idOf`, `moduleAt`, `ownModules`, `loadedPaths` (`src/compiler/program/program.test-kit.ts`)
- edit a module's text as an editor does (random edit sequences, or one name renamed inside one function's body), over the corpus and std test modules → `editSequences`, `applied`, `editInsideBody`, `bodyEditChoices`, `editedTexts`, `stdTests`; a slow sweep's, each chapter's sample → `sampledEditedTexts` (`src/compiler/parser/edits.test-kit.ts`)
- build a `Program` with the prelude or all std modules (cached) → `preludeProgramOf`, `stdProgramOf`, `boundReport` (`src/compiler/binder/bind.test-kit.ts`)
- inspect bound entities by name occurrence in source order → `namesIn`, `entityOfName`, `declaringName` (`src/compiler/binder/bind.test-kit.ts`)
- sweep every name the binder resolved over the corpus and std modules → `boundCorpus`, `resolvedNames` (`src/compiler/binder/bind.test-kit.ts`)
- check a `main.ista` snippet with all std modules, or any module of several such as a test module (`reportedAt`), its codes in order, each once, its errors' alone or with their messages, or wrap statements in a function → `reported`, `reportedAt`, `codesOf`, `distinctCodesOf`, `errorCodesOf`, `reportedMessages`, `inFunction`; a checker apart from `checkProgram`'s, and its diagnostics by module → `checkedApart`, `diagnosticsOf` (`src/compiler/checker/check.test-kit.ts`)
- check revision after revision of an edited program, each checker from the one before, beside checkers made afresh → `revisionsOf`, `checkedRevision`, `answeredBothWays`, `bodiesChecked`, `answered` (`src/compiler/checker/revisions.test-kit.ts`)
- check a `stdProgramOf` program, its checker checking of the std modules only what the program asks of them → `checkProgram` (`src/compiler/checker/check.ts`); never check the whole std up front, which costs seconds per worker and pays back only over hundreds of programs
- ask a checked `main.ista` by names as written, ask every query a tool may ask of a node, or compare two checkers' answers at every node of a module → `checkedMain`, `answersAt`, `spelledAnswers` (`src/compiler/checker/lookup/lookup.test-kit.ts`)
- check a rule across every std module at once → `everyStdModule` (`src/stdlib/std-modules.test-kit.ts`)
- encode a program text's Definition as a host deploys it, validated (compiled through `definitionOf`, once per file) → `compiledEncoded`; a module's diagnostics → `diagnosedAt` (`src/compiler/compile.test-kit.ts`)
- create a test `Runtime` (host/index.ts) with manual clock, recording store and fixed seed, its holders in a test mode, copying on every write, counting copies or auditing counts (`holderTestMode`) → `testRuntime`, `recordingStore`, `testSeed` (`src/runtime/runtime.test-kit.ts`), `ManualClock` (`src/runtime/clock.ts`)
- list every std extern function under the key lowering gives it → `stdExterns` (`src/stdlib/std-externs.test-kit.ts`)
- start a program's live `main` on a test `Runtime` to its end, for a test of the host (its store, wakes, in-memory externs), and read how it ended → `startToEnd` (`src/runtime/runtime.test-kit.ts`)
- test what an instance disposes as it ends: a lease that logs its disposal, the messages a step or the host heard logged → `leases`, `messages`, `heard` (`src/runtime/host/instance-ends.test-kit.ts`)
- run a snippet for the value it gives, through the batched primitive on the goldens' run path: a body of `_main` written unindented, beside declarations → `mainGives`; a whole program text, run a `RunWay` → `programGives`; its Definition → `definitionOf`; the program text itself, the live `main` running an ista call, the context run it awaits and the import → `programRunning`, `liveMain`, `contextRun`, `runtimeImport` (`test/main-runs.test-kit.ts`)
- run a program every way value semantics must hold in (counted with copy causes checked, copying every write, crashing at every await) → `valueSemanticsWays`, `RunWay` (`test/golden/pipeline/index.ts`)
- indent a body under a head, as written at a module's top level → `blockUnder` (`src/compiler/parser/parse.test-kit.ts`)
- probe written types in a black-box test: resolve them, compare identity, keys and assignability, spell one, several calls as one String a `mainGives` body gives, hover or complete at `‸` → `resolveWrittenTypes`, `compareWrittenTypes`, `spelledTypeOf`, `joinedCalls`, `hoverCodeAt`, `completionNamesAt` (`test/written-types.test-kit.ts`)
- compile and run an `.ista` test module in memory on a manual clock, or its Definition edited first → `reportsOf`, `outcomesOf`, `testModule`, `testDefinitionOf`, `reportsOfDefinition` (`src/runtime/testing/testing.test-kit.ts`)
- run the `ista` CLI in-process without spawning a child process → `runCli` (`src/cli/cli.ts`), `exitCodes`, `CliEnvironment` (`src/cli/command.ts`); with a test's environment → `ista` (`src/cli/cli.test-kit.ts`)
- generate random token/fragment soup or randomly mutated valid programs → `soupOf` (`test/soup.ts`), `brokenText` (`test/broken.ts`)
- generate random `Value`s or deeply nested values → `valueArbitrary`, `nested` (`src/definition/values/values.test-kit.ts`)
- check what a program, suite or host scenario shows when run against what was recorded before the IR-first rewrite, or add a subject or scenario → the goldens (`test/golden/golden.md`; `subjects.ts`, `scenarios/`, `pipeline/` the one seam a pipeline replaces)
- run a long sweep in slices side by side, its items dealt round `<sweep>-<n>.sweep.test.ts` files (`<sweep>-<n>.test.ts` in the quick tier) → `sliceOf` (`test/slices.ts`)
- give a test, or the hook setting its tests up, a limit: the default, or the long one for work over many whole programs → `testTimeout`, `longTestTimeout` (`test/timeouts.ts`); a test or hook past a third of its limit is warned of at the run's end (`test/limit-reporter.ts`)
- check something of every compiled corpus program, example and demo, compiling each once (a conformance chapter's or a combination generation's as one batch) → a row of the corpus sweep (`test/sweep/checks.ts`; what a row reads of a subject, derived once per batch: `compiledOf`, `encodedOf`, `observedOf`, a lowering again → `reloweredOf`, the program's own text alone → `compiledAloneOf`; a row holding of a Definition alone → `definitionCheck`, `oncePerDefinition`; of anything else a batch shares, a failure naming its file → `heldNamingItsFile`; a subject a row can't observe → return `Skipped` with its reason, in `test/sweep/swept.ts`)
- a Definition without where its code stands (spans, line starts), to compare two layouts of one program → `withoutPlaces` (`src/definition/definition.test-kit.ts`); what formatting must keep of a program's problems (path, severity, code, sorted) → `problemsFormattingKeeps` (`src/compiler/compile.test-kit.ts`)
- a Definition's verified code with a dropped let-go or a dropped or doubled hold, which the verifier must refuse → `brokenMutants` (`src/definition/validation/ownership.test-kit.ts`)
- encode a Definition, or build what a world runs of it (its tables and code, as `deploy` takes them), once however many runs and checks ask → `encodedDefinitionOf`, `worldProgramOf` (`test/golden/pipeline/index.ts`)
- read what a run shows as a pipeline-independent observation (ending, log lines, host-call lines) → `Observation`, `logLine`, `hostCallLine`, `panicEnding` (`test/golden/observation.ts`)
- time the build (`dist/`), the code that ships, in a benchmark, not the sources through vitest's module runner → `built`; the build's folder, for a file written or read there → `distRoot` (`test/built-modules.test-kit.ts`); only the slow project builds it, so a test using either is named `*.slow.test.ts`, and a quick one asking fails
- run a test in the slow tier, which `npm test` skips: whole-corpus work → `*.sweep.test.ts`; the build run as users run it, Git repositories or a whole example app → `*.slow.test.ts` (`vitest.config.ts`)
- time a Definition as `ista build` builds it → `builtProgram` (`src/live/built-program.test-kit.ts`); the programs the live benchmarks time, which an ordinary test runs once since benchmarks never run in `verify` → `intLoop`, `mixByHand`, `supplierDemo`, `supplierForm`, `startedForm`; what a browser receives for a start (reached entries, their JavaScript raw and minified+brotli, the built module, entries per generic declaration) and its printed form → `deliveryOf`, `deliveryReport` (`src/live/bench-programs.test-kit.ts`)
- one code entry's JavaScript → `emittedFunction` (`src/codegen/emit.ts`); a built module loaded from inside the package → `builtProgram` (`src/live/built-program.test-kit.ts`); how its `main` ends (finished text, panic or kind), to compare a debug and a release build → `endedAs` (same file)
- generate canonical JSON values or non-canonical JSON texts → `exactJson`, `reverseKeys`, `looseText` (`src/definition/formats/codec.test-kit.ts`)
- generate the values a program interface's JSON Schema admits, `$ref`s resolved in its types → `admitted` (`src/cli/json-schema-arbitrary.test-kit.ts`); validate against one, its types as `$defs` → zod's `z.fromJSONSchema`, never a second validator
- a compiled Definition's text edited into one a compiler never writes, a code entry's mode changed → `withModeChanged` (`src/definition/definition.test-kit.ts`)
- generate programs of writes through arrays, maps, structs, closures and `&` paths, branches, loops, commits, constants, natives giving parts and `json.encode`, each with what value semantics says it gives → `caseSteps`, `aliasingProgram` (`src/runtime/run/aliasing.test-kit.ts`)
- parse a text as a whole module through the parser's entry → `parseText` (`src/compiler/parser/parse.test-kit.ts`); whether a text is valid source, the one test every selection of clean inputs derives from, and the spec's module examples that pass it, neither eliding code with `…` nor holding `...` as a placeholder → `parsesClean`, `cleanModuleExamples` (`src/compiler/parser/clean-examples.test-kit.ts`)
- read fenced code examples from the chapters of `docs/spec/` and `docs/guide.md`, or from a document's text in hand with where each code line stands → `specExamples`, `specCode`, `isPlaceholder`, `extractExamples`, `documentPaths`; whether a document is a spec chapter, and an example's section key (the spec as one document) → `isSpecDocument`, `sectionKey` (`test/spec-examples.ts`)
- load the conformance tree's whole programs, or its modules marking a diagnostic → `runPrograms`, `invalidPrograms` (`test/conformance/harness/tree.ts`)
- see what a `FinalizationRegistry` is told: collect garbage until it is, a bounded number of times, since one collection is a sample, not a proof → `collectWhile` (`test/garbage.ts`)
- use the M2.4 subset program and its outcome → `subsetSource`, `subsetOutcome` (`test/subset.ts`)

## One-way rules

- Test helpers in `*.test-kit.ts` return observations (such as `Reported` or `Ended`) and never call `expect(...)` themselves, so assertions stay in the test.
- Tests needing std modules use `stdProgramOf` (`src/compiler/binder/bind.test-kit.ts`), which parses the std modules once per test file and reuses their trees.
- A test compiling or running a snippet for what it gives goes through `test/main-runs.test-kit.ts` (the batched primitive, the goldens' run path), never `compiledEncoded` with `startToEnd` and a decode of its own; `startToEnd` is for tests of the host itself. The live `main` running an ista `_main` is spelled by `liveMain`/`programRunning` alone, the context run by `contextRun`, the runtime's import by `runtimeImport`; `test/run-path.test.ts` fails on either spelled in another TS file.
- An editor sweep over the corpus is a `CorpusSweep` listed in `src/editor/lsp/editor-corpus.sweep.ts`, run on its slice's one corpus client and workspace; under `src/editor` a `*.sweep.test.ts` is an `editor-corpus-<n>` slice alone, and no sweep module opens a server or workspace of its own; `test/editor-sweeps.test.ts` fails otherwise.
- An in-memory module's id is a project's: its key without `.ista` (`idOf`), a test module one by its file's name.
- Never copy spec example code into a test file; extract it by section heading with `specCode` / `specExamples` (`test/spec-examples.ts`).
- A language-level test (only `.ista` in, only diagnostics, a run value or an outcome out) is a conformance file (`test/conformance/<chapter>/<section>/`), never a `*.test.ts` case; a test of a compiler unit's own API stays beside it. Its expectation comes from the spec, never from what the toolchain does today.
- Recorded expectations update through vitest's `-u` alone (`test/updating.ts`), never an environment switch of their own.

## Recipes

### Add a combination

1. A case (a typed expression and the value the spec says it gives) or a context (a template with a hole, saying what it can't hold through `fits`): a file of `test/conformance/combinations/templates/` exporting `cases` or `contexts`; every case goes into every context, so name what a context declares for a case after the case (`forCase`).
2. An equivalence set: a file of `equivalences/` exporting `runSets` (a case spelled several ways, each giving its value) or `checkedSets` (modules reporting the same codes), each with the § saying they mean the same; sets over drawn shapes draw them from `sampleSeed` (`generated.ts`), as `equivalences/field-loops.ts` does.
3. A grid: a file of `grids/` exporting `grid`, its dimensions, the constraints saying which values make no program, and the run of a row.
4. Run `test/conformance/combinations/combinations.test.ts` (quick's share) and, under `--project slow`, its `combinations-<n>.sweep.test.ts` slices (every run) and the sweep (`-t '^combinations '`, every run mode). A run the spec backs failing is a bug: file it, then mark it in its file's `knownBugs`, by the run's name, with what it shows today (`{ bug, observed }`), which it must keep showing until the fix.

### Add a conformance test

1. Pick the section stating the rule: `test/conformance/<chapter>/<section>/`, named as `docs/spec/<chapter>/<section>.md`. The chapter's runner picks the file up, a slice file named for the chapter beside its folder, as `test/conformance/11-control-flow-and-patterns-1.test.ts`; a new chapter needs that one-line file, and a long chapter more slices.
2. Write the rule as one of three kinds, read from what the file states:
   - a suite, `<rule>.test.ista`, of `/std/testing` tests, for anything a test can assert: values, panics through `expectPanic`, waits; a warning its code draws is marked as in a checked module;
   - a checked module, `<rule>.ista`, for diagnostics: each error and warning marked on a line of its own below the line its span starts, `#~^ <code> \`<span text>\`` (`#~^^` two lines up, `#~v` the line below, for a line inside a template); each error in a declaration of its own so it can't cascade; none at all for a module that must check clean;
   - a whole program, `<rule>.ista` opening with `#@ outcome: <json>` or `#@ panic: <message>`, only where a suite can't state it: a panic ending the run, the run's end, a live `main`.
3. Optional directives first: `#@ spec: §n.m` for a rule outside the folder's section, `#@ from: <peer test>` for a port, `#@ modes: -<mode> (<reason>)`.
4. A failure the spec backs is a bug, not a test to fix: file it in `docs/work/tracker.md`, then mark it — `failing("B<id>: <what>", test(…))` in a suite, `#@ known-bug: B<id>` in a module, its markers stating today's report and `#~?^ …` the spec's.
5. Run the chapter's runner (`npx vitest run` on its slice files); `-u` rewrites markers and outcomes only after you checked the report is the spec's.
6. When a code or section gains its first test, delete its line from `test/conformance/uncovered-codes.ts` or `uncovered-sections.ts` (`harness/coverage.test.ts` fails until you do).
