---
description: raw research on mature languages' conformance suites (TypeScript, Rust, Go, test262, Kotlin, Swift, Dart, Zig, Roslyn, CPython, Temporal); their layouts, expectation annotations, combination coverage and speed techniques, a category map onto Istalang's spec chapters, and concrete recommendations for Istalang's coverage suite
status: active
last_updated: 2026-12-15
tags: [research, testing, coverage, conformance]
---

# Peer conformance suites: raw findings

Read for: designing Istalang's language-coverage suite (file layout, expectation format, combination coverage, speed). Sources were read on GitHub (API listings and sample files) and in the projects' docs on 2026-12-15. Paths are relative to each repo's root.

Summary of what transfers:

- **Inline expectations beat line:column headers.** Every mature suite keeps the expected diagnostic next to the code it is about (Rust `//~ ERROR`, Go `// ERROR "re"` / `/* ERROR "msg" */`, Swift `// expected-error {{…}}`, Dart caret lines, Kotlin `<!CODE!>…<!>`). Istalang's corpus header `# error: <code> at <line>:<col>` (`test/corpus/programs.ts`) breaks whenever a line is added above. Every suite with inline expectations also ships an **auto-update tool** (`--bless`, `-update_errors`, `update_static_error_tests.dart`).
- **Layout by spec section.** Kotlin `boxSpec/linked/<section>/p-N/{pos,neg}/S.N.kt`, Dart co19 `Language/<chapter>/…`, Go `src/internal/types/testdata/spec/`, test262 `test/language/<production>/`. Each case records the spec sentence it checks, so spec coverage can be measured.
- **Combinations are generated, not hand-written.** test262 builds cases from `.case` × `.template` files (one destructuring case placed into ~70 binding contexts). Go's `test/chan/select5.go` is a program that writes the test program. Rust `revisions` and TS option variations run one file under several configurations. Fuzzers (Csmith, Fuzzilli, Hephaestus, Xsmith) find interaction bugs with differential and metamorphic oracles.
- **Speed comes from**: one process for many cases, std/lib parsed once and cached, many cases per compile (Zig `behavior.zig` builds every behaviour test into one binary; Kotlin `box()` files; Roslyn in-memory compilations), stamp files that skip tests already passed (rustc compiletest), cost-balanced batches (TS `.parallelperf.json`), and tiers (Rust: about 40 minutes of PR jobs against a multi-hour merge-queue run; Swift `test/` vs `validation-test/` with `REQUIRES: long_test`; Python `-u` resources).

---

## 1. Suite by suite

### 1.1 TypeScript (`microsoft/TypeScript`, tests as of tag v5.9.3; the TS 7 Go port is `microsoft/typescript-go`)

- **Layout.** `tests/cases/{compiler,conformance,fourslash,project,projects,transpile,unittests}` ([tree](https://github.com/microsoft/TypeScript/tree/v5.9.3/tests/cases)). `conformance/` is grouped by spec area (full list in §3.1), with subfolders by construct. For example, `types/` holds `any asyncGenerators conditional contextualTypes forAwait import intersection keyof literal localTypes mapped members namedTypes never nonPrimitive objectTypeLiteral primitives rest specifyingTypes spread stringLiteral thisType tuple typeAliases typeParameters typeRelationships union uniqueSymbol unknown witness`, and `expressions/` holds `arrayLiterals asOperator … optionalChaining … typeGuards typeSatisfaction …`. `compiler/` is a flat dump of about 6k regression cases named after the issue or the behaviour.
- **Case format.** A `.ts` file with `// @option: value` directives at the top (`// @strict: true`, `// @declaration: true`, `// @target: es5, es2015`; a comma list or `*` produces one run per value, which TS calls "variations"). `// @filename: a.ts` splits one test file into a multi-file project.
- **Expectations are baselines, not inline.** `tests/baselines/reference/<name>.{errors.txt,types,symbols,js,d.ts}`. `.errors.txt` holds `file(line,col): error TSnnnn: message`, followed by the source with `~~~~` underlines. `.types` and `.symbols` print the type or symbol of **every expression**, so any unintended inference change anywhere shows up as a diff. Sample: `conformance/controlFlow/controlFlowAliasing.ts` and its `.errors.txt`. Accept with `hereby baseline-accept`.
- **Negative tests** are ordinary files whose `.errors.txt` is non-empty. A file mixes legal and illegal lines, each block commented with the rule.
- **Language service**: `fourslash/` tests use markers (`/*1*/`) and calls such as `verify.completions({marker: "1", …})`. They are the analogue for `src/editor`.
- **TS 7 (`typescript-go`)** runs the old corpus through a git submodule (`_submodules/TypeScript`). Its baselines live in `testdata/baselines/reference`, where differences from TS 5 are committed as `.diff` files, and `testdata/submoduleAccepted.txt` / `submoduleTriaged.txt` list the accepted and triaged differences. This is an **expected-differences list**, the same idea as V8's `test262.status`.
- **Speed.** Everything runs in-process on a virtual file system. The parsed `lib.*.d.ts` `SourceFile`s are cached across all tests (`src/harness/harnessIO.ts`: "Cache these between executions so we don't have to re-parse them for every test"). `src/testRunner/parallel/host.ts` reads the previous run's `.parallelperf.json` per-file timings, sorts the tasks by cost, packs batches of about equal cost per worker, and keeps a reserve of small tasks for the end. Its comment: "It's only really worth doing an initial batching if there are a ton of files". TS 7 uses `go test` with parallel subtests.

### 1.2 Rust (`rust-lang/rust`, `tests/ui` run by `src/tools/compiletest`)

- **Layout.** `tests/` holds `ui ui-fulldeps codegen-llvm codegen-units mir-opt incremental pretty debuginfo coverage crashes run-make rustdoc-* assembly-*`. `tests/ui` has more than 17k tests ("all 17k+ ui tests", `compiletest/src/discovery.rs`) in about 290 feature folders (§3.2). Tidy forbids files at the `tests/ui` root and caps a folder at 1000 entries. Tests are named descriptively, with the issue number as a suffix (`already-borrowed-as-mutable-if-let-133941.rs`), not as `issue-NNNN.rs`. `tests/ui/borrowck` alone has 898 entries.
- **Inline error annotations** ([ui tests](https://rustc-dev-guide.rust-lang.org/tests/ui.html)):
  - `//~ ERROR msg` targets the current line. `//~^` targets the line above, one `^` per line up. `//~|` targets the same line as the previous annotation. `//~v` targets lines below (for errors at the end of the file). `//~?` is for diagnostics without a span.
  - The kinds are `ERROR`, `WARN`, `NOTE`, `HELP`, `SUGGESTION`. The message is a **substring**.
  - **Exhaustive by default** for `ERROR` and `WARN`: an unannotated error fails the test. `NOTE` and `HELP` become exhaustive once one of them is annotated. Opt out with `//@ dont-require-annotations: NOTE`.
  - Example (`tests/ui/borrowck/access-mode-in-closures.rs`): `match *s { S(v) => v } //~ ERROR cannot move out`.
- **Baselines too.** `<name>.stderr` holds the full rendered diagnostics, normalised: `$DIR`, line numbers become `LL` via `-Z ui-testing`, plus `//@ normalize-stderr: "re" -> "rep"`. `--bless` rewrites them. The inline annotations say *which* errors and *where*; the `.stderr` pins *rendering*. `.fixed` holds the result of applying suggestions (`//@ run-rustfix`).
- **Modes (directives `//@`).** `check-fail` (the default, so a negative test needs no directive), `check-pass`, `build-pass`, `run-pass`, `run-fail`, `run-crash`. `check-run-results` compares `.run.stdout`. `//@ known-bug: #123` marks a test that records current *wrong* behaviour; it must carry no annotations. `//@ aux-build: foo.rs` builds a dependency crate (multi-module tests). `//@ edition: 2015..2021` gives a range, of which CI runs the lowest.
- **Combinations.** `//@ revisions: a b`, with `//@[a] compile-flags: …` and `//[a]~ ERROR` annotations that apply to one revision only. Each revision gets its own `name.a.stderr`. For example, `pattern/usefulness/empty-types.rs` runs as `normal`, `exhaustive_patterns` and `never_pats`, three `.stderr` files. "Compare modes" (`--compare-mode=polonius`) re-run the whole suite under another borrow checker, with `foo.polonius.stderr` overriding when present.
- **Crash corpus.** `tests/crashes/` holds ICE (internal compiler error) reproducers found by fuzzers such as [icemaker](https://github.com/matthiaskrgr/icemaker). A test **passes while the compiler still crashes**. When a fix makes it stop crashing, the test fails, and the fixer must move it into `tests/ui` with real expectations.
- **Speed** ([running](https://rustc-dev-guide.rust-lang.org/tests/running.html), [CI](https://rustc-dev-guide.rust-lang.org/tests/ci.html)):
  - One rustc process per test, run on a thread pool (`compiletest/src/executor.rs`, `RUST_TEST_THREADS`).
  - **Stamps**: "previously successful tests are `ignored`". A test reruns only if its file, or the common-inputs stamp (the rustc binary, std, compiletest itself; `discovery.rs::common_inputs_stamp`), changed. `--force-rerun` overrides.
  - `--pass check` downgrades every `*-pass` test to type-check only, for a fast local loop. Tests can be filtered by path (`./x test tests/ui/const-generics`) or by name (`--test-args issue-1234`).
  - In CI, PR jobs (tidy plus the tests on one Linux target) take about 40 minutes. The full matrix of tens of jobs runs only in the bors merge queue, at about 2 hours, one merge at a time. Trivial PRs are merged in batches ("rollups"). The ecosystem-scale check (**Crater**: compile all of crates.io) runs on demand.

### 1.3 Go (`golang/go`)

There are three distinct corpora.

1. **`test/`**: black-box toolchain tests run by `src/cmd/internal/testdir/testdir_test.go`.
   - **Directories**: `. ken chan interface syntax dwarf fixedbugs codegen abi typeparam typeparam/mdempsky arenas simd internal/runtime/sys`, plus `*.dir` folders for multi-package tests. `fixedbugs/` holds regressions named `issueNNNNN.go`, more than 1000 of them.
   - **The first line is the action**: `// run` (run and compare stdout with `name.out` if present), `// errorcheck` (compile must fail, matching inline errors), `// compile`, `// build`, `// runoutput` (run the program, then compile and run *its output*), `// errorcheckoutput`, `// rundir`, `// errorcheckdir`, `// asmcheck` (inline `// amd64:"MOVQ"` regexps over the generated assembly), `// errorcheckwithauto` (`// ERRORAUTO`).
   - **Inline errors**: `var x3 = int(1.5) // ERROR "convert|truncate"`. The regexp alternation exists so that **several compilers** (gc and gccgo) can share one test. `GC_ERROR` holds expectations specific to one compiler. `-update_errors` rewrites the messages from actual output.
   - **Generated combinations**: `test/chan/select5.go` (`// runoutput`) enumerates send and receive forms × select shapes through `text/template` and prints a program with one `func init()` per combination, which is then compiled and run.
   - **Speed**: every test is `t.Parallel()`. The stdlib importcfg is computed once (`sync.OnceValue(stdlibImportcfg)`). For a plain `// run`, the runner skips the `go` command entirely and calls `go tool compile` and `link` directly: "Because we run lots of trivial test programs, the time adds up." Sharding is done by `cmd/dist`, the builders' test driver.
2. **`src/internal/types/testdata/{check,spec,fixedbugs,examples}`**: type checker tests shared by `go/types` and `types2`. `spec/` is organised by **spec section**: `assignability comparable comparisons conversions methods range range_int receivers structLits typeAliases untyped_lit`.
   - Errors are inline **block comments placed immediately after the token** where the error is reported: `for range m1 /* ERROR "cannot range over m1 …" */ {`. `ERRORx` takes a regexp. The block-comment form is **column-precise and survives gofmt**, which is why it was chosen. A file name suffix such as `comparable1.19.go` pins a language version.
3. **`src/cmd/go/testdata/script/*.txt`**: script tests in **txtar** format, one text file holding a shell-like script followed by `-- path --` sections that define every file of a multi-module project. This is the model for testing packages, imports and CLI behaviour in one readable file.

### 1.4 test262 (`tc39/test262`, the ECMAScript conformance suite)

- **Layout.** `test/{language,built-ins,intl402,annexB,staging,harness}`. `language/` follows the grammar: `arguments-object asi block-scope comments computed-property-names destructuring directive-prologue eval-code export expressions function-code future-reserved-words global-code identifier-resolution identifiers import keywords line-terminators literals module-code punctuators reserved-words rest-parameters source-text statementList statements types white-space`. Below that comes one folder per production (`expressions/assignment/dstr/…`). `built-ins/<Object>/<method>/` holds library tests. `staging/` holds tests not reviewed yet, and engines may skip it.
- **YAML frontmatter** in `/*--- … ---*/`:
  - `description`, `esid` (the spec anchor, e.g. `sec-for-in-and-for-of-statements-runtime-semantics-labelledevaluation`), `info` (the quoted spec algorithm steps), `features: [destructuring-binding]` (which lets engines skip unimplemented features), `includes: [harness files]`.
  - `flags: [onlyStrict|noStrict|module|raw|async|generated|CanBlockIsFalse]`.
  - `negative: {phase: parse|resolution|runtime, type: SyntaxError}`. A parse-phase negative test starts with `$DONOTEVALUATE();`, so it fails loudly if it ever runs.
- **Combinations by generation** ([src/](https://github.com/tc39/test262/tree/main/src)). `src/<family>/*.case` files hold named regions (`//- elems`, `//- vals`, `//- body`). `src/<family>/<template-group>/*.template` files hold the contexts, with holes `/*{ elems }*/` and a `path:` prefix for the output. `tools/generation` takes the cross product and **commits** the generated files (marked `flags: [generated]`, with a header naming both sources). For example, `src/dstr-binding/default/` holds about 70 templates (`arrow-function`, `cls-decl-async-gen-meth-static-dflt`, `for-of-let`, `try`, `var-stmt`, …), so one case such as `ary-name-iter-val.case` becomes about 70 tests. Families include `dstr-assignment`, `dstr-binding`, `function-forms`, `class-elements`, `spread`, `arguments`, `async-functions`, `computed-property-names` and `top-level-await`.
- **Consumers keep expected-failure lists.** V8 has `test/test262/test262.status`, SpiderMonkey has `jstests.list`, Babel and esbuild have their own. The suite states *what is right*; each implementation commits *what it currently fails*.
- **Speed**: tests are tiny and independent. Runners (`test262-harness`, `eshost`) start many engine processes in parallel, or reuse one host realm per test via `$262.createRealm`.

### 1.5 Kotlin (`JetBrains/kotlin`)

- **Box tests**, `compiler/testData/codegen/box/<feature>/*.kt`, about 180 feature folders (§3 lists them in the raw notes below). Each file defines `fun box(): String`, which must return `"OK"`. Any other string is the failure message. One harness runs the same file on JVM, JS, Native and Wasm. Directives sit in the header: `// WITH_STDLIB`, `// TARGET_BACKEND: JVM`, `// IGNORE_BACKEND: JS_IR` (expected failure: the test *must* fail there, and it is flagged when it starts passing), `// LANGUAGE: +Feature`, `// MODULE: m1` / `// FILE: a.kt` (multi-module in one file), `// DUMP_IR`.
- **Diagnostic tests**, `compiler/testData/diagnostics/tests/<area>/` (`smartCasts nullabilityAndSmartCasts exhaustiveness when overloadResolution inference generics …`). Expectations are **inline span markup**: `y.x<!UNSAFE_CALL!>.<!>x`. Start and end markers wrap exactly the reported range, and the diagnostic is named by its identifier, not its message. A test that runs only the front end says `// RUN_PIPELINE_TILL: FRONTEND`. The new frontend's differing output goes in a sibling `.fir.txt`/`.fir.kt`.
- **Spec-linked tests**, `compiler/testData/codegen/boxSpec/{linked,notLinked}/<section>/<subsection>/p-<paragraph>/{pos,neg}/<sentence>.<n>.kt`. The header names the exact sentence:

  ```text
  KOTLIN CODEGEN BOX SPEC TEST (POSITIVE)
  SPEC VERSION: 0.1-218
  MAIN LINK: expressions, try-expression -> paragraph 2 -> sentence 3
  NUMBER: 1
  DESCRIPTION: If there are several catch blocks which match the exception type, the first one is picked.
  ```

  `PRIMARY LINKS` and `SECONDARY LINKS` list other sentences a case touches. This makes **per-sentence spec coverage** computable.
- **Speed**: JUnit test classes are **generated from the testData tree** (`GenerateTests`), one method per file. Everything runs in a few long-lived JVMs with the stdlib loaded once. Known failures live in `compiler/tests-mutes` (mute lists) and in `IGNORE_BACKEND` directives.

### 1.6 Swift (`swiftlang/swift`)

- **Layout.** `test/` (primary, run on PR) and `validation-test/` (slower, run by the buildbots; [docs/Testing.md](https://github.com/swiftlang/swift/blob/main/docs/Testing.md)). `test/` holds `Constraints Sema Generics Concurrency decl expr stmt type Parse IDE Interpreter SILGen SILOptimizer IRGen Serialization …` (about 100 folders; `Constraints/` has 334 files). `validation-test/` adds `compiler_crashers`, `compiler_scale`, `Evolution`, `stdlib`, `execution`, `known_issues`.
- **Format**: LLVM `lit`, with `// RUN:` lines in each file (`// RUN: %target-typecheck-verify-swift`). Diagnostics are **inline verifier comments** (the same scheme as Clang's `-verify`):
  - `// expected-error {{message}}`, `expected-warning`, `expected-note`.
  - Line offsets `@+1`/`@-1`, counts `expected-error 2 {{…}}`, and fix-its `{{12-15=replacement}}`.
  - Extra prefixes for language modes: `expected-swift6-warning@-1` together with `-verify-additional-prefix swift6-`.
  - Example (`test/Constraints/patterns.swift`): `case (var a, a): // expected-error {{cannot find 'a' in scope}}`.
- Executable tests write to stdout and check it with **FileCheck** (`// CHECK: …`, `CHECK-NEXT`, `CHECK-NOT`).
- **Crashers**: fuzzer-found crashes are committed as `RUN: not --crash …` in `validation-test/compiler_crashers`. Once fixed, they move to `compiler_crashers_fixed`. This is the same pattern as Rust's `tests/crashes`.
- **Scale tests** (`compiler_scale`, `scale-test`) measure how compiler counters grow as an input is repeated N times, to catch **quadratic behaviour**, which slows the suite and users alike.
- **Tiers**: `REQUIRES: long_test`, which `check-swift-validation` excludes and `check-swift-only_long` runs alone. `REQUIRES: executable_test` vs `nonexecutable_test`. lit runs every file in parallel and filters with `--filter` / `LIT_FILTER`.

### 1.7 Dart (`dart-lang/sdk` tests/language, `dart-lang/co19`)

- **`tests/language/<feature>/`**: about 150 feature folders (`patterns switch records sealed_class class_modifiers sound_flow_analysis type_promotion inference_update_N null_aware closure async await …`).
- **Static error test format**: the expectation is written on comment lines **under** the offending line. A caret run marks the column and length, followed by one line per tool:

  ```dart
      case int x:
  //  ^^^^
  // [analyzer] SYNTACTIC_ERROR.SWITCH_HAS_CASE_AFTER_DEFAULT_CASE
  // [cfe] The default case should be the last case in a switch statement.
  ```

  The explicit form `// [error column 1, length 0]` covers spans that a caret cannot reach. Two front ends (the analyzer and the CFE) are checked against one file, each with its own line: the analyzer by error *code*, the CFE by *message*. `pkg/test_runner/tool/update_static_error_tests.dart -u "<glob>"` inserts, updates or removes expectations from actual output. It exists because "people used to copy error output into tests by hand … any time the error reporting for a front end changes, which is frequent."
- The older **multitests** (`//# 01: compile-time error`), where one file expands into N variant files, each keeping one marked line, are deprecated in favour of the format above.
- **co19**, Dart's spec-conformance suite, has top-level `Language LanguageFeatures LibTest TypeSystem VM`. `Language/` mirrors the spec chapters: `Classes Enums Errors_and_Warnings Expressions Functions Generics Interfaces Libraries_and_Scripts Metadata Mixins Overview Reference Statements Types Variables`.
- **Speed**: the test runner keeps **batch-mode compiler processes**, persistent workers fed one test after another (the analyzer, the CFE, dart2js `--batch`), instead of starting one compiler per test. CI compares results against an "approved results" database rather than hand-maintained status files.

### 1.8 Zig (`ziglang/zig`; development moved to Codeberg, and GitHub is a mirror)

- `test/` has `behavior.zig behavior/ cases/ errors/ incremental/ standalone/ link/ c_abi/ safety/ stack_traces/ error_traces/ debugger/ cli/`.
- **Behaviour tests**: `test/behavior.zig` is **one root file that imports about 110 feature files** (`_ = @import("behavior/array.zig");` …). Each feature file holds many `test "…" { … }` blocks. The whole set is **compiled once into one binary per target and backend** and run. Per-backend skips go in the test body, `if (builtin.zig_backend == .stage2_aarch64) return error.SkipZigTest;`, or in the root as conditional imports. This is the main speed trick: thousands of language tests cost one compile and one process.
- **Error tests** (`test/errors/`, about 1000 files, named after the error, e.g. `@errorCast_with_bad_type`) and **incremental tests** (`test/incremental/`) use a small script format:

  ```text
  #update
  #check errors {
  inf.zon:1:1: error: infinity requires a known result type
  test.zig:2:17: note: imported here
  #}
  ```

  An incremental test is a sequence of `#write file {…}` / `#update "description"` / `#check stdout|errors` steps against **one long-lived compiler process**. It checks that the incremental result equals a fresh compile, the analogue of Istalang's editor and revision checks.

### 1.9 C# / Roslyn (`dotnet/roslyn`)

- **Layout.** `src/Compilers/CSharp/Test/{Syntax,Semantic,Symbol,Emit,Emit2,Emit3,IOperation,CommandLine,EndToEnd,CSharp15,CSharp16,WinRT}`. Tests are C# methods holding source as raw strings, one huge file per feature. `Semantic/Semantics/` has 108 files, among them `NullableReferenceTypesTests.cs` (6.6 MB), `RefFieldTests.cs` (1.5 MB) and `SemanticErrorTests.cs` (1.0 MB).
- **Expectations**: `comp.VerifyDiagnostics(Diagnostic(ErrorCode.ERR_BadArgType, "x").WithArguments("1","string","int").WithLocation(5, 13))`. When the actual set differs, the failure message prints the **actual diagnostics as ready-to-paste C# code**, a built-in bless. IDE tests use markup in the source (`{|CS0029:x|}`, `$$` for the caret, `[|span|]`). IOperation tests use `/*<bind>*/…/*</bind>*/` and compare a tree dump.
- **Combinations**: `[Theory]` with `[CombinatorialData]` or `[InlineData]` parameters, crossing language versions and options.
- **Speed**: all compilations are in-memory, and framework references (`MetadataReference`) are cached process-wide. xUnit parallelises by collection, and CI shards across machines with Helix.

### 1.10 CPython (`python/cpython` Lib/test)

- Grammar and semantics: `test_grammar.py`, `test_syntax.py` and `test_patma.py` (pattern matching, about 100 KB, one unittest per rule). `test_syntax.py` is largely a **doctest**: `>>> obj.None = 1` followed by `SyntaxError: invalid syntax` pins the error *message* text, a cheap negative-test format.
- **Speed and tiers**: `python -m test -j0` runs test files in worker processes. **Resources** (`-u cpu,network,largefile,…`) gate slow or environment-dependent tests, so a default run skips them. `--slowest` and `--fail-env-changed` help. CI on GitHub Actions runs `-j0` with most resources enabled, and the buildbots run the full set ([devguide](https://devguide.python.org/testing/run-write-tests/)).

### 1.11 Temporal `features` (the closest domain peer for durable workflows)

- [temporalio/features](https://github.com/temporalio/features) is "Behavior and history compatibility testing for Temporal SDKs". `features/<area>/<feature>/` holds **one implementation per SDK** (`feature.go feature.java feature.py feature.ts feature.php`), so all SDKs share one feature list.
- Areas: `activity child_workflow continue_as_new signal query update timer schedule reset workflow_cancellation worker_shutdown data_converter build_id_versioning deployment_versioning …`.
- **History checking**: `features/<f>/history/history.<lang>.<version>.json` files are recorded event histories. Each run (1) replays the just-run workflow's history, (2) replays **every recorded history from older SDK versions** to prove they still resume, and (3) scrubs execution-dependent values from the new history and diffs it against all recorded ones. This maps directly onto Istalang's persisted snapshots and code versioning (§14).

### 1.12 Generators and fuzzers worth knowing

- **Csmith** ([csmith-project/csmith](https://github.com/csmith-project/csmith); Yang et al., PLDI 2011): random C programs that are UB-free by construction, used for differential testing across compilers and optimisation levels. It found hundreds of GCC and LLVM bugs. **YARPGen** ([intel/yarpgen](https://github.com/intel/yarpgen)) does the same for loop optimisations.
- **EMI**, Equivalence Modulo Inputs (Le, Afshari, Su, PLDI 2014): mutate code that a given input never executes (delete or insert it). The output must not change. A metamorphic oracle needs no reference implementation.
- **Fuzzilli** ([googleprojectzero/fuzzilli](https://github.com/googleprojectzero/fuzzilli)): coverage-guided fuzzing of JS engines over a typed IR (FuzzIL), mutating programs that stay valid.
- **Hephaestus** ([hephaestus-compiler-project/hephaestus](https://github.com/hephaestus-compiler-project/hephaestus); Chaliasos et al., OOPSLA 2021/2022): generates well-typed programs for Kotlin, Java and Groovy. Its **type erasure mutation** removes type annotations that inference must recover, so the program must still compile. Its **type overwriting mutation** swaps in an incompatible type, so it must fail. It found more than 150 typing bugs in kotlinc, groovyc and javac, and is directly relevant to Istalang's inference, unions and fitting.
- **Xsmith** ([docs.racket-lang.org/xsmith](https://docs.racket-lang.org/xsmith/)): a library for building Csmith-like generators for *new* languages from a grammar plus attribute rules for types and scopes.
- **Rust**: [icemaker](https://github.com/matthiaskrgr/icemaker) runs rustc with many flag combinations over every ui test and over mutated files, looking for ICEs. [fuzz-rustc](https://github.com/dwrensha/fuzz-rustc) is a libFuzzer harness. Findings land in `tests/crashes/`.
- **Pairwise tools**: [microsoft/pict](https://github.com/microsoft/pict) and allpairspy generate n-wise covering arrays with constraints (`IF [mark] = "simple" THEN [value] <> "future"`).
- **Crash consistency**: CrashMonkey (OSDI 2018) does bounded black-box crash testing, enumerating crash points over short workloads. FoundationDB's **deterministic simulation** ([testing docs](https://apple.github.io/foundationdb/testing.html)) injects faults ("buggify") into a seeded simulator. Both apply to Istalang's commit and resume.
- **Fake time for concurrent code**: Go `testing/synctest` ([go.dev/blog/synctest](https://go.dev/blog/synctest)) runs goroutines in a bubble whose virtual clock advances only when everything is blocked, which is Istalang §18's manual clock. Temporal's time-skipping test server is another example.
- **YAML**: [yaml/yaml-test-suite](https://github.com/yaml/yaml-test-suite) is a language-agnostic suite of indentation-structured data cases (in/out/error). It is a peer for §3.2's indented values.

---

## 2. Speed techniques, cross-suite

| Technique | Who | What it buys | Istalang status / fit |
| --- | --- | --- | --- |
| One process, many cases | TS harness, Kotlin JVMs, Roslyn xUnit, Dart batch compilers, Zig incremental | No startup and no JIT warm-up per case | `quick` already runs unisolated (`isolate: false`). Keep the conformance runner in-process; never spawn `ista` per case. |
| Std/prelude parsed and checked once | TS lib `SourceFile` cache, Go `stdlibImportcfg` once, Roslyn reference cache | The dominant fixed cost removed | `stdProgramOf` and `checkedAfterStd` exist. Extend to a **disk cache** keyed by std-source hash and compiler-build hash, so each worker does not re-check std. |
| Many cases per compile | Zig `behavior.zig` (one binary), Kotlin `box()`, test262 nothing (tiny files) | Compile cost amortised over hundreds of assertions | Write positive runtime semantics as `.test.ista` suites with many `test(...)` per file. Keep only negative (static-error) cases one per file, or many independent errors per file (the Rust, Go and Dart norm: a negative file lists **every** error it expects, so 20 negative cases can share one compile). |
| Stamps / result cache | rustc compiletest (test file plus compiler stamp) | Unchanged passing tests are skipped locally | A content hash of (case text, `dist` build hash) stored as a pass record under `node_modules/.cache`. Local loop only; CI runs everything. |
| Cost-balanced batching | TS `.parallelperf.json`, Rust thread pool | No straggler worker | `test/slices.ts` deals items round-robin. Deal them by the recorded cost of the last run instead. |
| Check-only mode | rustc `--pass check`, Kotlin `RUN_PIPELINE_TILL: FRONTEND` | Skip codegen and run for a fast loop | A `--pass check` analogue: compile positive cases without running them in `quick`, and run them in `full`. |
| Tiers | Rust PR (~40 min) vs merge queue (~2 h); Swift `test/` vs `validation-test`, `long_test`; Python `-u`; test262 `staging` | Keep the per-commit loop short | Three tiers: **quick** (static cases plus one run mode), **full**/`verify` (all modes), **deep** (generated cross-products, fuzzing, scale tests; on demand or nightly). |
| Expected-failure lists | V8 `test262.status`, TS-go `submoduleAccepted.txt`, Kotlin mutes and `IGNORE_BACKEND`, Rust `known-bug` | Port peer suites in bulk without blocking the build | A `known-bug: <tracker id>` directive. The test fails if the bug disappears, which forces cleanup. |
| Crash corpus | Rust `tests/crashes`, Swift `compiler_crashers` | Fuzzer finds land as cheap tests immediately | `test/crashes/`: a case passes while it still throws an internal error. |
| Baseline vs inline | TS `.types` (broad, but costly to review); Rust uses both | Inline keeps diffs reviewable | Inline expectations, plus an auto-update tool. |
| Path and name filters | everyone | Run one chapter | `vitest -t` plus a chapter path argument to the runner. |
| Skip process machinery | Go (`go tool compile` directly) | Saves ms × thousands | Compile through the in-process API; never through the CLI path (except the CLI's own tests). |

---

## 3. Category catalog mapped to Istalang's spec

Legend: § = Istalang spec section (`docs/spec/README.md`). "n/a" means there is no Istalang analogue.

### 3.1 TypeScript `tests/cases/conformance/*`

| TS area | Istalang | Notes |
| --- | --- | --- |
| scanner, parser (ecmascript3/5/6/2018/2021) | §2.1–2.3, §3.1–3.4 | Also the formatter round trip |
| types/primitives, never, any, unknown, nonPrimitive | §4.1; `any(X)` §8.3 | `unknown` and `nonPrimitive`: n/a |
| types/union, intersection | §4.2 (unions, meets `A & B`, differences `Int - 0`) | High value: TS union-narrowing cases port well |
| types/literal, stringLiteral | §4.3 | |
| types/tuple, rest, spread | §4.5, §6.1 packs `...A`, §3.3 spread | |
| types/typeAliases, keyof, mapped, conditional | §4.6 (aliases, `keyof`, mapped struct types, type `match`), §8.5 type conditions | TS conditional and mapped tests are the richest peer for §4.6 and §8.5 |
| types/typeParameters, typeRelationships, witness | §8.1, §4.2 fitting | |
| types/contextualTypes, expressions/contextualTyping | §6.4 lambdas, §6.5 trailing lambdas, §3.2 indented values typed by the field | |
| types/objectTypeLiteral, members, namedTypes | §5.2 anonymous structs, §8.6 shapes | Structural (shape) vs nominal |
| types/thisType | §6.2 `Self`, §8.2 | |
| types/uniqueSymbol, import, localTypes | n/a | |
| controlFlow | §4.2 narrowing, §11.1, §11.3 `is` | Port many: narrowing through aliases, loops, closures |
| expressions/* (binary, unary, assignment, optionalChaining, nullishCoalescing, elementAccess, propertyAccess, functionCalls, typeGuards, asOperator, typeSatisfaction) | §10.2–10.4, §11.3 `is`/`as`, §6.1 calls | `as` widen-only |
| statements/* (for-of, if/do/while, switch, labeled, break/continue, return, throw/try, VariableStatements) | §11.1, §10.1, §7.1, §12 | switch → `match`; throw/try → `Result`/`?`/`try…catch` |
| functions | §6.1–6.5 | Overloads §6.3 |
| classes/* | §5.2 structs, §6.2 methods/static, §8.2 traits | No inheritance; `extends` is a field shape §8.1 |
| interfaces | §8.2 traits, §8.6 shapes | |
| override | §8.2 (implementation conformance) | |
| enums, constEnums | §5.3 | |
| decorators, esDecorators | §5.5 annotations | |
| ambient | §17.2 externs | |
| async, asyncGenerators, generators | §6.1 async, §9 marks, §14, §15 | Generators: n/a (comprehensions §10.5) |
| externalModules, moduleResolution, node, importAttributes, importDefer, dynamicImport, internalModules, nonjsExtensions | §13.1, §13.2 | |
| es2016…esnext, es5, es6 | per feature (spread, destructuring, templates, optional chaining) | Version gates: n/a |
| inferFromBindingPattern | §4.5, §8.1 inference | |
| additionalChecks, pedantic | §10.2 indexing; unused/must-use §16 | |
| declarationEmit, emitter, directives, references, typings, jsdoc, jsx, salsa | n/a | Emitter ≈ codegen (arch, not spec) |

### 3.2 Rust `tests/ui/*` (about 290 folders, grouped)

| Rust ui folders | Istalang | Notes |
| --- | --- | --- |
| lexer, parser, whitespace, keyword, frontmatter, malformed | §2, §3.1 | |
| numbers-arithmetic, numeric, float, cast, unop, binop, overloaded, operator-ish (`binop`, `ufcs`) | §3.4, §4.1 conversions, §10.2 operators and `op_*` traits | Overflow, division by zero → panic §12 |
| array-slice-vec, indexing, range, half-open-range-patterns, new-range, str | §3.3, §10.2 slices, §19.3 | |
| tuple, structs, structs-enums, enum, enum-discriminant, functional-struct-update, destructuring-assignment, variants | §4.5, §5.2 (incl. `{...r, f}`), §5.3 | |
| pattern, match, or-patterns, binding, let-else, pattern/usefulness | §11.3, §11.4 | `usefulness` is the best peer for exhaustiveness: unreachable arms, nested enums, ranges |
| type, typeck, inference, type-inference, mismatched_types, coercion, never_type, uninhabited, lub-glb | §4, §8.1 inference, §4.2 fitting, `Never` | lub-glb ↔ union joins |
| fn, functions-closures, closures, unboxed-closures, closure-expected-type, closure_context, return, argument-suggestions, function-pointer | §6.1, §6.4, §6.5 | Capture semantics ↔ §6.4 `let` cells |
| traits, trait-bounds, generics, associated-types, associated-consts, associated-item, coherence, impl-trait, dyn-compatibility, dyn-keyword, where-clauses, specialization, higher-ranked, generic-associated-types, const-generics, wf, variance, on-unimplemented, methods, self, supertrait-shadowing | §8.1–8.6, §6.2, §6.3 | Coherence ↔ §13.1 "dispose/operators found beside the type" |
| auto-traits, threads-sendsync, sync | §7.4 sendable/inert | |
| borrowck, nll, lifetimes, regions, reborrow, moves, liveness, dropck, drop, drop-bounds, object-lifetime, temporary_rescoping | §7.3 references, §16 lifetimes and disposal, static lifetimes (`test/cyclic-programs`) | Inspiration only: Istalang has no borrowck, but `&` escape rules and drop-order tests port |
| async-await, coroutine | §6.1 async, §9 marks (async kinds), §14, §15 | |
| try-trait, try-block, panics, panic-handler, process-termination | §12 | |
| imports, modules, privacy, resolve, use, namespace, cross-crate, crate-loading, extern-flag, pub, shadowed | §13.1–13.2, `_` privacy | |
| attributes, deprecation, lint, unused-crate-deps, (must_use in lint/) | §5.5, `@MustUse` §16 | |
| consts, statics, inline-const, comptime | §5.1, §7.1 `const` | Deep immutability |
| ffi, extern, abi, link-native-libs, linkage-attr | §17.2–17.4 | |
| test-attrs, custom_test_frameworks | §18 | |
| recursion, limits, infinite, cycle-trait | §14 (1,000-call depth, 256-level nesting), recursive types/aliases §4.6 | |
| suggestions, did_you_mean, diagnostic-*, error-codes, error-emitter, span, annotate-snippet | Diagnostics (catalogs, `report.ts`) | UX rather than spec |
| editions, feature-gates, stability-attribute | Versioning §14 (instance code fixed), packages §13.2 | Mostly n/a |
| asm, simd, codegen, layout, repr, sanitizer, debuginfo, linking, lto, macros, proc-macro, hygiene, unsafe, no_std, wasm, … | n/a | |

### 3.3 Go `test/` and `types/testdata/spec`

| Go | Istalang |
| --- | --- |
| `ken/` (Ken Thompson's original basics: arrays, strings, closures, divconst, …) | §3, §6, §10: smoke tests per construct |
| `chan/` (`select*.go`, `nonblock`, `doubleselect`, `fifo`, `sieve`, `powser`, `perm`, `zerosize`) | §15.1 slots, §15.3 inboxes, §15.4 `select` (blocking vs non-blocking `else`) |
| `interface/` | §8.3 trait objects, §8.2 |
| `typeparam/` | §8.1 generics, §8.5 |
| `syntax/` | §2 |
| `fixedbugs/` | `test/regressions/` |
| root files: `defer*`, `recover*`, `closure*`, `escape*`, `const*`, `convert*`, `range*`, `switch*`, `method*`, `shift*`, `string*`, `utf8`, `initorder*`, `goto`, `label*` | `onExit` §16; panics §12; closures §6.4; consts §5.1; conversions §4.1; loops §11.1; `match` §11.3; methods §6.2; numbers §3.4; text §2.1/§3.1; field-default order §5.2; goto/labels n/a; escape analysis n/a (holders §16 are the semantic analogue) |
| `codegen/`, `abi/`, `dwarf/`, `arenas/`, `simd/`, `internal/`, `wasm*` | n/a (backend) |
| `types/testdata/spec/`: assignability, comparable, comparisons, conversions, methods, range, range_int, receivers, structLits, typeAliases, untyped_lit | §4.2 fitting, §8.4 `==` and built-in traits, §4.1, §6.2, §11.1, §5.2, §4.6, §3.4/§4.3 |
| `cmd/go/testdata/script` (txtar) | §13.2 packages, `cli/` |

### 3.4 Istalang features with no direct peer, and where inspiration comes from

| Istalang feature | Why no peer | Closest inspiration |
| --- | --- | --- |
| **Marks and the data rule** (§9: simple/live/ista kinds, the callee mark within the caller's, generic `M`/`K` marks, implicit calls count) | A two-colour, data-carried effect system | Swift `test/Concurrency` (actor isolation and `Sendable` diagnostics: each isolation domain × each call/capture form); Kotlin diagnostics for `suspend` call-site rules; Rust `consts/const-fn-*` (what a `const fn` may call) and `async-await`; Koka effect-row tests; Azure Durable Functions' orchestrator determinism analyzer (rejects non-deterministic APIs in orchestrators, as ista code rejects live data) |
| **Persistence** (§14: `await` commits, atomic segments, determinism of `now()`/random, reachability-only snapshots, sharing that survives a commit, 256-level nesting, delegate jobs, versioning) | No mainstream language persists frames | Temporal `features` (replay old histories, determinism), FoundationDB deterministic simulation (crash at any point, seeded), CrashMonkey (enumerate crash points), Erlang/OTP `sys` suspend/resume. A **commute law** for every program: crash and resume at each await = an uninterrupted run (`test/AGENTS.md` principle) |
| **Lifetimes and disposal** (§16: counted holders, disposal at the last release, implicit holds by pending ops/futures/resolvers, must-use, `drop`, `hold`, cycles, `WeakRef`, `onExit`, graceful disposal) | Deterministic RC with async-aware holders | Rust `tests/ui/drop` (drop order logged through `Drop` impls, the same idea as `leases`), `dropck`, `borrowck` (escape and move), `lint/unused/must_use`; Swift ARC/OSSA and `weak` tests; C# `using`/`await using` emit tests; Go `test/defer*.go`; Python `contextlib.ExitStack` tests |
| **Slots, inboxes, select, futures and resolvers** (§15) | One coordination primitive with disposal on drop | Go `test/chan` + `select5.go` generator; kotlinx.coroutines `select` and cancellation tests; Erlang selective-receive tests; Concurrent ML |
| **Programs and the host** (§17: externs, host interface, values at the boundary) | A boundary with an embedded durable runtime | wit-bindgen `tests/runtime` (one guest test × every host language), Kotlin/JS interop box tests, serde-style encode/decode round-trip properties, Rust `ffi` ui |
| **Value semantics with handles and COW** (§7.2, §5.4 shared structs) | Few languages mix value semantics with explicit handles | Swift COW and exclusivity tests (stdlib, `Interpreter/`); Istalang's own `aliasingProgram` generator is already ahead |
| **Sendable/inert** (§7.4) | | Swift `Sendable`, Rust `auto-traits`/`threads-sendsync` |
| **Testing as a language feature** (§18: suites, setups, mocks, fake time, waypoints) | | Zig `test` blocks, Go `testing/synctest`, Temporal time-skipping test server |
| **Indented values** (§3.2) | | yaml-test-suite (in/out/error triples) |
| **Field loops, struct comprehensions over `keyof`** (§11.2, §10.5) | Compile-time iteration over fields | TS mapped and key-remapping types; Zig `inline for` over `@typeInfo` fields (`test/behavior/*` comptime) |
| **Instances, spawn, contexts, code versioning** (§14, §17.1) | | Temporal versioning and patching features (`build_id_versioning`, `deployment_versioning`), Erlang hot code loading (as a contrast) |

---

## 4. Recommendations for Istalang

### 4.1 File layout

```text
test/conformance/
  <NN>-<chapter-slug>/<S>-<section-slug>/<rule-slug>.ista        # one rule (or rule + its negative twin) per file
  <NN>-…/<S>-…/<rule-slug>.test.ista                             # runtime semantics: many tests, one compile
  _generated/                                                    # cross products (see 4.3), not hand-edited
  _templates/<family>/{*.case.ista,*.template.ista}
test/crashes/                                                    # internal-error reproducers (pass while still crashing)
```

- Mirror the spec's own numbering, as Kotlin `boxSpec`, Go `types/testdata/spec` and co19 `Language/` do, so the coverage of a section is a directory listing.
- Name files by the rule, not the bug. Regressions keep a `-<tracker-id>` suffix (the Rust convention).
- Keep `test/corpus/` as is until migrated. The new runner reads both header styles during the transition.

### 4.2 Expectation format: inline, exhaustive, auto-updatable

Directives go in the header, using `#@` so they stay distinct from prose comments:

```ista
#@ spec: §11.4 p2, §4.2          # the sentences it checks, like Kotlin's MAIN/PRIMARY LINKS
#@ mode: check | run | panic | suite    # default: inferred (errors annotated → check-fail)
#@ outcome: ["a","b"]             # the existing outcome/panic headers keep working
#@ revisions: plain persisted     # optional per-file revisions (Rust)
#@ known-bug: T-123               # expected-wrong; fails once fixed
#@ from: rust tests/ui/pattern/usefulness/empty-match.rs   # provenance of a ported case
```

Diagnostics go inline, borrowing Rust's anchors and the span text Istalang's test kit already asserts (`reportedIn` checks code and span text):

```ista
  _ = f(1, c: 3)      #~ 5118 `c: 3`
  _ = f(b: 3)
  #~^ 5120            # one line up; ^^ two lines up
```

- `#~ <code> [`<span text>`]`: the line it sits on. `#~^`: lines above. `#~?`: a diagnostic without a position. The code is the stable identity, as in Kotlin and Dart's analyzer, never the message. The span text replaces the column, which makes it **immune to the formatter re-indenting**. Go chose `/* ERROR */` because it survives gofmt, but Istalang has no block comments, so column carets would be fragile.
- **Exhaustive by default** for errors, as in Rust. Warnings become exhaustive once one is annotated.
- **`ista test --bless` / `--update-expectations`** rewrites the `#~` lines from actual output, like Dart's `update_static_error_tests` and Go's `-update_errors`. It is non-negotiable for agents writing thousands of cases.
- The runner must refuse a case whose `#~` lines a formatter would move. `ista fmt` must keep trailing comments on their line; add a property test over `test/conformance/**`.
- Runtime behaviour: prefer `.test.ista` suites (§18) with `assertEq`, the Kotlin `box()` / Zig behaviour model. Keep the `# outcome:` header for whole-program outcomes, and add `.out` baselines only for multi-line logs.

### 4.3 Combination coverage, systematically

1. **Run modes as multipliers (Rust compare-modes, TS variations).** Every positive case runs under each cross-cutting mode, with the same expectation:
   - (a) a plain run;
   - (b) **persist at every await**: encode the snapshot, decode it, and resume in a fresh runtime;
   - (c) **crash after each segment** and resume from the last commit, comparing with the uninterrupted run (bounded crash enumeration);
   - (d) a release/minified codegen build (`endedAs` exists);
   - (e) the formatter round trip: format, then compile, and the result must be identical;
   - (f) the incremental edit-recheck: the checker answers equal fresh ones (`revisionsOf`);
   - (g) the language server opens the file without an internal error.

   This gives N cases × 7 modes for free and covers exactly the cross-phase seams where bugs hide. Modes (b) and (c) are Istalang's unique durability oracle.
2. **Case × template generation (test262).** For constructs that appear in many positions, write the construct once as a `.case.ista` with named regions, and each position once as a `.template.ista` with holes:
   - patterns (`match` case, `if … is`, `const` destructuring, `for` binding, lambda parameter, `select` case `as`, field loop);
   - every expression form inside every block form (`if`/`match`/`select` as expressions, lambdas, trailing lambdas, comprehensions, defaults, indented values);
   - disposables in every holder position (local, field, element, capture, slot, future result, parameter `&`/`mut`/`esc`);
   - marks: every callee kind × every caller kind × direct, implicit (operator, `dispose`, default, conversion), generic `M`.

   Generate deterministically, with names derived from case and template, at test load or into `_generated/` as test262 commits them. Expectations come from the case (`#~` inside regions) or from a template rule ("this template rejects live data").
3. **Pairwise matrices (PICT) for orthogonal axes** where the full product explodes. For example: value kind {struct, enum, shared, array, map, closure, future, slot, inbox, WeakRef} × position {as above} × mark {simple, live, ista, generic} × event {await commit, drop, panic, cancel/dispose, instance end} × sharing {sole holder, copied, shared before commit}. 3-wise covering arrays keep this to hundreds of cases. Each row is a template instantiation, and its oracle is the spec rule table, written once in TS.
4. **Typed random programs with metamorphic and differential oracles.** These extend the existing fast-check generators (`aliasingProgram`, `soupOf`, `brokenText`):
   - **Totality**: no internal error on any input (soups exist).
   - **Hephaestus-style** checks: *erase* an annotation that inference must recover, and the result must be the same; *overwrite* a type with an incompatible one, and it must be rejected with the right code.
   - **EMI**: insert dead code on an unexecuted branch, and the outcome must not change.
   - **Differential across modes** (above) and **spec-derived models** (the aliasing generator already computes the expected value).
   - Fuzzer finds land in `test/crashes/` first.
5. **Spec-sentence coverage report.** Count `#@ spec:` links per § sentence and per bullet. Uncovered bullets become the work queue (Kotlin's approach). Spec examples already run (`test/corpus/spec-examples.ts`); a bullet with neither an example nor a linked case is a gap.

### 4.4 Speed for this suite

- One vitest file per spec chapter slice, deterministic and cost-balanced by the last run's timings (TS `.parallelperf.json`). All cases of a slice are checked after a **std checked once per worker**. Add a disk cache of the std's checked state keyed by the hash of std sources and the build.
- Negative files hold many independent errors each (Rust, Go and Dart norm). Positive runtime cases are grouped in `.test.ista` suites: one compile, many tests (Zig and Kotlin).
- Tiers:
  - `quick` runs static cases and run mode (a);
  - `full`/`verify` runs all modes on hand-written cases;
  - `deep` (an explicit script, CI nightly, or before merging a phase) runs the generated cross products, pairwise rows, fuzz time budgets and scale tests (Swift `compiler_scale`, to catch quadratic checker behaviour).
- A local stamp cache (rustc) of (case hash, `dist` hash) → passed skips unchanged cases on re-runs. It is disabled in `verify`.
- A `known-bug` list lets peer suites be ported in bulk without red builds; such a case flips to failing when fixed.

### 4.5 How an agent should port a peer test

1. **Find the rule, not the file.** Read the peer test and name the language rule it pins (from its comment, `esid`, Kotlin `MAIN LINK` or Go `spec/` file). Map it to an Istalang § with the tables above. With no § analogue, skip it. If Istalang's spec is silent where it should say something, record the gap for the user (ask them; do not invent a rule).
2. **Derive the expectation from Istalang's spec**, never from the peer's verdict. TS accepts what Istalang rejects, and Rust's errors exist for borrowck reasons Istalang lacks. Write the expected codes and outcomes from §-text before running.
3. **Translate semantics into idiomatic Istalang.** Value semantics, `&`, marks, `Result`/`?`, `match` instead of switch/throw, structs and traits instead of classes. Drop peer mechanics with no counterpart (hoisting, `this` binding, lifetimes in signatures, macros). Keep the *shape* that makes the case hard: nesting, aliasing, ordering, the boundary value.
4. **Write twins.** For each accepted form, the nearest rejected one, and vice versa, in the same file (`#~` lines), plus the boundary ±1 (the 1,000-call depth, 256-level nesting, ranges' ends).
5. **Run it and triage.** If it agrees with the spec, commit with `#@ from:` provenance. If it disagrees, it is a bug candidate: keep the spec-derived expectation, add `#@ known-bug:` with a tracker entry, and never bless the wrong output.
6. **De-duplicate by rule.** Before adding, grep `#@ spec:` for the § and `#@ from:` for the source. Port breadth (one case per distinct rule and interaction) before depth. Prioritise the areas where Istalang's bug history clusters: narrowing, unions and fitting, lifetimes, marks, persistence.

---

## 5. Links

- TypeScript: [conformance (v5.9.3)](https://github.com/microsoft/TypeScript/tree/v5.9.3/tests/cases/conformance), [parallel host](https://github.com/microsoft/TypeScript/blob/v5.9.3/src/testRunner/parallel/host.ts), [harnessIO](https://github.com/microsoft/TypeScript/blob/v5.9.3/src/harness/harnessIO.ts), [typescript-go testdata](https://github.com/microsoft/typescript-go/tree/main/testdata)
- Rust: [ui tests](https://rustc-dev-guide.rust-lang.org/tests/ui.html), [directives](https://rustc-dev-guide.rust-lang.org/tests/directives.html), [running](https://rustc-dev-guide.rust-lang.org/tests/running.html), [CI](https://rustc-dev-guide.rust-lang.org/tests/ci.html), [tests/ui](https://github.com/rust-lang/rust/tree/main/tests/ui), [tests/crashes](https://github.com/rust-lang/rust/tree/main/tests/crashes), [compiletest discovery.rs](https://github.com/rust-lang/rust/blob/main/src/tools/compiletest/src/discovery.rs)
- Go: [test/](https://github.com/golang/go/tree/master/test), [testdir_test.go](https://github.com/golang/go/blob/master/src/cmd/internal/testdir/testdir_test.go), [types testdata/spec](https://github.com/golang/go/tree/master/src/internal/types/testdata/spec), [select5.go](https://github.com/golang/go/blob/master/test/chan/select5.go), [cmd/go script tests](https://github.com/golang/go/tree/master/src/cmd/go/testdata/script)
- test262: [repo](https://github.com/tc39/test262), [INTERPRETING.md](https://github.com/tc39/test262/blob/main/INTERPRETING.md), [CONTRIBUTING.md (frontmatter, generation)](https://github.com/tc39/test262/blob/main/CONTRIBUTING.md), [src/dstr-binding](https://github.com/tc39/test262/tree/main/src/dstr-binding)
- Kotlin: [codegen/box](https://github.com/JetBrains/kotlin/tree/master/compiler/testData/codegen/box), [diagnostics/tests](https://github.com/JetBrains/kotlin/tree/master/compiler/testData/diagnostics/tests), [boxSpec (spec-linked)](https://github.com/JetBrains/kotlin/tree/master/compiler/testData/codegen/boxSpec)
- Swift: [Testing.md](https://github.com/swiftlang/swift/blob/main/docs/Testing.md), [Diagnostics.md (verifier)](https://github.com/swiftlang/swift/blob/main/docs/Diagnostics.md), [test/](https://github.com/swiftlang/swift/tree/main/test), [validation-test/](https://github.com/swiftlang/swift/tree/main/validation-test)
- Dart: [tests/language](https://github.com/dart-lang/sdk/tree/main/tests/language), [Testing.md](https://dart.googlesource.com/sdk.git/+/488b63e2b3bb64fc1168dd4432e3c38530085eb5/docs/Testing.md), [co19](https://github.com/dart-lang/co19)
- Zig: [test/ (GitHub mirror)](https://github.com/ziglang/zig/tree/master/test), [behavior.zig](https://github.com/ziglang/zig/blob/master/test/behavior.zig)
- Roslyn: [CSharp/Test](https://github.com/dotnet/roslyn/tree/main/src/Compilers/CSharp/Test)
- CPython: [Lib/test](https://github.com/python/cpython/tree/main/Lib/test), [devguide: running tests](https://devguide.python.org/testing/run-write-tests/)
- Temporal: [features](https://github.com/temporalio/features)
- Generators and fuzzers: [Csmith](https://github.com/csmith-project/csmith), [YARPGen](https://github.com/intel/yarpgen), [Fuzzilli](https://github.com/googleprojectzero/fuzzilli), [Hephaestus](https://github.com/hephaestus-compiler-project/hephaestus), [Xsmith](https://docs.racket-lang.org/xsmith/), [icemaker](https://github.com/matthiaskrgr/icemaker), [fuzz-rustc](https://github.com/dwrensha/fuzz-rustc), [PICT](https://github.com/microsoft/pict), [FoundationDB testing](https://apple.github.io/foundationdb/testing.html), [Go synctest](https://go.dev/blog/synctest), [yaml-test-suite](https://github.com/yaml/yaml-test-suite)
