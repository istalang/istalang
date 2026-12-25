---
description: raw scout report, other-bugs — TODO.md items as they stood on main a8302d1880 (line numbers are TODO.md's before the cleanup; design.md maps them to ids)
status: active
applies_to: todo-backlog
last_verified: 2026-12-25
last_updated: 2026-12-25
tags: [research, todo-backlog]
---

## Brief

Repo: /Users/arash/Projects/istalang (Istalang compiler; read AGENTS.md for layout). Why: the human asked for a triage of the open items in TODO.md; I need to know, per item, whether it still holds on main today, so stale items can be deleted and live ones ranked. You return evidence, not fixes.

Your items are the open (`- [ ]`) items in /Users/arash/Projects/istalang/TODO.md at lines 60 (fmt), 63 (live), 91 (cli run stays alive), 94 (documentation checkExamples), 96 (testing: unmocked dispose), 102 (lowering: map literal), 117 (fmt on prelude writes `std:prelude`), 123, 124, 125 (used-code review: reach state and saved closures). Read those lines for the exact descriptions.

For behavioural items (60, 91, 96, 102, 117): write a minimal repro under /private/tmp/claude-501/s/432161824310/scratchpad/misc/ (one folder per item) and run the built CLI: `node /Users/arash/Projects/istalang/dist/cli/main.js <fmt|check|run|test> …`. `dist` is fresh; do not rebuild. For 117 use `--check` only, or copy the prelude into the scratchpad first if that still shows it: nothing may be written inside the repo; if a stray `std:prelude` file appears anywhere, delete it and say so. For 91 use a short delay (seconds), not days. Syntax help: docs/spec/, skills/ista/, test/conformance/.
For code-state items (63, 94, 123, 124, 125): read the named code and say whether what the item describes is still how the code is (quote the lines, path:line).

Constraints: read-only on the repo (no edits, commits or git state changes). No heavy commands: no `npm run verify`, `npm test`, builds or whole suites; a single test file via `npx vitest run <file>` is fine.

Report, per line number: verdict `STILL TRUE` / `FIXED` / `CHANGED` (differs from the description, say how) / `COULD NOT DETERMINE` (what you tried); the evidence (repro + command + trimmed output, or path:line quotes); where the cause sits if cheap to see; a one-line size guess for the fix (lines/files) only where the code makes it obvious. No narrative beyond that.

## Report

All ten items still hold on main (a8302d1880); none is stale. 60, 63, 91, 94, 96, 102 and 117 were reproduced on `dist`; 123, 124 and 125 were checked by reading the code only. Repros are in `/private/tmp/claude-501/s/432161824310/scratchpad/misc/<item>/`.

**60 fmt: STILL TRUE**
- **Evidence:** `fmt --check a.ista` on `shape A\n# c\n` throws `Unreachable: No printer printed the comment at 8: # c`, exit 1. It also throws with a blank line before the comment. It is fine with:
  - a declaration after the comment;
  - the comment on the shape's own line;
  - `struct A` or `extern struct A` in place of the shape.
- **Cause:** the body-less shape has an empty `Fields` node placed at end of file (span 12–12), so the comment is placed as leading that node (dumped from `placeComments`). `src/formatter/declarations.ts:214-215` prints only `node.fields.entries`, never the `Fields` node.
- **Size:** a few lines in `comment-placement.ts`, or in where the parser puts the empty node.

**63 live: STILL TRUE**
- **Evidence:** I built a program with `main()` and `other(Int)`, then called `start`:
  - `{function: undefined, arguments: []}` runs `main` and finishes with 1.
  - `{function: undefined, arguments: [7]}` gives `Refusal notStartable 'main' takes 0 arguments, not 1.`
  - An unknown string key is already refused properly: `The program has no '/pkg/main.gone()' a host can start.` Only `undefined` is affected.
- **Cause:** `src/live/program.ts:75`, `...(start.function === undefined ? {} : { key: start.function })`; `src/runtime/host/entries/starts.ts:34` then falls back to `main`.
- **Size:** about 1–5 lines in `program.ts`, telling an absent `function` from one present but undefined.

**91 cli run stays alive: STILL TRUE**
- **Evidence:** I raced a host extern answered at once against `time.delay(8s)`. `answered 1` printed at 1.26 s and the process exited at 9.26 s. With two timers and no host call (500 ms against 8 s), it exits at once.
- **Cause:** `src/runtime/host/world-driving.ts:75-79` races `world.arrival()` against `clock.until(due)` and never calls the timer off. `Clock.until` already takes a `cancelled` signal (`src/runtime/clock.ts:15`, `35-42`), but no non-test caller passes one.
- **Size:** about 5–10 lines in `waited()`, one file.

**94 documentation checkExamples: STILL TRUE**
- **Evidence:** an example with `const four = twice(2)` is refused by `checkExamples`: `error 5974: A constant's call runs while the program is built, and this compilation runs none.` `ista check` on the same code exits 0.
- **Cause:** `src/documentation/checking.ts:178-184` calls `buildProgram({ roots, ...environment }, stdBase())` with no `sideRunner`, and `src/compiler/program/program.ts:141` says "none by default".

**96 unmocked dispose: STILL TRUE**
- **Evidence:** asserting `result()` equals `Ok(())` fails with `No mock replaces /pkg/prog.dispose, which a test's host would implement.` It panics without `spawn` too. The conformance test still discards the result (`_ = await (spawn acquiresAndLets()).result()`).
- **Cause:** `src/runtime/testing/test-host.ts:16-28` collects the entry that the type's `dispose` names. In the dumped Definition that is entry 4, a code function, while the extern is entry 1. `releasing.has(index)` therefore never matches the extern, and it gets the panicking native.
- **Size:** a few lines in `test-host.ts`, plus making the conformance test assert the result.

**102 map literal: STILL TRUE**
- **Evidence:** on the docs example, `ista test` fails with `A write copied a map another holder shares…` at `op_setIndex`. It fails even when the literal is only built and never written afterwards. `ista run` gives the right values (3 and 4). Writing `Stock.default()` and then `stock["lamp"] = 3` passes.
- **Cause:** `src/compiler/lowering/flow/places/index.ts:164-174` (`referenceOf`). Passing a register-held temporary by `&` copies it into a new cell while the register still holds it. The IR shows `copy dst5 src2`, then `newCell`, then the call, and only then `letGo [2]`. So a production run also makes this copy; only test builds report it.
- **Size:** local to `referenceOf`, but it is the general path for temporaries passed by `&`, so it needs care.

**117 fmt on std sources: STILL TRUE, and wider than described**
- **Evidence:** `fmt --check src/stdlib/prelude/prelude.ista` prints `std:prelude`, exit 1. `src/stdlib/json/json.ista` prints `std:json`, so other std modules are affected too. I ran only `--check` on repo files; the write follows from the code.
- **Cause:** `src/cli/commands/fmt.ts:66` takes the path from `tree.source.path`, which for std modules is `std:<name>` (`src/project/project.ts:113-118` maps the file to its std module). `fmt.ts` lines 88–92 then print or write that path.
- **Size:** small. `loadProject` has to hand back each named module's file, so `project.ts` and `fmt.ts`.
- **Side finding:** neither file is in canonical format. Formatting scratchpad copies changes both.

**123 reach state, order of adding: STILL TRUE (by reading)**
- **Evidence:** in `src/compiler/checker/rules/lifetimes/analysis/state/reach-state/index.ts`:
  - `readMovedOut` (271-274) and `readThrough` (352-355) loop `for (const each of reached) { this.addReach(into, each, …); this.addAlias(into, each, …); }`.
  - Each `addAlias` (209-213) carries what was read out of what in both directions, so an earlier `each` misses what `into` picks up from a later one.
  - `#contained` (293-297) takes all of it first, then hands on.
- **Not shown:** a program whose diagnostics come out wrong because of it.
- **Size:** two loops in one file, but results may change.

**124 two trace shapes: STILL TRUE**
- **Evidence:**
  - `via.ts:13-20` has `interface Trace { clones; cells; byTypes }`.
  - `traced-row.ts:21-23` has `type TraceSource = { kind: 'clone' | 'cell'; node } | { kind: 'types' }`.
  - The converters are `sourcesOf` (`traced-row.ts:45`) and `traceOf` (`traced-row.ts:58`), used in `traced-relation.ts:39` and `:69`.
- **Size:** `via.ts`, `traced-row.ts` and `traced-relation.ts` at least. About a dozen non-test files import `via.ts`.

**125 saved closures: STILL TRUE (by reading; I ran no two-build repro)**
- **Evidence:** in `src/runtime/host/programs/translation/plan.ts`:
  - The banner (5-7) says a function value of a shared entry with no dictionary "is found only where the running program has every one of them".
  - Lines 114-116: `if (first === undefined || found.length < members.length) { return new Unmapped(`function ${older.name}`); }`.
- **Scope:** closures that carry a dictionary are already looked up by their own key alone, so this affects only entries shared without one. `_keeping<T>` still exists (`src/stdlib/prelude/prelude.ista:818`); I did not check that its instances still share an entry without a dictionary.
- **Size:** not obvious. Keeping the key with the closure would change the persisted snapshot format.

**Repo state:** nothing was written in the repo. `git status` shows only the `package-lock.json` change that was there before, and there are no stray `std:*` files.
