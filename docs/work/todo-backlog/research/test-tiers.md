---
description: P8's measurements of the quick and slow test tiers on 2026-12-25 (times, worker memory, why workers died, what isolation costs) — read before changing vitest.config.ts, a tier's limits or its worker settings
status: active
applies_to: todo-backlog
last_verified: 2026-12-25
last_updated: 2026-12-25
tags: [research, todo-backlog, testing]
---

# Test tiers, measured

Machine: 12 cores, 96 GB. Every run went through `herd queue`, but seven other phases built and ran
single test files beside it, so the load was never low; each row gives the load at its start and
end. Times are wall seconds. Memory is resident size, sampled every 2 s over the run's process tree.
Branch `fix/todo-backlog--p8`, which holds both perf commits of `.work/red-main` already
(`62815a7980`, `de861174cc`, the same changes as `09134415db` and `a373be0b49`): nothing there is
left to take.

## Whole tiers

| Run | Load | Wall | Result | Largest worker |
|---|---|---|---|---|
| quick, as on main | 7 → ~20 | 246 s | 44 files failed: no `dist` (below) | 2.9 GB |
| slow, workers shared, no run limit | 23 → 81 | 1,612 s | 186 of 188 files; two workers died | 4.4 GB |
| slow, a process per file, as P8 leaves it | 6 → ~35 | 1,224 s | 188 of 188 files, 28,007 tests | 3.5 GB |

In the last run import is 12% of the time, against 6% with workers shared: what a process per file
costs, and less than it saves. vitest starts the longest files first, so the sweep slices no longer
end the run alone: slices 4 to 6 took 139 to 174 s, against 413 to 667 s.

The slow tier's test time by group (the shared run), summed over files: corpus sweep slices 2,518 s, editor 978 s,
examples and site 623 s, checker order and revisions sweeps 597 s, the rest 604 s. The six sweep
slices are the tail: slice 4 ran from second 857 to 1,523 while two workers had already died.

## Findings

1. **A worktree tested another checkout.** A herd worktree has no `node_modules`, so the package's
   name resolved to the main checkout's `dist`, npm scripts ran its `ista`, and biome read no types.
   With an install of its own and no build yet, 44 hosted-app files of the quick tier failed on
   `istalang/json`: the quick tier imported the package by name from whatever build was lying there.
2. **A dead worker is not in the summary.** vitest exits 1 and prints an unhandled error above the
   engine's crash report, but counts the worker's file nowhere ("186 passed (188)"), and with one
   worker drops every file queued behind it. Its JSON reporter says `success: true` with 551 tests
   pending.
3. **Why slow workers died.** With files sharing workers, a worker keeps what each file's kits
   derived. Seven large files in one worker, heap logged after each file: 1,441, 1,310, 776, 2,164,
   2,464, 2,356 MB, then out of memory at a 3,000 MB limit. In the whole-tier run one worker ran out
   at V8's default (about 4.1 GB here) and another, collecting near the limit, stayed silent for
   125 s and was killed by the hang watch.
4. **A file alone is small and no slower.** The same seven files, a process each: all pass in 408 s
   (load 14 → 10) against 551 s without finishing (load 12 → ~40); import is 7% of the time against
   5%. Largest heap at a file's end: 2,364 MB (`editor-corpus-1`), 2,198 MB (`references`).
   Slice 4 alone: 188 s and 3.0 GB at the default limit, 165 s and 1.7 GB at a 1,500 MB limit, so
   most of a slice's resident size is garbage not yet collected.
5. **Load, not the tests, sets the wall time.** Slice 4 took 667 s in the whole-tier run and 188 s
   alone. Under a load of 80 the longest single test took 66 s of its 120 s limit; alone, 16 s.
6. **hosted-app's slow tests fit** (tracker B917 no longer holds): the longest file took 25 s with
   its hooks at a load above 23, against a 120 s limit. P76 was not needed.
7. **A reporter given on the command line replaces the config's**, the limit and unfinished-file
   reporters with it: `--reporter=json` alone silences both.

## What P8 changed, by finding

1. `scripts/own-install.ts`: a checkout builds, lints and tests only with an install of its own;
   the quick tier resolves the package's exports to their sources (`test/package-sources.ts`).
2. `test/unfinished-reporter.ts` fails the run, naming the files as its last lines.
3. and 4. The slow tier runs each file in a process of its own; each tier's workers have a stated
   heap limit (`heapLimit`, vitest.config.ts).
5. `runLimit` is a backstop of 2,400 s, not a budget near the tier's own time.

## Left as found

- `test/documents.test.ts` takes 110 s of the quick tier's 246 s wall alone; slicing it would cut
  the quick tier's wall by about a third.
- The quick tier still shares workers (it halves its CPU time), so its workers' heaps still grow
  with the files they run: 2.9 GB of a 6 GB limit today.
