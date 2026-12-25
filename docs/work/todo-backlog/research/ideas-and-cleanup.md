---
description: raw scout report, ideas-and-cleanup — TODO.md items as they stood on main a8302d1880 (line numbers are TODO.md's before the cleanup; design.md maps them to ids)
status: active
applies_to: todo-backlog
last_verified: 2026-12-25
last_updated: 2026-12-25
tags: [research, todo-backlog]
---

## Brief

Repo: /Users/arash/Projects/istalang (Istalang compiler; read AGENTS.md for layout). Why: the human asked for a triage of the open items in TODO.md; the "Ideas" and "Cleanup" lists were written a while ago and I need to know, per item, whether it is already done, partly done, or still as described, plus how big each is, so stale ones can be deleted and the rest ranked. You return evidence, not fixes.

Your items are the open (`- [ ]`) entries in /Users/arash/Projects/istalang/TODO.md at lines 105, 106, 107, 108 (ideas) and 111, 112, 113, 114, 115, 116, 118 (cleanup). Read them for the exact descriptions.

How to check:
- 105, 106: write a minimal .ista repro under /private/tmp/claude-501/s/432161824310/scratchpad/ideas/ and run `node /Users/arash/Projects/istalang/dist/cli/main.js check <file>` (`dist` is fresh; do not rebuild); syntax help in docs/spec/, skills/ista/, test/conformance/. Quote what the spec says about the rule (docs/spec/ path and heading) so it's clear whether the behaviour is specified or accidental.
- 107: does std now have such a function (search src/stdlib/runtime and the website's programs for the `ista const running = …` pattern; count its occurrences).
- 108: is there an `istalang/host` (or similar) export in package.json; list the hand-written host loops that exist now, with paths and line counts.
- 111, 112, 113: read the named files; say whether the duplication/gap is still there (path:line for each copy).
- 114, 115: count what remains: occurrences of "Istalang" in what the tools print (the named files) and a rough count across docs/comments (`rg -c`, grouped by top-level folder); for 115 the package name in package.json, the import specifier written by `src/codegen/build/built-module.ts`, and the count of files that mention the `istalang` package specifier, grouped by top-level folder.
- 116, 118: read the named files and quote the lines that decide the behaviour.

Constraints: read-only on the repo (no edits, commits or git state changes). No heavy commands: no `npm run verify`, `npm test`, builds or suites.

Report, per line number: verdict `DONE` / `PARTLY DONE` / `STILL OPEN` / `CHANGED`; the evidence (path:line quotes, counts, or repro + command + trimmed output); a size estimate in files touched. No narrative, no recommendations beyond that.

## Report

No item is fully done. Each verdict below is for the item as its TODO line describes it. File counts under "Size" are my estimates unless marked as counted. The repo is untouched: `package-lock.json` was already modified before I started. Scratch files are in `/private/tmp/claude-501/s/432161824310/scratchpad/ideas/`.

| Line | Verdict | Size (files) |
| --- | --- | --- |
| 105 | STILL OPEN | ~8–15 |
| 106 | STILL OPEN | ~6–8 |
| 107 | STILL OPEN | ~12–14 |
| 108 | STILL OPEN | ~10–15 |
| 111 | STILL OPEN | 4–6 |
| 112 | STILL OPEN | 4–5 |
| 113 | STILL OPEN | 2, plus 2 reports if regenerated |
| 114 | STILL OPEN (VS Code manifest already says "Ista") | 2 for tool output; 122 counted for everything |
| 115 | PARTLY DONE | ~75–100 |
| 116 | CHANGED (narrower than described) | 2–3 |
| 118 | STILL OPEN | 3–4 |

## Ideas

**105: STILL OPEN; follows from specified rules**
- **Repro:** `a/main.ista` has `struct Order { id: String, total: Int, lines: Array<String> }` and `await runtime.delegate charge(order.id, order.total)`.
  - `check a/main.ista` gives: `7:19: error 5180: 'order' is kept after the call, which its parameter doesn't say: write 'esc order', or keep a clone(order) (§6.1).`
  - It exits 0 with `esc order` (`b/main.ista`), without the array field (`c/main.ista`), or with `const id = order.id` and `const total = order.total` first (`a/fields.ista`).
- **Spec:**
  - `docs/spec/06-functions/04-function-types-and-closures.md:38`: the closure is "an anonymous struct holding those cells and copies of the captured `const`s". Line 78: "A by-value parameter is immutable (§6.1), so it is captured as a copy". Capture is per variable; I found no mention of capturing single fields.
  - `docs/spec/06-functions/01-function-declarations.md:34`: a plain parameter kept after the call "is an error offering `esc` or a `clone(x)`".
- **Code:** captures are keyed by variable in `src/compiler/checker/constructs/closures/function-scope.ts:60,78-80`.
- **Docs:** `website/src/content/docs/reference/jobs.md:43` already tells readers to write `esc order`.
- **Size:** checker captures, flow, lowering frames, spec, conformance tests and `jobs.md`.

**106: STILL OPEN; the `if` half is specified, and I found no spec text for the loop half**
- **Repro:**
  - `if full: items.pop()` (`d/main.ista`) gives `2:12: error 5006: An 'if' without 'else' must have type Unit, not Int?.`
  - The indented form gives the same error, even as the last statement of a function (`e/blocks.ista`).
  - `for _ in 0..3: items.pop()`, `while …: items.pop()` and a bare `items.pop()` exit 0 (`e/main.ista`).
  - `if … else …` with both branches popping, and `if full: _ = items.pop()`, give no error.
- **Spec:** `docs/spec/11-control-flow-and-patterns/01-conditionals-and-loops.md`
  - Line 28: "`if` without `else` must have type `Unit`."
  - The same file says "`while` and `for x in xs` are statements of type `Unit`", with nothing about the body's value being dropped.
- **Code:**
  - `src/compiler/checker/constructs/expressions/control/control.ts:47-51` reports 5006.
  - Loops check their body with `context.effectBlock` (`src/compiler/checker/constructs/statements/loops.ts:114`).
- **Tests that fix the current behaviour:** 5006 markers in 4 conformance files: `invalid-expression-kinds.ista`, `narrowing-rules.ista`, `conditions-and-breaks.ista` and `invalid-heads-and-cases.ista`.
- **Size:** `control.ts`, the spec, those tests and possibly the diagnostic.

**107: STILL OPEN**
- **No such function in std:** `src/stdlib/runtime/runtime.ista` has `call` (line 172) and `run` (line 217). `run`'s docstring says: "Each call starts `f` anew, also when the program is started again: work to do once goes in an `ista const`, which `f` awaits."
- **The idiom** (an `ista const` holding a started call, a function awaiting it, then `runtime.run`) appears in 11 files:

| Where | Count | Files |
| --- | --- | --- |
| Site programs | 4 | `website/programs/{agent,expense,greeting,landing}/main.ista` |
| Site pages | 3 | `concepts/durable-and-live.md:98`, `reference/programs.md:17`, `how-to/schedule.md:89` |
| Examples | 1 | `examples/orm/shop/main.ista:105` |
| std docstring | 1 | `src/stdlib/runtime/runtime.ista:43` |
| Skill | 2 | `references/durability.md:28`, `references/std.md:716` (generated) |

- The const is literally named `running` in 4 of the 11 (`greeting`, the std docstring, both skill files). The awaiting function is `outcome` in 8; the others use `ended`, `watched` and `_bought`.
- **Size:** `runtime.ista`, its test, and the 11 files above, one of which is the docstring.

**108: STILL OPEN**
- **No `./host` export.** `package.json` exports `runtime`, `stdlib`, `formatter`, `documentation`, `live`, `store`, `clock`, `json`, `failure-messages`, `externs` and `refusal`.
- **Hand-written hosts:**

| File | Lines | What it does |
| --- | --- | --- |
| `website/programs/shop/host.mjs` | 198 | Activate, a queue per instance, timers and watchers |
| `website/programs/shop/remote.mjs` | 89 | One activation over a remote database; computes the next wake but has no loop |
| `examples/hosted-app/host/executor/executor.ts` | 225 | Activate, one global queue |
| `examples/hosted-app/host/executor/wakeups.ts` | 61 | Timers and watchers |

- `how-to/node-host.md:88` embeds `host.mjs` whole. `how-to/own-store.md:49` embeds part of `remote.mjs`.
- The only other `program.activate` callers outside `src/runtime` are test harnesses: `test/golden/pipeline/scenario-run.ts` and `test/sweep/checks/other-build.ts`.
- **Size:** a new module with tests, `package.json`, `tsdown.config.ts`, layer rules, docs, and the hosts above.

## Cleanup

**111: STILL OPEN**
- `describeModule` gives `declaredIn`, the declaring module, which may be internal (`src/documentation/declarations.ts`). It has no public owner and no operator flag.
- **Owner worked out twice:** `scripts/skill-std.ts:44` and `website/src/docs/std/std-pages.ts:54,58`.
- **Operator worked out twice:** `scripts/skill-std.ts:51` (regex `op_\w+|dispose|…`) and `std-pages.ts:35,132,195` (`startsWith('op_')`).
- **Size:** `declarations.ts`, its test, the two consumers, and possibly `documentation/index.ts` and `docs/reuse/documentation.md`.

**112: STILL OPEN**
- **Four copies** of `const ista = fileURLToPath(new URL('…/dist/cli/main.js', import.meta.url))`, each with its own `execFile` or `spawn` call:
  - `website/programs/how-to.slow.test.ts:17` (run at 37)
  - `website/programs/programs.slow.test.ts:20` (run at 26 and 50)
  - `website/programs/timer/timer.slow.test.ts:16` (run at 20)
  - `website/programs/shop/shop.test-kit.ts:14` (run at 25)
- `builtCli()` is at `src/cli/cli.test-kit.ts:16`; nothing in `website/` uses it.
- **Two more copies outside the item's scope:** `examples/FormBuilder/form-builder/generator/generate.slow.test.ts:29` and `examples/orm/check-speed.ts:56`.

**113: STILL OPEN**
- `summaryTable(groups)` in `scripts/skill-bench/report.ts` prints one combined row per model and setup. `taskTable` labels each task's set but doesn't total by set. Only errors and failures are split (`tuningGroups`).
- `scripts/skill-bench/reports/skill.md` shows DeepSeek as `126 | 8 % | 45 %`. The `README.md` table quotes "the 10 tasks" as 50 of 90 and "the 4 kept aside" as 7 of 36, which the report doesn't print.
- **Size:** `report.ts` and `report.test.ts`, plus the 2 kept reports if regenerated.

**114: STILL OPEN**
- **Tool output, 3 strings in 2 files:**
  - `src/cli/cli.ts:59`: `.description('Toolchain for Istalang')`
  - `src/editor/vscode-client/extension.ts:51`: `createOutputChannel('Istalang', …)`
  - `src/editor/vscode-client/extension.ts:85`: `new LanguageClient(language, 'Istalang', …)`
- Two more outside the named files: the `package.json:5` description, and the model prompt at `scripts/skill-bench/attempt.ts:167`.
- `.vscode/extensions/ista/package.json` already says "Ista".
- **Lines containing "Istalang" in tracked files: 250 in 122 files.**

| Folder | Lines | Files |
| --- | --- | --- |
| `docs/` | 96 | 49 |
| `examples/` | 93 | 27 |
| `src/` | 25 | 20 |
| `scripts/` | 18 | 14 |
| `test/` | 5 | 5 |
| `AGENTS.md` | 5 | 1 |
| `website/` | 3 | 2 |
| `biome.jsonc` | 2 | 1 |
| `package.json`, `dependency-layers.mjs`, `.vscode/` | 1 each | 1 each |

- Two of the `website/` lines are `WRITING.md` stating the rule itself.

**115: PARTLY DONE** (site and skill use `ista`; the package doesn't)
- `package.json` has `"name": "istalang"`.
- `src/codegen/build/built-module.ts:50` writes `import { program } from "istalang/live";`.
- `website/package.json` has both `"ista": "file:.."` and `"istalang": "file:.."`. `examples/package.json` has only `"istalang": "file:.."`.
- The git remote is `github.com/istalang/istalang`. `website/src/site.ts:6` already says `github.com/istalang/ista`.
- **Files with the package specifier** (quoted `istalang` or `istalang/<export>`): 75. This is a text match, so `website/` includes a plugin name and the wrangler project name, which aren't imports.

| Folder | Files |
| --- | --- |
| `examples/` | 34 |
| `src/` | 19 |
| `docs/` | 12 |
| `website/` | 3 |
| Root: `package.json`, `package-lock.json`, `tsm.json`, `tsdown.config.ts`, `knip.jsonc`, `AGENTS.md` | 6 + 1 (`AGENTS.md`) = 7 rows of 1, less the overlap below |

- Correction to that last row: the root files are the six named, one each, which makes 74 in total.
- **Repository path** `github.com/istalang/istalang`: 25 files (`examples/` 20, `scripts/` 3, `test/` 2). The 3 in `scripts/` are the skill bench's packages.

**116: CHANGED: true for a terminated order, not for a finished one**
- **Deciding lines:** `website/programs/shop/server.mjs:43-46`
  ```js
  const answer = await host.call(`order-${order}`, …);
  if (answer?.kind === 'panicked') {
    throw new Error(`Order ${order} is frozen. Send this again later.`);
  ```
- **Run on a scratch copy of the shop:**
  - Payment to a finished, shipped order: `{"id":"7","status":"shipped as B4-7"} [200]`
  - Payment to a frozen order: `Order 9 is frozen. Send this again later. [500]`
  - Payment after `POST /end/9` returned `"kind":"terminated"`: the same frozen message, `[500]`
- `how-to/fix-frozen.md` shows the message only for a frozen order. Its "Or end it" section doesn't show a later payment.
- **Size:** `server.mjs`, `shop.slow.test.ts`, and possibly `fix-frozen.md`.

**118: STILL OPEN**
- **Deciding lines:**
  - `website/programs/shop/host.mjs:108-110`: `resume() { for (const name of this.#store.instances()) { this.#reportFrozen(name);`, with no catch. `#reportFrozen` calls `this.where(name)`, which calls `runtime.inspect` (144, 148).
  - `website/programs/shop/server.mjs:31` calls `host.resume()` before `server.listen` (78).
  - The refusal comes from `src/runtime/host/programs/translation/index.ts:49`.
- **Run on the scratch copy:** with waiting orders 11 and 12, build 1 removed and a changed `place` in build 2, the server exits 1 before listening:
  ```
  Refusal: The instance 'order-11' was committed by another program, which the one running can't stand for. It has no:
  ✖ function /pkg/orders.place as it was, where the instance waits
      … at Host.resume (host.mjs:110:25) at server.mjs:31:6   reason: 'untranslatable'
  ```
- `how-to/deploy.md`, "Remove an old build", documents this: "One that it can't stops the server from starting".
- `frozen()` (154-159) and `versions()` (186-196) also call `where` on every instance without a catch, so they would throw on the same order.
- **Size:** `host.mjs`, `shop.slow.test.ts`, `deploy.md`, and possibly `server.mjs`.
