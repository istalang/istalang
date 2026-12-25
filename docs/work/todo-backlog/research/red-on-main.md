---
description: raw scout report, red-on-main — TODO.md items as they stood on main a8302d1880 (line numbers are TODO.md's before the cleanup; design.md maps them to ids)
status: active
applies_to: todo-backlog
last_verified: 2026-12-25
last_updated: 2026-12-25
tags: [research, todo-backlog]
---

## Brief

Repo: /Users/arash/Projects/istalang (Istalang compiler; read AGENTS.md for commands and test tiers). Why: the human asked for a triage of the open items in TODO.md; the "Red on main" list was written weeks ago by other branches and several entries say they were fixed on a branch (stable-persistence) that has since merged. I need to know, per item, whether it is still red on main today, so stale ones can be deleted. You return evidence, not fixes.

Your items are the open (`* [ ]`) entries in /Users/arash/Projects/istalang/TODO.md at lines 68, 77, 78, 79, 80, 81, 82, 83. Read them for the exact descriptions.

Known facts: HEAD is a8302d1880 on main; `dist` is fresh (do not rebuild). The working tree has an uncommitted `package-lock.json` change (20 insertions, 204 deletions): for 68/80, say what that diff does to the lightningcss per-platform entries and fsevents, what HEAD's lock holds, and whether `node_modules` actually has `lightningcss-darwin-arm64` now. Commits 60cf2e2bd and 6690118f5 are not ancestors of HEAD by hash; find by subject/content whether their changes reached main (`git log --all`, `git log -S`, docs/work/done/stable-persistence/).

How to check each: run only the single named test file, e.g. `npx vitest run <path>` (add `--project slow` for `*.slow.test.ts` / `*.sweep.test.ts`; see vitest.config.ts — a sweep or slow file run without its project is silently skipped, so confirm tests actually ran by the count). For 81 pick the one or two smallest ownership-sweep/grid-holder files rather than the whole sweep; if a single file would take more than ~5 minutes, don't run it: say so and judge from code and git history. For 79 and 83 don't run suites: report what the config says now (worker count, isolation, heap flags, the slow-tier time limit in package.json/vitest.config.ts/scripts) and any commit since the entry that changed it. For 82 read `fingerprinted-code.ts`, `fingerprints.test.ts` and `implements-clauses.sweep.test.ts`: is the `it.fails` still there, is `withoutFingerprints` still used.

Constraints: read-only on the repo (no edits, commits, installs, or git state changes; do not touch package-lock.json or node_modules). Never `npm run verify`, `npm test`, `test:full`, or a build. Run test files one at a time, not in parallel.

Report, per line number: verdict `STILL RED` / `GREEN NOW` / `STILL TRUE` / `CHANGED` / `NOT RUN` (why); the command and its trimmed result (tests run / passed / failed, the failing message); the commit that fixed it if you found one. No narrative beyond that.

## Report

| Line | Verdict |
|---|---|
| 68 | GREEN NOW |
| 77 | GREEN NOW |
| 78 | GREEN NOW |
| 79 | STILL TRUE by config (not reproduced) |
| 80 | GREEN NOW |
| 81 | GREEN NOW (3 of 6 sweep slices run) |
| 82 | STILL TRUE |
| 83 | STILL TRUE by config (current duration not measured) |

**How slow files were run:** `--project slow` runs `npm run build` in its global setup. I used a scratch config that drops only that step: `/private/tmp/claude-501/s/432161824310/scratchpad/nobuild.config.mjs`. `dist/cli/main.js` still has its 10:26:15 timestamp. In the sweep commands below, `$CFG` is that file.

**68: GREEN NOW**
- `npx vitest run --project quick examples/FormBuilder/src/styling.test.ts`: 4 run, 4 passed.
- `node_modules/lightningcss-darwin-arm64/lightningcss.darwin-arm64.node` is there (8.1M), and so is `node_modules/fsevents`.

**80: GREEN NOW**
- **Dropped by:** 4444d44ae, which is on main as 271448910d (same subject and timestamp).
- **Back on main's first-parent history at:** fbf18bd0ae (merge of language-docs, 23 Dec).
- **HEAD's lock:** all 11 `lightningcss-<platform>` entries, plus `fsevents@2.3.3`.
- **Uncommitted diff:** it removes none of these, and both locks have 1024 packages.
  - The 204 deletions remove the `libc` field from 68 packages, including the lightningcss Linux ones.
  - The 20 insertions add `dev: true` to the `@typescript/typescript-*` packages.

**77: GREEN NOW**
- `npx vitest run --project quick test/run-path.test.ts`: 24 run, 24 passed, including every "is kept by every source".
- Neither named file contains `std/runtime` any more. Likely fix: 028a79f275 "test(lowering): the live mains of the ke…", the last commit to touch those spellings in both files. It is on main.

**78: GREEN NOW**
- 60cf2e2bd is on main as 608ee4697f (same subject).
- `node dist/cli/main.js test src/stdlib/collections`: 9 passed, 0 failed, including "lets go of an entry whose key is disposed after a snapshot".
- `npx vitest run --project quick src/runtime/host/programs/translation/disposal-watch.test.ts` (the fix's own test): 2 of 2 passed.
- `npx vitest run --config $CFG --project slow test/sweep/slice-1.sweep.test.ts -t '15-concurrency.*crashEveryAwait'`: 27 passed, 0 failed. 31 are registered; the other 4 did not run as passes, which I take to be the check's own skips.
- `npx vitest run --project quick test/conformance/15-concurrency-1.test.ts`: 130 of 130 passed.

**81: GREEN NOW**
- 6690118f5 is on main as a915b643fd (same subject).
- `npx vitest run --config $CFG --project slow test/sweep/slice-1.sweep.test.ts -t ownership`: 85 passed, 0 failed.
- Slices 3 and 5 with `-t 'ownership|grid holders'`: 231 and 201 passed, 0 failed. That covers all their ownership tests and every check on grid holders 1/4 and 3/4.
- `npx vitest run --project quick test/conformance/combinations/combinations.test.ts`: 966 of 966 passed, including grid holders (382).
- `npx vitest run --project quick src/definition/validation/ownership.test.ts`: 9 of 9 passed.
- **Not run:** slices 2, 4 and 6, which include grid holders 2/4 and 4/4.

**79: STILL TRUE by config, crash not reproduced (no suite run)**
- `vitest.config.ts` has `isolate: false` and `maxWorkers: 4` for both projects, and no heap flag or worker memory limit anywhere in the test setup.
- The slow project briefly had `--max-old-space-size=8192`: added in 545662dd4a, removed in 7afe06455f, both 16 Dec. The quick project never had it.
- I found no later commit that changes isolation or heap. The 4-worker cap came with 83de3d78a6 (22 Dec).
- I did not check whether a dead worker still reports 0 failed.

**82: STILL TRUE**
- `src/compiler/lowering/tables/keys/fingerprints.test.ts:317` still has the `it.fails`. Running the file gives 13 passed and 1 expected fail, so the bug is still there.
- `withoutFingerprints` is still defined at `test/implements-clauses.sweep.test.ts:80` and used at lines 133 and 136.
- In `src/compiler/checker/rules/durable-keys/fingerprinted-code.ts`, `#codeOf` still returns the declaration's whole normalized code, with nothing removing the clause.

**83: STILL TRUE by config, current duration not measured**
- `runLimit = 600_000` in `test/timeouts.ts`, with 4 workers. `test:full` runs quick and slow as separate vitest runs, so each gets its own 600 s, and slow's includes the build. There are still 8 `editor-corpus-*` and 6 `slice-*` files.
- **Changes on main that may have cut the time:**
  - b800aba4d8: a day's run draws a fifth of the random cases.
  - 7f47737442 and 5fe65496a7: the editor sweeps share one server.
  - f31e0616ca: the sweep starts from the checked std.
  - e0be1df58f and aee3407c0c: example checks reuse earlier ones, and FormBuilder gets its own file.
  - 8b87492f6a: the sweep uses two twins per batch.
- So the entry's per-file timings are probably out of date.
- **Latest evidence that it still doesn't fit:** `docs/work/orm/reports/p1.md:70` (25 Dec) says only part of the slow tier ran before the 600 s limit stopped it. That run was on an orm branch, not main.
- The `.work/red-main` worktree has two perf commits that are not on main: 09134415db (ownership verifier) and a373be0b49 (checker).

**Also relevant**
- `TODO.md` is git-ignored, so I couldn't date the entries by blame.
- I made no repo edits. An untracked `docs/work/loc-audit/` appeared while I was working; it isn't mine.
