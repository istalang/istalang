---
status: done
---
PHASE p6a — done
SHIPPED:      `ista build [--start <function>]… [--release]`.
              - `--start`: lowering lists only the starts named (`lowerStarts`, matched by key, qualified name or declared name, so all overloads match). `main` is a start only if named.
              - Unknown name: exit 1, nothing written.
              - `--release` (`releaseModule`, codegen/build/built-module.ts): emits from `releaseDefinition` (codegen/build/release.ts). That drops function name/span, instruction spans, module `lineStarts` and `functionKeys`, which are now optional in the schema; Definition format v12 (on P2a's v11). No `lines`, and the whole module is minified with swc. Traces are empty (§12); a location names its module alone; extern messages use `externNameOf` (name ?? key).
              - Structural: a built module writes its code as `instantiate: function (rt) {…}`, not text, so there is no `new Function` in a browser.
              - The run takes `CompiledProgram { instantiate, lines? }`. In-process hosts and tests use `compiledInProcess(definition, order?)` (runtime/run/compiled/in-process.ts), and `startLive` requires its code. `istalang/live` reaches only codegen/calling-convention.ts (browser-bundle.test.ts enforces this).
              - Spec §12 and §17.3 (new "Building a program" paragraph). Docs updated: definition.md (Release builds), codegen.md, runtime.md, architecture.md, reuse docs.
              Bench (supplierForm):
              - built module: 4,033,066 B, brotli 437,649 B
              - release module of the start alone: 1,434,455 B, brotli 193,517 B
              - change p50: 0.757 ms
              - other P0 numbers unchanged.
DEVIATED:     - Built module shape: code as a function, not a JSON string, needed for a clean minify. Debug brotli is +3 KB vs P0.
              - `@swc/core` moved from devDependencies to dependencies; only codegen/built-module.ts (CLI) imports it.
              - A `--start` build still requires the entry to declare `main` (compile-entry's noMain check is unchanged).
PLAN IMPACT:  - P6b: `builtModule(definition)` and `releaseModule(definition)` are the two module writers; the release code is a real module function, so P6b can bake constants into it.
              - Definition format is now v12; a later bump takes v13.
              - Rebased onto P2a: release keeps `dictionaries` and slot operands unchanged (release.test folds `wrap<Foo>`/`wrap<Bar>`); folding reads lowering's entry names with `?? unreachable` (the optional-name type is Q223).
              - `EmittedProgram` is text only; the runtime never sees it.
DEFERRED:     constants, arity and signature tables still ship (P6b).
DEBT FILED:   Q223 (tracker; was Q219 before the rebase): "release" is several independently optional fields, so each reader infers it from its own sentinel and mixed states are representable. One optional source table would fix it. It is a Definition contract change, for the lead to decide, ideally before P6b.
QA:           kami: "VERDICT: pass … VIOLATIONS None." Added e2e "builds for release a panic and a failing extern alike, their traces empty (§12)". Uncovered: §17.3 prose ordering (since fixed); release trace of an instance panicking with no waiting caller untested; P6b tables deferred.
REVIEW:       hire, round 1: "changes required (two cheap fixes; the rest is debt)".
              - Must-fix 1: builtModule/releaseModule take different inputs.
              - Must-fix 2: spec "It then runs main" misread.
              - Debt Q223 (then Q219), Q220 (namesStart re-parses key spelling).
              - Questions: swc as a runtime dependency (lazy import/peer?); release.ts knows which fields are trace-only; two minify configs; startLive lost `start = {}`.
              All must-fixes and Q220 fixed. Bench keeps its own script-mode minify, the research's method: module mode would drop unused top-level functions.
              Round 2: "p6a re-review: APPROVE with debt (Q219 [now Q223], which goes to the lead)." Nit (curried `named`) not taken.
RISK:         - swc's native binary is now a runtime install for every package user; the reviewer asks whether it should be lazy, optional or peer.
              - Full verify passed except test/examples.test.ts's tsc check, which can't find node_modules/typescript in this worktree (environment).
